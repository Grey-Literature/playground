# CLAUDE.md — IT Shop of Horrors, Episode 2

Episode 2 of this cabinet. Episode 1's `../src` and `../itshopofhorrors.html` stay as they shipped.

Canon: `../episode2-initial-plan.md`. This folder is the jam slice: the T3 terminal, the round loop, the status board, and all five must-ship rounds in play order: Trojan (x-ray the gift horse), MFA fatigue (the push flood), AiTM (the paddle-relay classroom court), Infostealer (the train-platform pickpocket) and Worm → Botnet (the segment grid).

## Build

From `games/ITshopOfHorrors`:

- `npm run dev:ep2` — Vite, with this folder as the root. Dev only: `?round=mfa` (or `aitm`, `infostealer`, `worm`) starts the queue at that ticket, and `window.__ep2` exposes each pane's sim for test scripts.
- `npm run build:ep2` — typecheck, bundle, write `../episode2.html`. The release script fails if `__ep2` leaks into the build.

`npm run build` is Episode 1, including the shift check. Do not point it here.

## Layout

- `src/App.tsx` — the round loop, terminal verbs, and which pane is mounted.
- `src/game/rounds.ts` — every ticket, vendor, intel line, lesson card, win and lose line, and `helpFor`.
- `src/game/feel.ts` — console time (`CONSOLE_TIME`), the shared focus helpers, and `PaneProps` (the props every console-verb pane takes).
- `src/game/worm.ts` — pure grid logic for the Worm round. Tuning knobs at the top.
- `src/components/Inbound.tsx` (Trojan), `PhoneFlood.tsx` (MFA), `NotePass.tsx` (AiTM), `TrainStation.tsx` (Infostealer), `WormGrid.tsx` (Worm) — one canvas pane each, with tuning knobs at the top of each file.
- New panes that take console verbs use `PaneProps` and get a row in `PANE_ROUNDS` in `App.tsx` (arm verb, forwarded verbs, accept/deny/arm lines).

## Rules

- No API keys. No paid assets. Google Fonts are fine.
- One committed HTML file, because GitHub Pages does not build.
- Every vendor in this slice is hostile (`legit: false`). A real vendor is a later cut.
- Infects: Trojan → WORKSTATION, MFA → IDENTITY, AiTM → MAIL, Infostealer → T3, Worm → FILES. The infection threshold is 3 red systems, or the T3, so losing the Infostealer alone reaches it.
- **Console time:** during a fight, Tab (or Esc from the console) flips between the console and the field, and the field runs at `CONSOLE_TIME` while the console has focus. Every new pane scales its `dt` by it and ignores keys typed into the console (`typingInTerminal`). The first fight of a session teaches it once.
- No strobing: dips are single and at least 250 ms. Reduced motion drops shake, pulses and dips.
- No Episode 1 tint, no games-index card, no itch copy, and no sound in this slice.
- The worm round carries an approved easter egg (`reaper`, see the plan). Keep its console signature.
