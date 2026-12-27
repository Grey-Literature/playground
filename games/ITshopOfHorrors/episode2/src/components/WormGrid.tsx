import { useEffect, useRef, useState } from "react";
import ConsoleTag, { FieldNote } from "@/components/ConsoleTag";
import { CONSOLE_TIME, prefersReduced, typingInTerminal, type PaneProps } from "@/game/feel";
import { WORM_C2 } from "@/game/rounds";
import {
  ACCEPT_TICK,
  BASE_FREE,
  BASE_OFFLINE,
  BASE_SERVER,
  BASE_SPINE,
  BEACON_EVERY_S,
  BEACON_SPEED,
  CELL,
  CHECKINS_TO_LOSE,
  COLS,
  DENY_TICK,
  HOP_EVERY,
  HOP_WARN,
  MAX_HEADS,
  REAPER_FREEZE_TICKS,
  RETRAP_SPEED,
  ROWS,
  SCAN_SHOW_S,
  SMB_CLOSED_TICK,
  SPINES,
  STOCK_MAX,
  STOCK_REGEN_S,
  STOCK_START,
  ST_BOT,
  ST_DARK,
  ST_NONE,
  ST_PATCH,
  ST_WORM,
  TICK_DECAY,
  TICK_FLOOR_MS,
  TICK_START_MS,
  TOP,
  colOf,
  distField,
  floodRing,
  generate,
  headHasRoute,
  hopTarget,
  idx,
  moveHead,
  neighbors,
  passable,
  plannedPath,
  respawnPoint,
  rowOf,
  type Net,
} from "@/game/worm";

const W = COLS * CELL;
const H = TOP + ROWS * CELL;
const C2 = { x: W - 108, y: 3, w: 104, h: 14 };
const STARVE_RING_S = 0.07;
const STARVE_MAX_S = 1.3;

type Phase = "idle" | "trap" | "starve" | "won" | "botnet" | "retrap" | "lost";
type Beacon = { from: number; x: number; y: number; vx: number; vy: number };

const cx = (i: number) => colOf(i) * CELL + CELL / 2;
const cy = (i: number) => TOP + rowOf(i) * CELL + CELL / 2;

