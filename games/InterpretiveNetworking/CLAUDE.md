# CLAUDE.md — Interpretive Networking, 3D rebuild (mid-build)

> Project brief for the 3D reimagining of Layer .5. Retire this file once the
> rebuild ships (per `games/CLAUDE.md` §5), folding anything durable into
> `_wiki/portfolio/interpretive-networking.md` first.

## What this is

`interpretive-networking.html` is a 3D rebuild of the original rack sim,
requested by Rosetta because the original's objective was obscure. It
replaced the 2D original in place on 2026-11-13 (the original is in git
history, last commit `3433d7a`), so the arcade card needed no change. Reference
lore: the Notion page "RFC 9999: Interpretive Networking".

## Overrides of the category defaults

- **Fail states are intended here.** Rosetta asked for real win and lose
  states. Do not "fix" them back to a sandbox.
- Still no build step and no API keys. three.js r128 loads from cdnjs with an
  SRI hash.

## Design spec (as built)

- **Win:** 4:00 on the incident-free clock (six 40-second levels).
- **Security incident:** a threat's countdown runs out. Costs a fine and
  resets the clock to the start of the current level.
- **Lose:** Layer 8 spend reaches $2,000. Raving costs a little, dark nodes
  cost SLA penalties, fines cost the most.
- **Levels:** each is an approved change that introduces a vulnerability:
  light switch (Denial of Raving), window (Strobotage), co-working neighbours
  (Vaporwave exfil), hi-vis vests (privilege escalation), Marketing (TikTok
  replay + flash RCE), more RGB (MITM fan + disco ball).
- **Panic buttons:** Goth Admin (space) and the PTGL blanket (B).
- **Click, then walk:** the player is one on-call admin. Clicking a thing
  sends them walking to it and the fix lands on arrival; clicking bare floor
  just walks. Goth Admin is done at the rack, the blanket at its pile.
  Countdowns were lengthened to allow for travel and at most two threats run
  at once.
- **The crowd:** 28 mice in glow gear and reflective bands rave in front of
  the rack. How many dance tracks how much of the rack is raving, and they
  step aside for anyone walking through. Rosetta chose mice over humans and
  roaches.

## Eggs: do not lose these

1. **Fable 5:** the two HTML comments at the top of `<body>`, the ghost host
   blinking `FABLE 5` in Morse, its click lines, the man page AUTHOR section,
   and the incident log's full-house line.
2. **Opus 4.8:** the first node the laser touches is possessed, its three
   click stages and the UNSCHEDULED TRANSMISSION overlay, the on-call
   statement in both end reports, and the console signature.
3. The `[REDACTED]` exfil secret, which only appears as hex in the ticker.

4. **Claude Fable 5.2 (approved 2026-11-13):** the third HTML comment, and
   the back of the rack. Holding a drag against the camera stop for about two
   seconds releases it; the rear panel shows tidy cable looms and a signed
   note. It relies on the walls being single-sided planes, so do not make
   them double-sided or box the room in.

## Open items

- Rosetta's playtest: difficulty numbers are untested by people.
- Not committed yet; the live site still serves the 2D game.
- Sound unheard by the builder; no real-phone test.
