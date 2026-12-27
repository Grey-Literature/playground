'use strict';
/* Run from toys/: node packing-snow/check-antics.cjs
   Nonsense, but reliable nonsense. */
const assert = require('assert');
const P = require('./antics.js'), { SnowWorld, H, ANTICS } = P;
const run = (w, secs, each) => { for (let i = 0; i < secs * 120; i++) { w.step(1 / 120); if (each) each(w, i); } };
const yard = (o = {}) => { const w = new SnowWorld(Object.assign({ snowfall: 0, people: [] }, o)); w.setYard({ x: w.W * .83, y: 235 }); w.nextLump = 1e9; return w; };
const sane = (w, why) => {
  for (const b of w.balls) assert(Number.isFinite(b.x + b.y + b.r + b.angle) && (!b.on || w.balls.includes(b.on)), why + ': balls');
  for (const h of w.hats) assert(Number.isFinite(h.x + h.y + h.angle), why + ': hats'); for (const v of w.h) assert(Number.isFinite(v) && v >= 0, why + ': drift');
};
let w;

// 1. A loose head finds somebody, across many tries.
let found = 0, wrong = 0;
for (let seed = 1; seed <= 12; seed++) {
  w = yard({ seed: seed * 977 }); const a = w.addPerson(400, 44, 3); w.addPerson(640, 44, 3); w.addPerson(860, 40, 2); run(w, 1.5);
  w.detach(a); a.x += 110; a.vy = -50; let ok = false;
  run(w, 25, () => { for (const e of w.events) if (e.type === 'settle') { ok = true; if (e.wrong) wrong++; } }); found += ok; sane(w, 'heads');
}
assert(found >= 11, `heads find a body (${found}/12)`); assert(wrong > 0, 'and not always their own');

// 2. Hats: knocked off by a hit, caught by whoever is under them, up to a tower.
w = yard(); let top = w.addPerson(500, 44, 3); top.hat = 0; run(w, 2); assert.strictEqual(top.hats.length, 1, 'dressed for the weather');
let s = w.addBall(top.x - 150, top.y - 6, 13); s.vx = 900; s.vy = -60; run(w, .5); assert(w.hats.length === 1 && !top.hats.length, 'hat off');
w = yard(); top = w.addPerson(500, 44, 3); top.hat = 1; run(w, 2);
for (let i = 0; i < 8; i++) { w.dropHat({ kind: 'beanie', col: i % 5 }, 500, top.y - 260, 0, 0); const h = w.hats[w.hats.length - 1]; h.vx = 0; run(w, 2); }
assert.strictEqual(top.hats.length, ANTICS.tower, 'a tower of hats, with a limit');
// ...and on the lamp, and on the fence.
const drop = (x, y) => { w.dropHat({ kind: 'bucket', col: 1 }, x, y, 0, 0); const h = w.hats[w.hats.length - 1]; h.vx = 0; h.lob = true; h.cool = 0; run(w, 2); return h; };
drop(w.lamp.x, 100); assert.strictEqual(w.lamp.hats.length, 1, 'the lamp wears it'); assert(drop(300, 420).sit, 'the fence holds it');

w = yard(); top = w.addPerson(500, 44, 3); top.hat = 1; run(w, 2); drop(top.x - 34, top.y - 70); assert.strictEqual(top.hats.length, 1, 'close enough counts by hand');
w = yard();

// A hat that leaves the yard has left.
w = yard(); w.dropHat({ kind: 'beanie', col: 0 }, w.W - 30, 300, 900, 0); { const h = w.hats[0]; h.vx = 900; run(w, 3, () => assert(h.x > w.W / 2, 'hats do not come round')); assert.strictEqual(w.hats.length, 0, 'gone'); }
w = yard();

// 3. A ball let go over the fence stays there; a throw at the lamp is noticed.
s = w.addBall(250, 470, 16); s.held = true; s.tx = 250; s.ty = 470; s.ox = s.oy = 0; w.release(s); run(w, 5); assert(s.perched && w.balls.includes(s), 'a shelf');
s = w.addBall(w.lamp.x - 200, w.lamp.y, 13); s.vx = 900; s.vy = -110; let rang = 0; run(w, 1, () => { rang += w.events.filter(e => e.type === 'lamphit').length; });
assert.strictEqual(rang, 1, 'the lamp is hit once'); assert.strictEqual(w.lamp.hats.length, 0, 'and loses its hat');

