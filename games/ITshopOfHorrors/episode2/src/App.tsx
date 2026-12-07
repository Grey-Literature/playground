import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Inbound, { type InboundStatus, type KillHow } from "@/components/Inbound";
import LessonCard from "@/components/LessonCard";
import NotePass from "@/components/NotePass";
import StatusBoard from "@/components/StatusBoard";
import Terminal from "@/components/Terminal";
import { breached } from "@/game/containment";
import {
  AITM_FAKE_SEAT,
  AITM_SEATS,
  cpuAddedLines,
  handoffScript,
  helpFor,
  introScript,
  loseLines,
  pace,
  QUEUE,
  ROUNDS,
  seatsListing,
  vmLines,
  winLines,
} from "@/game/rounds";
import { line, lines, SYSTEMS, type LogDraft, type LogLine, type Round, type SystemId } from "@/game/types";

type Phase = "intro" | "terminal" | "arcade" | "lesson";
type WinHow = KillHow | "passkeyed";

function prefersReduced() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export default function App() {
  const first = ROUNDS[QUEUE[0]];
  const script = useMemo(() => introScript(first), [first]);
  const reduced = useRef(prefersReduced());
  const [queue, setQueue] = useState<string[]>(QUEUE);
  const [infected, setInfected] = useState<SystemId[]>([]);
  const [hunger, setHunger] = useState(0);
  const [phase, setPhase] = useState<Phase>(() => (reduced.current ? "terminal" : "intro"));
  const [stepMs, setStepMs] = useState(1900);
  const [vcpu, setVcpu] = useState(1);
  const [cleared, setCleared] = useState(false);
  const [card, setCard] = useState<Round | null>(null);
  const [log, setLog] = useState<LogLine[]>(() => (reduced.current ? lines(introScript(first)) : []));
  const [tick, setTick] = useState(0);
  const [aitmMark, setAitmMark] = useState<string | null>(null);
  const [aitmSeal, setAitmSeal] = useState(false);
  const [arcadeKey, setArcadeKey] = useState(0);
  const phaseRef = useRef<Phase>(reduced.current ? "terminal" : "intro");
  const cursor = useRef(reduced.current ? script.length : 0);
  const queueRef = useRef(queue);
  queueRef.current = queue;
  const vcpuRef = useRef(vcpu);
  vcpuRef.current = vcpu;
  const clearedRef = useRef(cleared);
  clearedRef.current = cleared;
  const aitmMarkRef = useRef(aitmMark);
  aitmMarkRef.current = aitmMark;
  const aitmSealRef = useRef(aitmSeal);
  aitmSealRef.current = aitmSeal;

  const push = useCallback((rows: LogDraft[]) => {
    setLog((prev) => [...prev, ...rows.map((row) => line(row.kind, row.text))]);
  }, []);

  const offerId = queue[0];
  const offer = offerId ? ROUNDS[offerId] : undefined;
  const offerRef = useRef(offer);
  offerRef.current = offer;

  const advanceQueue = useCallback(() => {
    setAitmMark(null);
    setAitmSeal(false);
    setCleared(false);
    clearedRef.current = false;
    setStepMs(1900);
    setArcadeKey((n) => n + 1);
    let handed: Round | undefined;
    setQueue((q) => {
      const next = q.slice(1);
      handed = next[0] ? ROUNDS[next[0]] : undefined;
      queueRef.current = next;
      return next;
    });
    if (handed) push(handoffScript(handed));
  }, [push]);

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

  const win = useCallback((how: WinHow) => {
    const round = offerRef.current;
    if (!round || phaseRef.current !== "arcade") return;
    phaseRef.current = "terminal";
    setPhase("terminal");
    setHunger((n) => Math.min(5, n + 1));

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
    setAitmMark(null);
    setAitmSeal(false);
    setCleared(false);
    clearedRef.current = false;
    setQueue((q) => {
      const next = q.slice(1);
      queueRef.current = next;
      return next;
    });
    setPhase("lesson");
  }, []);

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

  const markSeat = useCallback((id: string) => {
    setAitmMark(id);
    if (phaseRef.current !== "terminal" && phaseRef.current !== "arcade") return;
    if (id === AITM_FAKE_SEAT) {
      push([{ kind: "good", text: `MARKED ${id}. That host is one letter off. passkey the note (or press P).` }]);
    } else {
      push([{ kind: "bad", text: `MARKED ${id}. That desk matches the real host. The photocopier is still somewhere else.` }]);
    }
  }, [push]);

  const sealNote = useCallback(() => {
    if (aitmSealRef.current) {
      push([{ kind: "out", text: "Passkey is already bound to this note." }]);
      return;
    }
    aitmSealRef.current = true;
    setAitmSeal(true);
    if (phaseRef.current !== "terminal" && phaseRef.current !== "arcade") return;
    push([{
      kind: "good",
      text: aitmMarkRef.current === AITM_FAKE_SEAT
        ? "PASSKEY BOUND. The note only opens at the real server desk."
        : "PASSKEY BOUND. Still mark the look-alike middle desk or the kid keeps a copy.",
    }]);
  }, [push]);

  function onSubmit(raw: string) {
    const text = raw.trim();
    if (!text || phaseRef.current !== "terminal") return;
    const parts = text.split(/\s+/);
    const word = parts[0].toLowerCase();
    const arg = parts.slice(1).join(" ").toLowerCase();
    push([{ kind: "cmd", text: `jr.tech> ${text}` }]);
    const round = offerRef.current;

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
      push([{ kind: "out", text: seatsListing() }]);
      return;
    }
    if (word === "whois" || word === "verify" || word === "inspect") {
      if (!round) {
        push([{ kind: "out", text: "Nothing is waiting on this console." }]);
        return;
      }
      push([{ kind: "out", text: round.intel[word] }]);
      return;
    }

    // --- Trojan-only guest / CPU path (still available while that ticket is open)
    if (word === "vm" || word === "guest") {
      if (round && round.id !== "trojan" && !clearedRef.current) {
        push([{ kind: "out", text: "No guest tooling on this ticket. seats / mark / passkey / pass." }]);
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
      const moreQueued = finishingTrojan ? queueRef.current.length > 1 : queueRef.current.length > 1;
      push(cpuAddedLines(offerRef.current, threatStillLive, moreQueued));
      if (finishingTrojan) advanceQueue();
      return;
    }

    // --- Trojan arcade verbs
    if (round?.id === "trojan" || (!round && word === "accept")) {
      if (word === "accept" || word === "deny" || word === "defend") {
        if (!round || clearedRef.current) {
          push([{ kind: "out", text: "Nothing is inbound." }]);
          return;
        }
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
        if (!round || clearedRef.current) {
          push([{ kind: "out", text: "Nothing is inbound." }]);
          return;
        }
        phaseRef.current = "arcade";
        setPhase("arcade");
        push([{ kind: "out", text: "ARMED. It's on the right. Turn, thrust, fire. Hit the center to blow it sealed." }]);
        return;
      }
    }

    // --- AiTM verbs
    if (round?.id === "aitm") {
      if (word === "seats" || (word === "inspect" && arg === "seats")) {
        push([{ kind: "out", text: seatsListing() }]);
        return;
      }
      if (word === "mark") {
        if (!arg) {
          push([{ kind: "out", text: "mark needs a desk id. try mark B2 — or seats first." }]);
          return;
        }
        const seat = AITM_SEATS.find(
          (s) => s.id.toLowerCase() === arg || s.label.toLowerCase() === arg || s.label.toLowerCase().includes(arg),
        );
        if (!seat) {
          push([{ kind: "out", text: "No desk matches. seats lists them." }]);
          return;
        }
        markSeat(seat.id);
        return;
      }
      if (word === "passkey" || word === "seal") {
        sealNote();
        return;
      }
      if (word === "pass") {
        phaseRef.current = "arcade";
        setPhase("arcade");
        push([{
          kind: "out",
          text: "HAND-OFF OPEN. ← → pick a middle desk, Enter marks. passkey on the console. The note is already moving.",
        }]);
        return;
      }
      if (word === "accept" || word === "deny" || word === "defend") {
        push([{ kind: "out", text: "Wrong toolkit. seats, mark, passkey, pass." }]);
        return;
      }
    }

    if (word === "accept" || word === "deny" || word === "defend" || word === "pass" || word === "seats" || word === "mark" || word === "passkey" || word === "seal") {
      push([{ kind: "out", text: "Nothing is waiting on this console." }]);
      return;
    }

    push([{ kind: "out", text: "No such command. help lists them." }]);
  }

  const threatLive = !!offer && !cleared;
  const cpu = vcpu < 2 ? 98 : 31;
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

  const arcadeNotice =
    phase === "intro"
      ? "enter to skip"
      : phase === "arcade" && offer?.id === "trojan"
        ? "left and right turn, up thrusts, space fires"
        : phase === "arcade" && offer?.id === "aitm"
          ? "left and right pick a desk, enter marks, P passkeys"
          : undefined;

  const lessonLead =
    card?.id === "aitm"
      ? "Mail took the stamp. File what you learned."
      : "The workstation took the gift. File what you learned.";

  return (
    <div className="bezel crt">
      <StatusBoard infected={infected} hunger={hunger} queue={queue.length} cpu={cpu} vcpu={vcpu} />
      <div className="stage">
        <Terminal
          lines={log}
          disabled={phase !== "terminal"}
          notice={arcadeNotice}
          onSubmit={onSubmit}
        />
        {offer?.id === "aitm" ? (
          <NotePass
            key={`aitm-${arcadeKey}`}
            running={(phase === "terminal" && threatLive) || phase === "arcade"}
            armed={phase === "arcade"}
            markedId={aitmMark}
            sealed={aitmSeal}
            onMark={markSeat}
            onSeal={sealNote}
            onSpill={lose}
            onClear={() => win("passkeyed")}
          />
        ) : (
          <Inbound
            key={`trojan-${arcadeKey}`}
            running={(phase === "terminal" && threatLive) || phase === "arcade"}
            armed={phase === "arcade"}
            pace={stepMs}
            status={inboundStatus}
            onSpill={lose}
            onDetonate={(how) => win(how)}
          />
        )}
        {phase === "lesson" && card && (
          <LessonCard lesson={card.lesson} lead={lessonLead} onFile={fileCard} />
        )}
      </div>
    </div>
  );
}
