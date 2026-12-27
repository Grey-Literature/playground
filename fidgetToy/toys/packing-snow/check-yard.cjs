'use strict';
/* Run from toys/: node packing-snow/check-yard.cjs
   The yard stays playable: no walls of snow, no lost people, no limit you can feel. */
const assert = require('assert');
const { SnowWorld, H } = require('./physics.js');
const run = (w, seconds, each) => { for (let i = 0; i < seconds * 120; i++) { w.step(1 / 120); if (each) each(w, i); } };
const near = (a, b, tol, msg) => assert(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);
const still = o => new SnowWorld(Object.assign({ snowfall: 0, people: [] }, o));
let w, b;

// 1. Rolling pushes up a bow wave about as tall as the ball, never a wall.
//     Slow and fast, one pass and many, following the surface or at one height.
for (const speed of [140, 400, 1100]) for (const low of [false, true]) {
  w = still(); let q = w.grab(200, w.surface(200) + 4), px = 200, dir = 1, tall = 0; const had = w.totalSnow();
  run(w, 20, () => {
    px += dir * speed / 120; if (px > 1150 || px < 130) dir = -dir;
    w.drag(q, px, low ? 670 : w.surface(px) - q.r * .5); tall = Math.max(tall, ...w.h);
  });
  assert(tall < 240, `no wall when rolling at ${speed}${low ? ', dug in' : ''} (${tall.toFixed(0)})`);
  near(w.totalSnow(), had, had * .01, `rolling at ${speed} conserves snow`);
}

// 2. The yard never says no. Ask for people all day and each one arrives whole,
//    on every screen width; the oldest go back to snow to make room.
for (const width of [360, 900, 1280, 2200]) for (const gap of [.15, 1]) {
  w = new SnowWorld({ width }); let deepest = 0;
  for (let i = 0; i < 150; i++) {
    const tiers = i % 3 ? 3 : 2;
    w.makeRoom(tiers); const top = w.addPerson(w.random() * w.W, 30 + w.random() * 22, tiers);
    const s = w.stackOf(top);
    assert(s.length >= tiers && s.every(q => w.balls.includes(q)), `person ${i} at width ${width} arrives whole`);
    run(w, gap, () => { for (const v of w.h) deepest = Math.max(deepest, v); });
    for (const q of w.balls) assert(!q.on || w.balls.includes(q.on), 'nobody stands on a ball that is gone');
    assert(w.balls.length <= w.room(), 'the crowd is bounded');
  }
  // 3. ...and all that snow stays in the window, then packs back down.
  assert(deepest < H * .75, `drift stays in the window at width ${width} (${deepest.toFixed(0)})`);
  run(w, 45);
  const rest = Math.max(...w.h); assert(rest < w.tune.cap + 45, `heaps pack down at width ${width} (${rest.toFixed(0)})`);
}

// 4. A buried ball that bursts comes up as powder, not as a spike.
w = still(); w.h.fill(200); b = w.addBall(640, H - 60, 50); w.crumble(b);
let spike = 0; run(w, 4, () => { spike = Math.max(spike, ...w.h); });
assert(spike < 300, `no spike from a buried burst (${spike.toFixed(0)})`);

// 5. Wind keeps reshaping the drift, but only carries snow: none made, none lost,
//    no cliffs. Flakes are switched off so wind is the only thing at work.
w = new SnowWorld({ snowfall: .5, tune: { maxFlakes: 0 } });
const snow0 = w.totalSnow(), shape0 = Array.from(w.h); run(w, 120);
const moved = shape0.reduce((s, v, i) => s + Math.abs(v - w.h[i]), 0) / shape0.length;
assert(moved > 4, `the drift moves (${moved.toFixed(1)})`);
near(w.totalSnow(), snow0, snow0 * .002, 'wind conserves snow');
assert(Math.max(...w.h) < 170 && Math.min(...w.h) > 12, 'wind builds no cliffs and digs no holes');

