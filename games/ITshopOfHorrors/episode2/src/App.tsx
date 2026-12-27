import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Inbound, { type InboundStatus, type KillHow } from "@/components/Inbound";
import LessonCard from "@/components/LessonCard";
import NotePass, { type CourtTelemetry } from "@/components/NotePass";
import StatusBoard from "@/components/StatusBoard";
import Terminal from "@/components/Terminal";
import PhoneFlood from "@/components/PhoneFlood";
import TrainStation from "@/components/TrainStation";
import WormGrid from "@/components/WormGrid";
import { breached } from "@/game/containment";
import { blurConsole, focusConsole, prefersReduced, TAB_HINT_MS, type ArcadeCmd, type StartMode } from "@/game/feel";
import {
  AITM_SEATS,
  CORE_OPENS_AT,
  cpuAddedLines,
  handoffScript,
  helpFor,
  introScript,
  loseLines,
  pace,
  QUEUE,
  ROUNDS,
  seatsListing,
  TAB_LESSON,
  TROJAN_XRAY,
  vmLines,
  winLines,
} from "@/game/rounds";
import { line, lines, SYSTEMS, type LineKind, type LogDraft, type LogLine, type Round, type SystemId } from "@/game/types";

type Phase = "intro" | "terminal" | "arcade" | "lesson";
type WinHow = KillHow | "passkeyed";

/**
 * Rounds whose pane takes console verbs (PaneProps). Each has an arm verb
 * (defend always works too), the verbs it forwards to the pane, which of
 * those need the pane armed first, and the lines for accept / deny / arm.
 */
type PaneRound = {
  arm: string;
  verbs: Set<string>;
  needsArm: Set<string>;
  accepted: string;
  denied: string;
  armed: string[];
  controls: string;
};
const PANE_ROUNDS: Record<string, PaneRound> = {
  worm: {
    arm: "contain",
    verbs: new Set(["scan", "close", "beacons", "sinkhole", "reaper"]),
    needsArm: new Set(["scan", "close", "beacons", "sinkhole"]),
    accepted: "ACCEPTED. Their script ran from two hosts at once. contain to arm the grid.",
    denied: "DENIED. The chat is closed. One host already ran the script. contain to arm the grid.",
    armed: [
      "GRID ARMED. It's heading for FILES-01. Arrows move the cursor; Space or a click drops a patch.",
      "Cut every path to the server. You can't patch a host it's already probing. scan shows its next moves.",
    ],
    controls: "arrows + Space, or click: patch",
  },
  mfa: {
    arm: "phone",
    verbs: new Set(["call", "signins", "report"]),
    needsArm: new Set(),
    accepted: "ACCEPTED. 'Sync started.' Her phone is already buzzing hard. phone to open the authenticator.",
    denied: "DENIED. The chat is closed. They still have her password. phone to open the authenticator.",
    armed: [
      "AUTHENTICATOR OPEN. ↑↓ pick a prompt, D denies, A approves.",
      "One of these will be her real sign-in. call desk.user and she'll read you her number.",
    ],
    controls: "↑↓ pick · D deny · A approve",
  },
  infostealer: {
    arm: "patrol",
    verbs: new Set(["ps", "handles"]),
    needsArm: new Set(),
    accepted: "ACCEPTED. The 'update' ran. Something on the platform already has a full pocket. patrol to walk it.",
    denied: "DENIED. The download never ran, but something else on the box already did. The train is late. patrol to walk it.",
    armed: [
      "ON PATROL. Arrows or a click move you. Keys and cookies shy away from you: herd them into the vault.",
      "One commuter is lifting them. Space next to him tags him. ps and handles help you pick him out.",
    ],
    controls: "arrows / click move · Space tags",
  },
};
const PANE_VERBS = Object.values(PANE_ROUNDS).flatMap((r) => [r.arm, ...r.verbs]);

/** Dev only: ?round=worm starts the queue at that ticket. */
function startQueue(): string[] {
  if (import.meta.env.DEV) {
    const r = new URLSearchParams(window.location.search).get("round");
    if (r && QUEUE.includes(r)) return QUEUE.slice(QUEUE.indexOf(r));
  }
  return QUEUE;
}

