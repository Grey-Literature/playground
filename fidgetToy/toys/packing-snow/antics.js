/* Packing Snow: the nonsense. Optional: physics.js works without this file, and
   a game can load it, skip it, or pass { antics: false }.
   It teaches a SnowWorld about hats, moods, homeless heads, the big sticky ball,
   the thing under the snow, and what happens if you shake the yard too hard.
   Same rules as physics.js: no DOM, no canvas, no sound. Events do the talking. */
(function (root) {
  'use strict';
  const node = typeof module !== 'undefined' && module.exports;
  const P = node ? require('./physics.js') : root.PackingSnow;
  const { SnowWorld, H, clamp, areaOf } = P, S = SnowWorld.prototype;
  const KINDS = ['beanie', 'none', 'bucket', 'earmuffs', 'beanie'], G = 1100;

  // Numbers to fiddle with. Also reachable as PackingSnow.ANTICS in the console.
  const ANTICS = {
    sticky: 80,        // radius where a ball starts picking people up
    full: 8,           // people on one ball before it has had enough
    iceFor: 3.5,       // seconds of ice before the poof
    maxHats: 14,       // loose hats lying about
    tower: 6,          // hats one head will put up with
    shakes: 3, within: 7, float: 6, // hard shakes, in how many seconds, buys how much floating
    firstLump: 25, lumpGap: 45,
    fence: 512         // height of the picket tops
  };
  P.TUNE.maxBall = 125; // the plain physics stops at 62
  Object.assign(P, { ANTICS });
  const at = (s, i) => s[s.length + i];

  const methods = {
    startAntics() {
      this.antics = true; this.hats = []; this.lamp = null; this.fence = null;
      this.lump = null; this.hole = null; this.nextLump = ANTICS.firstLump + this.random() * 20;
      this.shakes = []; this.floating = 0; this.groups = null; this.comeback = [];
    },
    // The renderer owns the lamp and fence; tell the world where they stand.
    setYard(lamp) {
      if (!this.antics) return;
      const hats = this.lamp ? this.lamp.hats : [];
      this.lamp = lamp && { x: lamp.x, y: lamp.y, hats }; this.fence = lamp ? ANTICS.fence : null;
    },
    heads() { return this.balls.filter(b => !b.above && (b.on || b.face > .5)); },
    // Moods: gasp glare smug dizzy delight proud sad worried curious cold awe.
    // Without one, everybody has a resting face of their own.
    feel(b, mood, secs = 3) { b.mood = mood; b.moodFor = secs; },

    stepAntics(dt) {
      for (const b of this.balls) if (b.moodFor > 0 && (b.moodFor -= dt) <= 0) b.mood = null;
      if (this.floating > 0) this.stepFloat(dt); else if (this.gravity < 1) this.gravity = Math.min(1, this.gravity + dt * .9);
      this.stepHats(dt); this.stepSticky(dt); this.stepLump(dt); this.stepLedge(dt);
      if (this.floating <= 0) this.stepHomeless(dt);
      for (const b of this.heads()) {
        const s = this.stackOf(b);
        b.wrong = s.some((c, i) => i && c.r > s[i - 1].r * 1.08); // assembled by an idiot
        if (s.length > 2 && b.face > .9 && !b.dressed) {
          b.dressed = true; if (KINDS[b.hat] !== 'none' && !b.hats.length) b.hats.push({ kind: KINDS[b.hat], col: (b.scarf + 2) % 5 });
        }
      }
      this.stepGaze(dt);
      for (const c of this.comeback) if ((c.wait -= dt) <= 0) { // the yard is never empty for long
        let best = this.W / 2, room = -1e9;
        for (let x = 80; x < this.W - 60; x += 20) { const d = Math.min(400, ...this.balls.map(b => Math.abs(b.x - x) - b.r)) + this.random() * 40; if (d > room) { room = d; best = x; } }
        this.feel(this.addPerson(best, 32 + this.random() * 18, 3), 'curious', 4);
      }
      this.comeback = this.comeback.filter(c => c.wait > 0);
    },

    // Everyone stares at the thing under the snow. Nobody says anything.
    stepGaze(dt) {
      const odd = this.lump || this.hole;
      for (const b of this.heads()) {
        const goal = b.homeless && this.balls.find(o => o.id === b.goal), x = odd ? odd.x : goal ? goal.x : null;
        if (x === null) { b.gaze = undefined; continue; }
        if (b.gaze === undefined) b.gaze = b.look;
        b.gaze += (clamp((x - b.x) / 150, -1, 1) - b.gaze) * Math.min(1, dt * 7); b.look = b.gaze;
        if (odd && Math.abs(x - b.x) < 260 && !b.mood) this.feel(b, 'curious', 1.2);
      }
    },

    // ---------- heads without bodies ----------
    // A loose head hops off to find a body. It is not fussy about whose.
    stepHomeless(dt) {
      for (const b of this.balls.slice()) {
        if (!b.homeless || b.on || b.above || b.held) continue;
        if (!b.perched && (b.y + b.r < this.surface(b.x) - 8 || Math.abs(b.vy) > 60)) continue;
        if ((b.hopIn -= dt) > 0) continue;
        const free = this.balls.filter(o => o !== b && !o.above && !o.held && !o.homeless && !o.riders && o.r >= 16 && this.stackOf(o).length < 4);
        let goal = free.find(o => o.id === b.goal);
        if (!goal) {
          let least = Infinity;
          for (const o of free) { const q = (Math.abs(o.x - b.x) + 60) * (o.id === b.from ? 3 : 1) * (.4 + this.random()); if (q < least) { least = q; goal = o; } }
          b.goal = goal && goal.id;
        }
        b.hopIn = .3 + this.random() * .5;
        if (!goal || (b.hops = (b.hops || 0) + 1) > 45) { this.feel(b, 'sad', 4); b.hopIn = 3; b.hops = 0; continue; }
        const dx = goal.x - b.x; this.wake(b); b.grace = 2.4; b.perched = false; b.goalX = goal.x;
        if (Math.abs(dx) < 150) { // close enough: one big leap for the top
          const over = 30, high = Math.max(24, b.y - (goal.y - this.reach(goal.r, b.r)) + over), up = Math.sqrt(2 * G * high), t = up / G + Math.sqrt(2 * over / G);
          b.vy = -up; b.vx = dx / t; b.ghost = up / G; b.hopIn = 1.3; // ghost: do not bump the body on the way up
        } else { b.vy = -230 - this.random() * 110; b.vx = Math.sign(dx) * (120 + this.random() * 70); }
        this.emit('hop', { x: b.x, y: b.y, r: b.r });
      }
    },

    // ---------- the fence is also a shelf ----------
    // A smallish ball let go gently above the fence sits on it.
    stepLedge(dt) {
      if (this.fence === null) return;
      for (const b of this.balls) {
        if (b.held || b.on || b.above || b.r > 36) { b.perched = false; continue; }
        const foot = b.y + b.r, buried = this.surface(b.x) < this.fence + 10;
        if (b.perched) {
          if (buried || Math.abs(b.vx) > 80 || b.vy < -90 || this.floating > 0) { b.perched = false; continue; }
          b.y = this.fence - b.r + 3; b.vy = 0; b.vx *= Math.exp(-dt * 7); b.angle *= Math.exp(-dt * 4);
        } else if (b.lobbed && b.vy > 0 && b.vy < 520 && Math.abs(b.vx) < 200 && foot >= this.fence && foot - b.vy * dt <= this.fence + 5 && !buried) {
          b.perched = true; b.lobbed = false; this.emit('ledge', { x: b.x, y: b.y, r: b.r });
        }
      }
      // A handful that meets the lamp ends there, and the lamp notices.
      const L = this.lamp;
      for (const b of this.balls.slice()) {
        if (b.held || b.on || b.r > 20 || Math.abs(b.x - L.x) > 14 + b.r || Math.abs(b.y - L.y) > 30 + b.r) continue;
        const speed = Math.hypot(b.vx, b.vy); if (speed < 200) continue;
        this.emit('lamphit', { x: b.x, y: b.y, speed });
        while (L.hats.length) this.dropHat(L.hats.pop(), L.x, L.y - 50, b.vx * .4, -200);
        this.crumble(b, b.vx * .15, 0);
      }
    },

    // ---------- hats ----------
    dropHat(hat, x, y, vx, vy, size = 24) {
      this.hats.push(Object.assign(hat, { x, y, vx: vx + (this.random() - .5) * 90, vy: vy - this.random() * 110, angle: 0, spin: (this.random() - .5) * 9, size, cool: .45, sit: false, held: false }));
      while (this.hats.length > ANTICS.maxHats) { const i = this.hats.findIndex(h => !h.held); if (i < 0) break; this.hats.splice(i, 1); }
    },
    loseHats(b, vx = 0, vy = -200, n = 99) {
      while (b.hats.length && n-- > 0) { const i = b.hats.length - 1; this.dropHat(b.hats.pop(), b.x, b.y - b.r * (1.1 + i * .5), vx, vy, clamp(b.r, 17, 40)); }
    },
    stepHats(dt) {
      const L = this.lamp, windy = Math.abs(this.breeze);
      for (const h of this.hats.slice()) {
        if (h.held) { h.x += (h.tx - h.x) * Math.min(1, dt * 26); h.y += (h.ty - h.y) * Math.min(1, dt * 26); h.angle *= Math.exp(-dt * 8); continue; }
        const air = this.airAt(h.x, h.y); h.cool -= dt;
        if (h.sit) {
          if (Math.abs(air.x) > 420 || this.floating > 0 || (windy > 150 && this.random() < dt * .12)) { h.sit = false; h.vy = -160; h.vx = this.breeze * .5 + air.x * .3; h.cool = .6; }
          else { h.angle += (.12 - h.angle) * dt * 5; continue; }
        }
        h.vx += (this.breeze * .9 + air.x * .7 + this.tilt * 160 - h.vx) * Math.min(1, dt * 1.1);
        h.vy += 620 * this.gravity * dt + air.y * .5 * dt - (this.gravity < .2 ? (h.vy + 40) * dt * 2 : 0);
        const was = h.y; h.x += h.vx * dt; h.y += h.vy * dt; h.angle += h.spin * dt;
        if (h.x < -45 || h.x > this.W + 45) { this.hats.splice(this.hats.indexOf(h), 1); this.emit('hatgone', { x: clamp(h.x, 0, this.W), y: h.y, kind: h.kind }); continue; } // off over the neighbours'
        h.y = Math.max(h.y, 30);
        if (h.vy > 0 && h.cool <= 0) {
          // Heads first, then the lamp, then the fence. A hat you let go of yourself
          // (lob) only has to be close; one on the wind has to land properly.
          const b = this.balls.find(q => !q.above && !q.held && q.r > 15 && (q.on || q.face > .5 || q.r > 22) && q.hats.length < ANTICS.tower
            && Math.abs(h.x - q.x) < (h.lob ? Math.max(40, q.r * 1.3) : q.r * .8) && h.y >= q.y - q.r * (.95 + .5 * q.hats.length) && h.y < q.y - q.r * (.3 + .5 * q.hats.length));
          if (b) { this.wear(b, h); continue; }
          if (L && L.hats.length < 3 && Math.abs(h.x - L.x) < 24 && h.y >= L.y - 44 - L.hats.length * 13 && was <= L.y - 24) {
            this.hats.splice(this.hats.indexOf(h), 1); L.hats.push(h); this.emit('lamphat', { x: L.x, y: L.y, kind: h.kind, count: L.hats.length }); continue;
          }
          if (this.fence !== null && was <= this.fence - 6 && h.y > this.fence - 6 && Math.abs(h.vx) < 190 && (h.lob || this.random() < .5) && this.surface(h.x) > this.fence + 10) {
            h.y = this.fence - 5; h.sit = true; h.lob = false; h.vx = h.vy = 0; continue;
          }
        }
        const floor = this.surface(h.x) - 5;
        if (h.y >= floor) {
          h.y = floor; h.lob = false; h.vy = h.vy > 130 ? -h.vy * .3 : 0; h.vx *= Math.exp(-dt * 2.6); h.spin = h.vx / 17;
          if (Math.abs(h.vx) < 25) h.angle += (Math.round(h.angle / 6.283) * 6.283 - h.angle) * Math.min(1, dt * 6);
          // A gust picks it up again. This is how hats travel.
          if (windy > 45 && this.random() < dt * windy / 130) { h.vy = -190 - this.random() * 360; h.vx += Math.sign(this.breeze) * (40 + this.random() * 80); h.cool = .15; }
        }
      }
    },
    wear(b, h) {
      const i = this.hats.indexOf(h); if (i >= 0) this.hats.splice(i, 1);
      b.hats.push(h); b.dressed = true; b.flinch = .3;
      this.feel(b, b.hats.length > 2 ? 'proud' : 'delight', 4); this.emit('hat', { x: b.x, y: b.y, count: b.hats.length, ball: b });
    },
    hatAt(x, y) {
      const L = this.lamp;
      for (const h of this.hats) if (Math.hypot(h.x - x, h.y - y) < h.size * .9) return { h };
      if (L && L.hats.length && Math.abs(x - L.x) < 24 && y < L.y - 30 && y > L.y - 58 - L.hats.length * 13) return { h: at(L.hats, -1), lamp: true };
      for (const b of this.balls) if (!b.above && b.hats.length) {
        const i = b.hats.length - 1, d = b.y - y;
        if (Math.abs(x - b.x) < b.r * .75 && d > b.r * (.7 + .5 * i) && d < b.r * (1.55 + .5 * i)) return { h: b.hats[i], b };
      }
      return null;
    },
    grabHat(x, y) {
      const f = this.antics && this.hatAt(x, y); if (!f) return null;
      if (f.b) { f.b.hats.pop(); this.feel(f.b, 'sad', 3); }
      if (f.lamp) this.lamp.hats.pop();
      if (f.b || f.lamp) this.dropHat(f.h, x, y, 0, 0, f.b ? clamp(f.b.r, 17, 40) : 24);
      Object.assign(f.h, { held: true, tx: x, ty: y, x, y, sit: false, vx: 0, vy: 0 });
      this.emit('hatgrab', { x, y }); return f.h;
    },
    releaseHat(h, vx = 0, vy = 0) { h.held = false; h.lob = true; h.cool = 0; h.vx = clamp(vx, -900, 900); h.vy = clamp(vy, -900, 900); h.spin = h.vx / 90; },

    // ---------- the big roll ----------
    stepSticky(dt) {
      for (const B of this.balls.slice()) {
        if (!this.balls.includes(B)) continue;
        for (const s of B.riders || []) for (const c of s.stack) { this.stepFace(c, dt); c.pop = Math.min(1, c.pop + dt * 2.6); c.look = Math.sin(this.time * 2.6 + c.seed); }
        if (B.ice) {
          B.ice = Math.min(1, B.ice + dt); B.iceFor -= dt;
          if (B.iceFor <= 0) this.poof(B); continue;
        }
        if (B.r < ANTICS.sticky || B.on || B.above || this.floating > 0 || Math.hypot(B.vx, B.vy) < 40) continue;
        for (const c of this.balls.slice()) {
          if (c === B || c.held || c.r > B.r * .75 || !this.balls.includes(c) || this.rootOf(c) === B) continue;
          if (Math.hypot(c.x - B.x, c.y - B.y) < B.r + c.r * .98) this.pickUp(B, c);
        }
        const people = (B.riders || []).filter(s => s.stack.length > 1).length;
        if (people >= ANTICS.full || (people >= 3 && !this.balls.some(c => c.on))) { B.ice = .01; B.iceFor = ANTICS.iceFor; this.emit('freeze', { x: B.x, y: B.y, r: B.r, people }); }
      }
    },
    // Riders leave the yard and live on the ball, in its frame, upright as found.
    pickUp(B, c) {
      const stack = this.stackOf(c), dx = c.x - B.x, dy = c.y - B.y, d = Math.hypot(dx, dy) || 1, pull = d - (B.r + c.r * .3);
      if (stack.length === 1 && c.face < .5) { // plain snow just joins in
        const r = Math.min(this.tune.maxBall, Math.sqrt((areaOf(B.r) + areaOf(c.r)) / Math.PI)), spare = areaOf(B.r) + areaOf(c.r) - areaOf(r);
        this.remove(c); B.r = r; if (spare > 0) this.deposit(B.x, spare, B.r); return;
      }
      for (const q of stack) {
        this.balls.splice(this.balls.indexOf(q), 1);
        q.x -= B.x + dx / d * pull; q.y -= B.y + dy / d * pull; q.vx = q.vy = 0; q.homeless = q.perched = false;
      }
      (B.riders = B.riders || []).push({ stack, from: B.angle }); this.feel(at(stack, -1), 'dizzy', 1e9);
      this.emit('gather', { x: B.x, y: B.y, r: B.r, count: B.riders.length });
    },
    freeRiders(B) {
      for (const s of B.riders || []) {
        const a = B.angle - s.from, cos = Math.cos(a), sin = Math.sin(a);
        for (const q of s.stack) {
          const x = q.x, y = q.y; q.x = clamp(B.x + x * cos - y * sin, q.r, this.W - q.r); q.y = Math.min(B.y + x * sin + y * cos, H - q.r - 12);
          q.vx = B.vx * .3; q.vy = -60; q.grace = 1.6; q.asleep = false; this.balls.push(q);
        }
        this.feel(at(s.stack, -1), 'dizzy', 4);
      }
      B.riders = null;
    },
    poof(B) {
      const riders = B.riders || []; let area = areaOf(B.r), people = 0; B.riders = null;
      for (const s of riders) {
        if (s.stack.length > 1) people++;
        const a = B.angle - s.from;
        for (const q of s.stack) {
          area += areaOf(q.r); const x = B.x + q.x * Math.cos(a) - q.y * Math.sin(a), y = B.y + q.x * Math.sin(a) + q.y * Math.cos(a);
          while (q.hats.length) this.dropHat(q.hats.pop(), clamp(x, 10, this.W - 10), y, (x - B.x) * 3, -330, clamp(q.r, 17, 40));
        }
      }
      const { x, y, r } = B; this.remove(B);
      // Most of it sifts down over the whole yard; the rest is the poof.
      for (let i = 0; i < 6; i++) this.thaw.push({ x: this.W * (i + .5) / 6, area: area * .8 / 6, left: 3 });
      for (let i = 0; i < 3; i++) this.puff(x + (i - 1) * r * .6, y - r * .3, area * .2 / 3, 0, 0, 380);
      this.emit('poof', { x, y, r, people });
      for (let i = 0; i < Math.min(3, people); i++) this.comeback.push({ wait: 4 + i * 1.3 });
    },

    // ---------- shaken too hard ----------
    startFloat() {
      this.shakes = []; this.floating = ANTICS.float; this.gravity = 0; this.groups = [];
      for (const b of this.balls.filter(q => !q.on)) {
        const s = this.stackOf(b); if (s.some(q => q.held)) continue;
        if (s.length > 1) this.groups.push({ x: b.x, n: s.length });
        for (const q of s) { this.unweld(q); if (this.random() < .4) this.loseHats(q, 0, -90); }
      }
      for (const b of this.balls) if (!b.held) {
        Object.assign(b, { homeless: false, perched: false, float: { x: clamp(b.x + (this.random() - .5) * 260, 50, this.W - 50), y: 130 + this.random() * 300 }, turn: (this.random() - .5) * 2.4 });
        this.feel(b, 'worried', ANTICS.float); this.wake(b);
      }
      this.emit('float', {});
    },
    stepFloat(dt) {
      const before = this.floating; this.floating -= dt;
      const loose = this.balls.filter(b => b.float && !b.held && !b.on);
      if (before > 2.2 && this.floating <= 2.2) this.deal(loose);
      for (const b of loose) {
        const t = b.float, k = t.slot ? 14 : 2.2, damp = t.slot ? 7 : 2.4; b.asleep = false; b.rest = 0; b.grace = 2;
        b.vx += ((t.x + Math.sin(this.time * 1.3 + b.seed) * (t.slot ? 0 : 24) - b.x) * k - b.vx * damp) * dt;
        b.vy += ((t.y - b.y) * k - b.vy * damp) * dt;
        b.angle = t.slot ? b.angle * Math.exp(-dt * 3) : b.angle + b.turn * dt;
      }
      for (const f of this.flakes) f.vy -= 330 * dt;
      if (this.floating > 0) return;
      // Gravity remembers. Whoever is nearest is now part of you.
      this.gravity = .25;
      for (const g of this.groups) for (let i = 1; i < g.pieces.length; i++) {
        const top = g.pieces[i], low = g.pieces[i - 1];
        if ([top, low].every(q => this.balls.includes(q) && !q.held) && !top.on && !low.above) { this.weld(top, low); top.grace = 1.5; }
      }
      for (const b of this.balls) { b.float = null; if (!b.on && !b.above && b.face > .5) { b.homeless = true; b.hopIn = 1.5; } }
      this.groups = null; this.emit('unfloat', {});
    },
    // Shuffle the pieces and send each one to a place in some person or other.
    deal(loose) {
      const pool = loose.filter(b => b.r > 14 && !b.riders && b.r <= 70);
      for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(this.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
      for (const g of this.groups) {
        g.pieces = pool.splice(0, g.n); let y = this.surface(g.x);
        g.pieces.forEach((b, i) => { y -= i ? this.reach(g.pieces[i - 1].r, b.r) + 7 : b.r * .8; b.float = { x: g.x, y, slot: true }; });
      }
    },

    // ---------- something under the snow ----------
    stepLump(dt) {
      if (this.hole) { this.hole.open = Math.min(1, this.hole.open + dt * 2.5); if ((this.hole.left -= dt) <= 0) { this.hole = null; this.nextLump = ANTICS.lumpGap; } return; }
      const l = this.lump;
      if (!l) {
        if (this.floating > 0 || (this.nextLump -= dt) > 0) return;
        const dir = this.random() < .5 ? 1 : -1; this.lump = { x: dir > 0 ? -50 : this.W + 50, dir, age: 0 }; this.emit('lump', { x: this.lump.x }); return;
      }
      l.age += dt; l.x += l.dir * dt * Math.max(0, 85 + 75 * Math.sin(l.age * 1.7)); // stops now and then, as if listening
      if (l.x < -60 || l.x > this.W + 60) { this.lump = null; this.nextLump = ANTICS.lumpGap * (1 + this.random()); }
    },
    // Press on it and it digs in. Press on the hole it leaves and see.
    poke(x, y) {
      if (!this.antics || y < this.surface(x) - 24) return false;
      if (this.hole) { if (Math.abs(x - this.hole.x) > 36 || y > this.surface(x) + 66) return false; this.emit('tunnel', { x: this.hole.x }); return true; }
      if (!this.lump || Math.abs(x - this.lump.x) > 44) return false;
      this.hole = { x: clamp(this.lump.x, 45, this.W - 45), left: 25, open: 0 }; this.lump = null; this.emit('hole', { x: this.hole.x }); return true;
    }
  };
  Object.assign(S, methods);

  // The plain world does its thing; these only add an opinion.
  const wrap = (name, fn) => { const plain = S[name]; S[name] = function (...a) { return this.antics ? fn.call(this, (...b) => plain.apply(this, b), ...a) : plain.apply(this, a); }; };
  wrap('hit', function (go, ball, target, speed) {
    const top = this.topOf(target), head = top === target, x = target.x;
    if (head) this.loseHats(target, ball.vx * .35, -260); else if (this.random() < .5) this.loseHats(top, ball.vx * .12, -210, 1);
    go(ball, target, speed);
    if (head) this.feel(target, 'dizzy', 3.5); else this.feel(top, 'glare', 5);
    for (const b of this.heads()) if (b !== target && b !== top && Math.abs(b.x - x) < 260) this.feel(b, this.random() < .5 ? 'gasp' : 'smug', 2.6);
  });
  wrap('detach', function (go, b) {
    const under = b.on, over = b.above; go(b);
    for (const [q, from] of [[b, under], [over, b]]) if (q && (q !== b || under) && !q.on && !q.above && q.face > .5) Object.assign(q, { homeless: true, from: from && from.id, goal: null, hops: 0, hopIn: 1.6 });
  });
  wrap('weld', function (go, top, bottom) {
    this.loseHats(bottom, 0, -280); go(top, bottom); top.lobbed = false;
    if (top.homeless) { top.homeless = false; if (bottom.id !== top.from) this.feel(top, 'smug', 5); this.emit('settle', { x: top.x, y: top.y, wrong: bottom.id !== top.from }); }
  });
  wrap('remove', function (go, b) { if (b.riders) this.freeRiders(b); this.loseHats(b, b.vx * .3, -160); go(b); });
  wrap('release', function (go, b, vx, vy) { go(b, vx, vy); if (!b.on) b.lobbed = true; });
  wrap('contacts', function (go) { if (this.floating <= 0) go(); });
  wrap('totalSnow', function (go) { let s = go(); for (const b of this.balls) for (const q of b.riders || []) for (const c of q.stack) s += areaOf(c.r); return s; });
  wrap('shake', function (go, strength = 1) {
    go(strength); if (strength < .75 || this.floating > 0) return;
    this.shakes = this.shakes.filter(t => this.time - t < ANTICS.within); this.shakes.push(this.time);
    if (this.shakes.length >= ANTICS.shakes) this.startFloat();
  });

  if (node) module.exports = P;
})(typeof window !== 'undefined' ? window : globalThis);