// 6. Trouble stays local. A crowd standing close together, and things happen to one.
const crowd = () => { const q = still(), tops = [420, 560, 700, 840].map(x => q.addPerson(x, 44, 3)); run(q, 2); return [q, tops]; };
const heights = q => [...new Set(q.balls.map(c => q.rootOf(c)))].map(c => q.stackOf(c).length).sort().join('');
for (const tier of [0, 1, 2]) for (const v of [500, 900, 1600]) {
  let tops; [w, tops] = crowd(); const aim = w.stackOf(tops[1])[tier], ball = w.addBall(aim.x - 90, aim.y - 6, 13);
  ball.vx = v; ball.vy = -40; let hits = 0, fastest = 0;
  run(w, 5, () => { hits += w.events.filter(e => e.type === 'hit').length; for (const c of w.balls) if (c !== ball) fastest = Math.max(fastest, Math.hypot(c.vx, c.vy)); });
  assert.strictEqual(hits, 1, `tier ${tier} at ${v}: one snowball costs one ball, neighbours included`);
  assert(fastest < v * .75 + 250, `tier ${tier} at ${v}: nothing is flung (${fastest.toFixed(0)})`);
  assert(heights(w).endsWith('2333'), `tier ${tier} at ${v}: one shorter, the rest untouched (${heights(w)})`);
}
// Going back to snow is a slump, not a blast.
{
  let tops; [w, tops] = crowd(); const was = Array.from(w.h); let high = 0, heap = 0;
  w.melt(tops[1]);
  run(w, 5, () => { for (const p of w.powder) high = Math.max(high, w.surface(p.x) - p.y); w.h.forEach((v, i) => { heap = Math.max(heap, v - was[i]); }); });
  assert(heap < 50, `melting leaves a low mound (${heap.toFixed(0)})`); assert.strictEqual(heights(w), '333', 'and nobody else notices');
}
// Rolling a ball, let go or in the hand, neither bulldozes people nor digs them out.
for (const [r, v] of [[45, 200], [60, 200], [60, 450]]) {
  let tops; [w, tops] = crowd(); const c = w.rootOf(tops[0]), x0 = c.x, big = w.addBall(230, w.surface(230) - r * .8, r); big.vx = v; run(w, 6);
  assert(Math.abs(c.x - x0) < 22 && heights(w) === '13333', `a rolling r${r} at ${v} nudges people (${(c.x - x0).toFixed(0)})`);
}
for (const v of [200, 600, 1200]) {
  let tops; [w, tops] = crowd(); const c = w.rootOf(tops[1]), y0 = c.y, q = w.grab(100, w.surface(100) + 4); let px = 100, drop = 0;
  run(w, 1200 / v + 2, () => { px = Math.min(1200, px + v / 120); w.drag(q, px, 660); drop = Math.max(drop, c.y - y0); });
  assert(drop < 22, `rolling past at ${v} leaves footing (${drop.toFixed(0)})`);
}

// 7. No floating heads: pull any ball out from under a sleeping person and
//    everything above it has to come down, not just the next one up.
for (const tiers of [2, 3]) for (let i = 0; i < tiers; i++) {
  w = still(); const t = w.addPerson(500, 44, tiers); run(w, 6);
  const s = w.stackOf(t), top = w.topOf(t), was = top.y; assert(s.every(b => b.asleep), 'dozing first');
  w.remove(s[i]); run(w, 4);
  if (i < tiers - 1) assert(top.y > was + 15, `the head comes down (${tiers} high, ball ${i} gone)`);
  for (const c of w.balls) if (c.on) assert(Math.hypot(c.x - c.on.x, c.y - (c.on.y - w.reach(c.on.r, c.r))) < 6, 'and sits on its body');
}

// 8. What blows out stays out. Follow every flake and grain: none may jump
//    across the yard, and a gust that clears one side must not refill the other.
for (const tilt of [0, .9]) {
  w = new SnowWorld({ snowfall: 1, people: [] }); run(w, 6); w.tilt = tilt; const had = new Map();
  run(w, 20, () => { for (const f of [...w.flakes, ...w.grains]) { const x = had.get(f); if (x !== undefined && !(f.y < 0)) assert(Math.abs(f.x - x) < w.W * .5 || f.vx !== undefined && (f.x < 0 || f.x > w.W), 'nothing comes round'); had.set(f, f.x); } });
}
w = new SnowWorld({ snowfall: 1, people: [], tune: { breeze: 0 } }); run(w, 8); const left = () => w.flakes.filter(f => f.x < 60).length; let most = 0; const usual = left();
for (let i = 0; i < 120; i++) { w.gust(w.W - 90, 300, 2600, 0); w.step(1 / 120); most = Math.max(most, left()); } assert(most <= usual + 12, `a gust does not come back (${usual} to ${most})`);
// Windy for ten minutes: the yard neither empties at one end nor piles at the other.
w = new SnowWorld({ snowfall: .01, people: [] }); w.snowfall = 0; const kept = w.totalSnow(); w.snowfall = .7; w.tune.maxFlakes = 0; let thin = 1e9, thick = 0;
run(w, 600, (q, i) => { if (i % 600 === 0) for (const v of q.h) { thin = Math.min(thin, v); thick = Math.max(thick, v); } });
near(w.totalSnow(), kept, kept * .01, 'wind conserves snow'); assert(thin > 20 && thick < 150, `the yard stays covered (${thin | 0} to ${thick | 0})`);
// And flakes still reach every part of the sky in a strong wind.
w = new SnowWorld({ snowfall: 1, people: [], tune: { breeze: 270 } }); run(w, 15); const bins = [0, 0, 0, 0]; run(w, 30, () => { for (const f of w.flakes) bins[Math.max(0, Math.min(3, f.x / w.W * 4 | 0))]++; });
assert(Math.min(...bins) > Math.max(...bins) * .45, `snow everywhere (${bins})`);

console.log('PACKING SNOW YARD: ALL CHECKS PASSED');
