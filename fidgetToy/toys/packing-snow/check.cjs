'use strict';
/* Run from toys/: node packing-snow/check.cjs
   Proves the promises the toy makes, without a browser.
   check-yard.cjs covers how deep and how crowded the yard can get. */
const assert = require('assert');
const { SnowWorld, H } = require('./physics.js');
const run = (w, seconds, each) => { for (let i = 0; i < seconds * 120; i++) { w.step(1 / 120); if (each) each(w, i); } };
const near = (a, b, tol, msg) => assert(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);
const still = o => new SnowWorld(Object.assign({ snowfall: 0, people: [] }, o));

// 1. People stand up on their own, for a long time.
let w = new SnowWorld({ snowfall: 0 });
const heads = w.balls.filter(b => b.on && !b.above);
run(w, 30);
assert.strictEqual(w.balls.length, 8, 'nobody falls apart unprovoked');
for (const b of heads) assert(b.on && Math.abs(b.x - w.rootOf(b).x) < 2, 'heads stay centred');

// 2. Knock out any one ball: the person survives, one shorter.
for (const tier of [0, 1, 2]) for (const dir of [-1, 1]) {
  w = still(); const top = w.addPerson(640, 46, 3); run(w, 2);
  const target = w.stackOf(top)[tier];
  const s = w.addBall(target.x - dir * 170, target.y - 8, 13); s.vx = dir * 900; s.vy = -60;
  let hits = [];
  run(w, 5, () => hits.push(...w.events.filter(e => e.type === 'hit')));
  assert.strictEqual(hits.length, 1, `tier ${tier}: one hit`);
  assert.strictEqual(hits[0].tier, tier, `aimed at tier ${tier}`);
  const best = Math.max(...w.balls.map(b => w.stackOf(b).length));
  assert.strictEqual(best, 2, `tier ${tier}, dir ${dir}: survivor stands two high`);
  const face = w.balls.find(b => b.on && !b.above);
  assert(face.face > .9, 'the survivor has a face');
}

// 3. A careful slide keeps the stack; a yank does not.
for (const [speed, intact] of [[170, true], [2600, false]]) {
  w = still(); const top = w.addPerson(400, 46, 3); run(w, 2);
  const base = w.rootOf(top), b = w.grab(base.x, base.y); assert.strictEqual(b, base);
  let x = base.x; const y = base.y;
  run(w, 400 / speed + .2, () => { x = Math.min(800, x + speed / 120); w.drag(b, x, y); });
  w.release(b); run(w, 2);
  assert.strictEqual(w.balls.length === 3 && w.stackOf(base).length === 3, intact, `slide at ${speed}`);
}

// 4. Rolling grows a ball and leaves a track, and no snow goes missing.
w = still();
const before = w.totalSnow(), depth = w.depth(500);
let b = w.grab(350, w.surface(350) + 4), x = 350;
const fresh = w.totalSnow();
run(w, 4, () => { x += 1.2; w.drag(b, x, w.surface(x) - b.r * .5); });
assert(b.r > 28, `ball grew (r=${b.r.toFixed(1)})`);
assert(w.depth(500) < depth - 3, 'left a track');
near(w.totalSnow(), fresh, before * .01, 'rolling conserves snow');
w.crumble(b); run(w, 4);
near(w.totalSnow(), fresh, before * .01, 'crumbling gives it back');

// 5. Build a person by hand: three balls, set down gently.
w = still();
const set = (r, px, py) => { const q = w.addBall(200, 300, r); q.held = true; q.tx = px; q.ty = py; q.ox = q.oy = 0; run(w, 1); w.release(q); run(w, 1.5); return q; };
const p1 = set(46, 640, w.surface(640) - 40), p2 = set(33, 646, p1.y - 68), p3 = set(24, 638, p2.y - 48);
assert.strictEqual(w.stackOf(p1).length, 3, 'three balls make a person'); assert(p3.face > .9, 'and it wakes up');

// 5b. Swinging a handful through somebody connects; carrying it past does not.
for (const [speed, count] of [[1400, 1], [300, 0]]) {
  w = still(); const top = w.addPerson(640, 46, 3); run(w, 2); const mid = w.stackOf(top)[1];
  const q = w.addBall(480, mid.y, 13); q.held = true; q.ox = q.oy = 0; q.tx = 480; q.ty = mid.y; let px = 480, n = 0;
  run(w, 320 / speed + .3, () => { px = Math.min(800, px + speed / 120); w.drag(q, px, mid.y); n += w.events.filter(e => e.type === 'hit').length; });
  assert.strictEqual(n, count, `swing at ${speed}`);
}

// 6. Snow piles up, then stops well short of the top. People get buried, not launched.
w = new SnowWorld({ snowfall: 1, width: 900 }); const y0 = w.balls[0].y;
const mean = () => w.h.reduce((a, v) => a + v, 0) / w.h.length;
const d0 = mean(); run(w, 240); const d1 = mean(); run(w, 2400); const d2 = mean(); run(w, 600); const d3 = mean();
assert(d1 > d0 + 10, 'accumulates'); assert(d2 <= w.tune.cap + 2 && d3 - d2 < 6, `tops out (${d2.toFixed(0)} → ${d3.toFixed(0)})`);
near(w.balls[0].y, y0, 12, 'buried in place');

// 7. Abuse: nothing becomes NaN, nothing grows without bound.
w = new SnowWorld({ snowfall: 1 }); let held = null;
run(w, 60, (q, i) => {
  if (i % 40 === 0) { if (held) q.release(held, (q.random() - .5) * 5000, (q.random() - .7) * 4000); held = q.grab(q.random() * q.W, H * (.4 + q.random() * .6)); }
  if (held) q.drag(held, q.random() * q.W, q.random() * H);
  if (i % 700 === 0) q.shake(1); if (i % 900 === 0) q.addPerson(q.random() * q.W); if (i === 3000) q.resize(420);
  q.gust(q.random() * q.W, q.random() * H, 2600, -900); q.tilt = Math.sin(i / 300);
  assert(q.balls.length <= q.tune.maxBalls + 3 && q.powder.length <= q.tune.maxPowder);
});
for (const q of w.balls) assert(Number.isFinite(q.x + q.y + q.r + q.angle), 'finite balls');
for (const v of w.h) assert(Number.isFinite(v) && v >= 0, 'finite drift');

console.log('PACKING SNOW: ALL CHECKS PASSED');
