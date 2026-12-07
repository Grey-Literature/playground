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
