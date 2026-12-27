# Packing Snow

A yard at night, one lamp, and the kind of snow that sticks. Open `../packing-snow.html` directly or serve the portfolio with any static server. No dependencies, build step, network or audio files.

## Playing

- **Press on the drift** to pack a handful. **Roll it** to grow it. **Flick** to throw.
- **Set balls on top of each other.** At two high, somebody wakes up. A dotted outline shows where a ball will stick.
- **Hit a snow person** and they lose exactly one ball, then carry on shorter. Pull a ball out by hand and the rest settles. Whoever ends up on top grows a face.
- **Slide someone by the bottom ball, slowly.** Rush it and they come apart.
- **The pointer is wind.** Flakes swirl, and wild waving beside someone knocks them about.
- **Weather:** wind carries snow along the drift, so hollows and tails keep forming, mostly behind people. Sweep the pointer low over the snow to brush some along. Snowfall at zero also stops the wind.
- **Phones:** Tilt slides the yard; shaking the phone is a snow globe. Tilt needs https on iPhones and most Android browsers.
- **Keys:** N person, S shake, T throw, left/right arrows wind.

There is one secret. It is not in this list.

Nothing can be lost or won. That belongs to whatever gets built on top.

## Files

| File | Job | Reuse it for |
|---|---|---|
| `physics.js` | The snow. No page, canvas or sound code. Runs in Node. | Everything |
| `render.js` | Draws a world. Never changes it. | Game, card |
| `audio.js` | Synthesized sound, driven by events. | Game, card |
| `toy.js` | `mount(canvas, options)`: pointers, tilt, frame loop. | Game, card |
| `main.js`, `snow.css` | This page's buttons, hints, saved settings. | Nothing; write your own |

## Building on it

Load `physics.js`, `render.js`, `audio.js`, `toy.js`, then:

```js
// A game: listen for what happened and add the rules yourself.
const toy = PackingSnow.mount(canvas, { snowfall: 0.3 });
toy.on('hit', (e, world) => {
  // e.target was struck, e.tier is 0 for the bottom ball, e.stack is their height before
  // e.g. have them throw one back:
  const s = world.addBall(e.x, e.y - 90, 13);
  s.vx = -500; s.vy = -300; s.ghost = 0.3; // ghost: seconds before it can touch anyone
});

// A card: a small cast, no hands, no sound.
PackingSnow.mount(canvas, {
  interactive: false, audio: false, snowfall: 0.4,
  people: [{ x: 0.35, size: 46, tiers: 3 }, { x: 0.6, size: 30, tiers: 2 }]
});
```

**Options:** `people`, `snowfall` (0–1), `seed`, `tune` (overrides for the numbers at the top of `physics.js`), `backdrop: false` (transparent, snow only), `interactive`, `audio`.

**Events:** `pack`, `roll`, `throw`, `land`, `stack`, `pluck`, `pat`, `hit`, `topple`, `crumble`, `shake`, `person`, `lamp`, `retire` (the oldest person making room). Use `'*'` for all of them.

**World calls:** `addPerson(x, size, tiers)`, `makeRoom(n)`, `melt(ball)` (a whole person goes quietly back to snow), `addBall(x, y, r)`, `grab / drag / release`, `gust(x, y, vx, vy)`, `shake()`, `puff(...)`, `stackOf(ball)`. In the console on the toy page, `packingSnow` is the mounted toy.

## Checks

`node packing-snow/check.cjs` from `toys/`. It covers one-ball knockouts at every tier from both sides, slow slides versus yanks, growing a ball without losing snow, building a person by hand, the drift reaching its cap, and a minute of abuse.

`node packing-snow/check-yard.cjs` covers the limits: rolling never builds a wall, 150 people in a row all arrive whole at four screen widths, deep snow stays in the window and packs back down, and wind reshapes the drift without making or losing any.

