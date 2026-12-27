/* Packing Snow: kinds of snow. Optional, like antics.js: leave the file out and
   you get plain packing snow. world.setSnow('ice') changes the yard you already
   have, people and all, and everyone has to cope.
   To add one: give it a row in SNOWS, colours in render.js, and stop there. */
(function (root) {
  'use strict';
  const node = typeof module !== 'undefined' && module.exports;
  const P = node ? require('./antics.js') : root.PackingSnow;
  const { SnowWorld, clamp, areaOf } = P, S = SnowWorld.prototype;

  // tune: only what differs from packing snow (see TUNE in physics.js).
  // mood: how people take the news.
  const SNOWS = {
    packing: { tune: {}, mood: 'delight' },
    powder: { mood: 'worried', tune: { knock: 300, burst: 640, smallSplat: 170, bigSplat: 430, repose: .6, roll: .45, breeze: 270, fall: .15, flakeArea: 15 } },
    slush: { mood: 'sad', tune: { knock: 560, burst: 1900, smallSplat: 260, repose: .4, roll: 1.3, breeze: 30, fall: 1, grip: 1.7, flakeArea: 13 } },
    ice: { mood: 'cold', tune: { knock: 640, burst: 1700, smallSplat: 520, bigSplat: 1500, repose: 2.4, roll: .15, breeze: 60, fall: .9, grip: .06, bounce: .45, elastic: 1.9, stick: 130, weldSlack: 1.2 } },
    // The one that is not on the menu. It lives in the arcade; see main.js.
    static: { mood: 'dizzy', tune: { breeze: 90, bounce: .2 } }
  };
  // Numbers to fiddle with, also PackingSnow.KINDS in the console.
  const KINDS = {
    stare: 5,        // seconds of being looked at before a powder person gives up
    sagIn: 40,       // seconds for slush to pull everyone down
    sagOut: 4,       // seconds to stand up straight again
    nudge: .5,       // how much of a snowball's speed a person on ice takes on
    swapEvery: 5     // seconds between static swapping two heads
  };
  Object.assign(P, { SNOWS, KINDS });
  S.snow = 'packing';

  Object.assign(S, {
    setSnow(name) {
      if (!SNOWS[name] || name === this.snow) return false;
      // Put back only what the last snow changed, so console tweaks survive.
      Object.assign(this.tune, this.plain); this.plain = {};
      for (const k in SNOWS[name].tune) { this.plain[k] = this.tune[k]; this.tune[k] = SNOWS[name].tune[k]; }
      this.snow = name; this.nextSwap = 1.5;
      for (const b of this.balls) { this.wake(b); b.stared = 0; }
      if (this.antics) for (const b of this.heads()) this.feel(b, SNOWS[name].mood, 3 + this.random() * 2);
      this.emit('snow', { x: this.W / 2, name });
      return true;
    },

    stepSnow(dt) {
      // Sag is one number for the whole yard: reach() uses it to sink stacks,
      // the renderer uses it to squash them.
      const sag = this.snow === 'slush' ? Math.min(1, this.sag + dt / KINDS.sagIn) : Math.max(0, this.sag - dt / KINDS.sagOut);
      if (sag !== this.sag) { this.sag = sag; for (const b of this.balls) if (b.asleep) this.wake(b); }
      if (this.snow === 'powder') this.stepStare(dt);
      else if (this.snow === 'slush') this.stepDrip(dt);
      else if (this.snow === 'ice') this.stepSlide();
      else if (this.snow === 'static') this.stepSwap(dt);
    },

    // Powder people cannot take being looked at. Rest the pointer on one and
    // they shed, worry, and finally slump into a heap.
    stepStare(dt) {
      const { x, y } = this.wind, looking = this.time - (this.lookedAt ?? -99) < KINDS.stare + 1 && !this.balls.some(b => b.held);
      for (const b of this.balls.slice()) {
        if (b.on || !b.above) continue;
        const s = this.stackOf(b), seen = looking && s.some(c => Math.hypot(c.x - x, c.y - y) < c.r * 1.05), top = s[s.length - 1];
        b.stared = seen ? (b.stared || 0) + dt : Math.max(0, (b.stared || 0) - dt * .6);
        if (!seen) continue;
        if (this.antics) this.feel(top, b.stared > KINDS.stare * .6 ? 'sad' : 'worried', .6);
        if (this.random() < dt * 9) this.shed(s[Math.floor(this.random() * s.length)], 14);
        if (b.stared > KINDS.stare) { this.emit('slump', { x: b.x, y: b.y, r: b.r }); this.melt(b); }
      }
    },
    // A few grains off somebody. They lose exactly what falls.
    shed(b, area) {
      if (areaOf(b.r) - area < areaOf(15)) return;
      b.r = Math.sqrt((areaOf(b.r) - area) / Math.PI);
      const side = this.random() < .5 ? -1 : 1;
      this.powder.push({ x: b.x + side * b.r * (.5 + this.random() * .5), y: b.y + b.r * this.random() * .7, vx: side * 14, vy: 10, area, r: 1.3 + this.random() * 1.2, age: 0 });
    },
    stepDrip(dt) { for (const b of this.balls) if ((b.on || b.above) && !b.held && this.random() < dt * .5 * this.sag) this.shed(b, 4); },

    // On ice a person is one solid piece, and the sides of the yard are a rink.
    stepSlide() {
      for (const b of this.balls) {
        if (b.on || b.held || b.asleep || this.floating > 0) continue;
        const s = this.stackOf(b);
        if (s.length > 1 && !s.some(c => c.held || c.grace > .5)) {
          let m = 0, p = 0; for (const c of s) { m += c.r * c.r; p += c.r * c.r * c.vx; }
          for (const c of s) c.vx = p / m;
        }
        const edge = clamp(b.x, b.r, this.W - b.r);
        if (edge !== b.x && b.y + b.r > this.surface(edge) - 30) {
          const dx = edge - b.x, speed = Math.abs(b.vx);
          for (const c of s) { c.x += dx; c.vx = Math.sign(dx) * Math.abs(c.vx) * .7; }
          if (speed > 60) this.emit('bonk', { x: b.x, y: b.y, speed });
        }
      }
    },

    // Static cannot keep track of whose head is whose.
    stepSwap(dt) {
      if ((this.nextSwap -= dt) > 0) return;
      this.nextSwap = KINDS.swapEvery * (.6 + this.random() * .8);
      const tops = this.balls.filter(b => b.on && !b.above && b.face > .9 && !this.stackOf(b).some(c => c.held)); if (tops.length < 2) return;
      const a = tops.splice(Math.floor(this.random() * tops.length), 1)[0], b = tops[Math.floor(this.random() * tops.length)];
      for (const k of ['r', 'hats', 'hat', 'scarf', 'seed', 'cap', 'dressed']) [a[k], b[k]] = [b[k], a[k]];
      for (const q of [a, b]) { this.wake(q); q.glitch = .5; if (this.antics) this.feel(q, this.random() < .5 ? 'dizzy' : 'gasp', 1.6); }
      this.emit('swap', { x: a.x, y: a.y, a, b });
    }
  });

  const wrap = (name, fn) => { const plain = S[name]; S[name] = function (...a) { return fn.call(this, (...b) => plain.apply(this, b), ...a); }; };
  wrap('step', function (go, dt) { go(dt); this.stepSnow(dt); for (const b of this.balls) if (b.glitch > 0) b.glitch -= dt; });
  wrap('gust', function (go, ...a) { go(...a); this.lookedAt = this.time; });
  // A snowball that only pats somebody on ice still sends all of them off.
  wrap('contacts', function (go) {
    const from = this.events.length; go();
    if (this.snow === 'ice') for (const e of this.events.slice(from)) if (e.type === 'pat' && this.balls.includes(e.target)) this.nudge(e.target, e.vx);
  });
  S.nudge = function (b, vx) { this.wake(b); for (const c of this.stackOf(b)) c.vx += vx * KINDS.nudge; };
  wrap('hit', function (go, ball, target, speed) {
    const root = this.rootOf(target), vx = ball.vx; go(ball, target, speed);
    if (this.snow === 'ice' && root !== target && this.balls.includes(root)) this.nudge(root, vx * .6);
  });

  if (node) module.exports = P;
})(typeof window !== 'undefined' ? window : globalThis);
