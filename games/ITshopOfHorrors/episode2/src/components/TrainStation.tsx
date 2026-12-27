import { useEffect, useRef, useState } from "react";
import ConsoleTag, { FieldNote } from "@/components/ConsoleTag";
import { CONSOLE_TIME, prefersReduced, typingInTerminal, type PaneProps } from "@/game/feel";

// Infostealer: a pickpocket on a pixel train platform. Saved passwords and
// cookies wander the crowd; one commuter is lifting them into a bag. Herd
// them into the vault, tag the thief, and don't let him board with a full bag.

const W = 360;
const H = 260;

/** Tuning knobs. */
const DEPART_S = 70; // seconds until the train leaves
const DENY_EXTRA_S = 10; // deny: the train leaves later
const ACCEPT_BAG = 2; // accept: he already has this many
const CREDS = 9;
const BAG_MAX = 5;
const GUARD_SPEED = 120;
const HERD_R = 42; // creds shy away from the guard inside this radius
const HERD_PUSH = 150; // peaks above GUARD_SPEED, so a cred rides ~14 px ahead of you instead of being overrun
const CRED_WANDER = 16;
const COMMUTER_SPEED = [30, 44];
const THIEF_SPEED = 46;
const FLEE_R = 60; // once named by handles, he runs from you inside this radius
const FLEE_SPEED = 70;
const STEAL_R = 9;
const STEAL_COOLDOWN_S = 1;
const TAG_R = 20;
const STUN_S = 1;

const TOP = 20; // header strip
const PLAT = { x0: 6, y0: TOP + 6, x1: W - 6, y1: H - 30 };
const VAULT = { x: 8, y: 70, w: 50, h: 110 };
const DOOR = { x: W - 28, y: 100, w: 20, h: 56 };

const PROCS = [
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files\\Microsoft\\Teams\\ms-teams.exe",
  "C:\\Program Files\\Microsoft OneDrive\\OneDrive.exe",
  "C:\\Windows\\explorer.exe",
  "C:\\Program Files\\QueueIndex\\QueueIndex.exe",
];
const THIEF_PATH = "C:\\Users\\t3\\AppData\\Local\\Temp\\chrome.exe";

type Vec = { x: number; y: number };
type Cred = Vec & { id: number; kind: "key" | "cookie"; state: "loose" | "vault" | "bag"; vx: number; vy: number };
type Commuter = Vec & { label: string; pid: number; path: string; thief: boolean; tx: number; ty: number; speed: number };
type Phase = "idle" | "patrol" | "won" | "lost";

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const dist = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.y - b.y);
const inVault = (p: Vec) => p.x >= VAULT.x && p.x <= VAULT.x + VAULT.w && p.y >= VAULT.y && p.y <= VAULT.y + VAULT.h;
const clampPlat = (p: Vec, pad = 4) => {
  p.x = Math.max(PLAT.x0 + pad, Math.min(PLAT.x1 - pad, p.x));
  p.y = Math.max(PLAT.y0 + pad, Math.min(PLAT.y1 - pad, p.y));
};
/** Commuters and the thief stay out of the vault. */
const keepOutOfVault = (p: Vec) => {
  if (!inVault(p)) return;
  p.x = VAULT.x + VAULT.w + 2;
};
const openSpot = (): Vec => ({ x: rand(VAULT.x + VAULT.w + 20, DOOR.x - 20), y: rand(PLAT.y0 + 12, PLAT.y1 - 12) });

function makeCrowd(): Commuter[] {
  const thiefAt = Math.floor(Math.random() * 6);
  const procs = [...PROCS].sort(() => Math.random() - 0.5);
  let p = 0;
  return Array.from({ length: 6 }, (_, i) => {
    const spot = openSpot();
    const t = openSpot();
    const thief = i === thiefAt;
    return {
      ...spot,
      label: `P${i + 1}`,
      pid: 2100 + i * 137 + Math.floor(Math.random() * 90),
      path: thief ? THIEF_PATH : procs[p++]!,
      thief,
      tx: t.x,
      ty: t.y,
      speed: thief ? THIEF_SPEED : rand(COMMUTER_SPEED[0]!, COMMUTER_SPEED[1]!),
    };
  });
}

