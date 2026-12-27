import { useEffect, useRef, useState } from "react";
import ConsoleTag, { FieldNote } from "@/components/ConsoleTag";
import { CONSOLE_TIME, prefersReduced, typingInTerminal, type PaneProps } from "@/game/feel";

// MFA fatigue: the phone floods with Approve prompts. One is desk.user's real
// sign-in. Deny the fakes, approve only hers. The console tells you which.

const W = 360;
const H = 260;

/** Tuning knobs. */
const WAVE_AT = [0, 10, 22]; // seconds each wave starts
const SPAWN_S = [1.8, 1.1, 0.8]; // seconds between fake prompts, per wave
const REAL_AT = [22, 27]; // her real sign-in starts somewhere in this window
const REAL_TIMEOUT_S = 10;
const RETRY_S = 3;
const STACK_LOSE = 8; // this many pending prompts and she taps Approve to make it stop
const SHOW = 5; // cards drawn on the phone
const REPORT_PAUSE_S = 4;
const ACCEPT_HEAD_START = 10; // accept: the flood starts at wave 2
const DENY_GRACE = 5; // deny: wave 1 lasts longer

const PHONE = { x: 186, y: 22, w: 166, h: 230 };
const LAPTOP = { x: 8, y: 40, w: 168, h: 118 };
const CARD_H = 36;
const CARD_Y0 = PHONE.y + 26;

const FAKE_LOCS = [
  "185.220.101.4 · Frankfurt VPS",
  "45.83.64.1 · Lagos",
  "103.152.0.9 · Jakarta",
  "91.240.118.2 · Moscow",
  "residential proxy · Ohio",
];
const REAL_LOC = "SHOP-LAN · desk-12";
const PUSHY = [
  "URGENT · approve to avoid lockout",
  "Sync pending · approve to finish",
  "Action required · approve now",
  "Last reminder · approve to continue",
];

type Prompt = { id: number; num: number; real: boolean; loc: string; pushy: string; born: number };
type Phase = "idle" | "flood" | "won" | "lost";

const rnd = (n: number) => Math.floor(Math.random() * n);

