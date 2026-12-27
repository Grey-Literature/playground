import { useEffect, useRef, useState } from "react";
import ConsoleTag, { FieldNote } from "@/components/ConsoleTag";
import { CONSOLE_TIME, prefersReduced, typingInTerminal } from "@/game/feel";
import { CORE_OPENS_AT } from "@/game/rounds";

const W = 360;
const H = 260;
const KILL = 22;

/** Tuning knobs. */
const SWAY_PX = 40;
const SWAY_RATE = 0.7;
const SPIN_RATE = 0.35;
const CORE_FRAC = 0.42;
const SHIP_SPAWN = { x: 64, y: H - 60, a: -0.5 };

/** Hull panels, one per quadrant, in the same order as the round's panels / TROJAN_XRAY. */
const PANELS = ["Signer", "Rights", "Network", "Startup"] as const;
const PANEL_TAG: Record<string, string> = { Signer: "SIG", Rights: "ADM", Network: "NET", Startup: "RUN" };
const PANEL_VERB: Record<string, string> = { Signer: "verify", Rights: "inspect", Network: "netstat", Startup: "autoruns" };

export type InboundStatus = "quiet" | "inbound" | "armed" | "spilled" | "detonated" | "clear";
export type KillHow = "sealed" | "contained";
type LogKind = "out" | "good" | "bad" | "ticket";

type Body = {
  x: number; y: number; vx: number; vy: number; r: number;
  alive: boolean; splits: number; turn: number;
};
type Bullet = { x: number; y: number; vx: number; vy: number; life: number };
type Spark = { x: number; y: number; vx: number; vy: number; life: number; color: string };

const HULL = [
  [0, -26], [12, -18], [24, -6], [18, 8], [8, 20], [-8, 16], [-22, 6], [-18, -8], [-8, -20],
];
const STARS = Array.from({ length: 32 }, (_, i) => ({
  x: (i * 53) % W,
  y: (i * 97) % H,
}));

function wrapY(y: number) {
  if (y < 0) return y + H;
  if (y >= H) return y - H;
  return y;
}

function makeSoldier(x: number, y: number, r: number, splits: number): Body {
  const angle = Math.PI + (Math.random() - 0.5) * (splits > 0 ? 1.6 : 2.4);
  const speed = 22 + Math.random() * 40;
  return {
    x, y, r, alive: true, splits,
    vx: Math.cos(angle) * speed,
    vy: Math.sin(angle) * speed,
    turn: (Math.random() - 0.5) * 1.4,
  };
}

function dist(ax: number, ay: number, bx: number, by: number) {
  return Math.hypot(ax - bx, ay - by);
}

/** Which hull quadrant (0..3) a world point sits in, given the horse's spin. */
function quadrant(hx: number, hy: number, spin: number, px: number, py: number) {
  const tau = Math.PI * 2;
  let a = Math.atan2(py - hy, px - hx) - spin;
  a = ((a % tau) + tau) % tau;
  return Math.floor(a / (Math.PI / 2)) % 4;
}

