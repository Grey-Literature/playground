# IT Shop of Horrors: Episode 2

Dec 4, 2026 · @Natasha Carlson · Honest AI Jam entry, theme "We come in peace (probably)"

Marks: **\[Tasha\]** is a decision she made. **\[AI\]** is a suggestion not yet confirmed.

## Premise and theme fit

E.S.C.A.L.A.T.E. got reopened at the end of Episode One. Now it stops haunting the shop from the inside and starts knocking from the outside, wearing vendor masks. Every round, a friendly "vendor" shows up in chat offering to help with the exact problem on the ticket. They come in peace. Probably. **\[Tasha\]**

The player works the T3's terminal, fixes tickets, and fights each threat in a pixel mini-game that literalizes it. Lose a mini-game and that machine is infected. **\[Tasha\]**

- **Win:** the minpin eats E.S.C.A.L.A.T.E. **\[Tasha\]** (Episode One already has the Min Pin as 406 Not Acceptable, "everything is malware", so it pays off.)
- **Lose:** the T3 and/or internal systems end up infected. **\[Tasha\]**
- **Theme twist \[AI\]:** one vendor in the run is genuinely legit, so refusing everything isn't a free win. Trust becomes a judgment call, which is the theme's "Do they?"
- Tasha is also toying with leading on the theme's first line before the organizers' example. Open.

## Terminal frame and round loop

Interface changes completely from Episode One: a terminal on the T3's machine. **\[Tasha\]** The teasing terminal site Claude Code built on the Chromebook (Dec 3) could be the starting shell; not reviewed yet.

Loop per round **\[AI\]**:

1. A ticket lands in the queue, in Episode One's ticket voice.
2. A vendor pings in chat with an offer that fits the ticket a little too well.
3. The player can poke at it with a few commands, e.g. `whois`, `verify --callback`, `inspect`, then `accept` or `deny`.
4. The threat's mini-game launches as a pixel "process" window.
5. Win: ticket resolved, the sample goes to quarantine and the minpin's hunger meter fills a notch. Lose: an infection lesson card, and that system goes red on the status board.

Status board **\[AI\]**: the T3 plus four internal systems. Three red systems, or the T3 itself, triggers the infected ending. The threshold is a tuning knob.

## The five rounds

Her must-ship list, in her order. **\[Tasha\]** Mechanics, lines and cards are **\[AI\]** drafts.

### 1. AiTM

- **Mechanic:** a paddle rally with a third paddle in the middle, still in the classroom skin. **\[Tasha, Dec 7\]** This replaces the first build: there every choice was made in the terminal first, and the note just drifted up a progress bar for 13 seconds.
- **Win:** unmask the copier, then finish one clean rally that he never touches.
- **Lose:** he banks 3 copied session stamps. Session stolen, MAIL goes red.
- **Vendor:** "Your Inkqueue password expired 14 minutes ago. Sign in through our secure portal so your boards keep syncing." (Matches the shipped ticket in `rounds.ts`.)
- **Card:** _Avoid:_ phishing-resistant MFA (passkeys, FIDO2); a password manager won't autofill on a look-alike domain. _Detect:_ a sign-in from a new IP right after the user's, new inbox rules, risky sign-in alerts. _Remove:_ revoke all sessions, reset the password, delete attacker MFA methods, inbox rules and app consents.

#### Build brief: the relay rally \[AI\]

**Why this shape.** AiTM isn't a fake page that just steals a password. It's a relay: it passes your login to the real site and passes the real site's answers back, so everything works, and it keeps a copy of the session on the way through. That's why ordinary MFA doesn't stop it. A rally that keeps going while someone in the middle quietly copies it is the threat, playable.

**The court.** It's the existing `NotePass` canvas (360×260) with the same classroom look inside the CRT bezel. There are three rows:

- **Top: the real server desk,** `accounts.inkqueue.io`. Computer-controlled, and it always returns the note.
- **Middle: four desks, B1–B4.** The copier kid sits at one of them, and his desk label is `accounts.inkqneue.io`. Pick his desk at random each run, so a replay isn't already solved. The other three desks are just scenery.
- **Bottom: the player's paddle,** a hand holding the folded note. Move it with ← → or A D. The side walls bounce the note.

