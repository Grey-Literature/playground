/* Packing Snow: the snow itself. No DOM, no canvas, no sound.
   WHY it is separate: this file is the part a game or a card reuses. Anything
   that wants snow creates a SnowWorld, calls step(), and listens to events.
   Units: the world is always 720 tall; width follows the screen's shape.
   y grows downward. Snow is counted as area, so a ball rolled out of the drift
   leaves a real gap, and a burst ball puts its snow back. */
(function (root) {
  'use strict';

  const H = 720, COL = 4, G = 1100, FLOOR = 12;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const areaOf = r => Math.PI * r * r;

  // Every feel-related number lives here so a spin-off can retune without
  // touching the simulation. Pass overrides to new SnowWorld({ tune: {...} }).
  const TUNE = {
    drift: 74,          // starting snow depth
    cap: 205,           // depth where the drift stops growing
    flakeArea: 20,      // snow each landed flake adds, before the cap tapers it
    maxFlakes: 260,
    scoop: 13,          // radius of a fresh handful
    maxBall: 62,        // biggest ball you can roll
    repose: 1.05,       // steepest slope the drift holds before it slides
    knock: 430,         // snowball speed that knocks a ball out of a stack
    burst: 1250,        // snowball speed that blows the ball apart instead
    smallSplat: 300,    // landing speed that breaks a handful
    bigSplat: 760,      // landing speed that breaks a big ball
    weldK: 900, weldC: 34, weldSlack: 0.5, // how stacks hold together
    pack: .35,          // how fast snow deeper than the cap packs down
    breeze: 150,        // how hard the weather blows; 0 for a yard that holds still
    grain: 11,          // snow each skimming grain carries
    grip: 1,            // friction on the drift; near 0 is a rink
    bounce: 0,          // how much of a landing comes back up
    elastic: 1.1,       // how lively balls are when they bump
    stick: 620,         // fastest a falling ball can land and still pack on
    roll: 1,            // how quickly a rolled ball grows
    fall: .55,          // how fast loose powder drops; low hangs in the air
    maxBalls: 40, maxPowder: 520, maxGrains: 170
  };

  class SnowWorld {
    constructor(opts = {}) {
      this.tune = Object.assign({}, TUNE, opts.tune);
      this.seed = opts.seed || 1224;
      this.snowfall = opts.snowfall ?? 0.5; // 0 none, 1 heavy
      this.tilt = 0;                        // -1..1, sideways gravity
      this.time = 0;
      this.nextId = 1;
      this.balls = []; this.flakes = []; this.powder = [];
      this.grains = [];                     // snow skimming along the drift
      this.thaw = [];                       // melted people, still seeping back into the drift
      this.breeze = 0;                      // px/s, the weather's own wind
      this.events = [];                     // refilled every step
      this.wind = { x: 0, y: 0, vx: 0, vy: 0 }; // the pointer, as weather
      this.sag = 0;                         // 0 upright, 1 slumped; snows.js moves it
      this.gravity = 1;                     // antics.js turns this down now and then
      this.W = 0; this.h = new Float32Array(0);
      this.resize(opts.width || 1280);
      if (this.startAntics && opts.antics !== false) this.startAntics();
      const people = opts.people === undefined ? this.defaultPeople() : opts.people;
      for (const p of people) this.addPerson(p.x * this.W, p.size, p.tiers);
    }

    random() { this.seed = (1664525 * this.seed + 1013904223) >>> 0; return this.seed / 4294967296; }
    emit(type, data) { this.events.push(Object.assign({ type }, data)); }
    defaultPeople() {
      return this.W < 620
        ? [{ x: .33, size: 40, tiers: 3 }, { x: .72, size: 29, tiers: 2 }]
        : [{ x: .30, size: 33, tiers: 2 }, { x: .42, size: 50, tiers: 3 }, { x: .64, size: 42, tiers: 3 }];
    }

    // ---------- the drift: a row of column heights ----------
    resize(width) {
      const W = clamp(Math.round(width), 320, 2200), n = Math.ceil(W / COL) + 1, old = this.h, oldW = this.W;
      const next = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const x = i * COL;
        next[i] = old.length
          ? old[Math.min(old.length - 1, Math.round(i / (n - 1) * (old.length - 1)))]
          : this.tune.drift + 15 * Math.sin(x * .0063 + .8) + 7 * Math.sin(x * .017 + 2);
      }
      // Move people with the ground they stand on, whole stacks at a time.
      if (oldW) for (const b of this.balls) if (!b.on) {
        const dx = b.x * (W / oldW) - b.x;
        for (let c = b; c; c = c.above) c.x += dx;
      }
      this.h = next; this.W = W;
    }
    depth(x) {
      const f = clamp(x / COL, 0, this.h.length - 1.001), i = f | 0;
      return this.h[i] + (this.h[i + 1] - this.h[i]) * (f - i);
    }
    surface(x) { return H - this.depth(x); }
    // Spread snow over a small bump instead of one column, so it lands as snow.
    deposit(x, area, spread = 10) {
      // On top of a heap that is already too tall, snow avalanches down it and
      // ends up all over the yard instead of making the heap taller.
      if (this.depth(x) > this.tune.cap + 40) spread = this.W;
      const c = Math.round(clamp(x, 0, this.W) / COL), n = Math.max(1, Math.round(spread / COL));
      let total = 0;
      for (let i = -n; i <= n; i++) if (this.h[c + i] !== undefined) total += n + 1 - Math.abs(i);
      for (let i = -n; i <= n; i++) if (this.h[c + i] !== undefined) this.h[c + i] += area * (n + 1 - Math.abs(i)) / total / COL;
    }
    // Remove whatever part of the drift a circle overlaps; returns area taken.
    // With spare set, the snow someone is standing on is left alone.
    carve(x, y, r, spare = false) {
      let taken = 0;
      const feet = spare ? this.balls.filter(b => !b.on && b.above && !b.held && Math.abs(b.x - x) < b.r + r) : [];
      const a = Math.max(0, Math.ceil((x - r) / COL)), z = Math.min(this.h.length - 1, Math.floor((x + r) / COL));
      for (let i = a; i <= z; i++) {
        if (feet.some(b => Math.abs(i * COL - b.x) < b.r * .75)) continue;
        const dx = i * COL - x, bottom = H - (y + Math.sqrt(Math.max(0, r * r - dx * dx)));
        const cut = this.h[i] - Math.max(FLOOR, bottom);
        if (cut > 0) { this.h[i] -= cut; taken += cut * COL; }
      }
      return taken;
    }
    // Too steep? Slide. Tilting the device shifts what counts as steep.
    settle(dt) {
      const h = this.h, lean = this.tilt * 1.5, limit = this.tune.repose, rate = Math.min(.24, dt * 22);
      let moved = 0;
      for (let pass = 0; pass < 2; pass++) for (let k = 0; k < h.length - 1; k++) {
        const i = pass ? h.length - 2 - k : k;
        const slope = (h[i] - h[i + 1]) / COL + lean;
        const over = Math.abs(slope) - limit;
        if (over <= 0) continue;
        let m = over * COL * rate * Math.sign(slope);
        m = m > 0 ? Math.min(m, h[i] - FLOOR) : -Math.min(-m, h[i + 1] - FLOOR);
        if ((m > 0) !== (slope > 0)) continue;
        h[i] -= m; h[i + 1] += m; moved += Math.abs(m);
      }
      this.sliding = moved;
      // Deep snow packs under its own weight, faster the deeper it is. Flakes
      // stop at the cap by themselves; this is for everything else that adds
      // snow, so heaps linger a while and then come back down.
      const { cap, pack } = this.tune;
      for (let i = 0; i < h.length; i++) { const deep = h[i] - cap; if (deep > 0) h[i] -= deep * Math.min(.5, dt * pack * (1 + deep / 60)); }
      // Fresh snow softens fine bumps over a minute or so. Slow enough that a
      // track you just carved stays carved.
      const soft = dt * .5 * this.snowfall;
      for (let i = 1; i < h.length - 1; i++) { const m = (h[i - 1] - h[i]) * soft; h[i - 1] -= m; h[i] += m; }
    }

    // ---------- balls and the people made of them ----------
    // How many balls fit: narrow yards hold fewer, or phones become a pile.
    room() { return Math.min(this.tune.maxBalls, Math.max(9, Math.round(this.W / 28))); }
    // Clear space for n more balls. Loose ones go first, then the oldest person,
    // always whole. Nothing in a hand is ever taken.
    makeRoom(n, people = true) {
      while (this.balls.length + n > this.room()) {
        const spare = this.balls.find(b => !b.on && !b.above && !b.held);
        if (spare) { this.crumble(spare); continue; }
        const oldest = people && this.balls.find(b => !b.on && !this.stackOf(b).some(c => c.held));
        if (!oldest) return;
        this.emit('retire', { x: oldest.x, y: oldest.y, ball: oldest });
        this.melt(oldest);
      }
    }
    // A single handful only clears loose balls, so packing snow does not cost
    // you a person until the yard is properly over-full.
    addBall(x, y, r, extra) {
      this.makeRoom(1, this.balls.length >= this.room() + 3);
      return this.putBall(x, y, r, extra);
    }
    putBall(x, y, r, extra) {
      const b = Object.assign({
        id: this.nextId++, x, y, vx: 0, vy: 0, r, angle: 0, spin: 0,
        on: null, above: null, held: false, ghost: 0, grace: 0, rest: 0, asleep: false,
        face: 0, noFace: 0, cap: 0, look: 0, flinch: 0, pop: 1, seed: this.random() * 1000,
        scarf: Math.floor(this.random() * 5), hat: Math.floor(this.random() * 5), blink: 1 + this.random() * 4, hats: []
      }, extra);
      this.balls.push(b);
      return b;
    }
    addPerson(x, size = 44, tiers = 3) {
      x = clamp(x, size + 6, this.W - size - 6);
      this.makeRoom(tiers); // all at once: making room per ball would eat our own base
      const scale = [1, .74, .55];
      let y = this.surface(x) - size * .82, below = null;
      for (let i = 0; i < tiers; i++) {
        const r = size * (tiers === 2 && i === 1 ? .7 : scale[i]);
        if (below) y = below.y - this.reach(below.r, r);
        const b = this.putBall(x, y, r, { pop: -i * .35, face: i === tiers - 1 ? 1 : 0 });
        if (below) this.weld(b, below);
        below = b;
      }
      this.gather(this.stackOf(below).reduce((sum, b) => sum + areaOf(b.r), 0));
      this.emit('person', { x, ball: below });
      return below;
    }
    // Once the yard is deep, new people are built from the snow in it rather
    // than from nowhere: skim the area evenly off everything above the start depth.
    gather(area) {
      const floor = this.tune.drift + 25; let spare = 0;
      for (const v of this.h) spare += Math.max(0, v - floor) * COL;
      const k = spare > 0 ? Math.min(1, area / spare) : 0;
      for (let i = 0; i < this.h.length; i++) if (this.h[i] > floor) this.h[i] -= (this.h[i] - floor) * k;
    }
    reach(a, b) { return (a + b) * .84 * (1 - .2 * this.sag); } // packed balls sink into each other a bit
    weld(top, bottom) {
      top.on = bottom; bottom.above = top; top.tumble = false; top.asleep = false; top.grace = .3;
      this.emit('stack', { x: top.x, y: top.y, ball: top, height: this.stackOf(top).length });
    }
    // Everyone above has to wake too. Wake only the lowest and a dozing head
    // stays hanging in the air while its body drops away.
    unweld(top) { if (top.on) { top.on.above = null; top.on = null; this.wake(top); } }
    rootOf(b) { while (b.on) b = b.on; return b; }
    topOf(b) { while (b.above) b = b.above; return b; }
    stackOf(b) { const s = []; for (let c = this.rootOf(b); c; c = c.above) s.push(c); return s; }
    detach(b) { if (b.above) { b.above.grace = 1.4; this.unweld(b.above); } this.unweld(b); }
    remove(b) { this.detach(b); const i = this.balls.indexOf(b); if (i >= 0) this.balls.splice(i, 1); }

    // Turn an area of snow into flying powder that lands and rejoins the drift.
    puff(x, y, area, vx = 0, vy = 0, force = 160) {
      const n = clamp(Math.ceil(area / 26), 3, 70);
      // Powder born under the snow would land at once, all in one spot. Lift it
      // out first so a buried ball bursts upward instead of growing a spike.
      y = Math.min(y, this.surface(x) - 10);
      for (let i = 0; i < n; i++) {
        if (this.powder.length >= this.tune.maxPowder) { this.deposit(x, area * (n - i) / n, 120); return; }
        const a = this.random() * Math.PI * 2, s = force * (.2 + this.random());
        this.powder.push({
          x: x + Math.cos(a) * 6, y: y + Math.sin(a) * 6,
          vx: vx * (.2 + this.random() * .5) + Math.cos(a) * s,
          vy: vy * .3 + Math.sin(a) * s - force * .4,
          area: area / n, r: 1.2 + this.random() * 2.8, age: 0
        });
      }
    }
    // A handful bursts into powder. Anything bigger mostly just slumps where it
    // is, wide and low, with a little powder on top: heavy snow does not explode.
    crumble(b, vx = b.vx, vy = b.vy, gentle = false) {
      const x = b.x, y = b.y, r = b.r, area = areaOf(r), fly = gentle ? .05 : r < 20 ? 1 : .4;
      this.remove(b);
      if (gentle) this.thaw.push({ x, area: area * (1 - fly), left: 1.8 }); else this.deposit(x, area * (1 - fly), r * 2.6);
      this.puff(x, y, area * fly, vx, vy, gentle ? 45 : 80 + r * 1.2);
      this.emit('crumble', { x, y, r, face: b.face > .5 });
    }

    // A whole person goes back to snow, quietly.
    melt(b) { for (const c of this.stackOf(b).reverse()) this.crumble(c, 0, 0, true); }

    // ---------- hands ----------
    ballAt(x, y, pad = 0) {
      let best = null, d = Infinity;
      for (const b of this.balls) {
        const q = Math.hypot(b.x - x, b.y - y) - b.r;
        if (q < pad && q < d) { best = b; d = q; }
      }
      return best;
    }
    // Press on a ball to take it; press on snow to pack a new one; else null.
    grab(x, y, pad = 6) {
      let b = this.ballAt(x, y, pad);
      if (!b) {
        if (y < this.surface(x) - 8) return null;
        const r = this.tune.scoop;
        this.carve(x, Math.max(y, this.surface(x)), r);
        b = this.addBall(x, Math.min(y, H - FLOOR - r), r);
        this.emit('pack', { x, y, r });
      } else if (b.on) {
        // Pull a middle or a head: it leaves, and whatever was above drops down.
        this.detach(b);
        this.emit('pluck', { x, y, r: b.r });
      }
      b.held = true; b.tumble = false; b.asleep = false; b.tx = x; b.ty = y; b.ox = b.x - x; b.oy = b.y - y; b.vx = b.vy = 0;
      this.wake(b);
      return b;
    }
    drag(b, x, y) { b.tx = x; b.ty = y; }
    // Where would this ball stack if released now? The renderer hints at it.
    perch(b) {
      if (b.above) return null;
      for (const o of this.balls) {
        if (o === b || o.above || o.held || (o.r < 18 && !o.on)) continue;
        const d = this.reach(o.r, b.r), dx = b.x - o.x, dy = b.y - (o.y - d);
        if (b.r < o.r * 1.25 && Math.abs(dx) < o.r * .75 && Math.abs(dy) < o.r * .8 + 8) return o;
      }
      return null;
    }
    release(b, vx = 0, vy = 0) {
      if (!b.held) return;
      b.held = false;
      const speed = Math.hypot(vx, vy), spot = speed < 260 ? this.perch(b) : null;
      if (spot) { b.vx = b.vy = 0; this.weld(b, spot); return; }
      const k = Math.min(1, 2300 / Math.max(1, speed));
      b.vx = vx * k; b.vy = vy * k; b.ghost = .07;
      if (speed > 260) this.emit('throw', { x: b.x, y: b.y, r: b.r, speed, ball: b });
      else b.grace = .8;
    }
    wake(b) { for (const c of this.stackOf(b)) { c.asleep = false; c.rest = 0; } }

    // Pointer movement stirs the air: flakes always, powder and people if wild.
    gust(x, y, vx, vy) {
      const w = this.wind;
      w.x = x; w.y = y;
      w.vx = clamp(vx, -2600, 2600); w.vy = clamp(vy, -2600, 2600);
    }
    // The snow-globe move: throw the top of the drift into the air.
    shake(strength = 1) {
      for (let k = 0; k < 90 * strength; k++) {
        const x = this.random() * this.W, i = Math.round(x / COL), take = Math.min(5, this.h[i] - FLOOR - 8);
        if (take <= 0 || this.powder.length >= this.tune.maxPowder) continue;
        this.h[i] -= take;
        this.powder.push({ x, y: this.surface(x) - 3, vx: (this.random() - .5) * 420, vy: -250 - this.random() * 620 * strength, area: take * COL, r: 1.2 + this.random() * 2.6, age: 0 });
      }
      for (const f of this.flakes) { f.vx += (this.random() - .5) * 500; f.vy -= this.random() * 420; }
      for (const b of this.balls) {
        this.wake(b); this.shedCap(b);
        if (!b.on) b.vx += (this.random() - .5) * 90;
        b.flinch = 1;
      }
      this.emit('shake', { strength });
    }
    shedCap(b) { if (b.cap > .08) { this.puff(b.x, b.y - b.r, b.cap * b.r * 7, 0, 0, 45); b.cap = 0; } }

    // ---------- one tick ----------
    step(dt) {
      this.time += dt; this.events.length = 0;
      const w = this.wind;
      w.vx *= Math.exp(-dt * 7); w.vy *= Math.exp(-dt * 7);
      this.stepFlakes(dt); this.stepPowder(dt); this.stepThaw(dt); this.stepWind(dt); this.stepBalls(dt); this.settle(dt);
      if (this.antics) this.stepAntics(dt);
    }
    airAt(x, y) {
      const d2 = (x - this.wind.x) ** 2 + (y - this.wind.y) ** 2, k = Math.exp(-d2 / 14000);
      return { x: this.wind.vx * k, y: this.wind.vy * k };
    }

    stepThaw(dt) {
      for (const t of this.thaw) { const a = t.area * Math.min(1, dt / t.left); t.area -= a; t.left -= dt; this.deposit(t.x, a, 330); }
      this.thaw = this.thaw.filter(t => t.left > 0);
    }

    // Wind moves the drift. Grains lift off slopes that face the wind, skim
    // along, and drop where it is sheltered: behind crests and behind people.
    // That alone makes hollows and ridges creep and tails grow behind everyone.
    // Snow is only carried, never made or lost. No snowfall means no weather.
    stepWind(dt) {
      const t = this.time, T = this.tune, W = this.W;
      this.breeze = T.breeze * Math.min(1, this.snowfall * 1.6) * (.3 + .75 * Math.sin(t * .09 + .4) + .3 * Math.sin(t * .37) + .15 * Math.sin(t * 1.9));
      const near = this.balls.filter(b => !b.on && !b.held && Math.abs(this.surface(b.x) - b.y) < b.r * 1.6);
      const rise = (x, dir) => (this.depth(x + dir * 14) - this.depth(x - dir * 14)) / 28;
      const lift = (x, v) => {
        const i = Math.round(x / COL);
        // Skim a shallow scoop, not one column, or the snowline turns ragged.
        if (this.grains.length >= T.maxGrains || !(Math.min(this.h[i], this.h[i - 3] ?? 99, this.h[i + 3] ?? 99) > FLOOR + 12)) return;
        this.deposit(x, -T.grain, 12);
        this.grains.push({ x, y: this.surface(x) - 2, v, area: T.grain, hop: 3 + this.random() ** 2 * 20, age: 0, z: this.random() });
      };
      let mean = 0; for (const v of this.h) mean += v / this.h.length;
      const dir = Math.sign(this.breeze) || 1, blow = Math.abs(this.breeze);
      for (let k = 0, n = dt * .5 * W; k < n; k++) {
        const x = this.random() * W, chance = (.05 + .8 * Math.max(0, rise(x, dir)) + Math.max(0, this.depth(x) - mean - 12) / 90) * blow / 150; // tall crests wear down
        if (this.random() > chance) continue;
        if (near.some(b => Math.abs(x - b.x) < b.r * .9)) continue; // nobody loses their footing
        lift(x, this.breeze * (1 + this.random() * .8));
      }
      // A quick hand low over the snow brushes some along with it.
      const w = this.wind, hand = Math.abs(w.vx);
      if (hand > 350 && Math.abs(this.surface(w.x) - w.y) < 90) for (let k = 0; k < 3; k++) {
        const x = w.x + (this.random() - .5) * 110;
        if (x > 0 && x < W && this.random() < hand / 1600) lift(x, w.vx * (.2 + this.random() * .3));
      }
      for (let i = this.grains.length - 1; i >= 0; i--) {
        const g = this.grains[i], d = Math.sign(g.v) || 1;
        g.age += dt; g.v += (this.breeze * 1.3 - g.v) * Math.min(1, dt * 1.2); g.x += g.v * dt;
        if (g.x < 0 || g.x > W) { this.blownOut(g.area, d); this.grains.splice(i, 1); continue; }
        // Follow the ground with a lag, so grains sail off the top of a crest.
        const want = this.surface(g.x) - 1 - g.hop * Math.abs(Math.sin(g.age * 5 + g.z * 6));
        g.y = Math.min(this.surface(g.x) - 1, g.y + (want - g.y) * Math.min(1, dt * (want < g.y ? 14 : 5)));
        let rate = .35 + 7 * Math.max(0, -rise(g.x, d));
        for (const b of near) { const q = (g.x - b.x) * d; if (q > b.r * .6 && q < b.r * 4) rate += 1.6 * (1 - q / b.r / 4.5); }
        // Shelter only works in low places. Nothing drops on a heap that already
        // stands proud, so tails stay long and low instead of burying a face.
        rate *= clamp(1.25 - (this.depth(g.x) - mean) / 28, .08, 1.5);
        if (Math.abs(g.v) < 18) rate += 3;
        if (this.random() < rate * dt || g.age > 8) { this.deposit(g.x, g.area, 28); this.grains.splice(i, 1); }
      }
    }
    // Hand loose flakes to the weather: they fall, land and pile up like any other.
    addFlakes(list) { for (const f of list) this.flakes.push(Object.assign({ vx: 0, vy: 0, z: .8, p: this.random() * 9 }, f)); }

    // Where new snow comes from: the sky, or on a windy night the windward side,
    // in the share that each would really deliver.
    arrive(f) {
      const u = this.breeze * .55 + this.tilt * 170, side = Math.abs(u) * H, over = 65 * this.W;
      f.vx = u; f.vy = 40;
      if (this.random() * (side + over) < side) { f.x = u > 0 ? -8 : this.W + 8; f.y = this.random() * H * .85; }
      else { f.x = this.random() * this.W; f.y = -8 - this.random() * 40; }
    }
    // Snow skimmed out of the yard. As much drifts in from upwind, but spread so
    // thin nobody sees it land; the total stays the same.
    blownOut(area, dir) {
      const h = this.h, n = h.length;
      for (let i = 0; i < n; i++) h[i] += area / COL / n * 2 * ((dir > 0 ? n - i : i + 1) / (n + 1));
    }
    stepFlakes(dt) {
      const want = Math.round(this.snowfall * this.tune.maxFlakes * Math.min(1, this.W / 1000));
      // Top up gradually so turning the snowfall up reads as weather arriving.
      if (this.flakes.length < want && this.random() < dt * 60) {
        const f = { z: .45 + this.random() * .75, p: this.random() * 9 }; this.arrive(f);
        if (this.time < 1.5) { f.x = this.random() * this.W; f.y = this.random() * H * .8; }
        this.flakes.push(f);
      }
      for (let i = this.flakes.length - 1; i >= 0; i--) {
        const f = this.flakes[i], air = this.airAt(f.x, f.y);
        const drift = Math.sin(this.time * .7 + f.p) * 14 + this.breeze * .55 + this.tilt * 170;
        f.vx += ((drift + air.x * .55) - f.vx) * Math.min(1, dt * 3.2);
        f.vy += ((38 + f.z * 44 + air.y * .55) - f.vy) * Math.min(1, dt * 3.2);
        f.x += f.vx * dt; f.y += f.vy * dt;
        // Blown out of the yard is gone. The top-up above brings different ones,
        // a few at a time, so a gust never reappears on the far side.
        if (f.x < -12 || f.x > this.W + 12) { this.flakes.splice(i, 1); continue; }
        let landed = f.y > this.surface(f.x);
        if (landed) {
          // Unlike a painted drift, these flakes are what piles up. Growth
          // fades out near the cap so the toy never buries its own screen.
          const room = clamp(1 - this.depth(f.x) / this.tune.cap, 0, 1);
          this.deposit(f.x, (f.area ?? this.tune.flakeArea) * room, 12);
        } else for (const b of this.balls) {
          // Most flakes pass behind people, or nobody would ever get buried.
          if (f.p < 2.5 && b.cap < 1 && Math.abs(f.x - b.x) < b.r * .7 && Math.abs(f.y - b.y) < b.r && (f.x - b.x) ** 2 + (f.y - b.y) ** 2 < b.r * b.r * .9 && !b.held) {
            if (!b.above) b.cap = Math.min(1, b.cap + .035);
            landed = true; break;
          }
        }
        if (landed || f.y < -300) {
          if (this.flakes.length > want) this.flakes.splice(i, 1);
          else { f.star = f.area = undefined; this.arrive(f); }
        }
      }
    }

    stepPowder(dt) {
      for (let i = this.powder.length - 1; i >= 0; i--) {
        const p = this.powder[i], air = this.airAt(p.x, p.y), drag = Math.min(1, dt * 2.3);
        p.age += dt;
        p.vx += (air.x * .5 + this.tilt * 120 - p.vx) * drag;
        p.vy += (air.y * .4 - p.vy) * drag + G * this.tune.fall * this.gravity * dt;
        p.x += p.vx * dt; p.y += p.vy * dt;
        // Bounce off the sides, or everything flung out lands on one edge column.
        if (p.x < 0 || p.x > this.W) { p.x = clamp(p.x < 0 ? -p.x : 2 * this.W - p.x, 0, this.W); p.vx *= -.6; }
        if (p.y >= this.surface(p.x) || p.age > 9) {
          this.deposit(clamp(p.x, 0, this.W), p.area, 10);
          this.powder.splice(i, 1);
        }
      }
    }

    stepBalls(dt) {
      const T = this.tune, list = this.balls.slice();
      for (const b of list) {
        if (!this.balls.includes(b)) continue;
        b.pop = Math.min(1, b.pop + dt * 2.6);
        b.ghost = Math.max(0, b.ghost - dt); b.grace = Math.max(0, b.grace - dt);
        b.flinch *= Math.exp(-dt * 2.2);
        this.stepFace(b, dt);
        if (b.held) { this.stepHeld(b, dt); continue; }

        const air = this.airAt(b.x, b.y), wind = Math.hypot(air.x, air.y);
        // Waving wildly right beside a stack shoves it. Gentle passes do not.
        if (wind > 1150) { this.wake(b); this.shedCap(b); b.vx += air.x * dt * 2.4 * (24 / b.r); b.flinch = 1; }
        if (Math.abs(this.tilt) > .22) this.wake(b);
        if (b.asleep) {
          // Asleep balls let new snow bury them. They wake if the snow leaves.
          if (!b.on && this.surface(b.x) > b.y + b.r + 2) this.wake(b); else continue;
        }
        b.vy += G * this.gravity * dt; b.vx += this.tilt * G * .5 * dt;

        if (b.on) {
          // Packed joint: a damped spring to the spot on top of the ball below.
          const o = b.on, tx = o.x, ty = o.y - this.reach(o.r, b.r), ex = tx - b.x, ey = ty - b.y;
          // The pull has a ceiling, so a crooked landing settles instead of snapping.
          const soft = Math.min(1, 14 / (Math.hypot(ex, ey) || 1));
          const ax = ex * soft * T.weldK - (b.vx - o.vx) * T.weldC, ay = ey * soft * T.weldK - (b.vy - o.vy) * T.weldC;
          b.vx += ax * dt; b.vy += ay * dt;
          if (!o.held && !o.asleep) { const m = Math.min(.5, (b.r / o.r) ** 2 * .3); o.vx -= ax * dt * m; }
          if (b.grace <= 0 && Math.hypot(ex, ey) > Math.min(o.r, b.r) * T.weldSlack + 5) {
            this.unweld(b); b.grace = .15;
            this.emit('topple', { x: b.x, y: b.y, r: b.r });
          }
        }
        b.x += b.vx * dt; b.y += b.vy * dt;
        if (b.on) b.angle += (clamp((b.x - b.on.x) / b.r, -.5, .5) - b.angle) * Math.min(1, dt * 9);
        else this.ground(b, dt);
        if (b.x < -b.r - 60 || b.x > this.W + b.r + 60) this.remove(b);
      }
      this.contacts();
      // Loose handfuls melt back in so the yard tidies itself.
      for (const b of this.balls.slice()) if (!b.on && !b.above && !b.held && b.asleep && b.r < 18 && b.face < .5 && b.rest > 7) {
        this.deposit(b.x, areaOf(b.r), b.r * 2.4); this.remove(b);
      }
    }

    stepHeld(b, dt) {
      const px = b.x, py = b.y, k = 1 - Math.exp(-dt * 26);
      b.ox *= Math.exp(-dt * 9); b.oy *= Math.exp(-dt * 9); // ease to the hand
      b.x += (b.tx + b.ox - b.x) * k; b.y += (b.ty + b.oy - b.y) * k;
      b.x = clamp(b.x, b.r * .3, this.W - b.r * .3); b.y = Math.min(b.y, H - FLOOR - b.r);
      b.vx = (b.x - px) / dt; b.vy = (b.y - py) / dt;
      const speed = Math.hypot(b.vx, b.vy);
      if (b.above) {
        // Sliding a whole person: glide over the drift, do not plough it.
        const rest = this.surface(b.x) - b.r * .8;
        if (b.y > rest) b.y = rest;
        b.angle *= Math.exp(-dt * 6);
        return;
      }
      // It rolls under your hand. A big one digs its own trench, so near enough counts.
      if (this.surface(b.x) < b.y + b.r + b.r * .35) b.angle += b.vx / b.r * dt;
      if (this.surface(b.x) < b.y + b.r) {
        let taken = this.carve(b.x, b.y, b.r, true);
        if (taken > 0) {
          // Rolling grows the ball, but only so fast. The rest is shovelled
          // ahead, which is how the same gesture also carves and ploughs.
          const room = areaOf(this.tune.maxBall) - areaOf(b.r), want = Math.min(taken, room, 2 * Math.PI * b.r * (b.r < 62 ? 34 : 16) * this.tune.roll * dt);
          if (want > 0) { b.r = Math.sqrt((areaOf(b.r) + want) / Math.PI); taken -= want; }
          const dir = Math.sign(b.vx) || (this.random() < .5 ? -1 : 1);
          if (speed > 520 && taken > 8) { this.puff(b.x + dir * b.r * .7, b.y + b.r * .3, taken * .18, b.vx * .45, -60, Math.min(90, speed * .07)); taken *= .82; }
          // The heap in front only climbs to about the top of the ball. Past that
          // it spills over and fills in behind, or a long roll builds a cliff.
          const front = b.x + dir * (b.r + 9), back = b.x - dir * (b.r + 9), crest = Math.min(this.tune.cap, H - b.y + b.r);
          const ahead = taken * clamp((crest - this.depth(front)) / b.r, 0, 1);
          this.deposit(front, ahead, 18); this.deposit(back, taken - ahead, 18);
          if (speed > 40) this.emit('roll', { x: b.x, y: b.y, r: b.r, speed });
        }
      }
      // Whip a big ball around and it sheds snow. It shrinks; it never fails.
      if (b.r > 26 && speed > 1900) {
        const lost = Math.min(areaOf(b.r) - areaOf(24), areaOf(b.r) * 1.6 * dt);
        b.r = Math.sqrt((areaOf(b.r) - lost) / Math.PI);
        this.puff(b.x, b.y, lost, b.vx * .3, b.vy * .3, 80);
      }
    }

    ground(b, dt) {
      const embed = Math.min(b.r * .2, 9);
      let pen = -Infinity;
      for (const o of [-.55, 0, .55]) pen = Math.max(pen, b.y + b.r * Math.sqrt(1 - o * o) - this.surface(b.x + o * b.r));
      pen -= embed;
      if (pen < 0) { b.rest = 0; b.angle += b.spin * dt; return; }
      const grade = (this.surface(b.x + b.r * .6) - this.surface(b.x - b.r * .6)) / (b.r * 1.2);
      const len = Math.hypot(1, grade), nx = grade / len, ny = -1 / len, into = -(b.vx * nx + b.vy * ny);
      const breaking = b.r < 20 ? this.tune.smallSplat : this.tune.bigSplat;
      if (into > breaking && b.grace <= 0 && !b.above) { this.carve(b.x, b.y, b.r * .8); this.crumble(b, b.vx, -into * .3); return; }
      if (into > 0) {
        const back = into > 90 ? 1 + this.tune.bounce : 1;
        b.vx += nx * into * back; b.vy += ny * into * back;
        if (into > 90) { this.emit('land', { x: b.x, y: b.y, r: b.r, speed: into }); this.shedCap(b); }
      }
      // Correct depth gently: a ball dug out of deep snow should not leap.
      b.y -= Math.min(pen, 90 * dt + pen * .12);
      const stacked = !!b.above, grip = (stacked ? 9 : 1.5 + 16 / b.r) * this.tune.grip;
      b.vx *= Math.exp(-dt * grip);
      // People dig in: a nudge moves them a step, not off down the slope.
      if (Math.abs(grade) < .42 && Math.abs(b.vx) < (stacked ? 45 : 16) * Math.min(1, this.tune.grip) && Math.abs(this.tilt) < .22) b.vx = 0;
      b.spin = stacked ? 0 : b.vx / b.r;
      if (stacked || b.face > .5) b.angle *= Math.exp(-dt * (Math.abs(b.vx) < 20 ? 4 : 0));
      b.angle += b.spin * dt;
      // Free-rolling balls gather a little snow, as they should.
      if (!stacked && Math.abs(b.vx) > 60 && b.r < 44) b.r += Math.abs(b.vx) * dt * .006 * this.tune.roll;
      if (Math.hypot(b.vx, b.vy) < 24) { b.rest += dt; if (b.rest > .6 && this.stackOf(b).every(c => Math.abs(c.vx) < 6 && c.grace <= 0)) for (const c of this.stackOf(b)) { c.asleep = true; c.tumble = false; c.vx = c.vy = 0; } }
      else b.rest = 0;
    }

    contacts() {
      const list = this.balls.slice();
      for (const b of list) if (b.asleep && !b.on) b.rest += 1 / 120;
      for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
        let a = list[i], b = list[j];
        // Held balls pass through people, so you can carry one past a crowd.
        // The exception is a fast swing with a handful: hands follow through,
        // and a throw that ghosts through its target feels broken.
        const swing = a.held ? a : b.held ? b : null;
        if (swing) {
          const other = swing === a ? b : a, v = Math.hypot(swing.vx, swing.vy);
          if (swing.r <= 20 && v > 700 && !other.held && other.r > 18 && other.ghost <= 0 && Math.hypot(a.x - b.x, a.y - b.y) < (a.r + b.r) * .97
            && this.balls.includes(a) && this.balls.includes(b)) { swing.held = false; this.hit(swing, other, Math.min(v, this.tune.burst - 1)); }
          continue;
        }
        if (a.ghost > 0 || b.ghost > 0 || (a.asleep && b.asleep)) continue;
        if (a.on === b || b.on === a) continue;
        const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || .01;
        if (d > (a.r + b.r) * .97) continue;
        if (!this.balls.includes(a) || !this.balls.includes(b)) continue;
        if (this.rootOf(a) === this.rootOf(b)) continue; // neighbours in one stack
        const nx = dx / d, ny = dy / d, closing = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
        const sa = Math.hypot(a.vx, a.vy), sb = Math.hypot(b.vx, b.vy);
        const ball = sa > sb ? a : b, target = ball === a ? b : a; // the faster one did it

        if (closing > this.tune.knock && ball.grace <= 0 && ball.r < 34 && !ball.tumble) { this.hit(ball, target, closing); continue; }
        if (closing > 170 && ball.r < 18 && ball.grace <= 0) {   // a soft splat on somebody
          target.flinch = 1; target.cap = Math.min(1, target.cap + .3); this.wake(target); target.vx += ball.vx * .12;
          this.emit('pat', { x: ball.x, y: ball.y, vx: ball.vx, target }); this.crumble(ball, ball.vx * .2, 0); continue;
        }
        // Came down on top of something gently enough? It packs on.
        const up = a.y < b.y ? a : b, low = up === a ? b : a;
        if (!up.on && !low.above && low.r >= 14 && up.r > 14 && Math.abs(up.x - low.x) < low.r * .62 && closing < (up.homeless ? 620 : this.tune.stick)
          && low.y - up.y > this.reach(low.r, up.r) * .72       // really on top, not beside
          && (!up.above || up.grace > 0)) {
          this.wake(low); this.weld(up, low); continue;
        }
        // A standing person weighs all of themself, and is dug in besides.
        const heft = c => this.stackOf(c).reduce((sum, q) => sum + q.r * q.r, 0) * (c.on || c.above ? 4 : 1);
        const ma = heft(a), mb = heft(b), push = (a.r + b.r) * .97 - d;
        this.wake(a); this.wake(b);
        if (!a.on) { a.x -= nx * push * mb / (ma + mb) * .5; a.y -= ny * push * mb / (ma + mb) * .5; }
        if (!b.on) { b.x += nx * push * ma / (ma + mb) * .5; b.y += ny * push * ma / (ma + mb) * .5; }
        if (closing > 0) {
          const q = closing * this.tune.elastic / (ma + mb);
          a.vx -= nx * q * mb; a.vy -= ny * q * mb; b.vx += nx * q * ma; b.vy += ny * q * ma;
        }
      }
    }
    // One snowball takes out exactly one ball. Whatever stood above it drops
    // and packs back on, so a person gets shorter instead of dying.
    hit(ball, target, speed) {
      const bvx = ball.vx, bvy = ball.vy, tier = this.stackOf(target).indexOf(target), stack = this.stackOf(target).length;
      this.wake(target);
      for (const c of this.stackOf(target)) { c.flinch = 1; c.grace = 1.4; }
      this.detach(target);
      this.emit('hit', { x: target.x, y: target.y, speed, tier, stack, target, ball });
      this.crumble(ball, bvx * .3, bvy * .3);
      if (speed > this.tune.burst || target.r < 20) { this.crumble(target, bvx * .5, bvy * .3); return; }
      const push = clamp(.7 * (30 / target.r), .2, .55);
      target.vx += bvx * push; target.vy += Math.min(-120, bvy * push * .4 - 120);
      target.ghost = .4; target.grace = 0; target.spin = target.vx / target.r;
      target.tumble = true; // knocked loose: it bumps people, it does not take them out
    }

    // Faces belong to whoever is on top. Lose your head and you grow another.
    stepFace(b, dt) {
      const top = !b.above && b.on;
      if (top && b.face < 1) { b.noFace += dt; if (b.noFace > .9) b.face = Math.min(1, b.face + dt * 5); }
      else if (b.above) { b.face = Math.max(0, b.face - dt * 6); b.noFace = 0; }
      b.blink -= dt; if (b.blink < -.13) b.blink = 1.5 + this.random() * 5;
      if (b.face > 0) {
        // Watch incoming snowballs first, the pointer second.
        let lx = this.wind.x || b.x, danger = null;
        for (const o of this.balls) if (o !== b && !o.on && !o.above && o.r < 34 && (o.held || Math.hypot(o.vx, o.vy) > 300)) { danger = o; break; }
        if (danger) lx = danger.x;
        b.wary = danger && Math.hypot(danger.x - b.x, danger.y - b.y) < 330 ? 1 : 0;
        b.look += (clamp((lx - b.x) / 190, -1, 1) - b.look) * Math.min(1, dt * 6);
      }
    }

    // All snow currently in the yard, used by the checks.
    totalSnow() {
      let s = 0;
      for (const v of this.h) s += v * COL;
      for (const b of this.balls) s += areaOf(b.r);
      for (const p of this.powder) s += p.area;
      for (const g of this.grains) s += g.area;
      for (const t of this.thaw) s += t.area;
      return s;
    }
  }

  const api = { SnowWorld, TUNE, H, COL, clamp, areaOf };
  root.PackingSnow = Object.assign(root.PackingSnow || {}, api);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
