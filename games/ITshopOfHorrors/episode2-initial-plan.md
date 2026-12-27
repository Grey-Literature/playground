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

- **Mechanic:** classroom note-passing. The user passes a login note to the "server" across three rows of desks; the kid in the middle row photocopies notes and keeps the session stamp.
- **Win:** deliver the notes with the copier never touching one, by spotting the fake seat (address one letter off) or sealing the note with a passkey that only opens at the real desk.
- **Lose:** the copier gets a stamped copy. Session stolen, infection.
- **Vendor:** "Your 365 session expired. Sign in through our secure portal so your mail keeps flowing."
- **Card:** _Avoid:_ phishing-resistant MFA (passkeys, FIDO2); a password manager won't autofill on a look-alike domain. _Detect:_ a sign-in from a new IP right after the user's, new inbox rules, risky sign-in alerts. _Remove:_ revoke all sessions, reset the password, delete attacker MFA methods, inbox rules and app consents.

### 2. Worm, then botnet

- **Mechanic:** reverse snake-style grid. The worm grows host to host; the player drops patches as walls to box it in before it reaches the server.
- **Win:** the worm has nowhere left to go.
- **Lose phase one:** infected hosts flip into bots. **\[Tasha\]** Phase two: bots beacon to a command server; cut the beacons, sinkhole the server, then trap the worm again. Lose phase two: infection.
- **Vendor:** "Critical patch for your file servers. Our script pushes it to every host for you, no reboots."
- **Card:** _Avoid:_ patch fast, close exposed services (SMB, RDP), segment the network. _Detect:_ scanning spikes, the same odd process on many hosts, outbound beacons, EDR alerts. _Remove:_ isolate, close the hole before cleaning, clean every host together or it comes back, block the command server.

### 3. MFA fatigue

- **Mechanic:** buzz flood. The phone fills with Approve prompts, faster and pushier each wave. One prompt is real, matching the number on the user's actual login screen.
- **Win:** deny every fake, approve only the matching one before time runs out.
- **Lose:** approve any fake.
- **Vendor:** "Vendor help desk here, we're syncing your MFA. Just tap approve when it pops up. Might be a few."
- **Card:** _Avoid:_ number matching or phishing-resistant MFA; never approve a prompt you didn't start. _Detect:_ a burst of prompts you didn't trigger means someone already has the password. _Remove:_ deny, report, change the password, revoke sessions.

### 4. Trojan

- **Mechanic:** gift horse. A free "optimizer" arrives as a wooden horse; x-ray panels before the timer runs out (wrong signer, wants admin, phones home, adds a startup task). Quarantine it or open it.
- **Win:** quarantine the bad gift, or open the one genuinely legit gift if this is the legit vendor's round.
- **Lose:** open the bad one; tiny soldiers pour out. "Helpful software turns out to not be so helpful." **\[Tasha\]**
- **Vendor:** "We noticed your workstation running slow. Our free optimizer cleans it up in one click. We come in peace :)"
- **Card:** _Avoid:_ install only from the vendor's own source, check the signer, no local admin for daily use, never run tools from unsolicited contacts. _Detect:_ new services or scheduled tasks, unexpected outbound connections, EDR alerts. _Remove:_ isolate, let EDR remediate and remove persistence, reimage if unsure, rotate credentials used on that machine.

### 5. Infostealer

- **Mechanic:** pickpocket at a pixel train station. Saved passwords and cookies wander the crowd; a thief weaves through lifting them into a bag. Herd them into the vault and tag the thief.
- **Win:** catch the thief before the bag fills.
- **Lose:** the thief boards the train. Credentials are for sale.
- **Vendor:** "Your browser is out of date. Grab our update to keep your saved passwords safe."
- **Card:** _Avoid:_ no cracked software or download-site "updates", use a password manager rather than browser storage, phishing-resistant MFA. _Detect:_ EDR alerts, credential exposure alerts, sign-ins from places you've never been. _Remove:_ clean or reimage the device first, then from a clean device reset every saved password, revoke sessions and rotate keys.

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
