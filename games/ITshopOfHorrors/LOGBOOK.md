# IT Shop of Horrors, Episode 2: AI logbook

Five questions from the Honest AI Jam, as noted on Nov 27. Check the wording against the jam page before you submit.
Run `node .agent-hooks/log-event.mjs report` for a head start, then write the answers in your own words.
AI-LOG.md is the raw record; link to it here.

## 1. Tools

<!-- Every AI tool you used and what for. The report lists the agents and models the hooks saw;
     add anything they can't see (image or sound generators, other chats, Ep1 work you reused). -->

     ### Other roles
     - Claude Opus 5.5 (via Claude Duet) - Technical and creative advisor; Helped draft the initial plan

## 2. Who made the code

<!-- Who wrote what. The report gives commits by author and co-author, and turns per agent.
     List any Episode 1 engine code you carried over. -->

     ### Code Agents
     - Grok 4.7 (via Grok CLI) - Primary game code
     - Claude Opus 5.5 (via Claude Code)- Hooks
     - Gemini 4 Nano (via Antigravity IDE) - Correcting syntax errors introduced by human. Answering quick questions on how to make something happen.

## 3. Who made the art and sound

<!-- The hooks don't track this. Fill it in. -->

## 4. Three decisions you made

<!-- Your calls, not the AI's. The report collects every "decision:" line. Pick three. -->

1. To use Hooks to record the agents' activities.
2. Concept design to be a terminal simulation game with mini games and a story line that's a sequel to IT Shope of Horrors Episode 1. I also made the decision to make it semi-educational.
3. Use this to familiarize myself with Grok's capabilities, limitations, and behaviors while collaborating creatively w/in code.

## 5. One thing AI got wrong

<!-- The report collects every "wrong:" line. Pick one and say how you caught it. -->

1. I wouldn't really say "wrong" because the code works. However, it drives me nuts when the agents format in long single lines vs breaking it up. This practice makes it incredibly difficult to modify the files from a human perspective. I had Grok fix it pointing out specifically which lines I had a problem with.