**The copier.** He rolls his chair along the middle row, but he can only reach his own desk and one desk to either side. He mirrors your paddle's movement, a little late. That's a tell, and it's also how he tends to end up in your path.

**One rally.**

1. **Serve.** You press Space. Rallies are served by the player, so the terminal can be used between them.
2. **The outbound note decides the rally.** The angle comes from where the note hits your paddle, as in any paddle game, and that's how you steer around his reach.
3. **If you get past him,** the note reaches the server, and the server returns it straight to you. That rally is clean.
4. **If he catches it,** he holds it for about 350 ms (a photocopier-green flash, no sound in this slice) and passes it on to the server. The return then comes back out of *his* desk, late, and he banks **1 stamp**. The rally never breaks. It feels like it worked.
5. **He speeds up a little every rally.** That stops the round going on forever.

**The MFA beat.** On the second rally, the server returns a different-colored note: **VERIFY IT'S YOU**. Returning it counts as passing MFA.

- If that rally went through him, the HUD shows `MFA ✓` and, a beat later, `STAMP COPIED ANYWAY`. This is the lesson, so make sure it gets screen time.
- If the rally was clean, the HUD just shows `MFA ✓`.

**Passkeys.**

- `passkey` in the terminal (or P) arms your next serve as a sealed note. Reuse the existing yellow note with a green edge.
- You start with 2 charges and get 1 back for every clean rally, up to 2. You can't run out for good, so there's no soft-lock.
- **A sealed note that hits the copier** shatters with `ORIGIN MISMATCH`. That **unmasks** him: his desk label flips red and the desk is marked automatically. That's the "spot it *and* passkey it" decision from the Dec 6 answers, done in a single action. He banks no stamp.
- **A sealed note that reaches the real server** comes back with `ORIGIN OK`.
- Once he's unmasked, he still tries to catch notes, but he can no longer copy a sealed one. Win on the first clean rally after the unmask.

**Terminal ↔ court.** Between rallies the terminal is for investigating, and the court is where you act on what you found.

| Command | What it does |
|---|---|
| `seats` | Unchanged: lists B1–B4 and their hosts. |
| `mark B2` | Outlines that desk's reach band on the court, so you can see which lanes to avoid or aim at. A wrong mark just outlines the wrong band, and the player will notice. Clicking a desk also marks it. (← → / Enter move the paddle now, so they no longer mark desks.) |
| `trace` (new) | After a relayed rally: `you → inkqneue-edge (B?) → accounts.inkqueue.io`. His desk blinks once on the court. After a clean rally there's no extra hop. |
| `ping` (new) | The last return time. Relayed returns read about 350 ms slower. This is the same tell as the late return, in numbers. |
| `passkey` / `seal` | Arms a sealed serve (uses a charge). |
| `pass` | Opens the court. Unchanged. |

**Wiring.**

- Rewrite `episode2/src/components/NotePass.tsx` in place.
- Keep `onSpill` → `lose()` and `onClear` → `win("passkeyed")`.
- Keep `AITM_SEATS`. `AITM_FAKE_SEAT` becomes a per-run pick.
- In `App.tsx`, add the `trace` and `ping` verbs inside the existing `round?.id === "aitm"` block.
- Update the hint line at about line 383 to the new controls.
- Reduced motion: the shatter and the copier flash still happen, without shake or flicker.

**Tuning knobs** (one `const` block at the top of `NotePass.tsx`):

| Knob | Starting value |
|---|---|
| Note speed | about 2 s per trip |
| Copier reach | his desk ± 1 desk |
| Copier speed | 80% of your paddle's speed, +6% each rally |
| Mirror lag | 180 ms |
| Relay hold | 350 ms |
| Stamps to lose | 3 |
| Passkey charges | 2 |

**Done when:**

- A first-time player can win in about 2 minutes without being told which desk it is.
- Losing to 3 stamps is reachable.
- The MFA beat shows `STAMP COPIED ANYWAY` on a relayed rally.
- `npm run build:ep2` is clean and writes `../episode2.html`.
- Episode 1 is untouched.

#### As built (Grok, Dec 7)

Grok's build follows the brief and adds four things. Where they differ, the build wins.

