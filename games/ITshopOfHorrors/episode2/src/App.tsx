import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Inbound, { type InboundStatus, type KillHow } from "@/components/Inbound";
import LessonCard from "@/components/LessonCard";
import StatusBoard from "@/components/StatusBoard";
import Terminal from "@/components/Terminal";
import { breached } from "@/game/containment";
import { cpuAddedLines, HELP, introScript, loseLines, pace, QUEUE, ROUNDS, vmLines, winLines } from "@/game/rounds";
import { line, lines, SYSTEMS, type LogDraft, type LogLine, type Round, type SystemId } from "@/game/types";

type Phase = "intro" | "terminal" | "defend" | "lesson";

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
  const phaseRef = useRef<Phase>(reduced.current ? "terminal" : "intro");
  const cursor = useRef(reduced.current ? script.length : 0);
  const queueRef = useRef(queue);
  queueRef.current = queue;
  const vcpuRef = useRef(vcpu);
  vcpuRef.current = vcpu;
  const clearedRef = useRef(cleared);
  clearedRef.current = cleared;

  const push = useCallback((rows: LogDraft[]) => {
    setLog((prev) => [...prev, ...rows.map((row) => line(row.kind, row.text))]);
  }, []);

  const offerId = queue[0];
  const offer = offerId ? ROUNDS[offerId] : undefined;
  const offerRef = useRef(offer);
  offerRef.current = offer;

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

  const win = useCallback((how: KillHow) => {
    const round = offerRef.current;
    if (!round || phaseRef.current !== "defend") return;
    phaseRef.current = "terminal";
    const cpuReady = vcpuRef.current >= 2;
    setHunger((n) => Math.min(5, n + 1));
    setCleared(true);
    clearedRef.current = true;
    if (cpuReady) setQueue([]);
    setPhase("terminal");
    push(winLines(round, how, cpuReady));
  }, [push]);

  const lose = useCallback(() => {
    const round = offerRef.current;
    if (!round || (phaseRef.current !== "terminal" && phaseRef.current !== "defend")) return;
    phaseRef.current = "lesson";
    setCard(round);
    setInfected((prev) => (prev.includes(round.infects) ? prev : [...prev, round.infects]));
    setQueue((q) => q.slice(1));
    setPhase("lesson");
  }, []);

  const fileCard = useCallback(() => {
    if (!card || phaseRef.current !== "lesson") return;
    phaseRef.current = "terminal";
    setPhase("terminal");
    push(loseLines(card, true));
    setCard(null);
  }, [card, push]);

  function onSubmit(raw: string) {
    const text = raw.trim();
    if (!text || phaseRef.current !== "terminal") return;
    const parts = text.split(/\s+/);
    const word = parts[0].toLowerCase();
    const arg = parts.slice(1).join(" ").toLowerCase();
    push([{ kind: "cmd", text: `jr.tech> ${text}` }]);
    const round = offerRef.current;

    if (word === "help") {
      push([{ kind: "out", text: HELP }]);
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
    if (word === "whois" || word === "verify" || word === "inspect") {
      if (!round) {
        push([{ kind: "out", text: "Nothing is waiting on this console." }]);
        return;
      }
      push([{ kind: "out", text: round.intel[word] }]);
      return;
    }
    if (word === "vm" || word === "guest") {
      push(vmLines(vcpuRef.current));
      return;
    }
    if (word === "cpu" && arg === "" ) {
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
      const threatStillLive = !clearedRef.current;
      if (!threatStillLive) setQueue([]);
      push(cpuAddedLines(offerRef.current, threatStillLive));
      return;
    }
    if (word === "accept" || word === "deny" || word === "defend") {
      if (!round || clearedRef.current) {
        push([{ kind: "out", text: "Nothing is inbound." }]);
        return;
      }
    }
    if (word === "accept") {
      setStepMs((ms) => {
        if (ms <= 900) return ms;
        return 900;
      });
      push([{ kind: "out", text: stepMs <= 900
        ? "It's already coming as fast as the invitation allows."
        : "ACCEPTED. You invited it in. It is coming faster. defend to arm." }]);
      return;
    }
    if (word === "deny") {
      setStepMs((ms) => (ms < 1900 ? ms : 2600));
      push([{ kind: "out", text: "DENIED. The chat is closed. The file is still crossing. defend to arm." }]);
      return;
    }
    if (word === "defend") {
      phaseRef.current = "defend";
      setPhase("defend");
      push([{ kind: "out", text: "ARMED. It's on the right. Turn, thrust, fire. Hit the center to blow it sealed." }]);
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
      : phase === "defend"
        ? "armed"
        : threatLive
          ? "inbound"
          : cleared || hunger > 0
            ? "detonated"
            : "clear";

  return (
    <div className="bezel crt">
      <StatusBoard infected={infected} hunger={hunger} queue={queue.length} cpu={cpu} vcpu={vcpu} />
      <div className="stage">
        <Terminal
          lines={log}
          disabled={phase !== "terminal"}
          notice={phase === "intro" ? "enter to skip" : phase === "defend" ? "left and right turn, up thrusts, space fires" : undefined}
          onSubmit={onSubmit}
        />
        <Inbound
          running={(phase === "terminal" && threatLive) || phase === "defend"}
          armed={phase === "defend"}
          pace={stepMs}
          status={inboundStatus}
          onSpill={lose}
          onDetonate={win}
        />
        {phase === "lesson" && card && (
          <LessonCard lesson={card.lesson} onFile={fileCard} />
        )}
      </div>
    </div>
  );
}
