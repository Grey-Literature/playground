import { useEffect, useRef, useState } from "react";

const W = 360;
const H = 260;
const KILL = 22;

export type InboundStatus = "quiet" | "inbound" | "armed" | "spilled" | "detonated" | "clear";
export type KillHow = "sealed" | "contained";

type Body = {
  x: number; y: number; vx: number; vy: number; r: number;
  alive: boolean; splits: number; turn: number;
};
type Bullet = { x: number; y: number; vx: number; vy: number; life: number };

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
  const dx = ax - bx;
  const dy = ay - by;
  return Math.hypot(dx, dy);
}

export default function Inbound({
  running,
  armed,
  pace,
  status,
  onSpill,
  onDetonate,
}: {
  running: boolean;
  armed: boolean;
  pace: number;
  status: InboundStatus;
  onSpill: () => void;
  onDetonate: (how: KillHow) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const paneRef = useRef<HTMLElement>(null);
  const runningRef = useRef(running);
  const armedRef = useRef(armed);
  const paceRef = useRef(pace);
  const statusRef = useRef(status);
  runningRef.current = running;
  armedRef.current = armed;
  paceRef.current = pace;
  statusRef.current = status;

  const sim = useRef({
    horse: { x: W - 48, y: H / 2, vx: 0, vy: 0, r: 28, hp: 3, alive: true, spin: 0, knock: 0 },
    ship: { x: 64, y: H / 2, a: 0, vx: 0, vy: 0, live: false, thrust: false },
    soldiers: [] as Body[],
    bullets: [] as Bullet[],
    left: false,
    right: false,
    thrust: false,
    fireCd: 0,
    t: 0,
    ended: false,
  });

  const [hud, setHud] = useState({ hx: W - 48, hy: H / 2, sx: 64, sy: H / 2, sa: 0, hp: 3, alive: 1 });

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

    const finish = (how: KillHow | "spill") => {
      const s = sim.current;
      if (s.ended) return;
      s.ended = true;
      if (how === "spill") onSpill();
      else onDetonate(how);
    };

    const step = (dt: number) => {
      const s = sim.current;
      if (s.ended || !runningRef.current) return;
      s.t += dt;
      const drift = 10000 / paceRef.current;
      const horse = s.horse;

      if (armedRef.current && !s.ship.live) {
        s.ship.live = true;
        s.ship.x = 64;
        s.ship.y = H / 2;
        s.ship.a = 0;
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
        horse.spin += dt * 0.35;
        horse.knock *= Math.exp(-1.8 * dt);
        horse.x += (-drift + horse.knock) * dt;
        horse.y = wrapY(horse.y + Math.sin(s.t * 0.55) * 8 * dt);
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

      for (const bullet of s.bullets) {
        bullet.x += bullet.vx * dt;
        bullet.y += bullet.vy * dt;
        bullet.life -= dt;
      }
      s.bullets = s.bullets.filter((b) => b.life > 0 && b.x > 0 && b.x < W && b.y > 0 && b.y < H);

      for (const bullet of s.bullets) {
        if (bullet.life <= 0) continue;
        if (horse.alive) {
          const d = dist(bullet.x, bullet.y, horse.x, horse.y);
          if (d < horse.r * 0.55) {
            bullet.life = 0;
            horse.alive = false;
            finish("sealed");
            return;
          }
          if (d < horse.r) {
            bullet.life = 0;
            horse.hp -= 1;
            horse.knock += 40;
            if (horse.hp <= 0) {
              horse.alive = false;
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

      const horse = s.horse;
      if (horse.alive && statusRef.current !== "quiet") {
        ctx.save();
        ctx.translate(horse.x, horse.y);
        ctx.rotate(horse.spin);
        ctx.strokeStyle = "#ffb347";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        HULL.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
        ctx.closePath();
        ctx.stroke();
        ctx.strokeStyle = "#8a6239";
        ctx.beginPath();
        ctx.arc(0, 0, horse.r * 0.48, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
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
      const down = event.type === "keydown";
      if (event.key === "ArrowLeft") sim.current.left = down;
      else if (event.key === "ArrowRight") sim.current.right = down;
      else if (event.key === "ArrowUp") sim.current.thrust = down;
      else if (event.key === " " && down) fire();
      else return;
      event.preventDefault();
    }
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
      sim.current.left = false;
      sim.current.right = false;
      sim.current.thrust = false;
    };
  }, []);

  const showRange = status === "inbound" || status === "armed";
  const tiles = Math.max(0, Math.round((hud.hx - KILL) / 18));
  const caption = {
    quiet: "Nothing inbound yet.",
    inbound: "It's drifting in from the outside. defend to arm.",
    armed: "Turn, thrust, fire. The center blows it sealed. A wing shot cracks it.",
    spilled: "A piece reached the console.",
    detonated: "The field is clear.",
    clear: "Inbound quiet.",
  }[status];

  return (
    <aside
      ref={paneRef}
      tabIndex={-1}
      className="inbound"
      data-hx={hud.hx}
      data-hy={hud.hy}
      data-sx={hud.sx}
      data-sy={hud.sy}
      data-sa={hud.sa}
      data-alive={hud.alive}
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
      <canvas
        ref={canvasRef}
        className="inbound-field"
        width={W}
        height={H}
        aria-label="The hotfix drifting toward the console. Defend to fly."
      />
      <p className="inbound-note">{caption}</p>
    </aside>
  );
}