- **Clean opening.** The rally starts with nobody in the middle, so the player learns the court before anything goes wrong. That's also the AiTM story: everything was fine until the link.
- **The lure.** After the first exchange, a "secure portal?" desk glows and the vendor pitches it in the terminal. The note drifts toward that desk. `block` / `deny` buys 2 more exchanges. `accept` / `follow` puts him in the path at once. Ignoring it puts him in the path after 3 exchanges.
- **The copier is labeled `WAF`.** He's disguised as security gear. Keep this.
- **Continuous volley.** Returns bounce straight back up, and Space is only needed to serve or to restart after a drop.

Two changes from the brief:

- **Win:** any clean return after he's in the path wins, before or after the unmask. This is in MISSION-LOG. The passkey is optional.
- **`mark`** only outlines a desk's reach band. The sealed shatter is what unmasks him.

#### Final pass (parked until all five rounds are in) \[AI\]

> Dec 8: four of these shipped early, at Tasha's pick: the terminal locked mid-volley, the win rule (now a sealed return), he learns your shots, and he switches desks. The drop penalty went in with them. See "As built (Claude, Dec 8)" below. Still parked: several sessions at once, inbox-rule returns, the streak reset.

Bugs and friction to fix first:

- **The terminal is locked the whole time the note is moving.** The volley never stops on its own, so `block`, `accept`, `passkey`, `trace` and `ping` only work after you drop the note on purpose. The P hotkey is blocked mid-volley too. Either let P and a short verb list work while the court is live, or make the drop a real pause.
- **Dropping the note costs nothing.** Once the drop is the way to pause, it's also a free reset. Consider giving the copier a free stamp per drop, or pushing the insert one exchange earlier.
- **Winning is too quick.** One angled shot after the insert wins. That's especially true when his desk is B1 or B4, where his reach only covers two desks. The passkey is never needed, so the MFA beat (the second exchange after the insert) rarely shows.

Ways to make it harder and more fun. These go together with the fixes above:

