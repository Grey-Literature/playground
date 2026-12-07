# Mission log — Episode 2

Each interaction with the tools is a coding mission. What I tried, what I learned, where the game stands.
`AI-LOG.md` is the machine transcript (hooks). `LOGBOOK.md` is the Honest AI Jam reflection. This file is mine — the learning practice.

## 2026-12-06 (America/Chicago) · Mission: Cursor Project kickoff

Intimidated, but in. First real Cursor Project session on Episode 2, running on the self-hosted worker (Morpheus). Goal tonight wasn't to ship code for AiTM — it was to get oriented, lock what stays locked, and set up the creative-direction pass.

**Where the game is**
- Episode 1 stays locked. Don't touch `src/` or `itshopofhorrors.html`.
- Mini-game 1 (Trojan / inbound Asteroids-style pane) is done enough to play: ticket + vendor on the left console, gift horse on the right, `defend` arms the ship, seal or contain, then still fix the slow workstation with `cpu add`.
- Mini-game 2 is AiTM next. Plan already sketches classroom note-passing; tonight is design questions, not implementation.

**What this mission was about**
- Spinning up a Cursor Project so the coordinator can ask up to ~10 creative questions about AiTM (arcade + terminal), without coding it yet.
- Figuring out which log is which: hooks vs jam answers vs this mission file.
- Learning the shape of Cursor Projects: cloud agents vs a local/self-hosted worker on my machine, shared project store, tasks the coordinator owns.

**What I'm learning about the tools**
- A Project isn't just a chat — it has a coordinator, workers, a task board, and a shared store. Workers do the assignment; the coordinator owns status and the question list.
- Self-hosted (Morpheus) means the agent runs against my real checkout. Cloud workers are different; same project idea, different where the code lives.
- Intimidating at first. The win is treating each session like a mission with a clear goal, then writing down what the tools taught me — not just what the game gained.

**Next**
- Answer the creative-direction questions when they land.
- Then build AiTM as the second arcade pane, plugged into the same terminal / queue / infection loop. No Episode 1 edits. No egg proposals until a substantial feature actually needs one.

## 2026-12-06 (America/Chicago) · Mission: AiTM build started

Creative direction locked. Building mini-game 2 now — Episode 1 still hands-off, Trojan stays as-is.

**Answers I locked**
1. Tone: same CRT menace; arcade metaphor matches the threat.
2. Terminal verbs: AiTM-specific (`seats` / `mark` / `passkey` / `pass`), not accept/deny/defend.
3. Win: spot the look-alike desk **and** passkey (both).
4. Lose: soft lesson card like Trojan; lamp = MAIL.
5. Difficulty: medium — tough but spotable without ITOps/ITSec.
6. Ticket: email that a made-up SaaS (Inkqueue) password expired; phishing reset portal.
7. Look: school notes / classroom note-passing inside the CRT bezel (not the Trojan void-field).
8. Order: AiTM next; Trojan complete.
9. Hostile-only this slice.
10. Scope: arcade + new verbs + ticket copy in one pass; iterate after.

**This mission**
- Wire `aitm` into `QUEUE` after trojan, new `NotePass` arcade, round→arcade switch in `App.tsx`.
- Learning: Cursor Project worker turning locked answers into a playable slice on the self-hosted checkout.

## 2026-12-07 (America/Chicago) · Note

Liked the first AiTM run — asked for next-level interactivity ideas in both the classroom pane and the CLI (proposal only, no build yet).

## 2026-12-07 (America/Chicago) · Note

Pivoted toward the paddle-relay / Pong brief in `episode2-initial-plan.md` (AiTM rewrite; interactivity-package pick on hold).

## 2026-12-07 (America/Chicago) · Mission: AiTM paddle relay

Direction locked — rewriting NotePass as the relay rally. Win = clean rally (pre- or post-unmask). `mark` assist-only. 3rd stamp → teaching beat then soft MAIL lose. Ep1/Trojan hands-off.

## 2026-12-07 (America/Chicago) · Note

Playtest: fix SERVER overflow / WAF-looking gates; arrows-only paddle so WASD doesn't eat `passkey` / `seats`.

## 2026-12-07 (America/Chicago) · Note

Playtest: harden AiTM copier chase (less lag, stickier mirror, faster ramp, wider reach after stamp 1).

## 2026-12-07 (America/Chicago) · Note

Playtest: clean-Pong preamble (empty middle), AiTM inserts on a random desk mid-volley, continuous returns (no Space between hits).

## 2026-12-07 (America/Chicago) · Note

Playtest: AiTM must lure — secure-portal invite + glowing desk; block resists, accept follows; ignored lure still inserts.