Snow is counted by area. Rolling, crumbling and landing move it around; only snowfall, new snow people, balls thrown out of the yard, free-rolling balls picking up a little, and packing change the total. Snow deeper than `cap` slowly packs down, and once the yard is deep, new people are built from the snow already in it.

The yard holds about 40 balls on a wide screen and fewer on a narrow one. When it is full, the oldest person melts back into snow to make room for the next.

Built by Claude Opus 5.6, December 24, 2026.

## The nonsense (`antics.js`)

Optional layer on top of `physics.js`. Leave out the script tag, or pass `{ antics: false }`, and the plain toy still works.

| What | How it happens |
| --- | --- |
| Moods | 16 faces in `FACES` (render.js). `world.feel(ball, 'smug', 3)` puts one on somebody |
| Wandering heads | A loose head hops to a body and takes it, usually the wrong one. Wrong-order people glare |
| Hats | Knocked off, blown about, caught by heads, the lamp or the fence. Drag them. Up to 6 on a head |
| Lamp | Wears hats: a knitted one tints the light, a bucket dims it. A soft snowball flickers it, a hard one switches it |
| Fence | A shelf for small balls and hats. Snowballs that crumble in front of it leave a splat |
| The big roll | Past radius 80 a ball picks people up. When full it turns to ice, then *poof*. A few people come back |
| Shaken too hard | Three hard shakes in 7 seconds: no gravity for 6, then everyone lands in the wrong pieces |
| The lump | Crosses under the snow now and then. Press it, then press the hole it leaves: Misfire Arcade |

Numbers to fiddle with are in `ANTICS` at the top of the file, or `PackingSnow.ANTICS` in the console. To see the lump now: `packingSnow.world.nextLump = 0`.

Extra events: `hop`, `settle`, `hat`, `hatgrab`, `lamphat`, `lamphit`, `ledge`, `gather`, `freeze`, `poof`, `float`, `unfloat`, `lump`, `hole`, `tunnel`.

Checks: `node packing-snow/check-antics.cjs`, from `toys/`.

Nothing wraps round the screen. Flakes and hats that blow out are gone (`hatgone` event); new flakes come from the sky or the windward side (`arrive` in physics.js). Skimmed snow that leaves is returned to the drift as an even, invisible dusting, so the yard never runs out.

## Kinds of snow (`snows.js`)

Optional, like the antics. `world.setSnow('ice')` changes the yard you already have. Snow button, or keys 1 to 5.

| Key | Snow | What it does |
| --- | --- | --- |
| 1 | Packing | The original |
| 2 | Powder | Bursts easily, hangs in the air. Rest the pointer on someone for 5 seconds and they slump |
| 3 | Slush | Heavy. Everyone sags over 40 seconds, drips, and looks sad about it |
| 4 | Ice | Almost no friction. People slide whole, knock into each other, and bounce off the sides |
| 5 | Static | Secret. Go through the tunnel to Misfire Arcade and come back. Swaps people's heads |

Feel is in `SNOWS` and `KINDS` (also `PackingSnow.SNOWS`, `PackingSnow.KINDS`), colours in `LOOKS` in render.js. "Less decorative motion" turns off the static slices.

With the lamp off, the sky lettering is made of whatever snow is falling: haze, drips, splinters or pixels (`mote` in render.js). Wind loudness and pitch are in `update` in audio.js, `windBody` and `windAir`.

To lock Static again for testing: `localStorage.removeItem('packing-snow-static'); localStorage.removeItem('packing-snow-tunnel')`, then reload.

Extra events: `snow`, `slump`, `bonk`, `swap`. Checks: `node packing-snow/check-snows.cjs`, from `toys/`.

## Stage 2: the snowball feud (not built)

This toy is the groundwork; the feud belongs in Misfire Arcade. Hit someone and they throw back, badly, hit a neighbour, and it spreads until it fizzles out. Already here to build on: `hit` events, grudges (`glare`), `smug` bystanders, hats to lose, and the tunnel as the way in.