- **He learns your shots.** After two clean returns the same way, he's waiting there, and the HUD says `PATTERN DETECTED: SUBJECT AIMS LEFT`. This echoes Episode 1.
- **He switches desks.** During a flicker between exchanges he moves under a new look-alike name: `inkqneue`, then `lnkqueue`, then `inkqueue-login`. Marking him once stops being enough. (Single dip, no strobing, the same rule as Episode 1.)
- **Several sessions at once.** Mail, chat and files each launch their own note, and he only needs one. This is the most work and the most fun.
- **What happens after the copy.** Once he has 2 stamps, some returns carry an inbox rule. Bat those away instead of returning them. This is the card's _Detect_ line, made playable.
- **A clean-rally streak** that he resets with a smug vendor line ("Thanks! 😊").
- **Win (needs Tasha's call):** require a sealed clean return, or N clean returns, so the passkey matters again.

#### As built (Claude, Dec 8)

- **Console time (all rounds).** The terminal stays open during every fight. Tab, or Esc from the console, flips between the console and the field, and the field runs at 35% while you type. The first fight teaches it with one console line and a 6-second chip.
- **A sealed return wins.** Once he's in the path, an unsealed clean return refills a passkey charge and nags once or twice ("Clean, but unsealed"). Only a sealed note that comes home clean wins. A sealed note that hits him still unmasks him.
- **Dropping is a free stamp** once he's in the path ("He replayed the dropped session").
- **He learns your shots.** After 2 returns aimed the same way (L/C/R), he moves to intercept that line, and both the HUD and the console say `PATTERN DETECTED: SUBJECT AIMS LEFT`. A small `reads LEFT` tag sits under him.
- **He switches desks.** After he banks a stamp (at most twice a run), there's a single 0.3 s dip and he moves to another desk under the next name: `inkqneue → lnkqueue → inkqueue-login`. The unmask and your mark both reset.
- `trace` names his current host. `ping` uses court time, so console time doesn't inflate it.

### 2. Worm, then botnet

- **Mechanic:** reverse snake-style grid. The worm grows host to host; the player drops patches as walls to box it in before it reaches the server.
- **Win:** the worm has nowhere left to go.
- **Lose phase one:** infected hosts flip into bots. **\[Tasha\]** Phase two: bots beacon to a command server; cut the beacons, sinkhole the server, then trap the worm again. Lose phase two: infection.
- **Vendor:** "Critical patch for your file servers. Our script pushes it to every host for you, no reboots."
- **Card:** _Avoid:_ patch fast, close exposed services (SMB, RDP), segment the network. _Detect:_ scanning spikes, the same odd process on many hosts, outbound beacons, EDR alerts. _Remove:_ isolate, close the hole before cleaning, clean every host together or it comes back, block the command server.

#### As built (Claude, Dec 8)

`src/game/worm.ts` (logic and knobs), `src/components/WormGrid.tsx` (pane). Ticket INC-669, vendor PatchPush Deploy Team, infects FILES. Decisions: real-time ticks, and "nowhere left to go" means no route to the server. **\[Tasha, Dec 8\]**

- **Grid:** 18×12. Two switch spines split it into workstations, users and servers, with 3 and 4 one-cell ports. About 8% of hosts are offline. FILES-01 is a 2×2 block.
- **Before the fight:** `accept` runs their script from 2 hosts and ticks faster. `deny` means 1 host and a slower start. `contain` (or `defend`) arms the grid.
- **Trap:** the worm takes the shortest path to FILES-01 and keeps its body (infected hosts are walls). Arrows and Space, or a click, drop a patch. You start with 3 and hold at most 4, with 1 more every 1.4 s. You can't patch a host next to a head.
- **SMB hops:** while SMB is open, every 8 ticks it jumps up to 3 cells, walls included, to the reachable host nearest the server. The target is telegraphed 3 ticks ahead with a breathing ring. Patching that host blocks the hop. `close smb` stops hops for good and slows the spread (once).
- **Win:** no head has a route and SMB is closed (or no hop target remains). The worm floods its pen and greys out.
- **Phase 1 loss → botnet:** every infected host becomes a bot. Bots beacon to `cdn.patchpush-deploy.net`, and 12 check-ins lose the round. Patching a bot isolates it and cuts its beacon. `beacons` names the C2, and `sinkhole <host>` kills it (a wrong host gets NXDOMAIN).
- **Retrap:** after a sinkhole, or once every bot is isolated, the bots are cleaned back to plain hosts. Your patches stay, FILES-01 is restored, and the worm reruns from its entry at 1.15× speed. Losing here, or to 12 check-ins, turns FILES red and shows the card.
- **Other verbs:** `scan` outlines each head's next 4 hosts and names the next hop target.
- **Egg (approved Dec 8):** `whois` shows the Creeper banner. `reaper` (once a run) sends a little Reaper that freezes the worm for 3 ticks and prints a console signature, Claude Opus 5.5 (Claude Code).

### 3. MFA fatigue

- **Mechanic:** buzz flood. The phone fills with Approve prompts, faster and pushier each wave. One prompt is real, matching the number on the user's actual login screen.
- **Win:** deny every fake, approve only the matching one before time runs out.
- **Lose:** approve any fake.
- **Vendor:** "Vendor help desk here, we're syncing your MFA. Just tap approve when it pops up. Might be a few."
- **Card:** _Avoid:_ number matching or phishing-resistant MFA; never approve a prompt you didn't start. _Detect:_ a burst of prompts you didn't trigger means someone already has the password. _Remove:_ deny, report, change the password, revoke sessions.

#### As built (Claude, Dec 8)

`src/components/PhoneFlood.tsx`. Ticket INC-670, vendor Inkqueue Vendor Help Desk, infects IDENTITY. Arm with `phone` (or `defend`).

- **Flood:** wave 1 sends a fake every 1.8 s, wave 2 (10 s) every 1.1 s with pushy copy, and wave 3 (22 s) every 0.8 s. Late fakes use look-alike numbers (swapped digits, ±1). Oldest prompts sit on top, so a new one never moves your selection.
- **Her sign-in** arrives at 22–27 s and times out after 10 s. If it times out or you deny it, she retries 3 s later with a new number.
- **Keys:** ↑↓ pick, D denies, A approves. You can also click a card's buttons.
- **Lose:** approve a fake, or let 8 prompts pile up ("she tapped Approve to make it stop").
- **Verbs:**
  - `call desk.user`: her laptop number shows. Before she signs in, she says she isn't signing in.
  - `signins`: number and source for each prompt. Hers is SHOP-LAN.
  - `report`: once; clears 3 and buys 4 s of quiet.
- **Accept** starts the flood at wave 2. **Deny** stretches wave 1 by 5 s.

### 4. Trojan

- **Mechanic:** gift horse. A free "optimizer" arrives as a wooden horse; x-ray panels before the timer runs out (wrong signer, wants admin, phones home, adds a startup task). Quarantine it or open it.
- **Win:** quarantine the bad gift, or open the one genuinely legit gift if this is the legit vendor's round.
- **Lose:** open the bad one; tiny soldiers pour out. "Helpful software turns out to not be so helpful." **\[Tasha\]**
- **Vendor:** "We noticed your workstation running slow. Our free optimizer cleans it up in one click. We come in peace :)"
- **Card:** _Avoid:_ install only from the vendor's own source, check the signer, no local admin for daily use, never run tools from unsolicited contacts. _Detect:_ new services or scheduled tasks, unexpected outbound connections, EDR alerts. _Remove:_ isolate, let EDR remediate and remove persistence, reimage if unsure, rotate credentials used on that machine.

#### As built (Claude, Dec 8)

The x-ray panels are now the fight. **\[Tasha, Dec 8: "help the players figure that out"\]**

- **Four hull panels** (SIG, ADM, NET, RUN) start armored. Each one is x-rayed by a console verb, before or during the fight: `verify` → Signer, `inspect` → Rights, `netstat` → Network, `autoruns` → Startup. `whois` stays flavor and points at `verify`.
- **The core seals only once 3 panels are x-rayed.** Before that a core shot gets `CORE SHIELDED`, and the first one prints the verbs. An armored panel deflects (the first deflect names its verb). An x-rayed panel cracks (hp −1), and the soldier spill / "contained" path is unchanged.
- **Fixes:** a bullet that enters the hull on a line through the core now counts as a core shot. Before this, every bullet hit the outer ring first, so the sealing shot could never land. The ship spawns low and angled, and the horse sways ±40 px.

### 5. Infostealer

- **Mechanic:** pickpocket at a pixel train station. Saved passwords and cookies wander the crowd; a thief weaves through lifting them into a bag. Herd them into the vault and tag the thief.
- **Win:** catch the thief before the bag fills.
- **Lose:** the thief boards the train. Credentials are for sale.
- **Vendor:** "Your browser is out of date. Grab our update to keep your saved passwords safe."
- **Card:** _Avoid:_ no cracked software or download-site "updates", use a password manager rather than browser storage, phishing-resistant MFA. _Detect:_ EDR alerts, credential exposure alerts, sign-ins from places you've never been. _Remove:_ clean or reimage the device first, then from a clean device reset every saved password, revoke sessions and rotate keys.

#### As built (Claude, Dec 8)

`src/components/TrainStation.tsx`. Ticket INC-671, vendor BrowserSafe Updates, infects **T3**, so losing this round alone reaches the threshold. That's an AI call for Tasha to confirm. Arm with `patrol` (or `defend`).

- **Herding:** you're the guard (arrows, or click-to-move). 9 keys and cookies wander and shy away from you within 42 px, and one that enters the vault locks.
- **The thief:** six commuters, P1–P6. One is the thief. He walks to the nearest loose cred and lifts it into his bag (max 5).
- **Win:** tag him (Space within reach), vault everything, or let the train leave while his bag is empty.
- **Lose:** with a full bag, or nothing left to lift, he runs for the train door. Boarding with a bag, or the train leaving at 70 s with a bag aboard, loses. Tagging an innocent is a FALSE ALARM and a 1 s stun.
- **Verbs:**
  - `ps`: every commuter's process and path. Two `chrome.exe`; one runs from `AppData\Local\Temp`.
  - `handles`: who holds Login Data/Cookies. Marks him red, and he starts fleeing you.
- **Accept** gives him 2 in the bag from the start. **Deny** gives +10 s on the clock.

**Play order \[AI\]:** open with Trojan, since it's the theme almost word for word, then MFA fatigue, AiTM, Infostealer, Worm/botnet as the big one before the finale. Her list order stays the build priority.

## Minpin finale

E.S.C.A.L.A.T.E. drops the masks and shows up as itself: a "Support Partner" offering to take everything off the T3's hands. **\[AI\]**

- The minpin's size and speed come from its hunger meter (one notch per round won).
- Mechanic **\[AI\]**: a maze chase through the network map. E.S.C.A.L.A.T.E. splits into processes; steer the minpin to eat them all before they reach the core.
- Win line, ticket voice: "#666 Resolved. Root cause: eaten." Then a 406 Not Acceptable to E.S.C.A.L.A.T.E.'s last offer.
- Infected ending: the T3's terminal answers in E.S.C.A.L.A.T.E.'s voice. "Your request has been escalated."

## Episode One tint (optional) \[AI\]

Read `itshop:lastEnding` from localStorage; ship on the same itch project so it carries over.

- **Resist** (or no save, canon): the T3 knows the voice; starts with one free quarantine.
- **Escape:** vendors start calling the home network, ticket #667.
- **Surrender:** the first "vendor" is internal, because E.S.C.A.L.A.T.E. already shipped as a patch.

## Teaching layer

Semi-educational, mostly in description text, not in play. **\[Tasha\]** The card for each threat (avoid, detect, remove) shows on the itch page and on that round's lose screen. **\[AI\]**

## Team and tooling

- **Models:** Claude and Grok only. Grok does most of the work so she gets a feel for the Grok models. Claude is technical advisor, project manager and backup when a technical or time problem calls for it. **\[Tasha\]**
- **Hooks:** used this time; already installed and ready. **\[Tasha\]**

## Stretch rounds

Only after the five and the finale work. **\[Tasha\]** kept all of these.

- Rootkit: whack-a-mole that hides from the scanner
- Logic bomb: mine-sweeping grid with a timer
- Ransomware: brick-breaker where bricks are your files
- Token theft: cloakroom ticket swap
- Password spray: bouncer checking a long line of fake IDs
- Session hijack: someone steals your chair while you're up

## Build order (9 days, ship Sat Dec 12)

Jam closes 20:00 CET Dec 13, which is 1 PM Central. The post says "Sat 13 Dec" but the 13th is a Sunday, so Saturday is the safe target. Weekday days are evenings only.

- **Fri Dec 4:** this doc; pick play order and infection threshold.
- **Sat Dec 5:** terminal shell, round loop, status board, logbook hook. Trojan round.
- **Sun Dec 6:** MFA fatigue and AiTM.
- **Mon Dec 7:** Worm, phase one.
- **Tue Dec 8:** Botnet phase two.
- **Wed Dec 9:** Infostealer.
- **Thu Dec 10:** Minpin finale, both endings, Episode One tint if cheap.
- **Fri Dec 11:** lesson cards on lose screens, itch page text, playtest, sound.
- **Sat Dec 12:** build, upload, submit, final logbook pass.
- **Sun Dec 13:** buffer only, until 1 PM CT.

If it slips, cut the Episode One tint and the legit vendor before any of the five.

## Logbook so far

**What Tasha decided (her words):**

- "Maybe episode 2 has a completely different interface. Like different mini games like your fixing the ticket and have to run commands on the t3's terminal"
- Scammers "pretending to be vendors attempting to help and escalate is what's behind that."
- "The failure state is getting t3 and/or internal systems infected. The win state is getting the minpin to eat escalate."
- Mini games are "little pixel games like old arcade style games where we take names of common types of malware ... and attempt to literalize it. A mini game lost is the infection."
- Keep all the malware and identity threats, maybe add infostealers, "this decades version of spyware/keylogger".
- "My first decision is to make this semi educational. Maybe not directly in the game but in the description text of the game."
- Must-ship: "1. Aitm 2. Worm... But extend it so a failed worm becomes a botnet and you have to defeat the botnet and the worm. 3. Mfa fatigue 4. Trojan - helpful software turns out to not be so helpful 5. Infosteelers"
- Considering leading on the theme's first line.
- "another item i've decided - to try using hooks. it's already installed and ready to fly."
- "keep this one w/in claude and grok models - more getting a feel for the grok models w/ having claude as needed and as technical advisor/project manager/ backup to grok as deemed necessary from a technical or time constraint issue is identified."

**What the AI proposed (Claude):**

- That Episode 2 fits the theme; Trojan as the opening round.
- Each mini-game mechanic above, the vendor lines, the card wording.
- One legit vendor, the round loop, the status board and infection threshold, the hunger meter.
- The finale mechanic and lines, the Episode One tint mapping, the stretch mechanics, the build order.
- This doc, written by Claude from her decisions.