export default function Inbound({
  running,
  armed,
  pace,
  status,
  xray,
  slow,
  hint,
  onSpill,
  onDetonate,
  onLog,
}: {
  running: boolean;
  armed: boolean;
  pace: number;
  status: InboundStatus;
  /** Panel names x-rayed from the console so far. */
  xray: string[];
  /** Console has focus mid-fight: the field runs at CONSOLE_TIME. */
  slow: boolean;
  hint: boolean;
  onSpill: () => void;
  onDetonate: (how: KillHow) => void;
  onLog: (kind: LogKind, text: string) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const paneRef = useRef<HTMLElement>(null);
  const reduced = useRef(prefersReduced());
  const runningRef = useRef(running);
  const armedRef = useRef(armed);
  const paceRef = useRef(pace);
  const statusRef = useRef(status);
  const xrayRef = useRef(xray);
  const slowRef = useRef(slow);
  const onLogRef = useRef(onLog);
  runningRef.current = running;
  armedRef.current = armed;
  paceRef.current = pace;
  statusRef.current = status;
  xrayRef.current = xray;
  slowRef.current = slow;
  onLogRef.current = onLog;

  const sim = useRef({
    horse: { x: W - 48, y: H / 2, baseY: H / 2, r: 28, hp: 3, alive: true, spin: 0, knock: 0, flash: 0 },
    ship: { x: SHIP_SPAWN.x, y: SHIP_SPAWN.y, a: SHIP_SPAWN.a, vx: 0, vy: 0, live: false, thrust: false },
    soldiers: [] as Body[],
    bullets: [] as Bullet[],
    sparks: [] as Spark[],
    left: false,
    right: false,
    thrust: false,
    fireCd: 0,
    t: 0,
    ended: false,
    hudMsg: "",
    hudT: 0,
    nudgedCore: false,
    nudgedArmor: false,
  });

  const [hud, setHud] = useState({ hx: W - 48, hy: H / 2, sx: SHIP_SPAWN.x, sy: SHIP_SPAWN.y, sa: SHIP_SPAWN.a, hp: 3, alive: 1 });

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
    if (import.meta.env.DEV) {
      // Dev-only test hook; stripped from the build (release script checks).
      const w = window as unknown as { __ep2?: Record<string, unknown> };
      w.__ep2 = { ...(w.__ep2 ?? {}), trojan: { sim: sim.current } };
    }

    const showHud = (msg: string, hold = 1.4) => {
      sim.current.hudMsg = msg;
      sim.current.hudT = hold;
    };

    const finish = (how: KillHow | "spill") => {
      const s = sim.current;
      if (s.ended) return;
      s.ended = true;
      if (how === "spill") onSpill();
      else onDetonate(how);
    };

    const spark = (x: number, y: number, color: string, n = 6) => {
      if (reduced.current) n = 3;
      for (let i = 0; i < n; i += 1) {
        const a = Math.random() * Math.PI * 2;
        const v = 40 + Math.random() * 60;
        sim.current.sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.35, color });
      }
    };

    const step = (rawDt: number) => {
      const s = sim.current;
      if (s.ended || !runningRef.current) return;
      const dt = rawDt * (slowRef.current && armedRef.current ? CONSOLE_TIME : 1);
      s.t += dt;
      s.hudT = Math.max(0, s.hudT - dt);
      if (s.hudT <= 0) s.hudMsg = "";
      const drift = 10000 / paceRef.current;
      const horse = s.horse;
      horse.flash = Math.max(0, horse.flash - dt);

      if (armedRef.current && !s.ship.live) {
        s.ship.live = true;
        s.ship.x = SHIP_SPAWN.x;
        s.ship.y = SHIP_SPAWN.y;
        s.ship.a = SHIP_SPAWN.a;
        s.ship.vx = 0;
        s.ship.vy = 0;
      }

      if (s.ship.live) {
        if (s.left) s.ship.a -= 2.4 * dt;
        if (s.right) s.ship.a += 2.4 * dt;
        s.ship.thrust = s.thrust;
        if (s.thrust) {
          s.ship.vx += Math.cos(s.ship.a) * 90 * dt;
          s.ship.vy += Math.sin(s.ship.a) * 90 * dt;
        }
        s.ship.vx *= Math.exp(-0.55 * dt);
        s.ship.vy *= Math.exp(-0.55 * dt);
        s.ship.x += s.ship.vx * dt;
        s.ship.y = wrapY(s.ship.y + s.ship.vy * dt);
        s.ship.x = Math.max(KILL + 10, Math.min(W - 14, s.ship.x));
        s.fireCd -= dt;
      }

      if (horse.alive) {
        horse.spin += dt * SPIN_RATE;
        horse.knock *= Math.exp(-1.8 * dt);
        horse.x += (-drift + horse.knock) * dt;
        horse.y = horse.baseY + Math.sin(s.t * SWAY_RATE) * SWAY_PX;
        if (horse.x - horse.r < KILL) {
          finish("spill");
          return;
        }
      }

      for (const soldier of s.soldiers) {
        if (!soldier.alive) continue;
        const heading = Math.atan2(soldier.vy, soldier.vx) + soldier.turn * dt;
        const speed = Math.hypot(soldier.vx, soldier.vy);
        soldier.vx = Math.cos(heading) * speed;
        soldier.vy = Math.sin(heading) * speed;
        if (soldier.x > W - 10) soldier.vx = -Math.abs(soldier.vx);
        soldier.x += soldier.vx * dt;
        soldier.y = wrapY(soldier.y + soldier.vy * dt);
        if (soldier.x - soldier.r < KILL) {
          finish("spill");
          return;
        }
      }

      for (const sp of s.sparks) {
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        sp.life -= dt;
      }
      s.sparks = s.sparks.filter((sp) => sp.life > 0);

      for (const bullet of s.bullets) {
        bullet.x += bullet.vx * dt;
        bullet.y += bullet.vy * dt;
        bullet.life -= dt;
      }
      s.bullets = s.bullets.filter((b) => b.life > 0 && b.x > 0 && b.x < W && b.y > 0 && b.y < H);

      const lit = xrayRef.current;
      const coreOpen = lit.length >= CORE_OPENS_AT;

      for (const bullet of s.bullets) {
        if (bullet.life <= 0) continue;
        if (horse.alive) {
          const d = dist(bullet.x, bullet.y, horse.x, horse.y);
          // A bullet always crosses the hull ring before the core, so judge a
          // hull entry by where its line is headed: through the core, or a panel.
          const speed = Math.hypot(bullet.vx, bullet.vy) || 1;
          const toX = horse.x - bullet.x;
          const toY = horse.y - bullet.y;
          const along = (toX * bullet.vx + toY * bullet.vy) / speed;
          const miss = Math.abs(toX * bullet.vy - toY * bullet.vx) / speed;
          const throughCore = d < horse.r + 2 && along > 0 && miss < horse.r * CORE_FRAC;
          if (d < horse.r * CORE_FRAC || throughCore) {
            bullet.life = 0;
            if (coreOpen) {
              horse.alive = false;
              finish("sealed");
              return;
            }
            spark(bullet.x, bullet.y, "#8ec8ff");
            showHud(`CORE SHIELDED · x-ray ${CORE_OPENS_AT - lit.length} more panel${CORE_OPENS_AT - lit.length === 1 ? "" : "s"}`);
            if (!s.nudgedCore) {
              s.nudgedCore = true;
              onLogRef.current("ticket", `CORE SHIELDED. It only seals once ${CORE_OPENS_AT} panels are x-rayed.`);
              onLogRef.current("out", "Tab to the console and x-ray it: verify · inspect · netstat · autoruns. Tab back to fly.");
            }
            continue;
          }
          if (d < horse.r + 2) {
            bullet.life = 0;
            const name = PANELS[quadrant(horse.x, horse.y, horse.spin, bullet.x, bullet.y)]!;
            if (!lit.includes(name)) {
              spark(bullet.x, bullet.y, "#6a756f");
              showHud(`DEFLECTED · ${PANEL_TAG[name]} panel armored`, 1);
              if (!s.nudgedArmor) {
                s.nudgedArmor = true;
                onLogRef.current("ticket", `DEFLECTED off the ${name} panel. Armored until you x-ray it (${PANEL_VERB[name]}).`);
              }
              continue;
            }
            spark(bullet.x, bullet.y, "#ffb347");
            horse.hp -= 1;
            horse.knock += 40;
            horse.flash = 0.25;
            showHud(`${PANEL_TAG[name]} CRACKED`, 0.9);
            if (horse.hp <= 0) {
              horse.alive = false;
              showHud("THE SHELL SPLIT · catch every soldier", 1.8);
              const breed = new Set<number>();
              while (breed.size < 2) breed.add(Math.floor(Math.random() * 4));
              for (let i = 0; i < 4; i += 1) {
                s.soldiers.push(makeSoldier(horse.x, horse.y, 7, breed.has(i) ? 1 : 0));
              }
            }
          }
        }
        for (const soldier of s.soldiers) {
          if (!soldier.alive || bullet.life <= 0) continue;
          if (dist(bullet.x, bullet.y, soldier.x, soldier.y) < soldier.r + 2) {
            bullet.life = 0;
            soldier.alive = false;
            spark(soldier.x, soldier.y, "#ff3b3b", 4);
            if (soldier.splits > 0) {
              s.soldiers.push(makeSoldier(soldier.x, soldier.y, 5, 0));
              s.soldiers.push(makeSoldier(soldier.x, soldier.y, 5, 0));
            }
          }
        }
      }

      if (!horse.alive && s.soldiers.length > 0 && s.soldiers.every((soldier) => !soldier.alive)) {
        finish("contained");
      }
    };

    const drawPanels = (horse: typeof sim.current.horse) => {
      const lit = xrayRef.current;
      const coreOpen = lit.length >= CORE_OPENS_AT;
      ctx.save();
      ctx.translate(horse.x, horse.y);
      ctx.rotate(horse.spin);
      PANELS.forEach((name, i) => {
        const on = lit.includes(name);
        const a0 = i * (Math.PI / 2) + 0.12;
        const a1 = (i + 1) * (Math.PI / 2) - 0.12;
        ctx.strokeStyle = on ? "#ffb347" : "#3a3f44";
        ctx.lineWidth = on ? 3 : 4;
        ctx.beginPath();
        ctx.arc(0, 0, horse.r + 3, a0, a1);
        ctx.stroke();
      });
      ctx.restore();

      // Labels ride with their quadrant, drawn upright.
      ctx.font = "8px \"Share Tech Mono\", monospace";
      PANELS.forEach((name, i) => {
        if (!lit.includes(name)) return;
        const mid = horse.spin + i * (Math.PI / 2) + Math.PI / 4;
        const lx = horse.x + Math.cos(mid) * (horse.r + 12);
        const ly = horse.y + Math.sin(mid) * (horse.r + 12);
        ctx.fillStyle = "#ffb347";
        ctx.fillText(PANEL_TAG[name]!, lx - 7, ly + 3);
      });

      // Core: shielded ring, or an open red heart once enough panels are lit.
      if (coreOpen) {
        const pulse = reduced.current ? 1 : 0.7 + 0.3 * Math.sin(sim.current.t * 5);
        ctx.fillStyle = `rgba(255,59,59,${0.55 * pulse + 0.3})`;
        ctx.beginPath();
        ctx.arc(horse.x, horse.y, horse.r * CORE_FRAC * 0.7, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.strokeStyle = "#5a7a90";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(horse.x, horse.y, horse.r * CORE_FRAC, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(horse.x, horse.y, horse.r * CORE_FRAC - 3, 0, Math.PI * 2);
        ctx.stroke();
      }
    };

    const draw = () => {
      const s = sim.current;
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = "#07080a";
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "#243028";
      for (const star of STARS) ctx.fillRect(star.x, star.y, 1.5, 1.5);

      ctx.strokeStyle = "#1d4a44";
      ctx.setLineDash([3, 5]);
      ctx.beginPath();
      ctx.moveTo(KILL, 8);
      ctx.lineTo(KILL, H - 8);
      ctx.stroke();
      ctx.setLineDash([]);

      // X-ray readout strip.
      if (statusRef.current !== "quiet") {
        const lit = xrayRef.current;
        ctx.font = "10px \"Share Tech Mono\", monospace";
        ctx.fillStyle = lit.length >= CORE_OPENS_AT ? "#ff3b3b" : "#6a756f";
        ctx.fillText(
          lit.length >= CORE_OPENS_AT
            ? `X-RAY ${lit.length}/4 · CORE OPEN`
            : `X-RAY ${lit.length}/4 · core opens at ${CORE_OPENS_AT}`,
          KILL + 8,
          14,
        );
        PANELS.forEach((name, i) => {
          const on = lit.includes(name);
          ctx.fillStyle = on ? "#ffb347" : "#3a3f44";
          ctx.fillText(PANEL_TAG[name]!, KILL + 8 + i * 30, H - 8);
        });
      }

      const horse = s.horse;
      if (horse.alive && statusRef.current !== "quiet") {
        ctx.save();
        ctx.translate(horse.x, horse.y);
        ctx.rotate(horse.spin);
        ctx.strokeStyle = horse.flash > 0 && !reduced.current ? "#fff1c8" : "#ffb347";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        HULL.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
        ctx.closePath();
        ctx.stroke();
        ctx.restore();
        drawPanels(horse);
      }

      ctx.fillStyle = "#ff3b3b";
      for (const soldier of s.soldiers) {
        if (!soldier.alive) continue;
        ctx.save();
        ctx.translate(soldier.x, soldier.y);
        ctx.scale(soldier.r / 7, soldier.r / 7);
        ctx.beginPath();
        ctx.moveTo(6, 0);
        ctx.lineTo(-4, 4);
        ctx.lineTo(-4, -4);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      if (s.ship.live) {
        ctx.save();
        ctx.translate(s.ship.x, s.ship.y);
        ctx.rotate(s.ship.a);
        ctx.strokeStyle = "#8ec8ff";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(12, 0);
        ctx.lineTo(-8, 6);
        ctx.lineTo(-5, 0);
        ctx.lineTo(-8, -6);
        ctx.closePath();
        ctx.stroke();
        if (s.ship.thrust) {
          ctx.strokeStyle = "#ffb347";
          ctx.beginPath();
          ctx.moveTo(-8, 3);
          ctx.lineTo(-14, 0);
          ctx.lineTo(-8, -3);
          ctx.stroke();
        }
        ctx.restore();
      }

      ctx.strokeStyle = "#e7ffe8";
      ctx.lineWidth = 1.5;
      for (const bullet of s.bullets) {
        ctx.beginPath();
        ctx.moveTo(bullet.x, bullet.y);
        ctx.lineTo(bullet.x - bullet.vx * 0.02, bullet.y - bullet.vy * 0.02);
        ctx.stroke();
      }

      for (const sp of s.sparks) {
        ctx.fillStyle = sp.color;
        ctx.globalAlpha = Math.max(0, sp.life / 0.35);
        ctx.fillRect(sp.x - 1, sp.y - 1, 2, 2);
      }
      ctx.globalAlpha = 1;

      if (s.hudMsg) {
        ctx.font = "12px \"Share Tech Mono\", monospace";
        const w = Math.min(W - 40, ctx.measureText(s.hudMsg).width + 20);
        ctx.fillStyle = "rgba(7,11,9,0.82)";
        ctx.fillRect((W - w) / 2, 24, w, 22);
        ctx.fillStyle = "#efe339";
        ctx.fillText(s.hudMsg, (W - w) / 2 + 10, 39);
      }
    };

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      step(dt);
      draw();
      if (now - uiAt > 180) {
        uiAt = now;
        const s = sim.current;
        setHud({
          hx: s.horse.x,
          hy: s.horse.y,
          sx: s.ship.x,
          sy: s.ship.y,
          sa: s.ship.a,
          hp: Math.max(0, s.horse.hp),
          alive: s.horse.alive ? 1 : 0,
        });
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [onDetonate, onSpill]);

  useEffect(() => {
    if (armed) paneRef.current?.focus();
  }, [armed]);

  useEffect(() => {
    function fire() {
      const s = sim.current;
      if (!armedRef.current || !s.ship.live || s.ended || s.fireCd > 0) return;
      if (s.bullets.length >= 3) return;
      s.fireCd = 0.22;
      const nose = 14;
      s.bullets.push({
        x: s.ship.x + Math.cos(s.ship.a) * nose,
        y: s.ship.y + Math.sin(s.ship.a) * nose,
        vx: Math.cos(s.ship.a) * 260 + s.ship.vx,
        vy: Math.sin(s.ship.a) * 260 + s.ship.vy,
        life: 1.35,
      });
    }
    function onKey(event: KeyboardEvent) {
      if (!armedRef.current) return;
      if (typingInTerminal(event)) return;
      const down = event.type === "keydown";
      if (event.key === "ArrowLeft") sim.current.left = down;
      else if (event.key === "ArrowRight") sim.current.right = down;
      else if (event.key === "ArrowUp") sim.current.thrust = down;
      else if (event.key === " " && down) fire();
      else return;
      event.preventDefault();
    }
    // Focus moving into the console must not leave a key held down.
    function release() {
      sim.current.left = false;
      sim.current.right = false;
      sim.current.thrust = false;
    }
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    window.addEventListener("focusin", release);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
      window.removeEventListener("focusin", release);
      release();
    };
  }, []);

  const showRange = status === "inbound" || status === "armed";
  const tiles = Math.max(0, Math.round((hud.hx - KILL) / 18));
  const caption = {
    quiet: "Nothing inbound yet.",
    inbound: "It's drifting in. X-ray it from the console (verify, inspect, netstat, autoruns), then defend.",
    armed: xray.length >= CORE_OPENS_AT
      ? "Core open. Hit the red center to seal it. Tab ⇄ console."
      : `Core shielded until ${CORE_OPENS_AT} panels are x-rayed. Tab ⇄ console.`,
    spilled: "A piece reached the console.",
    detonated: "The field is clear.",
    clear: "Inbound quiet.",
  }[status];

  return (
    <aside
      ref={paneRef}
      tabIndex={-1}
      className={slow ? "inbound slowed" : "inbound"}
      data-hx={hud.hx}
      data-hy={hud.hy}
      data-sx={hud.sx}
      data-sy={hud.sy}
      data-sa={hud.sa}
      data-alive={hud.alive}
      data-xray={xray.length}
      data-slow={slow ? 1 : 0}
    >
      <header className="inbound-top">
        <span className="vt">INBOUND</span>
        <span className="pips" aria-label={`Shell integrity ${hud.hp} of 3`}>
          {showRange ? (hud.alive ? `${tiles} out` : "cracked") : "—"}
          <i className={hud.hp > 2 ? "on" : ""} />
          <i className={hud.hp > 1 ? "on" : ""} />
          <i className={hud.hp > 0 ? "on" : ""} />
        </span>
      </header>
      <div className="field-wrap">
        <canvas
          ref={canvasRef}
          className="inbound-field"
          width={W}
          height={H}
          aria-label="The hotfix drifting toward the console. X-ray its panels from the console, then defend to fly."
        />
        <ConsoleTag slow={slow} hint={hint} />
      </div>
      <FieldNote slow={slow} caption={caption} />
    </aside>
  );
}