// 4. The big roll: picks everyone up, freezes, goes poof, loses no snow, and the yard refills.
w = yard(); for (const x of [420, 600, 780, 960]) w.addPerson(x, 42, 3); run(w, 1);
const big = w.addBall(150, 500, 95); big.held = true; big.ox = big.oy = 0; big.tx = 150; big.ty = 560; const snow = w.totalSnow(), seen = new Set(); let px = 150, tall = 0;
run(w, 14, () => { px = Math.min(1150, px + 3); w.drag(big, px, 560); for (const e of w.events) seen.add(e.type); tall = Math.max(tall, ...w.h); if (seen.has('poof') && !w.after) w.after = w.totalSnow(); });
for (const t of ['gather', 'freeze', 'poof', 'person']) assert(seen.has(t), `the big roll: ${t}`);
assert(Math.abs(w.after - snow) < snow * .01, `poof conserves snow (${w.after | 0} vs ${snow | 0})`); assert(tall < H * .6, `no mountain after it (${tall | 0})`);
assert(w.balls.filter(b => b.on).length >= 4, 'somebody comes back'); sane(w, 'big roll');
// Pushed by hand it turns as it goes, so people end up all the way round it.
w = yard(); for (const x of [420, 600, 780, 960, 1120]) w.addPerson(x, 42, 3); run(w, 1);
const b1 = w.addBall(150, 500, 95); b1.held = true; b1.ox = b1.oy = 0; b1.tx = 150; b1.ty = 540; px = 150; run(w, 2.6, () => { if (!b1.ice) { px += 3.5; w.drag(b1, px, 540); } });
const round = b1.riders.map(q => q.from); assert(round.length >= 4 && Math.max(...round) - Math.min(...round) > 2.5, `spread round the ball (${round.map(v => v.toFixed(1))})`);
// Broken early, it gives everyone back.
w = yard(); for (const x of [420, 800, 1000, 1150]) w.addPerson(x, 42, 3); run(w, 1);
const b2 = w.addBall(300, 540, 90); b2.vx = 300; run(w, .6); assert(b2.riders && b2.riders.length, 'rolling free also collects'); const n = w.balls.length + b2.riders.reduce((q, r) => q + r.stack.length, 0);
w.crumble(b2); assert.strictEqual(w.balls.length, n - 1, 'riders are returned'); run(w, 6); sane(w, 'returned');

// 5. Three hard shakes: up they go, and nobody is lost on the way down.
for (let seed = 1; seed <= 6; seed++) {
  w = yard({ seed: seed * 311 }); for (const x of [250, 420, 600, 800]) w.addPerson(x, 44, 3); run(w, 1); const count = w.balls.length, own = new Map(w.balls.map(b => [b.id, b.on && b.on.id]));
  w.shake(1); run(w, .5); w.shake(1); run(w, .5); assert(!w.floating); w.shake(1); assert(w.floating > 0, 'gravity gives up');
  run(w, 3); assert(w.balls.filter(b => b.y < 480).length >= count * .8, 'they drift up'); run(w, 8);
  assert.strictEqual(w.gravity, 1); assert.strictEqual(w.balls.length, count, 'every piece lands'); assert(w.balls.filter(b => b.on).length >= 6, 'mostly in people again');
  assert(w.balls.some(b => b.on && own.get(b.id) !== b.on.id), 'just not the same people'); sane(w, 'float');
}

// 6. The lump arrives, can be poked, and leaves a way out. Unpoked, it just leaves.
w = yard(); w.nextLump = .1; run(w, 4); assert(w.lump, 'something is under there'); const lx = clampX(w.lump.x), ly = w.surface(lx) + 4;
function clampX(x) { return Math.max(20, Math.min(w.W - 20, x)); }
run(w, 2); assert(w.poke(clampX(w.lump.x), w.surface(clampX(w.lump.x)) + 4) && w.hole, 'it digs in'); run(w, 1);
assert(w.poke(w.hole.x, w.surface(w.hole.x) + 20) && w.events.some(e => e.type === 'tunnel'), 'and goes somewhere'); void lx; void ly;
w = yard(); w.nextLump = .1; run(w, 40); assert(!w.lump, 'left alone, it leaves');

// 7. Everything at once for a minute and a half, badly behaved, at two sizes.
for (const width of [380, 1280]) {
  w = new SnowWorld({ snowfall: 1, width }); w.setYard({ x: width * .83, y: 235 }); let held = null, hat = null, deepest = 0;
  run(w, 90, (q, i) => {
    if (i % 50 === 0) { if (held) q.release(held, (q.random() - .5) * 4000, (q.random() - .7) * 3000); if (hat) q.releaseHat(hat, 300, -300); const x = q.random() * q.W, y = q.random() * H; hat = q.grabHat(x, y); held = hat ? null : q.grab(x, y); }
    if (held) q.drag(held, q.random() * q.W, q.random() * H); if (hat) { hat.tx = q.random() * q.W; hat.ty = q.random() * H; }
    if (i % 200 === 0) q.addPerson(q.random() * q.W); if (i % 1500 < 3) q.shake(1); if (i % 900 === 0) { const g = q.addBall(100, 400, 90); g.vx = 400; }
    if (i === 5000) q.resize(width + 60); q.poke(q.random() * q.W, H - 40); for (const v of q.h) deepest = Math.max(deepest, v);
    if (i % 60 === 0) sane(q, 'chaos');
  });
  assert(w.balls.length < 60 && w.hats.length <= ANTICS.maxHats && deepest < H * .85, `chaos stays bounded at ${width} (${w.balls.length}, ${deepest | 0})`);
}
console.log('PACKING SNOW ANTICS: ALL CHECKS PASSED');