export default function App() {
  const [initialQueue] = useState(startQueue);
  const first = ROUNDS[initialQueue[0]!];
  const script = useMemo(() => introScript(first), [first]);
  const reduced = useRef(prefersReduced());
  const [queue, setQueue] = useState<string[]>(initialQueue);
  const [infected, setInfected] = useState<SystemId[]>([]);
  const [hunger, setHunger] = useState(0);
  const [phase, setPhase] = useState<Phase>(() => (reduced.current ? "terminal" : "intro"));
  const [stepMs, setStepMs] = useState(1900);
  const [vcpu, setVcpu] = useState(1);
  const [cleared, setCleared] = useState(false);
  const [card, setCard] = useState<Round | null>(null);
  const [log, setLog] = useState<LogLine[]>(() => (reduced.current ? lines(introScript(first)) : []));
  const [tick, setTick] = useState(0);
  const [consoleFocus, setConsoleFocus] = useState(false);
  const [tabHint, setTabHint] = useState(false);
  const taughtTab = useRef(false);
  const [xray, setXray] = useState<string[]>([]);
  const xrayRef = useRef<string[]>([]);
  const [aitmMark, setAitmMark] = useState<string | null>(null);
  const [aitmSeal, setAitmSeal] = useState(false);
  const [lureResist, setLureResist] = useState(0);
  const [lureFollow, setLureFollow] = useState(0);
  const [startMode, setStartMode] = useState<StartMode>("ignored");
  const [arcadeCmd, setArcadeCmd] = useState<ArcadeCmd>({ n: 0, word: "", arg: "" });
  const [arcadeKey, setArcadeKey] = useState(0);
  const phaseRef = useRef<Phase>(reduced.current ? "terminal" : "intro");
  const cursor = useRef(reduced.current ? script.length : 0);
  const queueRef = useRef(queue);
  queueRef.current = queue;
  const vcpuRef = useRef(vcpu);
  vcpuRef.current = vcpu;
  const clearedRef = useRef(cleared);
  clearedRef.current = cleared;
  const aitmSealRef = useRef(aitmSeal);
  aitmSealRef.current = aitmSeal;
  const courtRef = useRef<CourtTelemetry | null>(null);

  const push = useCallback((rows: LogDraft[]) => {
    setLog((prev) => [...prev, ...rows.map((row) => line(row.kind, row.text))]);
  }, []);

  const offerId = queue[0];
  const offer = offerId ? ROUNDS[offerId] : undefined;
  const offerRef = useRef(offer);
  offerRef.current = offer;

  const resetRoundState = useCallback(() => {
    setAitmMark(null);
    setAitmSeal(false);
    aitmSealRef.current = false;
    setLureResist(0);
    setLureFollow(0);
    setXray([]);
    xrayRef.current = [];
    setStartMode("ignored");
    courtRef.current = null;
    setCleared(false);
    clearedRef.current = false;
    setStepMs(1900);
  }, []);

  const advanceQueue = useCallback(() => {
    resetRoundState();
    setArcadeKey((n) => n + 1);
    // Read the ref, not a setQueue updater: React may run the updater later,
    // which left the next ticket's handoff unprinted after a win.
    const next = queueRef.current.slice(1);
    queueRef.current = next;
    setQueue(next);
    const handed = next[0] ? ROUNDS[next[0]] : undefined;
    if (handed) push(handoffScript(handed));
  }, [push, resetRoundState]);

  useEffect(() => {
    if (phaseRef.current !== "intro") return;
    const row = script[cursor.current];
    if (!row) {
      phaseRef.current = "terminal";
      setPhase("terminal");
      return;
    }
    const id = window.setTimeout(() => {
      if (phaseRef.current !== "intro") return;
      cursor.current += 1;
      push([row]);
      if (cursor.current >= script.length) {
        phaseRef.current = "terminal";
        setPhase("terminal");
      } else {
        setTick((n) => n + 1);
      }
    }, cursor.current === 0 ? 360 : pace(row));
    return () => window.clearTimeout(id);
  }, [tick, script, push]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (phaseRef.current !== "intro") return;
      if (event.key !== "Enter" && event.key !== "Escape") return;
      event.preventDefault();
      const rest = script.slice(cursor.current);
      cursor.current = script.length;
      phaseRef.current = "terminal";
      if (rest.length) push(rest);
      setPhase("terminal");
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [script, push]);

  // Tab flips between the console and the field during a ticket.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== "Tab") return;
      if (phaseRef.current !== "terminal" && phaseRef.current !== "arcade") return;
      event.preventDefault();
      if (event.target instanceof HTMLInputElement) blurConsole();
      else focusConsole();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  /** Open a fight: hand the keys to the field, and teach Tab the first time. */
  const armArcade = useCallback((rows: LogDraft[]) => {
    phaseRef.current = "arcade";
    setPhase("arcade");
    push(rows);
    if (!taughtTab.current) {
      taughtTab.current = true;
      push([TAB_LESSON]);
      setTabHint(true);
      window.setTimeout(() => setTabHint(false), TAB_HINT_MS);
    }
    window.setTimeout(blurConsole, 0);
  }, [push]);

  const win = useCallback((how: WinHow) => {
    const round = offerRef.current;
    if (!round || phaseRef.current !== "arcade") return;
    phaseRef.current = "terminal";
    setPhase("terminal");
    setHunger((n) => Math.min(5, n + 1));
    window.setTimeout(focusConsole, 0);

    if (round.id === "trojan") {
      const cpuReady = vcpuRef.current >= 2;
      const moreQueued = queueRef.current.length > 1;
      setCleared(true);
      clearedRef.current = true;
      push(winLines(round, how === "passkeyed" ? "sealed" : how, { cpuReady, moreQueued }));
      if (cpuReady) advanceQueue();
      return;
    }

    const moreQueued = queueRef.current.length > 1;
    push(winLines(round, "passkeyed", { moreQueued }));
    advanceQueue();
  }, [advanceQueue, push]);

  const lose = useCallback(() => {
    const round = offerRef.current;
    if (!round || (phaseRef.current !== "terminal" && phaseRef.current !== "arcade")) return;
    phaseRef.current = "lesson";
    setCard(round);
    setInfected((prev) => (prev.includes(round.infects) ? prev : [...prev, round.infects]));
    resetRoundState();
    setQueue((q) => {
      const next = q.slice(1);
      queueRef.current = next;
      return next;
    });
    setPhase("lesson");
  }, [resetRoundState]);

  const fileCard = useCallback(() => {
    if (!card || phaseRef.current !== "lesson") return;
    phaseRef.current = "terminal";
    setPhase("terminal");
    const moreQueued = queueRef.current.length > 0;
    push(loseLines(card, moreQueued));
    const next = queueRef.current[0] ? ROUNDS[queueRef.current[0]] : undefined;
    if (next) push(handoffScript(next));
    setCard(null);
    setArcadeKey((n) => n + 1);
  }, [card, push]);

  const markSeat = useCallback((id: string | null) => {
    setAitmMark(id);
    if (!id) return;
    if (phaseRef.current !== "terminal" && phaseRef.current !== "arcade") return;
    push([{ kind: "out", text: `REACH BAND outlined for ${id}. Assist only — mark does not unmask. Sealed shatter does.` }]);
  }, [push]);

  const sealNote = useCallback(() => {
    aitmSealRef.current = true;
    setAitmSeal(true);
    if (phaseRef.current !== "terminal" && phaseRef.current !== "arcade") return;
    push([{ kind: "good", text: "PASSKEY armed. The next note is sealed to the real origin. Hit him with it to unmask him, or bring it home clean to win." }]);
  }, [push]);

  const consumeSeal = useCallback(() => {
    aitmSealRef.current = false;
    setAitmSeal(false);
  }, []);

  const courtLog = useCallback((kind: LineKind, text: string) => {
    push([{ kind, text }]);
  }, [push]);

  const onTelemetry = useCallback((state: CourtTelemetry) => {
    courtRef.current = state;
  }, []);

  const xrayPanel = useCallback((word: string) => {
    const round = offerRef.current;
    const name = TROJAN_XRAY[word];
    if (!round || !name) return;
    const panel = round.panels.find((p) => p.name === name);
    const prev = xrayRef.current;
    if (prev.includes(name)) return;
    const next = [...prev, name];
    xrayRef.current = next;
    setXray(next);
    push([
      { kind: "ticket", text: `X-RAY  ${name.toUpperCase()}: ${panel?.finding ?? ""}  (${next.length}/4)` },
      next.length >= CORE_OPENS_AT
        ? { kind: "good", text: "CORE OPEN. A shot to the red center seals it." }
        : { kind: "out", text: `${CORE_OPENS_AT - next.length} more and the core opens.` },
    ]);
  }, [push]);

  function onSubmit(raw: string) {
    const text = raw.trim();
    if (!text) return;
    if (phaseRef.current !== "terminal" && phaseRef.current !== "arcade") return;
    const parts = text.split(/\s+/);
    const word = parts[0].toLowerCase();
    const arg = parts.slice(1).join(" ").toLowerCase();
    push([{ kind: "cmd", text: `jr.tech> ${text}` }]);
    const round = offerRef.current;
    const fighting = phaseRef.current === "arcade";

    if (word === "help") {
      push([{ kind: "out", text: helpFor(round) }]);
      return;
    }
    if (word === "status") {
      const lamps = SYSTEMS.map((system) => `${system.label} ${infected.includes(system.id) ? "RED" : "GREEN"}`).join("   ");
      const openQueue = queueRef.current.length;
      push([
        { kind: "out", text: `MINPIN ${hunger}/5` },
        { kind: "out", text: `CPU ${vcpu < 2 ? 98 : 31}%    vCPU ${vcpu}` },
        { kind: "out", text: lamps },
        { kind: "out", text: `QUEUE ${openQueue === 0 ? "CLEAR" : openQueue}` },
        { kind: breached(infected) ? "bad" : "good", text: breached(infected) ? "THRESHOLD REACHED" : "CONTAINMENT HOLDING" },
      ]);
      return;
    }
    if (word === "inspect" && (arg === "seats" || arg === "desk" || arg === "desks")) {
      if (round?.id !== "aitm") {
        push([{ kind: "out", text: "No classroom on this ticket." }]);
        return;
      }
      push([{ kind: "out", text: seatsListing(courtRef.current?.seats) }]);
      return;
    }
    if (round && round.intel[word] !== undefined) {
      push([{ kind: "out", text: round.intel[word]! }]);
      if (round.id === "trojan" && !clearedRef.current && TROJAN_XRAY[word]) xrayPanel(word);
      return;
    }
    if (!round && (word === "whois" || word === "verify" || word === "inspect")) {
      push([{ kind: "out", text: "Nothing is waiting on this console." }]);
      return;
    }

    if (word === "vm" || word === "guest") {
      if (round && round.id !== "trojan" && !clearedRef.current) {
        push([{ kind: "out", text: "No guest tooling on this ticket. help lists what works here." }]);
        return;
      }
      push(vmLines(vcpuRef.current));
      return;
    }
    if (word === "cpu" && arg === "") {
      push([
        { kind: "out", text: `CPU ${vcpuRef.current < 2 ? 98 : 31}%    vCPU ${vcpuRef.current}` },
        { kind: "out", text: vcpuRef.current < 2 ? "cpu add gives the guest another processor." : "The guest has the processor it was missing." },
      ]);
      return;
    }
    if ((word === "cpu" && arg === "add") || (word === "add" && arg === "cpu")) {
      if (infected.includes("workstation")) {
        push([{ kind: "bad", text: "The guest is infected. Another processor will not clean it." }]);
        return;
      }
      if (vcpuRef.current >= 2) {
        push([{ kind: "out", text: "vCPU is already 2. The guest isn't asking for more." }]);
        return;
      }
      vcpuRef.current = 2;
      setVcpu(2);
      const threatStillLive = !!(offerRef.current?.id === "trojan" && !clearedRef.current);
      const finishingTrojan = offerRef.current?.id === "trojan" && clearedRef.current;
      const moreQueued = queueRef.current.length > 1;
      push(cpuAddedLines(offerRef.current, threatStillLive, moreQueued));
      if (finishingTrojan) advanceQueue();
      return;
    }

    if (round?.id === "trojan") {
      if ((word === "accept" || word === "deny" || word === "defend") && (clearedRef.current || fighting)) {
        push([{ kind: "out", text: fighting ? "You're already in it. Tab back to the field." : "Nothing is inbound." }]);
        return;
      }
      if (word === "accept") {
        setStepMs((ms) => (ms <= 900 ? ms : 900));
        push([{
          kind: "out",
          text: stepMs <= 900
            ? "It's already coming as fast as the invitation allows."
            : "ACCEPTED. You invited it in. It is coming faster. defend to arm.",
        }]);
        return;
      }
      if (word === "deny") {
        setStepMs((ms) => (ms < 1900 ? ms : 2600));
        push([{ kind: "out", text: "DENIED. The chat is closed. The file is still crossing. defend to arm." }]);
        return;
      }
      if (word === "defend") {
        armArcade([{
          kind: "out",
          text: xray.length >= CORE_OPENS_AT
            ? "ARMED. The core is open. ← → turn, ↑ thrust, Space fires. Hit the red center."
            : "ARMED. The core is shielded. X-ray panels from the console (Tab) to open it. ← → turn, ↑ thrust, Space fires.",
        }]);
        return;
      }
    }

    if (round?.id === "aitm") {
      if (word === "seats") {
        push([{ kind: "out", text: seatsListing(courtRef.current?.seats) }]);
        return;
      }
      if (word === "mark") {
        if (!arg) {
          push([{ kind: "out", text: "mark needs a desk id. try mark B2 — or seats / click a desk." }]);
          return;
        }
        const live = courtRef.current?.seats ?? AITM_SEATS;
        const seat = live.find(
          (s) => s.id.toLowerCase() === arg || s.label.toLowerCase() === arg || s.label.toLowerCase().includes(arg),
        );
        if (!seat) {
          push([{ kind: "out", text: "No desk matches. seats lists them." }]);
          return;
        }
        markSeat(seat.id);
        return;
      }
      if (word === "trace") {
        const c = courtRef.current;
        if (!c || c.lastHops.length === 0 || c.lastRttMs <= 0) {
          push([{ kind: "out", text: "No return yet. pass, then Space." }]);
          return;
        }
        push([{ kind: "out", text: `trace  ${c.lastHops.join(" → ")}` }]);
        if (c.lastRelayed) {
          push([{ kind: "ticket", text: `Extra hop through desk ${c.fakeSeat}, answering as ${c.fakeHost}.` }]);
        } else {
          push([{ kind: "good", text: "No extra hop. Clean path." }]);
        }
        return;
      }
      if (word === "ping") {
        const c = courtRef.current;
        if (!c || c.lastRttMs <= 0) {
          push([{ kind: "out", text: "No return timed yet." }]);
          return;
        }
        push([{
          kind: c.lastRelayed ? "ticket" : "good",
          text: `ping  ${c.lastRttMs} ms${c.lastRelayed ? "  (+relay hold ~350ms)" : ""}`,
        }]);
        return;
      }
      if (word === "passkey" || word === "seal") {
        sealNote();
        return;
      }
      if (word === "block" || word === "deny" || word === "reject") {
        setLureResist((n) => n + 1);
        return;
      }
      if (word === "accept" || word === "follow") {
        setLureFollow((n) => n + 1);
        return;
      }
      if (word === "pass") {
        if (fighting) {
          push([{ kind: "out", text: "The court is already open. Tab back to it." }]);
          return;
        }
        armArcade([{
          kind: "out",
          text: "COURT OPEN. Space serves. ← → paddle. A secure-portal lure will try to redirect you: block resists, accept walks in. Once he's in the middle, only a SEALED return wins (P / passkey).",
        }]);
        return;
      }
      if (word === "defend") {
        push([{ kind: "out", text: "Wrong toolkit. seats, mark, passkey, pass, trace, ping, block, accept." }]);
        return;
      }
    }

    const pane = round ? PANE_ROUNDS[round.id] : undefined;
    if (pane) {
      if (word === "accept" || word === "deny") {
        if (fighting) {
          push([{ kind: "out", text: "Too late to negotiate. It's already happening." }]);
          return;
        }
        setStartMode(word === "accept" ? "accepted" : "denied");
        push([{ kind: word === "accept" ? "bad" : "out", text: word === "accept" ? pane.accepted : pane.denied }]);
        return;
      }
      if (word === pane.arm || word === "defend") {
        if (fighting) {
          push([{ kind: "out", text: "You're already in it. Tab back to the field." }]);
          return;
        }
        armArcade(pane.armed.map((text) => ({ kind: "out" as const, text })));
        return;
      }
      if (pane.verbs.has(word)) {
        if (!fighting && pane.needsArm.has(word)) {
          push([{ kind: "out", text: `Arm it first: ${pane.arm}.` }]);
          return;
        }
        setArcadeCmd((prev) => ({ n: prev.n + 1, word, arg }));
        return;
      }
    }

    if (
      ["accept", "deny", "defend", "pass", "seats", "mark", "passkey", "seal", "trace", "ping", "block", "reject", "follow", ...PANE_VERBS].includes(word)
    ) {
      push([{ kind: "out", text: "Nothing is waiting on this console." }]);
      return;
    }

    push([{ kind: "out", text: "No such command. help lists them." }]);
  }

  // P seals the next note whenever the AiTM court is up and you're not typing.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key !== "p" && event.key !== "P") return;
      if (offerRef.current?.id !== "aitm") return;
      if (phaseRef.current !== "arcade" && phaseRef.current !== "terminal") return;
      if (event.target instanceof HTMLInputElement) return;
      event.preventDefault();
      sealNote();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sealNote]);

  const threatLive = !!offer && !cleared;
  const cpu = vcpu < 2 ? 98 : 31;
  const slow = phase === "arcade" && consoleFocus;
  const inboundStatus: InboundStatus = phase === "intro"
    ? "quiet"
    : phase === "lesson"
      ? "spilled"
      : phase === "arcade"
        ? "armed"
        : threatLive
          ? "inbound"
          : cleared || hunger > 0
            ? "detonated"
            : "clear";

  const controls =
    offer?.id === "trojan"
      ? "← → turn · ↑ thrust · Space fires"
      : offer?.id === "aitm"
        ? "← → paddle · Space serves · P seals"
        : (offer && PANE_ROUNDS[offer.id]?.controls) ?? "";
  const arcadeNotice =
    phase === "intro"
      ? "enter to skip"
      : phase === "arcade"
        ? slow
          ? "console · the field is slowed · Tab or Esc ⇄ field"
          : `${controls} · Tab ⇄ console`
        : undefined;

  const lessonLead =
    card?.id === "aitm"
      ? "Mail took the stamps. File what you learned — sessions, passkeys, look-alike hosts."
      : card?.id === "worm"
        ? "Files took the worm. File what you learned — patching, segments, beacons."
        : card?.id === "mfa"
          ? "Identity took the push. File what you learned — prompts you didn't start, number matching, resets."
          : card?.id === "infostealer"
            ? "The T3 itself took the stealer. File what you learned — download-site updates, password managers, clean resets."
        : "The workstation took the gift. File what you learned.";

  const terminalOpen = phase === "terminal" || phase === "arcade";

  return (
    <div className="bezel crt">
      <StatusBoard infected={infected} hunger={hunger} queue={queue.length} cpu={cpu} vcpu={vcpu} />
      <div className="stage">
        <Terminal
          lines={log}
          disabled={!terminalOpen}
          notice={arcadeNotice}
          onSubmit={onSubmit}
          onFocusChange={setConsoleFocus}
        />
        {offer?.id === "aitm" ? (
          <NotePass
            key={`aitm-${arcadeKey}`}
            running={(phase === "terminal" && threatLive) || phase === "arcade"}
            armed={phase === "arcade"}
            markedId={aitmMark}
            sealArmed={aitmSeal}
            resistNonce={lureResist}
            followNonce={lureFollow}
            slow={slow}
            hint={tabHint}
            onConsumeSeal={consumeSeal}
            onMark={markSeat}
            onSpill={lose}
            onClear={() => win("passkeyed")}
            onLog={courtLog}
            onTelemetry={onTelemetry}
          />
        ) : offer?.id === "mfa" ? (
          <PhoneFlood
            key={`mfa-${arcadeKey}`}
            armed={phase === "arcade"}
            start={startMode}
            cmd={arcadeCmd}
            slow={slow}
            hint={tabHint}
            onSpill={lose}
            onClear={() => win("contained")}
            onLog={courtLog}
          />
        ) : offer?.id === "infostealer" ? (
          <TrainStation
            key={`infostealer-${arcadeKey}`}
            armed={phase === "arcade"}
            start={startMode}
            cmd={arcadeCmd}
            slow={slow}
            hint={tabHint}
            onSpill={lose}
            onClear={() => win("contained")}
            onLog={courtLog}
          />
        ) : offer?.id === "worm" ? (
          <WormGrid
            key={`worm-${arcadeKey}`}
            armed={phase === "arcade"}
            start={startMode}
            cmd={arcadeCmd}
            slow={slow}
            hint={tabHint}
            onSpill={lose}
            onClear={() => win("contained")}
            onLog={courtLog}
          />
        ) : (
          <Inbound
            key={`trojan-${arcadeKey}`}
            running={(phase === "terminal" && threatLive) || phase === "arcade"}
            armed={phase === "arcade"}
            pace={stepMs}
            status={inboundStatus}
            xray={xray}
            slow={slow}
            hint={tabHint}
            onSpill={lose}
            onDetonate={(how) => win(how)}
            onLog={courtLog}
          />
        )}
        {phase === "lesson" && card && (
          <LessonCard lesson={card.lesson} lead={lessonLead} onFile={fileCard} />
        )}
      </div>
    </div>
  );
}