function makeCreds(): Cred[] {
  return Array.from({ length: CREDS }, (_, i) => ({
    ...openSpot(),
    id: i,
    kind: i % 3 === 2 ? "cookie" : "key",
    state: "loose",
    vx: rand(-1, 1) * CRED_WANDER,
    vy: rand(-1, 1) * CRED_WANDER,
  }));
}

export default function TrainStation({ armed, start, cmd, slow, hint, onSpill, onClear, onLog }: PaneProps) {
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
    clock: DEPART_S,
    guard: { x: VAULT.x + VAULT.w + 30, y: (PLAT.y0 + PLAT.y1) / 2 } as Vec,
    moveTo: null as Vec | null,
    keys: new Set<string>(),
    creds: makeCreds(),
    crowd: makeCrowd(),
    bag: 0,
    stealCd: 0,
    stun: 0,
    named: false,
    bolting: false,
    firstLift: false,
    hudMsg: "",
    hudT: 0,
    ended: false,
  });
  const [hud, setHud] = useState({ phase: "idle" as Phase, bag: 0, loose: CREDS, vaulted: 0, clock: DEPART_S, named: false });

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

    const thief = () => sim.current.crowd.find((c) => c.thief)!;
    const showHud = (msg: string, hold = 1.4) => {
      sim.current.hudMsg = msg;
      sim.current.hudT = hold;
    };
    const finish = (won: boolean, msg: string) => {
      const s = sim.current;
      if (s.ended) return;
      s.ended = true;
      s.phase = won ? "won" : "lost";
      showHud(msg, 2.4);
      window.setTimeout(() => (won ? onClear() : onSpill()), reduced.current ? 700 : 1600);
    };

    const tag = () => {
      const s = sim.current;
      if (s.phase !== "patrol" || s.stun > 0) return;
      let near: Commuter | null = null;
      let best = TAG_R;
      for (const c of s.crowd) {
        const d = dist(c, s.guard);
        if (d < best) {
          best = d;
          near = c;
        }
      }
      if (!near) {
        showHud("NOBODY IN REACH", 0.6);
        return;
      }
      if (near.thief) {
        const back = s.bag;
        s.creds.forEach((c) => {
          if (c.state === "bag") {
            c.state = "vault";
            c.x = rand(VAULT.x + 8, VAULT.x + VAULT.w - 8);
            c.y = rand(VAULT.y + 8, VAULT.y + VAULT.h - 8);
          }
        });
        s.bag = 0;
        onLog("good", `TAGGED ${near.label}. ${THIEF_PATH} killed${back ? `; ${back} credential${back === 1 ? "" : "s"} recovered from the bag` : ""}.`);
        finish(true, "THIEF TAGGED");
        return;
      }
      s.stun = STUN_S;
      showHud(`FALSE ALARM · ${near.label}`, 1);
      onLog("out", `${near.label} is ${near.path.split("\\").pop()} from ${near.path.slice(0, near.path.lastIndexOf("\\"))}. Just a commuter.`);
    };

    const command = (word: string) => {
      const s = sim.current;
      if (word === "ps") {
        const rows = s.crowd.map((c) => `${c.label}  ${String(c.pid).padEnd(5)} ${c.path.split("\\").pop()!.padEnd(15)} ${c.path}`);
        onLog("out", ["ON THE PLATFORM  (label · pid · name · path)", ...rows].join("\n"));
        onLog("out", "Same name doesn't mean the same program. Look at where it runs from.");
        return;
      }
      if (word === "handles") {
        const t = thief();
        s.named = true;
        onLog("out", `handles "Login Data" "Cookies"\n${t.label}  ${t.pid}  chrome.exe  ${THIEF_PATH}\n  holds  Login Data, Cookies, Local State`);
        onLog("ticket", `${t.label} has the password store open. Marked red. He knows you know.`);
        showHud(`${t.label} MARKED`, 1.2);
      }
    };
    api.current = { command };

    if (import.meta.env.DEV) {
      // Dev-only test hook; stripped from the build (release script checks).
      const w = window as unknown as { __ep2?: Record<string, unknown> };
      w.__ep2 = { ...(w.__ep2 ?? {}), infostealer: { sim: sim.current, tag } };
    }

    const walkTo = (c: Commuter, target: Vec, speed: number, dt: number) => {
      const d = dist(c, target);
      if (d < 1) return true;
      const step = Math.min(d, speed * dt);
      c.x += ((target.x - c.x) / d) * step;
      c.y += ((target.y - c.y) / d) * step;
      return d - step < 2;
    };

    const step = (rawDt: number) => {
      const s = sim.current;
      const dt = rawDt * (slowRef.current && armedRef.current ? CONSOLE_TIME : 1);
      s.hudT = Math.max(0, s.hudT - dt);
      if (s.hudT <= 0) s.hudMsg = "";

      if (s.phase === "idle") {
        if (!armedRef.current) return;
        s.phase = "patrol";
        const mode = startRef.current;
        if (mode === "denied") s.clock += DENY_EXTRA_S;
        if (mode === "accepted") {
          s.creds.slice(0, ACCEPT_BAG).forEach((c) => (c.state = "bag"));
          s.bag = ACCEPT_BAG;
          showHud(`UPDATE RAN · ${ACCEPT_BAG} ALREADY LIFTED`, 1.6);
        } else {
          showHud("PLATFORM OPEN", 1);
        }
        return;
      }
      if (s.phase !== "patrol" || s.ended) return;

      s.clock = Math.max(0, s.clock - dt);
      s.stealCd = Math.max(0, s.stealCd - dt);
      s.stun = Math.max(0, s.stun - dt);

      // Guard
      if (s.stun <= 0) {
        let dx = 0;
        let dy = 0;
        if (s.keys.has("ArrowLeft")) dx -= 1;
        if (s.keys.has("ArrowRight")) dx += 1;
        if (s.keys.has("ArrowUp")) dy -= 1;
        if (s.keys.has("ArrowDown")) dy += 1;
        if (dx || dy) {
          s.moveTo = null;
          const n = Math.hypot(dx, dy);
          s.guard.x += (dx / n) * GUARD_SPEED * dt;
          s.guard.y += (dy / n) * GUARD_SPEED * dt;
        } else if (s.moveTo) {
          const d = dist(s.guard, s.moveTo);
          const st = Math.min(d, GUARD_SPEED * dt);
          if (d > 1) {
            s.guard.x += ((s.moveTo.x - s.guard.x) / d) * st;
            s.guard.y += ((s.moveTo.y - s.guard.y) / d) * st;
          } else s.moveTo = null;
        }
        clampPlat(s.guard, 6);
      }

      // Creds: wander, shy from the guard, lock in the vault.
      for (const c of s.creds) {
        if (c.state !== "loose") continue;
        if (Math.random() < dt * 0.8) {
          c.vx = rand(-1, 1) * CRED_WANDER;
          c.vy = rand(-1, 1) * CRED_WANDER;
        }
        let px = c.vx;
        let py = c.vy;
        const d = dist(c, s.guard);
        if (d < HERD_R && d > 0.1) {
          const k = HERD_PUSH * (1 - d / HERD_R) + 20;
          px += ((c.x - s.guard.x) / d) * k;
          py += ((c.y - s.guard.y) / d) * k;
        }
        c.x += px * dt;
        c.y += py * dt;
        clampPlat(c, 4);
        if (inVault(c)) {
          c.state = "vault";
          showHud("LOCKED IN THE VAULT", 0.6);
        }
      }

      const loose = s.creds.filter((c) => c.state === "loose");
      const t = thief();

      // Thief: lift what's loose; bolt for the door when the bag is full or nothing's left.
      if (!s.bolting && (s.bag >= BAG_MAX || (loose.length === 0 && s.bag > 0))) {
        s.bolting = true;
        onLog("bad", `${t.label} is heading for the train door with ${s.bag} credential${s.bag === 1 ? "" : "s"}.`);
        showHud("HE'S RUNNING FOR THE TRAIN", 1.4);
      }
      const gd = dist(t, s.guard);
      if (s.named && gd < FLEE_R && gd > 0.1) {
        t.x += ((t.x - s.guard.x) / gd) * FLEE_SPEED * dt;
        t.y += ((t.y - s.guard.y) / gd) * FLEE_SPEED * dt;
        if (s.bolting) walkTo(t, { x: DOOR.x, y: DOOR.y + DOOR.h / 2 }, THIEF_SPEED * 0.5, dt);
      } else if (s.bolting) {
        if (walkTo(t, { x: DOOR.x, y: DOOR.y + DOOR.h / 2 }, THIEF_SPEED * 1.2, dt)) {
          onLog("bad", `${t.label} boarded with ${s.bag} credentials. They're for sale before the train reaches the next stop.`);
          finish(false, "HE BOARDED THE TRAIN");
          return;
        }
      } else if (loose.length) {
        let target = loose[0]!;
        for (const c of loose) if (dist(c, t) < dist(target, t)) target = c;
        // He weaves a little so he doesn't walk a ruler line.
        const wob = Math.sin(s.clock * 3 + t.pid) * 10;
        walkTo(t, { x: target.x, y: target.y + wob }, t.speed, dt);
      }
      clampPlat(t, 6);
      keepOutOfVault(t);
      if (s.stealCd <= 0 && s.bag < BAG_MAX) {
        const hit = loose.find((c) => dist(c, t) < STEAL_R);
        if (hit) {
          hit.state = "bag";
          s.bag += 1;
          s.stealCd = STEAL_COOLDOWN_S;
          if (!s.firstLift) {
            s.firstLift = true;
            onLog("ticket", "A saved password just vanished off the platform. Someone is lifting them. ps lists who's running; handles shows who has the password store open.");
          }
        }
      }

      // Commuters drift between spots.
      for (const c of s.crowd) {
        if (c.thief) continue;
        if (walkTo(c, { x: c.tx, y: c.ty }, c.speed, dt)) {
          const n = openSpot();
          c.tx = n.x;
          c.ty = n.y;
        }
        keepOutOfVault(c);
      }

      const nowLoose = s.creds.filter((c) => c.state === "loose").length;
      if (nowLoose === 0 && s.bag === 0) {
        onLog("good", "Every saved credential is in the vault. Nothing left on the platform to lift.");
        finish(true, "ALL VAULTED");
        return;
      }
      if (s.clock <= 0) {
        if (s.bag > 0) {
          onLog("bad", `The train left with ${t.label} and ${s.bag} credential${s.bag === 1 ? "" : "s"} aboard.`);
          finish(false, "THE TRAIN LEFT");
        } else {
          onLog("good", "The train left. His bag was empty.");
          finish(true, "EMPTY-HANDED");
        }
      }
    };

    const drawPerson = (c: Commuter) => {
      const s = sim.current;
      const red = c.thief && s.named;
      ctx.fillStyle = red ? "#ff3b3b" : "#8a9a90";
      ctx.fillRect(c.x - 4, c.y - 6, 8, 12);
      ctx.fillStyle = red ? "#ff8a7a" : "#c8d6cf";
      ctx.fillRect(c.x - 3, c.y - 11, 6, 5);
      ctx.fillStyle = red ? "#ff3b3b" : "#6a756f";
      ctx.font = "8px \"Share Tech Mono\", monospace";
      ctx.fillText(c.label, c.x - 5, c.y + 15);
      if (c.thief && s.bag > 0 && (s.named || s.bolting)) {
        ctx.fillStyle = "#846f4c";
        ctx.fillRect(c.x + 4, c.y - 2, 5, 6);
      }
    };

    const draw = () => {
      const s = sim.current;
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = "#0b0d0e";
      ctx.fillRect(0, 0, W, H);

      // Header
      ctx.fillStyle = "#0e2a18";
      ctx.fillRect(4, 3, W - 8, 14);
      ctx.font = "9px \"Share Tech Mono\", monospace";
      const mm = Math.floor(s.clock / 60);
      const ss = Math.floor(s.clock % 60);
      ctx.fillStyle = s.clock < 15 ? "#ff5100" : "#8ecf9a";
      ctx.fillText(
        s.phase === "idle"
          ? "PLATFORM 3 · patrol to start"
          : `DEPARTS ${mm}:${String(ss).padStart(2, "0")} · arrows/click move · Space tags`,
        8,
        13,
      );

      // Platform + tracks
      ctx.fillStyle = "#14181a";
      ctx.fillRect(PLAT.x0, PLAT.y0, PLAT.x1 - PLAT.x0, PLAT.y1 - PLAT.y0);
      ctx.fillStyle = "#efe339";
      ctx.fillRect(PLAT.x0, PLAT.y1 - 3, PLAT.x1 - PLAT.x0, 2);
      ctx.fillStyle = "#2a2622";
      ctx.fillRect(0, PLAT.y1 + 4, W, 2);
      ctx.fillRect(0, PLAT.y1 + 11, W, 2);
      for (let x = 4; x < W; x += 14) ctx.fillRect(x, PLAT.y1 + 2, 4, 13);

      // Vault
      ctx.fillStyle = "#0e1a14";
      ctx.fillRect(VAULT.x, VAULT.y, VAULT.w, VAULT.h);
      ctx.strokeStyle = "#00ff1e";
      ctx.strokeRect(VAULT.x + 0.5, VAULT.y + 0.5, VAULT.w - 1, VAULT.h - 1);
      ctx.fillStyle = "#00ff1e";
      ctx.font = "8px \"Share Tech Mono\", monospace";
      ctx.fillText("VAULT", VAULT.x + 12, VAULT.y - 11);
      ctx.fillStyle = "#4a7a58";
      ctx.fillText("pw manager", VAULT.x + 3, VAULT.y - 3);

      // Train door
      ctx.fillStyle = s.bolting ? "#2a1210" : "#121a20";
      ctx.fillRect(DOOR.x, DOOR.y, DOOR.w, DOOR.h);
      ctx.strokeStyle = s.bolting ? "#ff5100" : "#3a5a7a";
      ctx.strokeRect(DOOR.x + 0.5, DOOR.y + 0.5, DOOR.w - 1, DOOR.h - 1);
      ctx.fillStyle = s.bolting ? "#ff5100" : "#5a7a9a";
      ctx.fillText("TRAIN", DOOR.x - 4, DOOR.y - 4);

      // Creds
      for (const c of s.creds) {
        if (c.state === "bag") continue;
        ctx.fillStyle = c.state === "vault" ? "#3a7a48" : c.kind === "key" ? "#efe339" : "#d9a066";
        if (c.kind === "key") {
          ctx.fillRect(c.x - 3, c.y - 2, 3, 4);
          ctx.fillRect(c.x, c.y - 1, 4, 2);
        } else {
          ctx.beginPath();
          ctx.arc(c.x, c.y, 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      for (const c of s.crowd) drawPerson(c);

      // Guard (you)
      const g = s.guard;
      ctx.strokeStyle = "rgba(152,208,251,0.25)";
      ctx.beginPath();
      ctx.arc(g.x, g.y, HERD_R, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = s.stun > 0 ? "#4a6a8a" : "#98d0fb";
      ctx.fillRect(g.x - 5, g.y - 7, 10, 14);
      ctx.fillStyle = "#07080a";
      ctx.fillRect(g.x - 3, g.y - 3, 6, 2);
      if (s.moveTo) {
        ctx.strokeStyle = "rgba(152,208,251,0.5)";
        ctx.strokeRect(s.moveTo.x - 3, s.moveTo.y - 3, 6, 6);
      }

      // Counts
      const loose = s.creds.filter((c) => c.state === "loose").length;
      const vaulted = s.creds.filter((c) => c.state === "vault").length;
      ctx.fillStyle = "#0b0d0e";
      ctx.fillRect(0, H - 13, W, 13);
      ctx.fillStyle = "#6a756f";
      ctx.font = "9px \"Share Tech Mono\", monospace";
      ctx.fillText(`loose ${loose} · vaulted ${vaulted} · missing ${s.bag}/${BAG_MAX}`, 8, H - 6);

      if (s.hudMsg) {
        ctx.font = "12px \"Share Tech Mono\", monospace";
        const w = Math.min(W - 40, ctx.measureText(s.hudMsg).width + 20);
        ctx.fillStyle = "rgba(7,11,9,0.88)";
        ctx.fillRect((W - w) / 2, TOP + 8, w, 24);
        ctx.fillStyle = "#efe339";
        ctx.fillText(s.hudMsg, (W - w) / 2 + 10, TOP + 24);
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
        setHud({
          phase: s.phase,
          bag: s.bag,
          loose: s.creds.filter((c) => c.state === "loose").length,
          vaulted: s.creds.filter((c) => c.state === "vault").length,
          clock: Math.ceil(s.clock),
          named: s.named,
        });
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    const ARROWS = new Set(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]);
    function onDown(event: KeyboardEvent) {
      if (!armedRef.current || typingInTerminal(event)) return;
      if (ARROWS.has(event.key)) {
        sim.current.keys.add(event.key);
        event.preventDefault();
      } else if (event.key === " " || event.key === "Spacebar") {
        tag();
        event.preventDefault();
      }
    }
    function onUp(event: KeyboardEvent) {
      sim.current.keys.delete(event.key);
    }
    function release() {
      sim.current.keys.clear();
    }
    function onClick(event: MouseEvent) {
      if (!armedRef.current) return;
      const rect = canvas!.getBoundingClientRect();
      const p = {
        x: ((event.clientX - rect.left) / rect.width) * W,
        y: ((event.clientY - rect.top) / rect.height) * H,
      };
      clampPlat(p, 6);
      sim.current.moveTo = p;
    }
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    window.addEventListener("focusin", release);
    canvas.addEventListener("click", onClick);
    return () => {
      cancelAnimationFrame(raf);
      api.current = null;
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
      window.removeEventListener("focusin", release);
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
    idle: "Platform 3. patrol to walk it.",
    patrol: hud.named
      ? "He's marked. Space next to him tags him."
      : "Herd the keys and cookies into the vault. Find who's lifting them.",
    won: "Nothing left the station.",
    lost: "Her passwords are for sale.",
  }[hud.phase];

  return (
    <aside
      tabIndex={-1}
      className={slow ? "inbound trainstation slowed" : "inbound trainstation"}
      data-phase={hud.phase}
      data-bag={hud.bag}
      data-loose={hud.loose}
      data-vaulted={hud.vaulted}
      data-clock={hud.clock}
      data-named={hud.named ? 1 : 0}
      data-slow={slow ? 1 : 0}
    >
      <header className="inbound-top">
        <span className="vt">PLATFORM 3</span>
        <span className="pips" aria-label={`${hud.bag} of ${BAG_MAX} credentials lifted`}>
          BAG
          {Array.from({ length: BAG_MAX }, (_, i) => (
            <i key={i} className={hud.bag > i ? "on" : ""} />
          ))}
        </span>
      </header>
      <div className="field-wrap">
        <canvas
          ref={canvasRef}
          className="inbound-field"
          width={W}
          height={H}
          aria-label="A train platform. Herd wandering passwords into the vault on the left and tag the commuter who is stealing them. Arrows or a click move, Space tags."
        />
        <ConsoleTag slow={slow} hint={hint} />
      </div>
      <FieldNote slow={slow} caption={caption} />
    </aside>
  );
}
