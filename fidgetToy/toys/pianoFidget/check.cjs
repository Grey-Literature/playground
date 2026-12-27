'use strict';

const assert = require('assert');
const path = require('path');
const fs = require('fs');
const Stalacpipe = require('./physics.js');

const world = Stalacpipe.createWorld();
const { state } = world;

// 1. Verify 37 tuned stalactites (C3 to C6)
assert.strictEqual(state.stalactites.length, 37, 'Must have exactly 37 tuned stalactites');
assert.strictEqual(state.stalactites[0].noteName, 'C3');
assert.strictEqual(state.stalactites[21].noteName, 'A4');
assert.strictEqual(state.stalactites[21].freq, 440);
assert.strictEqual(state.stalactites[36].noteName, 'C6');

for (let i = 0; i < 37; i++) {
  const s = state.stalactites[i];
  assert(s.xNorm >= 0.04 && s.xNorm <= 0.915, `Stalactite ${i} xNorm out of range`);
  assert(s.tipYNorm < state.poolSurfaceY, `Stalactite ${i} tip must stay above mirror pool`);
  if (i > 0) {
    assert(s.freq > state.stalactites[i - 1].freq, 'Frequencies must strictly increase');
  }
}

// 2. Verify scale quantization
['chromatic', 'pentatonic', 'lydian', 'dorian'].forEach((scale) => {
  for (let i = 0; i < 37; i++) {
    const q = Stalacpipe.quantizeIndex(i, scale);
    assert(q >= 0 && q <= 36, `Quantized index out of bounds for ${scale}`);
    assert(Stalacpipe.isIndexInScale(q, scale), `Quantized index ${q} not in scale ${scale}`);
  }
});

// 3. Verify wire pulse -> mallet strike -> sympathetic resonance -> droplet -> pool ripple
const target = world.triggerNote(12, { velocity: 0.95 }); // C4
assert.strictEqual(target.wirePulses.length, 1, 'Should spawn 1 copper wire pulse');

let dropImpacts = 0;
target.dripCharge = 0.85; // Prime droplet so strike detaches a mineral drop
for (let step = 0; step < 240; step++) {
  world.step(1 / 120, {
    onDropImpact: () => {
      dropImpacts++;
    }
  });
}

assert.strictEqual(target.wirePulses.length, 0, 'Wire pulse should have reached mallet');
assert(target.energy > 0, 'Struck stalactite should have luminescence energy');
assert(state.stalactites[19].sympatheticEnergy > 0, 'Fifth neighbor (G4) should resonate sympathetically');
assert(state.stalactites[24].sympatheticEnergy > 0, 'Octave neighbor (C5) should resonate sympathetically');
assert(dropImpacts >= 1, 'Detached mineral drop should impact subterranean mirror pool');
assert(state.ripples.length >= 1, 'Pool impact should spawn concentric ripple');

// 4. Verify 38th Unmapped Formation (3-step grindstone tuning easter egg)
assert.strictEqual(state.unmapped.tuned, false);
const step1 = world.interactUnmapped();
assert.strictEqual(step1.step, 1);
assert.strictEqual(step1.tuned, false);
assert.strictEqual(step1.freq, 429.5);

const step2 = world.interactUnmapped();
assert.strictEqual(step2.step, 2);
assert.strictEqual(step2.tuned, false);
assert.strictEqual(step2.freq, 436.2);

const step3 = world.interactUnmapped();
assert.strictEqual(step3.step, 3);
assert.strictEqual(step3.justTuned, true);
assert.strictEqual(step3.tuned, true);
assert.strictEqual(step3.freq, 440.0);
assert(state.unmapped.sparks.length > 0, 'Grinding should emit sandstone sparks');

// 5. Verify HTML & asset references exist
const htmlPath = path.join(__dirname, '..', 'stalacpipe-cavern.html');
const html = fs.readFileSync(htmlPath, 'utf8');
assert(html.includes('Gemini 4 Argon · Antigravity'), 'Easter egg signature must be present in HTML');
assert(html.includes('pianoFidget/physics.js'), 'HTML must load physics.js');
assert(html.includes('pianoFidget/audio.js'), 'HTML must load audio.js');
assert(html.includes('pianoFidget/render.js'), 'HTML must load render.js');
assert(html.includes('pianoFidget/main.js'), 'HTML must load main.js');

console.log('ALL STALACPIPE CAVERN CHECKS PASSED (37 stalactites, wire pulses, mallets, drops, ripples, 38th formation easter egg).');
