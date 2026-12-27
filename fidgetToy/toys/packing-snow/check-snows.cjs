'use strict';
/* Run from toys/: node packing-snow/check-snows.cjs
   Each kind of snow does its own thing, and none of them breaks the yard. */
const assert = require('assert');
const P = require('./snows.js'), { SnowWorld, SNOWS, KINDS, H, TUNE } = P;
const run = (w, secs, each) => { for (let i = 0; i < secs * 120; i++) { w.step(1 / 120); if (each) each(w, i); } };
const yard = (name, o = {}) => { const w = new SnowWorld(Object.assign({ snowfall: 0, people: [] }, o)); w.setYard({ x: w.W * .83, y: 235 }); w.nextLump = 1e9; if (name) w.setSnow(name); return w; };
const near = (a, b, tol, msg) => assert(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);
const throwAt = (w, t, v) => { const s = w.addBall(t.x - 160, t.y - 8, 13); s.vx = v; s.vy = -50; return s; };
let w, t;

// Switching away and back leaves nothing behind, and keeps your own tweaks.
w = yard(); w.tune.cap = 190; const before = JSON.stringify(w.tune);
for (const n of [...Object.keys(SNOWS), 'packing']) w.setSnow(n);
assert.strictEqual(JSON.stringify(w.tune), before, 'numbers restored'); assert(!w.setSnow('gravel') && w.snow === 'packing', 'unknown snow is ignored');
for (const n in SNOWS) for (const k in SNOWS[n].tune) assert(k in TUNE, `${n}: ${k} is a real number to tune`);

// Powder: a hit that only knocks a packed ball loose blows a powder one apart, and staring is fatal.
const after = name => { const w = yard(name), t = w.addPerson(600, 44, 3); run(w, 1.5); throwAt(w, t, 900); run(w, .4); return w.balls.includes(t); };
assert(after('packing') && !after('powder'), 'powder heads burst');
w = yard('powder'); t = w.addPerson(600, 44, 3); w.addPerson(900, 44, 3); run(w, 1); let snow = w.totalSnow(), slumps = 0;
w.gust(600, t.y, 0, 0); run(w, 9, () => { slumps += w.events.filter(e => e.type === 'slump').length; if (w.time % 1 < .01 && !slumps) w.gust(600, w.balls[1].y, 0, 0); });
assert.strictEqual(slumps, 1, 'looked at too hard'); assert.strictEqual(w.balls.length, 3, 'the other one is fine'); near(w.totalSnow(), snow, snow * .01, 'slumping conserves snow');
w = yard('powder'); w.addPerson(600, 44, 3); run(w, 30); assert.strictEqual(w.balls.length, 3, 'left alone, they last');

// Slush: everyone sinks, nobody falls apart, and they stand back up.
w = yard('packing'); t = w.addPerson(600, 44, 3); run(w, 2); const tall = () => w.surface(600) - t.y, high = w.rootOf(t).y - t.y; w.setSnow('slush'); snow = w.totalSnow(); void tall;
run(w, KINDS.sagIn + 3); const low = w.rootOf(t).y - t.y; assert(low < high * .87 && w.balls.length === 3 && t.on, `sagged (${high | 0} to ${low | 0})`); near(w.totalSnow(), snow, snow * .01, 'drips conserve snow');
w.setSnow('packing'); run(w, KINDS.sagOut + 2); assert(w.rootOf(t).y - t.y > low * 1.08, 'and up again');

// Ice: one soft snowball and somebody goes sliding, whole, into the next one.
const slide = name => { const w = yard(name); w.h.fill(74); const a = w.addPerson(400, 44, 3), b = w.addPerson(620, 44, 3); w.h.fill(74); run(w, 1.5); const A = w.rootOf(a), B = w.rootOf(b), ax = A.x, bx = B.x; throwAt(w, a, 560); run(w, 6); return { a: A.x - ax, b: B.x - bx, whole: a.on && b.on && w.balls.length === 6 }; };
const ice = slide('ice'), dry = slide('packing');
assert(ice.a > 60 && ice.b > 40 && ice.whole, `curling (${JSON.stringify(ice)})`); assert(Math.abs(dry.a) < 25, `packing snow holds them (${dry.a})`);
w = yard('ice'); w.h.fill(74); t = w.addPerson(1000, 44, 3); run(w, 1); for (const c of w.stackOf(t)) c.vx = 900; w.wake(t); run(w, 8); assert(w.balls.length === 3 && t.x < w.W && t.on, 'the rink has sides');

// Static: heads change hands, hats and all; nobody is added or lost.
w = yard('static'); w.addPerson(400, 50, 3); w.addPerson(700, 34, 3); run(w, 1.4); const sizes = w.heads().map(b => b.r), ids = w.balls.map(b => b.id); snow = w.totalSnow(); let swaps = 0;
run(w, 12, () => { swaps += w.events.filter(e => e.type === 'swap').length; if (swaps === 1 && !w.seen) { w.seen = true; assert.deepStrictEqual(w.heads().map(b => b.r), sizes.slice().reverse(), 'swapped'); } });
assert(swaps >= 2); assert.deepStrictEqual(w.balls.map(b => b.id), ids); near(w.totalSnow(), snow, 1, 'swapping conserves snow'); assert(w.heads().every(b => b.on), 'heads stay on');

// Every kind survives a badly behaved minute, and changing its mind constantly.
const names = Object.keys(SNOWS), jobs = [...names.map(n => [n, 1280]), ['mixed', 380], ['mixed', 1280]];
for (const [name, width] of jobs) {
  w = new SnowWorld({ snowfall: .8, width }); w.setYard({ x: width * .83, y: 235 }); if (name !== 'mixed') w.setSnow(name); let held = null, deepest = 0;
  run(w, 45, (q, i) => {
    if (name === 'mixed' && i % 400 === 0) q.setSnow(names[Math.floor(q.random() * 5)]);
    if (i % 50 === 0) { if (held) q.release(held, (q.random() - .5) * 3000, (q.random() - .7) * 2000); held = q.grab(q.random() * q.W, 380 + q.random() * 330); }
    if (held) q.drag(held, q.random() * q.W, 300 + q.random() * 400);
    if (i % 300 === 0) q.addPerson(q.random() * q.W); if (i % 1700 < 3) q.shake(1); q.gust(q.random() * q.W, q.random() * H, 300, 0);
    if (i % 60 === 0) { for (const b of q.balls) assert(Number.isFinite(b.x + b.y + b.r + b.vx) && (!b.on || q.balls.includes(b.on)), name); for (const v of q.h) { assert(Number.isFinite(v) && v >= 0, name); deepest = Math.max(deepest, v); } }
  });
  assert(w.balls.length && w.balls.length < 60 && deepest < H * .85, `${name} at ${width} stays a yard (${w.balls.length} balls, ${deepest | 0} deep)`);
  const base = w.balls.filter(b => b.on && !b.held && b.asleep); for (const b of base) near(Math.hypot(b.x - b.on.x, b.y - b.on.y), w.reach(b.r, b.on.r), 12, `${name}: no floating heads`);
}
console.log('PACKING SNOW KINDS: ALL CHECKS PASSED');