export default function WormGrid({
  armed,
  start,
  cmd,
  slow,
  hint,
  onSpill,
  onClear,
  onLog,
}: PaneProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reduced = useRef(prefersReduced());
  const armedRef = useRef(armed);
  const startRef = useRef(start);
  const slowRef = useRef(slow);
  armedRef.current = armed;
  startRef.current = start;
  slowRef.current = slow;
  const api = useRef<{ command: (word: string, arg: string) => void } | null>(null);

  const net = useRef<Net>(generate());
  const sim = useRef({
    phase: "idle" as Phase,
    heads: [] as number[],
    tickAcc: 0,
    tickMs: TICK_START_MS,
    tickMult: 1,
    ticks: 0,
    stock: STOCK_START,
    regen: 0,
    cursor: idx(8, 6),
    cursorBad: false,
    smbClosed: false,
    scanT: 0,
    scanCells: [] as number[],
    hopPlan: -1,
    hopsSeen: 0,
    spikeNagged: false,
    freeze: 0,
    reaperUsed: false,
    reaper: null as null | { x: number; y: number; tx: number; ty: number; t: number },
    penNagged: false,
    beacons: [] as Beacon[],
    beaconAcc: 0,
    checkins: 0,
    sinkholed: false,
    retrapAt: 0,
    starveT: 0,
    starveAcc: 0,
    frontier: [] as number[],
    wonT: 0,
    hudMsg: "",
    hudT: 0,
    t: 0,
    ended: false,
  });

  const [hud, setHud] = useState({ phase: "idle" as Phase, heads: 0, stock: STOCK_START, checkins: 0, smb: 0, msg: "" });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const g = net.current;

    let raf = 0;
    let last = performance.now();
    let uiAt = 0;

    const showHud = (msg: string, hold = 1.5) => {
      sim.current.hudMsg = msg;
      sim.current.hudT = hold;
    };

    const live = () => {
      const p = sim.current.phase;
      return p === "trap" || p === "retrap";
    };

    const arm = () => {
      const s = sim.current;
      const mode = startRef.current;
      s.phase = "trap";
      s.heads = mode === "accepted" ? [...g.entries] : [g.entries[0]!];
      for (const h of s.heads) g.state[h] = ST_WORM;
      s.tickMult = mode === "accepted" ? ACCEPT_TICK : mode === "denied" ? DENY_TICK : 1;
      s.tickMs = TICK_START_MS;
      s.tickAcc = 0;
      s.cursor = idx(SPINES[0] + 1, rowOf(g.entries[0]!));
      showHud(mode === "accepted" ? "TWO ENTRY POINTS · their script ran" : "PATCH THE PATH TO FILES-01", 1.8);
    };

    const loseRound = (why: string) => {
      const s = sim.current;
      if (s.ended) return;
      s.ended = true;
      s.phase = "lost";
      showHud(why, 2.2);
      window.setTimeout(() => onSpill(), reduced.current ? 900 : 2000);
    };

    const winRound = () => {
      const s = sim.current;
      if (s.phase !== "trap" && s.phase !== "retrap") return;
      s.phase = "starve";
      s.starveT = 0;
      s.starveAcc = 0;
      s.frontier = [...s.heads];
      s.hopPlan = -1;
      s.beacons = [];
      showHud("NO ROUTE · WORM STARVED", 2.2);
      onLog("good", "NO ROUTE to FILES-01. It's eating its own segment now.");
    };

    const toBotnet = () => {
      const s = sim.current;
      s.phase = "botnet";
      s.heads = [];
      s.hopPlan = -1;
      s.scanCells = [];
      for (let i = 0; i < g.state.length; i += 1) if (g.state[i] === ST_WORM) g.state[i] = ST_BOT;
      s.beaconAcc = BEACON_EVERY_S * 0.5;
      showHud("FILES-01 OWNED · BOTNET", 2.2);
      onLog("bad", "FILES-01 IS OWNED. Every host it touched is a bot now.");
      onLog("bad", `They're calling home. ${CHECKINS_TO_LOSE} check-ins and the files are gone.`);
      onLog("out", "Patch bots to cut them off (same cursor), or find the command server: beacons, then sinkhole <host>.");
    };

    const toRetrap = (why: string) => {
      const s = sim.current;
      // Cleanup: every bot (and every isolated host) is cleaned back to a plain host.
      // Your patches stay. The hole it came through is still there.
      for (let i = 0; i < g.state.length; i += 1) {
        if (g.state[i] === ST_BOT || g.state[i] === ST_DARK) g.state[i] = ST_NONE;
      }
      s.beacons = [];
      const dist = distField(g);
      const head = respawnPoint(g, dist);
      if (head < 0) {
        // Nowhere left to start from: the cleanup itself boxed it out.
        s.phase = "retrap";
        s.heads = [];
        winRound();
        return;
      }
      s.phase = "retrap";
      g.state[head] = ST_WORM;
      s.heads = [head];
      s.ticks = 0;
      s.tickAcc = 0;
      s.tickMs = TICK_START_MS / RETRAP_SPEED;
      showHud("FILES-01 RESTORED · IT'S BACK", 2);
      onLog("good", why);
      onLog("good", "FILES-01 restored from backup.");
      onLog("bad", "patch-push.ps1 ran again from the box that started it. Faster. Box it off for good.");
    };

    const checkRoute = () => {
      const s = sim.current;
      if (!live()) return;
      const dist = distField(g);
      const route = s.heads.some((h) => headHasRoute(g, h, dist));
      if (route) return;
      if (s.smbClosed || hopTarget(g, dist) < 0) {
        winRound();
        return;
      }
      if (!s.penNagged) {
        s.penNagged = true;
        showHud("PENNED · SMB STILL OPEN", 1.8);
        onLog("ticket", "It's penned in, but SMB is still open. It can hop the wall over the network. close smb.");
      }
    };

    const tick = () => {
      const s = sim.current;
      if (s.freeze > 0) {
        s.freeze -= 1;
        return;
      }
      s.ticks += 1;
      let dist = distField(g);
      const next: number[] = [];
      for (const h of s.heads) {
        const move = moveHead(g, h, dist);
        if (move.kind === "server") {
          if (s.phase === "trap") {
            toBotnet();
          } else {
            loseRound("FILES-01 OWNED AGAIN");
            onLog("bad", "It reached FILES-01 again.");
          }
          return;
        }
        if (move.kind === "dead") continue;
        g.state[move.to] = ST_WORM;
        next.push(move.to);
        dist = distField(g);
      }
      s.heads = next;

      if (!s.smbClosed) {
        const phaseInCycle = s.ticks % HOP_EVERY;
        if (phaseInCycle === HOP_EVERY - HOP_WARN && s.hopPlan < 0) {
          s.hopPlan = hopTarget(g, dist);
          if (s.hopPlan >= 0 && !s.spikeNagged) {
            s.spikeNagged = true;
            onLog("ticket", "SCAN SPIKE. It's probing a host past its reach (the blinking ring). Patch that host, or close smb.");
          }
        } else if (phaseInCycle === 0 && s.hopPlan >= 0) {
          const target = s.hopPlan;
          s.hopPlan = -1;
          if (passable(g, target) && s.heads.length < MAX_HEADS) {
            g.state[target] = ST_WORM;
            s.heads.push(target);
            s.hopsSeen += 1;
            showHud("SMB HOP", 1);
            if (s.hopsSeen === 1) {
              onLog("bad", "SMB HOP. It jumped the wall over the network. Walls don't stop file sharing.");
              onLog("out", "close smb shuts the service on every host: no more hops, and it slows down.");
            }
          } else if (g.state[target] === ST_PATCH) {
            showHud("HOP BLOCKED · host was patched", 1.2);
          }
        }
      }

      s.tickMs = Math.max(TICK_FLOOR_MS, s.tickMs * TICK_DECAY);
      checkRoute();
    };

    const canPatch = (i: number): string | null => {
      const s = sim.current;
      if (s.phase === "botnet") {
        if (g.state[i] === ST_BOT) return null;
        if (passable(g, i)) return null;
        return "nothing to patch there";
      }
      if (!passable(g, i)) return g.base[i] === BASE_SPINE ? "that's the switch" : "can't patch that";
      if (s.heads.some((h) => neighbors(h).includes(i))) return "TOO LATE · it's already probing that host";
      return null;
    };

    const placePatch = (i: number) => {
      const s = sim.current;
      if (!armedRef.current || s.ended) return;
      if (!live() && s.phase !== "botnet") return;
      const why = canPatch(i);
      if (why) {
        showHud(why, 1);
        return;
      }
      if (s.stock < 1) {
        showHud("NO PATCHES · next build is coming", 1);
        return;
      }
      s.stock -= 1;
      if (g.state[i] === ST_BOT) {
        g.state[i] = ST_DARK;
        const before = s.beacons.length;
        s.beacons = s.beacons.filter((b) => b.from !== i);
        showHud(before > s.beacons.length ? "BEACON CUT · bot isolated" : "BOT ISOLATED", 0.9);
        if (!g.state.includes(ST_BOT)) toRetrap("Every bot is isolated. Nothing left calling home.");
        return;
      }
      g.state[i] = ST_PATCH;
      checkRoute();
    };

    const command = (word: string, arg: string) => {
      const s = sim.current;
      if (word === "reaper") {
        if (s.reaperUsed) {
          onLog("out", "REAPER already ran. The CREEPER is still catching you if it can.");
          return;
        }
        if (!live() || !s.heads.length) {
          onLog("out", "Nothing for the REAPER to chase.");
          return;
        }
        s.reaperUsed = true;
        s.freeze = REAPER_FREEZE_TICKS;
        const head = s.heads[0]!;
        s.reaper = { x: 0, y: TOP, tx: cx(head), ty: cy(head), t: 0 };
        onLog("good", "REAPER: CREEPER removed... for now.");
        onLog("out", "(The first worm got the first program written to chase one.)");
        console.log(
          "%cREAPER ran on INC-669.%c Easter egg by Claude Opus 5.5 (Claude Code), for IT Shop of Horrors, Episode 2.",
          "color:#8ec8ff;font-weight:bold",
          "color:inherit",
        );
        return;
      }
      if (word === "scan") {
        if (!live()) {
          onLog("out", s.phase === "botnet" ? "Nothing is spreading. It's calling home: beacons." : "Arm the grid first: contain.");
          return;
        }
        const dist = distField(g);
        s.scanCells = s.heads.flatMap((h) => plannedPath(g, h, dist));
        s.scanT = SCAN_SHOW_S;
        onLog("out", `scan  ${s.heads.length} head${s.heads.length === 1 ? "" : "s"} spreading. Next hosts outlined on the grid.`);
        if (s.hopPlan >= 0) onLog("ticket", `SCAN SPIKE toward host ${colOf(s.hopPlan)},${rowOf(s.hopPlan)}. That's where it hops next.`);
        else if (!s.smbClosed) onLog("out", "SMB is open. Every few moves it can hop a wall.");
        return;
      }
      if (word === "close") {
        const what = arg.replace(/^port\s+/, "");
        if (what === "rdp" || what === "3389") {
          onLog("out", "RDP closed. Good hygiene, but this one rides SMB.");
          return;
        }
        if (what !== "smb" && what !== "445" && what !== "sharing" && what !== "") {
          onLog("out", "close what? close smb.");
          return;
        }
        if (s.smbClosed) {
          onLog("out", "SMB is already closed on every host.");
          return;
        }
        if (s.phase === "idle" || s.phase === "won" || s.phase === "lost") {
          onLog("out", "Arm the grid first: contain.");
          return;
        }
        s.smbClosed = true;
        s.tickMult *= SMB_CLOSED_TICK;
        s.hopPlan = -1;
        showHud("SMB CLOSED · no more hops", 1.6);
        onLog("good", "Port 445 closed on every host. No more hops, and the spread slows.");
        checkRoute();
        return;
      }
      if (word === "beacons") {
        if (s.phase !== "botnet") {
          onLog("out", s.sinkholed ? "The command server answers nothing now." : "No beacons yet. It's still spreading.");
          return;
        }
        const bots = g.state.filter((x) => x === ST_BOT).length;
        onLog("ticket", `beacon → ${WORM_C2}:443   every ~${BEACON_EVERY_S}s   from ${bots} bot${bots === 1 ? "" : "s"}`);
        onLog("out", "sinkhole <host> points that name at nothing.");
        return;
      }
      if (word === "sinkhole") {
        if (s.phase !== "botnet") {
          onLog("out", s.sinkholed ? "Already sinkholed." : "Nothing is beaconing.");
          return;
        }
        if (!arg) {
          onLog("out", "sinkhole needs a host. beacons lists it.");
          return;
        }
        if (!arg.includes("patchpush-deploy")) {
          onLog("bad", `NXDOMAIN · ${arg} isn't what they're calling. Nothing sinkholed.`);
          return;
        }
        s.sinkholed = true;
        showHud("C2 SINKHOLED", 1.6);
        toRetrap(`${WORM_C2} now resolves to nothing. Every bot went quiet.`);
      }
    };
    api.current = { command };
    if (import.meta.env.DEV) {
      // Dev-only test hook; stripped from the build (release script checks).
      const w = window as unknown as { __ep2?: Record<string, unknown> };
      w.__ep2 = { ...(w.__ep2 ?? {}), worm: { sim: sim.current, net: g, place: (i: number) => placePatch(i) } };
    }

    const step = (rawDt: number) => {
      const s = sim.current;
      if (s.ended && s.phase !== "lost") return;
      const dt = rawDt * (slowRef.current && armedRef.current ? CONSOLE_TIME : 1);
      s.t += dt;
      s.hudT = Math.max(0, s.hudT - dt);
      if (s.hudT <= 0) s.hudMsg = "";
      s.scanT = Math.max(0, s.scanT - dt);
      if (s.reaper) {
        s.reaper.t = Math.min(1, s.reaper.t + dt / 0.8);
        if (s.reaper.t >= 1 && s.freeze <= 0) s.reaper = null;
      }

      if (s.phase === "idle") {
        if (armedRef.current) arm();
        return;
      }
      if (s.phase === "lost") return;

      if (s.phase === "starve" || s.phase === "won") {
        if (s.phase === "starve") {
          s.starveT += rawDt;
          s.starveAcc += rawDt;
          while (s.starveAcc >= STARVE_RING_S) {
            s.starveAcc -= STARVE_RING_S;
            const ring = floodRing(g, s.frontier);
            for (const i of ring) g.state[i] = ST_WORM;
            s.frontier = ring;
          }
          if (!s.frontier.length || s.starveT >= STARVE_MAX_S) {
            s.phase = "won";
            s.wonT = 0;
          }
        } else {
          s.wonT += rawDt;
          if (s.wonT >= 0.7 && !s.ended) {
            s.ended = true;
            onClear();
          }
        }
        return;
      }

      if (s.stock < STOCK_MAX) {
        s.regen += dt;
        if (s.regen >= STOCK_REGEN_S) {
          s.regen = 0;
          s.stock += 1;
        }
      } else {
        s.regen = 0;
      }

      if (s.phase === "botnet") {
        s.beaconAcc += dt;
        if (s.beaconAcc >= BEACON_EVERY_S) {
          s.beaconAcc = 0;
          const calling = new Set(s.beacons.map((b) => b.from));
          const bots: number[] = [];
          for (let i = 0; i < g.state.length; i += 1) if (g.state[i] === ST_BOT && !calling.has(i)) bots.push(i);
          const from = bots[Math.floor(Math.random() * bots.length)];
          if (from !== undefined) {
            const tx = C2.x + C2.w / 2;
            const ty = C2.y + C2.h / 2;
            const d = Math.hypot(tx - cx(from), ty - cy(from)) || 1;
            s.beacons.push({
              from,
              x: cx(from),
              y: cy(from),
              vx: ((tx - cx(from)) / d) * BEACON_SPEED,
              vy: ((ty - cy(from)) / d) * BEACON_SPEED,
            });
          }
        }
        for (const b of s.beacons) {
          b.x += b.vx * dt;
          b.y += b.vy * dt;
        }
        const arrived = s.beacons.filter((b) => b.y <= C2.y + C2.h && b.x >= C2.x);
        if (arrived.length) {
          s.beacons = s.beacons.filter((b) => !arrived.includes(b));
          s.checkins += arrived.length;
          if (s.checkins >= CHECKINS_TO_LOSE) {
            onLog("bad", "Twelve check-ins. The command server has the share map.");
            loseRound("C2 HAS THE FILES");
          }
        }
        return;
      }

      // trap / retrap
      s.tickAcc += dt * 1000;
      const period = s.tickMs * s.tickMult;
      while (s.tickAcc >= period && live()) {
        s.tickAcc -= period;
        tick();
      }
    };

    const drawCell = (i: number) => {
      const s = sim.current;
      const x = colOf(i) * CELL;
      const y = TOP + rowOf(i) * CELL;
      const base = g.base[i];
      const st = g.state[i];
      if (base === BASE_SPINE) {
        ctx.fillStyle = "#16201b";
        ctx.fillRect(x, y, CELL, CELL);
        ctx.fillStyle = "#2a5a3a";
        ctx.fillRect(x + CELL / 2 - 1, y, 2, CELL);
        return;
      }
      if (base === BASE_SERVER) return;
      if (base === BASE_OFFLINE) {
        ctx.strokeStyle = "#20262a";
        ctx.beginPath();
        ctx.moveTo(x + 6, y + 6);
        ctx.lineTo(x + 14, y + 14);
        ctx.moveTo(x + 14, y + 6);
        ctx.lineTo(x + 6, y + 14);
        ctx.stroke();
        return;
      }
      const isGap = SPINES.includes(colOf(i) as 5 | 11);
      if (isGap) {
        ctx.fillStyle = "#101812";
        ctx.fillRect(x, y, CELL, CELL);
        ctx.strokeStyle = "#3a5a48";
        ctx.strokeRect(x + 1.5, y + 1.5, CELL - 3, CELL - 3);
      }
      const grey = s.phase === "won";
      if (st === ST_NONE) {
        ctx.fillStyle = "#1f2a24";
        ctx.fillRect(x + 8, y + 8, 4, 4);
      } else if (st === ST_PATCH) {
        ctx.fillStyle = "#12202c";
        ctx.fillRect(x + 2, y + 2, CELL - 4, CELL - 4);
        ctx.strokeStyle = "#8ec8ff";
        ctx.strokeRect(x + 2.5, y + 2.5, CELL - 5, CELL - 5);
        ctx.beginPath();
        ctx.moveTo(x + 6, y + 10);
        ctx.lineTo(x + 9, y + 13);
        ctx.lineTo(x + 14, y + 7);
        ctx.stroke();
      } else if (st === ST_WORM) {
        const head = s.heads.includes(i) && s.phase !== "won";
        ctx.fillStyle = grey ? "#4a4f53" : head ? "#fff1c8" : "#ffb347";
        ctx.fillRect(x + 3, y + 3, CELL - 6, CELL - 6);
        if (head) {
          ctx.fillStyle = "#07080a";
          ctx.fillRect(x + 7, y + 8, 2, 2);
          ctx.fillRect(x + 11, y + 8, 2, 2);
        }
      } else if (st === ST_BOT) {
        ctx.fillStyle = "#ff3b3b";
        ctx.fillRect(x + 4, y + 4, CELL - 8, CELL - 8);
        ctx.fillStyle = "#2a0c0c";
        ctx.fillRect(x + 8, y + 8, 4, 4);
      } else if (st === ST_DARK) {
        ctx.fillStyle = "#2a2f33";
        ctx.fillRect(x + 4, y + 4, CELL - 8, CELL - 8);
      }
    };

    const draw = () => {
      const s = sim.current;
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = "#07080a";
      ctx.fillRect(0, 0, W, H);

      // Header strip: zones, and the command server once it exists.
      ctx.font = "9px \"Share Tech Mono\", monospace";
      ctx.fillStyle = "#3a4a40";
      ctx.fillText("WORKSTATIONS", 4, 13);
      ctx.fillText("USERS", SPINES[0] * CELL + 34, 13);
      if (s.phase !== "botnet" && !s.sinkholed) ctx.fillText("SERVERS", SPINES[1] * CELL + 40, 13);
      ctx.fillStyle = "#1c2822";
      ctx.fillRect(0, TOP - 1, W, 1);
      if (s.phase === "botnet" || s.sinkholed) {
        ctx.fillStyle = s.sinkholed ? "#161a16" : "#2a0c0c";
        ctx.fillRect(C2.x, C2.y, C2.w, C2.h);
        ctx.strokeStyle = s.sinkholed ? "#3a4a40" : "#ff3b3b";
        ctx.strokeRect(C2.x + 0.5, C2.y + 0.5, C2.w - 1, C2.h - 1);
        ctx.fillStyle = s.sinkholed ? "#4a5a50" : "#ff3b3b";
        ctx.font = "8px \"Share Tech Mono\", monospace";
        ctx.fillText(s.sinkholed ? "C2 SINKHOLED" : `C2 ${s.checkins}/${CHECKINS_TO_LOSE} check-ins`, C2.x + 5, C2.y + 10);
      }

      for (let i = 0; i < COLS * ROWS; i += 1) drawCell(i);

      // FILES-01.
      const sx = Math.min(...g.server.map(colOf)) * CELL;
      const sy = TOP + Math.min(...g.server.map(rowOf)) * CELL;
      const owned = s.phase === "botnet" || s.phase === "lost";
      ctx.fillStyle = owned ? "#2a0c0c" : "#0e2a18";
      ctx.fillRect(sx + 1, sy + 1, CELL * 2 - 2, CELL * 2 - 2);
      ctx.strokeStyle = owned ? "#ff3b3b" : "#00ff1e";
      ctx.strokeRect(sx + 1.5, sy + 1.5, CELL * 2 - 3, CELL * 2 - 3);
      ctx.fillStyle = owned ? "#ff3b3b" : "#00ff1e";
      ctx.font = "9px \"Share Tech Mono\", monospace";
      ctx.fillText("FILES", sx + 7, sy + 17);
      ctx.fillText(owned ? "OWNED" : "-01", sx + (owned ? 7 : 12), sy + 29);

      // Idle: show where it will come in.
      if (s.phase === "idle") {
        const ins = startRef.current === "accepted" ? g.entries : [g.entries[0]!];
        for (const e of ins) {
          ctx.strokeStyle = "#ffb347";
          ctx.strokeRect(colOf(e) * CELL + 2.5, TOP + rowOf(e) * CELL + 2.5, CELL - 5, CELL - 5);
        }
      }

      if (s.scanT > 0) {
        ctx.strokeStyle = `rgba(239,227,57,${Math.min(1, s.scanT)})`;
        ctx.setLineDash([2, 2]);
        for (const i of s.scanCells) ctx.strokeRect(colOf(i) * CELL + 1.5, TOP + rowOf(i) * CELL + 1.5, CELL - 3, CELL - 3);
        ctx.setLineDash([]);
      }

      if (s.hopPlan >= 0 && live()) {
        // A slow breathe, not a blink.
        const a = reduced.current ? 0.9 : 0.45 + 0.45 * Math.sin(s.t * 6);
        ctx.strokeStyle = `rgba(255,179,71,${a})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(cx(s.hopPlan), cy(s.hopPlan), CELL / 2 + 1, 0, Math.PI * 2);
        ctx.stroke();
        ctx.lineWidth = 1;
      }

      ctx.fillStyle = "#ff3b3b";
      for (const b of s.beacons) ctx.fillRect(b.x - 1.5, b.y - 1.5, 3, 3);

      if (s.reaper) {
        const rx = s.reaper.x + (s.reaper.tx - s.reaper.x) * s.reaper.t;
        const ry = s.reaper.y + (s.reaper.ty - s.reaper.y) * s.reaper.t;
        ctx.strokeStyle = "#8ec8ff";
        ctx.beginPath();
        ctx.arc(rx, ry, 6, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = "#8ec8ff";
        ctx.font = "8px \"Share Tech Mono\", monospace";
        ctx.fillText("R", rx - 2.5, ry + 3);
      }

      if (armedRef.current && (live() || s.phase === "botnet")) {
        const i = s.cursor;
        ctx.strokeStyle = s.cursorBad ? "#ff5100" : "#8ec8ff";
        ctx.lineWidth = 2;
        ctx.strokeRect(colOf(i) * CELL + 1, TOP + rowOf(i) * CELL + 1, CELL - 2, CELL - 2);
        ctx.lineWidth = 1;
      }

      if (s.hudMsg) {
        ctx.font = "12px \"Share Tech Mono\", monospace";
        const w = Math.min(W - 40, ctx.measureText(s.hudMsg).width + 20);
        ctx.fillStyle = "rgba(7,11,9,0.85)";
        ctx.fillRect((W - w) / 2, H / 2 - 13, w, 24);
        ctx.fillStyle = "#efe339";
        ctx.fillText(s.hudMsg, (W - w) / 2 + 10, H / 2 + 3);
      }
    };

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      step(dt);
      const s = sim.current;
      s.cursorBad = live() || s.phase === "botnet" ? canPatch(s.cursor) !== null : false;
      draw();
      if (now - uiAt > 120) {
        uiAt = now;
        setHud({
          phase: s.phase,
          heads: s.heads.length,
          stock: s.stock,
          checkins: s.checkins,
          smb: s.smbClosed ? 0 : 1,
          msg: s.hudMsg,
        });
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    function onKey(event: KeyboardEvent) {
      if (!armedRef.current || typingInTerminal(event)) return;
      const s = sim.current;
      let c = colOf(s.cursor);
      let r = rowOf(s.cursor);
      if (event.key === "ArrowLeft") c = Math.max(0, c - 1);
      else if (event.key === "ArrowRight") c = Math.min(COLS - 1, c + 1);
      else if (event.key === "ArrowUp") r = Math.max(0, r - 1);
      else if (event.key === "ArrowDown") r = Math.min(ROWS - 1, r + 1);
      else if (event.key === " ") {
        event.preventDefault();
        placePatch(s.cursor);
        return;
      } else return;
      event.preventDefault();
      s.cursor = idx(c, r);
    }
    const cellAt = (event: MouseEvent) => {
      const rect = canvas.getBoundingClientRect();
      const x = ((event.clientX - rect.left) / rect.width) * W;
      const y = ((event.clientY - rect.top) / rect.height) * H - TOP;
      if (y < 0) return -1;
      const c = Math.floor(x / CELL);
      const r = Math.floor(y / CELL);
      if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return -1;
      return idx(c, r);
    };
    function onMove(event: MouseEvent) {
      const i = cellAt(event);
      if (i >= 0) sim.current.cursor = i;
    }
    function onClick(event: MouseEvent) {
      const i = cellAt(event);
      if (i < 0) return;
      sim.current.cursor = i;
      placePatch(i);
    }
    window.addEventListener("keydown", onKey);
    canvas.addEventListener("mousemove", onMove);
    canvas.addEventListener("click", onClick);

    return () => {
      cancelAnimationFrame(raf);
      api.current = null;
      window.removeEventListener("keydown", onKey);
      canvas.removeEventListener("mousemove", onMove);
      canvas.removeEventListener("click", onClick);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- grid mounts once per key; commands via ref
  }, []);

  const seen = useRef(cmd.n);
  useEffect(() => {
    if (cmd.n === seen.current) return;
    seen.current = cmd.n;
    api.current?.command(cmd.word, cmd.arg);
  }, [cmd]);

  const caption = {
    idle: "The script lands on the boxed host. contain arms the grid.",
    trap: "Arrows + Space or click: patch hosts to cut every path to FILES-01.",
    retrap: "It's back, faster. Cut every path to FILES-01.",
    starve: "No route. It's eating its own segment.",
    won: "Segment quiet.",
    botnet: "Bots are calling home. Patch bots, or beacons → sinkhole.",
    lost: "FILES-01 is gone.",
  }[hud.phase];

  const g = net.current;
  return (
    <aside
      tabIndex={-1}
      className={slow ? "inbound wormgrid slowed" : "inbound wormgrid"}
      data-phase={hud.phase}
      data-heads={hud.heads}
      data-stock={hud.stock}
      data-checkins={hud.checkins}
      data-smb={hud.smb}
      data-slow={slow ? 1 : 0}
      data-gaps={g.gaps.map((i) => `${colOf(i)}:${rowOf(i)}`).join(",")}
      data-server={g.server.map((i) => `${colOf(i)}:${rowOf(i)}`).join(",")}
      data-free={g.base.map((b) => (b === BASE_FREE ? "1" : "0")).join("")}
    >
      <header className="inbound-top">
        <span className="vt">{hud.phase === "botnet" ? "BOTNET" : "SEGMENT"}</span>
        <span className="pips" aria-label={`Patches ${hud.stock} of ${STOCK_MAX}`}>
          {hud.phase === "botnet" ? `C2 ${hud.checkins}/${CHECKINS_TO_LOSE}` : hud.smb ? "SMB OPEN" : "SMB CLOSED"}
          {Array.from({ length: STOCK_MAX }, (_, i) => (
            <i key={i} className={i < hud.stock ? "on" : ""} />
          ))}
        </span>
      </header>
      <div className="field-wrap">
        <canvas
          ref={canvasRef}
          className="inbound-field worm-field"
          width={W}
          height={H}
          aria-label="The network as a grid. The worm grows toward FILES-01. Arrows and Space, or click, drop patches."
        />
        <ConsoleTag slow={slow} hint={hint} />
      </div>
      <FieldNote slow={slow} caption={caption} />
    </aside>
  );
}