export default function PhoneFlood({ armed, start, cmd, slow, hint, onSpill, onClear, onLog }: PaneProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reduced = useRef(prefersReduced());
  const armedRef = useRef(armed);
  const startRef = useRef(start);
  const slowRef = useRef(slow);
  armedRef.current = armed;
  startRef.current = start;
  slowRef.current = slow;
  const api = useRef<{ command: (word: string, arg: string) => void } | null>(null);

  const sim = useRef({
    phase: "idle" as Phase,
    t: 0,
    spawnAcc: 0,
    prompts: [] as Prompt[],
    nextId: 1,
    sel: 0,
    realNum: 10 + rnd(90),
    realAt: REAL_AT[0]! + Math.random() * (REAL_AT[1]! - REAL_AT[0]!),
    realLive: false,
    realSince: 0,
    signingIn: false,
    called: false,
    hinted: false,
    reported: false,
    pauseT: 0,
    buzz: 0,
    denied: 0,
    hudMsg: "",
    hudT: 0,
    ended: false,
  });
  const [hud, setHud] = useState({ phase: "idle" as Phase, stack: 0, wave: 0, called: false });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    let raf = 0;
    let last = performance.now();
    let uiAt = 0;

    const showHud = (msg: string, hold = 1.4) => {
      sim.current.hudMsg = msg;
      sim.current.hudT = hold;
    };
    const wave = () => {
      const t = sim.current.t;
      return t >= WAVE_AT[2]! ? 2 : t >= WAVE_AT[1]! ? 1 : 0;
    };

    const fakeNum = (real: number) => {
      if (wave() === 2 && Math.random() < 0.4) {
        // Late waves get look-alikes: swapped digits or one off.
        const swapped = Number(String(real).split("").reverse().join(""));
        const near = [swapped, real + 1, real - 1].filter((n) => n >= 10 && n <= 99 && n !== real);
        if (near.length) return near[rnd(near.length)]!;
      }
      let n = real;
      while (n === real) n = 10 + rnd(90);
      return n;
    };

    const spawn = (real: boolean) => {
      const s = sim.current;
      const w = wave();
      // Oldest on top: new prompts land at the bottom, so your selection holds still.
      s.prompts.push({
        id: s.nextId++,
        num: real ? s.realNum : fakeNum(s.realNum),
        real,
        loc: real ? REAL_LOC : FAKE_LOCS[rnd(FAKE_LOCS.length)]!,
        pushy: w === 0 ? "" : PUSHY[rnd(PUSHY.length)]!,
        born: s.t,
      });
      s.buzz = reduced.current ? 0 : 0.15;
    };

    const finish = (won: boolean, msg: string) => {
      const s = sim.current;
      if (s.ended) return;
      s.ended = true;
      s.phase = won ? "won" : "lost";
      showHud(msg, 2.4);
      window.setTimeout(() => (won ? onClear() : onSpill()), reduced.current ? 700 : 1600);
    };

    const startSignIn = () => {
      const s = sim.current;
      s.signingIn = true;
      s.realLive = true;
      s.realSince = s.t;
      spawn(true);
      if (s.called) {
        onLog("t3", `desk.user: "OK, I'm signing in now. My screen says ${s.realNum}."`);
      } else if (!s.hinted) {
        s.hinted = true;
        onLog("ticket", "One of these could be desk.user's real sign-in. call desk.user to hear her number, or signins to see where each comes from.");
      }
    };

    const answer = (approve: boolean) => {
      const s = sim.current;
      if (s.phase !== "flood" || !armedRef.current) return;
      const p = s.prompts[s.sel];
      if (!p) return;
      s.prompts.splice(s.sel, 1);
      s.sel = Math.min(s.sel, Math.max(0, s.prompts.length - 1));
      if (approve) {
        if (p.real) {
          s.prompts = [];
          onLog("good", `APPROVED ${p.num}. That's the one desk.user started.`);
          finish(true, "SIGNED IN · ONLY HER");
        } else {
          onLog("bad", `APPROVED ${p.num} from ${p.loc}. That wasn't her.`);
          finish(false, "ATTACKER SIGNED IN");
        }
        return;
      }
      s.denied += 1;
      if (p.real) {
        s.realLive = false;
        onLog("t3", `desk.user: "Hey, it says DENIED. Trying again."`);
        showHud("THAT WAS HER", 1.2);
        s.realNum = 10 + rnd(90);
        s.realAt = s.t + RETRY_S; // she retries after a beat
        s.signingIn = false;
      } else {
        showHud(`DENIED ${p.num}`, 0.5);
      }
    };

    const command = (word: string, arg: string) => {
      const s = sim.current;
      if (word === "call") {
        if (s.called) {
          onLog("out", s.signingIn ? `She's still on the line. Her screen says ${s.realNum}.` : "She's still on the line. She hasn't started signing in.");
          return;
        }
        s.called = true;
        onLog("out", `call ${arg || "desk.user"}: ringing her desk phone, not the number in the chat...`);
        if (s.signingIn) {
          onLog("t3", `desk.user: "I'm signing in right now. My screen says ${s.realNum}."`);
        } else {
          onLog("t3", `desk.user: "I'm not even signing in! I'll try again in a sec. Should I just approve them?"`);
          onLog("out", "Every prompt so far is someone else. Stay on the line; she'll read you her number.");
        }
        return;
      }
      if (word === "signins") {
        if (!s.prompts.length) {
          onLog("out", "No pending sign-ins.");
          return;
        }
        onLog("out", ["PENDING SIGN-INS  (number · source)", ...s.prompts.slice(0, 8).map((p) => `${String(p.num).padStart(2, " ")}   ${p.loc}`)].join("\n"));
        onLog("out", "Only one of these comes from inside the shop.");
        return;
      }
      if (word === "report") {
        if (s.reported) {
          onLog("out", "Already reported. Security is on it; they keep rotating IPs.");
          return;
        }
        if (s.phase !== "flood") {
          onLog("out", "Nothing to report yet. phone opens the authenticator.");
          return;
        }
        s.reported = true;
        s.pauseT = REPORT_PAUSE_S;
        const fakes = s.prompts.filter((p) => !p.real).slice(-3);
        s.prompts = s.prompts.filter((p) => !fakes.includes(p));
        s.sel = 0;
        onLog("good", `REPORTED. Security blocked the source for a moment and cleared ${fakes.length} prompts. They'll rotate.`);
        showHud("REPORTED · brief quiet", 1.4);
      }
    };
    api.current = { command };

    if (import.meta.env.DEV) {
      // Dev-only test hook; stripped from the build (release script checks).
      const w = window as unknown as { __ep2?: Record<string, unknown> };
      w.__ep2 = { ...(w.__ep2 ?? {}), mfa: { sim: sim.current, answer } };
    }

    const step = (rawDt: number) => {
      const s = sim.current;
      const dt = rawDt * (slowRef.current && armedRef.current ? CONSOLE_TIME : 1);
      s.hudT = Math.max(0, s.hudT - dt);
      if (s.hudT <= 0) s.hudMsg = "";
      s.buzz = Math.max(0, s.buzz - dt);
      if (s.phase === "idle") {
        if (!armedRef.current) return;
        s.phase = "flood";
        const mode = startRef.current;
        s.t = mode === "accepted" ? ACCEPT_HEAD_START : mode === "denied" ? -DENY_GRACE : 0;
        showHud(mode === "accepted" ? "SYNC ACCEPTED · they turned it up" : "BUZZ", 1.4);
        return;
      }
      if (s.phase !== "flood" || s.ended) return;
      s.t += dt;
      s.pauseT = Math.max(0, s.pauseT - dt);

      if (s.pauseT <= 0) {
        s.spawnAcc += dt;
        const every = SPAWN_S[wave()]!;
        while (s.spawnAcc >= every) {
          s.spawnAcc -= every;
          spawn(false);
        }
      }
      if (!s.signingIn && s.t >= s.realAt) startSignIn();
      if (s.realLive && s.t - s.realSince > REAL_TIMEOUT_S) {
        s.prompts = s.prompts.filter((p) => !p.real);
        s.sel = Math.min(s.sel, Math.max(0, s.prompts.length - 1));
        s.realLive = false;
        s.signingIn = false;
        s.realNum = 10 + rnd(90);
        s.realAt = s.t + RETRY_S;
        onLog("t3", `desk.user: "It timed out. I'll try again."`);
      }
      if (s.prompts.length >= STACK_LOSE) {
        onLog("bad", `${STACK_LOSE} prompts deep, desk.user tapped Approve just to make it stop.`);
        finish(false, "SHE TAPPED APPROVE");
      }
    };

    const drawCard = (p: Prompt, i: number, selected: boolean) => {
      const x = PHONE.x + 8;
      const y = CARD_Y0 + i * (CARD_H + 4);
      const w = PHONE.w - 16;
      ctx.fillStyle = selected ? "#1a2620" : "#121814";
      ctx.fillRect(x, y, w, CARD_H);
      ctx.strokeStyle = selected ? "#8ec8ff" : "#2a3a30";
      ctx.lineWidth = selected ? 1.5 : 1;
      ctx.strokeRect(x + 0.5, y + 0.5, w - 1, CARD_H - 1);
      ctx.lineWidth = 1;
      ctx.fillStyle = "#8ecf9a";
      ctx.font = "8px \"Share Tech Mono\", monospace";
      ctx.fillText("Inkqueue · Approve sign-in?", x + 5, y + 10);
      if (p.pushy) {
        ctx.fillStyle = "#ff5100";
        ctx.fillText(p.pushy.slice(0, 34), x + 5, y + 31);
      }
      ctx.fillStyle = "#e7ffe8";
      ctx.font = "16px \"Share Tech Mono\", monospace";
      ctx.fillText(String(p.num), x + 6, y + 25);
      // buttons
      ctx.font = "8px \"Share Tech Mono\", monospace";
      ctx.strokeStyle = "#ff3b3b";
      ctx.strokeRect(x + w - 86.5, y + 14.5, 38, 12);
      ctx.fillStyle = "#ff3b3b";
      ctx.fillText("DENY", x + w - 78, y + 23);
      ctx.strokeStyle = "#00ff1e";
      ctx.strokeRect(x + w - 44.5, y + 14.5, 40, 12);
      ctx.fillStyle = "#00ff1e";
      ctx.fillText("APPROVE", x + w - 42, y + 23);
    };

    const draw = () => {
      const s = sim.current;
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = "#0b0e0c";
      ctx.fillRect(0, 0, W, H);

      // Header strip
      ctx.fillStyle = "#0e2a18";
      ctx.fillRect(4, 3, W - 8, 14);
      ctx.fillStyle = "#8ecf9a";
      ctx.font = "9px \"Share Tech Mono\", monospace";
      ctx.fillText(
        s.phase === "idle"
          ? "PUSH FLOOD · phone opens the authenticator"
          : `WAVE ${wave() + 1} · ↑↓ pick · D deny · A approve · ${s.prompts.length}/${STACK_LOSE} pending`,
        8,
        13,
      );

      // Laptop: desk.user's screen, only readable once you call her.
      ctx.fillStyle = "#101614";
      ctx.fillRect(LAPTOP.x, LAPTOP.y, LAPTOP.w, LAPTOP.h);
      ctx.strokeStyle = "#3a4a40";
      ctx.strokeRect(LAPTOP.x + 0.5, LAPTOP.y + 0.5, LAPTOP.w - 1, LAPTOP.h - 1);
      ctx.fillRect(LAPTOP.x - 4, LAPTOP.y + LAPTOP.h, LAPTOP.w + 8, 5);
      ctx.fillStyle = "#6a756f";
      ctx.font = "9px \"Share Tech Mono\", monospace";
      ctx.fillText("desk.user's laptop", LAPTOP.x + 6, LAPTOP.y + 13);
      if (!s.called) {
        ctx.fillStyle = "#3a4a40";
        ctx.fillText("screen not visible from here", LAPTOP.x + 6, LAPTOP.y + 52);
        ctx.fillStyle = "#efe339";
        ctx.fillText("call desk.user", LAPTOP.x + 6, LAPTOP.y + 68);
      } else if (!s.signingIn) {
        ctx.fillStyle = "#8ecf9a";
        ctx.fillText("on the phone with her", LAPTOP.x + 6, LAPTOP.y + 46);
        ctx.fillStyle = "#6a756f";
        ctx.fillText("not signing in yet", LAPTOP.x + 6, LAPTOP.y + 62);
      } else {
        ctx.fillStyle = "#c8d6cf";
        ctx.fillText("Sign in to Inkqueue", LAPTOP.x + 6, LAPTOP.y + 34);
        ctx.fillText("Approve with the number:", LAPTOP.x + 6, LAPTOP.y + 48);
        ctx.fillStyle = "#00ff1e";
        ctx.font = "34px \"Share Tech Mono\", monospace";
        ctx.fillText(String(s.realNum), LAPTOP.x + 56, LAPTOP.y + 92);
        if (s.realLive) {
          const left = Math.max(0, REAL_TIMEOUT_S - (s.t - s.realSince));
          ctx.fillStyle = "#1c2822";
          ctx.fillRect(LAPTOP.x + 6, LAPTOP.y + 104, LAPTOP.w - 12, 4);
          ctx.fillStyle = "#efe339";
          ctx.fillRect(LAPTOP.x + 6, LAPTOP.y + 104, (LAPTOP.w - 12) * (left / REAL_TIMEOUT_S), 4);
        }
      }
      ctx.fillStyle = "#4a5a50";
      ctx.font = "8px \"Share Tech Mono\", monospace";
      ctx.fillText("signins · call · report", LAPTOP.x + 6, LAPTOP.y + LAPTOP.h + 22);

      // Phone
      const jitter = s.buzz > 0 ? (Math.random() - 0.5) * 3 : 0;
      ctx.save();
      ctx.translate(jitter, 0);
      ctx.fillStyle = "#07080a";
      ctx.fillRect(PHONE.x, PHONE.y, PHONE.w, PHONE.h);
      ctx.strokeStyle = s.buzz > 0 ? "#efe339" : "#3a4a40";
      ctx.strokeRect(PHONE.x + 0.5, PHONE.y + 0.5, PHONE.w - 1, PHONE.h - 1);
      ctx.fillStyle = "#6a756f";
      ctx.font = "9px \"Share Tech Mono\", monospace";
      ctx.fillText("AUTHENTICATOR", PHONE.x + 8, PHONE.y + 15);
      const shown = s.prompts.slice(0, SHOW);
      shown.forEach((p, i) => drawCard(p, i, i === s.sel));
      if (s.prompts.length > SHOW) {
        ctx.fillStyle = "#ff5100";
        ctx.fillText(`+${s.prompts.length - SHOW} more`, PHONE.x + 8, PHONE.y + PHONE.h - 6);
      }
      if (s.phase === "flood" && !s.prompts.length) {
        ctx.fillStyle = "#3a4a40";
        ctx.fillText("quiet... for now", PHONE.x + 30, PHONE.y + 110);
      }
      ctx.restore();

      if (s.hudMsg) {
        ctx.font = "12px \"Share Tech Mono\", monospace";
        const w = Math.min(W - 40, ctx.measureText(s.hudMsg).width + 20);
        ctx.fillStyle = "rgba(7,11,9,0.88)";
        ctx.fillRect((W - w) / 2, H / 2 - 13, w, 24);
        ctx.fillStyle = "#efe339";
        ctx.fillText(s.hudMsg, (W - w) / 2 + 10, H / 2 + 3);
      }
    };

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      step(dt);
      draw();
      if (now - uiAt > 120) {
        uiAt = now;
        const s = sim.current;
        setHud({ phase: s.phase, stack: s.prompts.length, wave: wave() + 1, called: s.called });
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    function onKey(event: KeyboardEvent) {
      if (!armedRef.current || typingInTerminal(event)) return;
      const s = sim.current;
      const k = event.key;
      if (k === "ArrowUp") s.sel = Math.max(0, s.sel - 1);
      else if (k === "ArrowDown") s.sel = Math.min(Math.min(SHOW, s.prompts.length) - 1, s.sel + 1);
      else if (k === "d" || k === "D" || k === "ArrowLeft" || k === "Delete" || k === "Backspace") answer(false);
      else if (k === "a" || k === "A") answer(true);
      else return;
      event.preventDefault();
    }
    function onClick(event: MouseEvent) {
      if (!armedRef.current) return;
      const rect = canvas!.getBoundingClientRect();
      const x = ((event.clientX - rect.left) / rect.width) * W;
      const y = ((event.clientY - rect.top) / rect.height) * H;
      const i = Math.floor((y - CARD_Y0) / (CARD_H + 4));
      const s = sim.current;
      if (i < 0 || i >= Math.min(SHOW, s.prompts.length)) return;
      const cardX = PHONE.x + 8;
      const w = PHONE.w - 16;
      s.sel = i;
      if (x >= cardX + w - 86 && x < cardX + w - 46) answer(false);
      else if (x >= cardX + w - 44 && x < cardX + w - 4) answer(true);
    }
    window.addEventListener("keydown", onKey);
    canvas.addEventListener("click", onClick);
    return () => {
      cancelAnimationFrame(raf);
      api.current = null;
      window.removeEventListener("keydown", onKey);
      canvas.removeEventListener("click", onClick);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mounts once per key; commands via ref
  }, []);

  const seen = useRef(cmd.n);
  useEffect(() => {
    if (cmd.n === seen.current) return;
    seen.current = cmd.n;
    api.current?.command(cmd.word, cmd.arg);
  }, [cmd]);

  const caption = {
    idle: "Her phone is about to light up. phone opens the authenticator.",
    flood: hud.called ? "Approve only her number. Deny everything else." : "Deny what she didn't start. call desk.user for her number.",
    won: "Only her sign-in got through.",
    lost: "Someone else is in her account.",
  }[hud.phase];

  return (
    <aside
      tabIndex={-1}
      className={slow ? "inbound phoneflood slowed" : "inbound phoneflood"}
      data-phase={hud.phase}
      data-stack={hud.stack}
      data-wave={hud.wave}
      data-called={hud.called ? 1 : 0}
      data-slow={slow ? 1 : 0}
    >
      <header className="inbound-top">
        <span className="vt">PUSH FLOOD</span>
        <span className="pips" aria-label={`${hud.stack} prompts pending of ${STACK_LOSE}`}>
          {hud.phase === "idle" ? "—" : `WAVE ${hud.wave}`}
          {Array.from({ length: 4 }, (_, i) => (
            <i key={i} className={hud.stack > i * 2 ? "on" : ""} />
          ))}
        </span>
      </header>
      <div className="field-wrap">
        <canvas
          ref={canvasRef}
          className="inbound-field"
          width={W}
          height={H}
          aria-label="desk.user's phone flooding with sign-in prompts. Deny with D, approve with A, arrows pick a prompt."
        />
        <ConsoleTag slow={slow} hint={hint} />
      </div>
      <FieldNote slow={slow} caption={caption} />
    </aside>
  );
}
