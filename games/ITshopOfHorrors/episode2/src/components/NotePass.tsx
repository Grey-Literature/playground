import { useEffect, useRef, useState } from "react";
import { AITM_SEATS, type AitmSeat } from "@/game/rounds";

const W = 360;
const H = 260;

/** Tuning knobs — playtest: harder chase, still beatable. */
const NOTE_TRIP_S = 2;
const COPIER_REACH = 1;
/** After first stamp, reach band grows by this fraction of one desk width. */
const REACH_PAD_AFTER_STAMP = 0.4;
const COPIER_SPEED_BASE = 0.92;
const COPIER_SPEED_GROW = 0.09;
const MIRROR_LAG_S = 0.08;
/** How much of the live paddle X vs lagged sample (higher = stickier chase). */
const CHASE_LIVE = 0.75;
const RELAY_HOLD_S = 0.35;
const STAMPS_TO_LOSE = 3;
const PASSKEY_MAX = 2;
const PADDLE_W = 56;
const PADDLE_H = 10;
const NOTE_R = 7;
const PLAYER_SPEED = 220;
/** Extra catch half-width after stamp 1 (px). */
const CATCH_PAD_AFTER_STAMP = 10;

export type CourtTelemetry = {
  fakeSeat: string;
  unmasked: boolean;
  stamps: number;
  charges: number;
  lastHops: string[];
  lastRttMs: number;
  lastRelayed: boolean;
  inFlight: boolean;
  seats: AitmSeat[];
};

type Flight =
  | { kind: "idle" }
  | { kind: "up"; sealed: boolean; verify: boolean; afterHold?: boolean; clearedMiddle?: boolean }
  | { kind: "hold"; sealed: boolean; verify: boolean; t: number }
  | { kind: "down"; sealed: boolean; verify: boolean; relayed: boolean };

function prefersReduced() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function pickFake(): string {
  return AITM_SEATS[Math.floor(Math.random() * AITM_SEATS.length)]!.id;
}

function seatsWithFake(fakeId: string): AitmSeat[] {
  return AITM_SEATS.map((seat) => ({
    id: seat.id,
    label: seat.id === fakeId ? "accounts.inkqneue.io" : "accounts.inkqueue.io",
    fake: seat.id === fakeId,
  }));
}

function deskGeom(seats: AitmSeat[]) {
  const gap = 6;
  const dw = (W - 28 - gap * 3) / 4;
  const dh = 44;
  const y = 86;
  return seats.map((seat, i) => ({
    seat,
    i,
    x: 14 + i * (dw + gap),
    y,
    w: dw,
    h: dh,
    cx: 14 + i * (dw + gap) + dw / 2,
  }));
}

function typingInTerminal(event: KeyboardEvent) {
  const t = event.target;
  return t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || (t instanceof HTMLElement && t.isContentEditable);
}

export default function NotePass({
  running,
  armed,
  markedId,
  sealArmed,
  onConsumeSeal,
  onMark,
  onSpill,
  onClear,
  onLog,
  onTelemetry,
}: {
  running: boolean;
  armed: boolean;
  markedId: string | null;
  /** App armed a sealed serve (passkey). */
  sealArmed: boolean;
  onConsumeSeal: () => void;
  onMark: (id: string) => void;
  onSpill: () => void;
  onClear: () => void;
  onLog: (kind: "out" | "good" | "bad" | "ticket", text: string) => void;
  onTelemetry: (state: CourtTelemetry) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const paneRef = useRef<HTMLElement>(null);
  const reduced = useRef(prefersReduced());

  const fakeId = useRef(pickFake());
  const seats = useRef(seatsWithFake(fakeId.current));
  const desks = useRef(deskGeom(seats.current));

  const runningRef = useRef(running);
  const armedRef = useRef(armed);
  const markedRef = useRef(markedId);
  const sealArmedRef = useRef(sealArmed);
  runningRef.current = running;
  armedRef.current = armed;
  markedRef.current = markedId;
  sealArmedRef.current = sealArmed;

  const sim = useRef({
    playerX: W / 2,
    left: false,
    right: false,
    copierX: W / 2,
    mirrorQueue: [] as { t: number; x: number }[],
    note: { x: W / 2, y: H - 36, vx: 0, vy: 0 },
    flight: { kind: "idle" } as Flight,
    stamps: 0,
    charges: PASSKEY_MAX,
    unmasked: false,
    rally: 0,
    flash: 0,
    shatter: 0,
    hudMsg: "",
    hudT: 0,
    ended: false,
    lastHops: ["you", "accounts.inkqueue.io"] as string[],
    lastRttMs: 0,
    lastRelayed: false,
    tripStart: 0,
    serveSealed: false,
  });

  const [hud, setHud] = useState({
    stamps: 0,
    charges: PASSKEY_MAX,
    unmasked: false,
    msg: "pass opens the court. Space serves.",
    inFlight: false,
  });

  const emitTelemetry = () => {
    const s = sim.current;
    onTelemetry({
      fakeSeat: fakeId.current,
      unmasked: s.unmasked,
      stamps: s.stamps,
      charges: s.charges,
      lastHops: s.lastHops,
      lastRttMs: s.lastRttMs,
      lastRelayed: s.lastRelayed,
      inFlight: s.flight.kind !== "idle",
      seats: seats.current,
    });
  };

  const showHud = (msg: string, hold = 1.6) => {
    sim.current.hudMsg = msg;
    sim.current.hudT = hold;
  };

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
    emitTelemetry();

    const fakeIndex = () => desks.current.find((d) => d.seat.fake)?.i ?? 1;

    const reachBounds = () => {
      const fi = fakeIndex();
      const lo = Math.max(0, fi - COPIER_REACH);
      const hi = Math.min(desks.current.length - 1, fi + COPIER_REACH);
      const left = desks.current[lo]!;
      const right = desks.current[hi]!;
      const pad = sim.current.stamps >= 1 ? left.w * REACH_PAD_AFTER_STAMP : 0;
      return {
        minX: left.x - pad,
        maxX: right.x + right.w + pad,
        midY: left.y + left.h / 2,
      };
    };

    const finishLose = () => {
      const s = sim.current;
      if (s.ended) return;
      s.ended = true;
      s.flight = { kind: "idle" };
      showHud("STAMP COPIED ANYWAY · check sessions · phishing-resistant MFA", 2.4);
      onLog("bad", "STAMP COPIED ANYWAY. Ordinary MFA does not stop a relay.");
      onLog("ticket", "Hint: revoke sessions. Prefer passkeys / FIDO2. Don't trust the mail link host.");
      window.setTimeout(() => onSpill(), reduced.current ? 900 : 2200);
    };

    const finishWin = () => {
      const s = sim.current;
      if (s.ended) return;
      s.ended = true;
      s.flight = { kind: "idle" };
      showHud("CLEAN RALLY · SESSION UNCOPIED", 1.8);
      onClear();
    };

    const endRally = (relayed: boolean, _sealed: boolean) => {
      const s = sim.current;
      const rtt = Math.round((performance.now() - s.tripStart));
      s.lastRttMs = relayed ? rtt + 350 : rtt;
      s.lastRelayed = relayed;
      if (relayed) {
        s.lastHops = ["you", `inkqneue-edge (${fakeId.current})`, "accounts.inkqueue.io"];
      } else {
        s.lastHops = ["you", "accounts.inkqueue.io"];
        if (s.charges < PASSKEY_MAX) s.charges += 1;
      }

      // MFA beat on the second completed rally
      if (s.rally === 2) {
        showHud(relayed ? "MFA ✓" : "MFA ✓", 1.1);
        onLog("good", "MFA ✓ — VERIFY IT'S YOU returned.");
        if (relayed) {
          window.setTimeout(() => {
            if (s.ended) return;
            showHud("STAMP COPIED ANYWAY", 1.8);
            onLog("bad", "STAMP COPIED ANYWAY. The relay kept a session copy through MFA.");
          }, reduced.current ? 400 : 1100);
        }
      }

      if (!relayed) {
        // Locked: pre-unmask clean OR post-unmask clean both win
        finishWin();
        return;
      }

      if (s.stamps >= STAMPS_TO_LOSE) {
        finishLose();
        return;
      }

      s.flight = { kind: "idle" };
      s.note.x = s.playerX;
      s.note.y = H - 36;
      s.note.vx = 0;
      s.note.vy = 0;
      emitTelemetry();
    };

    const serve = () => {
      const s = sim.current;
      if (!armedRef.current || s.ended || s.flight.kind !== "idle") return;
      const sealed = sealArmedRef.current && s.charges > 0;
      if (sealArmedRef.current) {
        if (s.charges > 0) {
          s.charges -= 1;
          s.serveSealed = true;
          onConsumeSeal();
        } else {
          s.serveSealed = false;
          onLog("out", "No passkey charges. Win a clean rally to refill.");
        }
      } else {
        s.serveSealed = false;
      }
      const useSealed = sealed && s.serveSealed;
      s.rally += 1;
      const verify = s.rally === 2;
      s.flight = { kind: "up", sealed: useSealed, verify };
      s.tripStart = performance.now();
      s.note.x = s.playerX;
      s.note.y = H - 40;
      const speed = (H - 80) / NOTE_TRIP_S;
      // slight aim from paddle offset
      s.note.vx = (Math.random() - 0.5) * 40;
      s.note.vy = -speed;
      emitTelemetry();
    };

    const step = (dt: number, now: number) => {
      const s = sim.current;
      if (s.ended || !runningRef.current) return;
      s.flash = Math.max(0, s.flash - dt);
      s.shatter = Math.max(0, s.shatter - dt);
      s.hudT = Math.max(0, s.hudT - dt);
      if (s.hudT <= 0) s.hudMsg = "";

      // Player paddle
      if (armedRef.current) {
        if (s.left) s.playerX -= PLAYER_SPEED * dt;
        if (s.right) s.playerX += PLAYER_SPEED * dt;
        s.playerX = Math.max(PADDLE_W / 2 + 8, Math.min(W - PADDLE_W / 2 - 8, s.playerX));
        s.mirrorQueue.push({ t: now, x: s.playerX });
        while (s.mirrorQueue.length && now - s.mirrorQueue[0]!.t > MIRROR_LAG_S * 1000) {
          s.mirrorQueue.shift();
        }
      }

      // Copier sticks to her paddle — short lag, mostly live X, clamped to reach
      const reach = reachBounds();
      const lagged = s.mirrorQueue[0]?.x ?? s.playerX;
      const target = lagged * (1 - CHASE_LIVE) + s.playerX * CHASE_LIVE;
      const copierSpeed = PLAYER_SPEED * (COPIER_SPEED_BASE + COPIER_SPEED_GROW * Math.max(0, s.rally - 1));
      const dx = target - s.copierX;
      const stepX = Math.sign(dx) * Math.min(Math.abs(dx), copierSpeed * dt);
      s.copierX = Math.max(reach.minX + PADDLE_W / 2, Math.min(reach.maxX - PADDLE_W / 2, s.copierX + stepX));

      if (!armedRef.current || s.flight.kind === "idle") {
        s.note.x = s.playerX;
        s.note.y = H - 36;
        return;
      }

      const flight = s.flight;

      if (flight.kind === "hold") {
        flight.t -= dt;
        s.flash = 0.4;
        if (flight.t <= 0) {
          // Release toward server from copier desk, then return will come from him
          const fi = fakeIndex();
          s.note.x = desks.current[fi]!.cx;
          s.note.y = desks.current[fi]!.y - 4;
          const speed = (H - 80) / NOTE_TRIP_S;
          s.note.vx = (s.playerX - s.note.x) * 0.15;
          s.note.vy = -speed * 0.85;
          s.flight = { kind: "up", sealed: false, verify: flight.verify, afterHold: true };
        }
        return;
      }

      s.note.x += s.note.vx * dt;
      s.note.y += s.note.vy * dt;

      // Walls
      if (s.note.x < NOTE_R + 4) {
        s.note.x = NOTE_R + 4;
        s.note.vx = Math.abs(s.note.vx);
      }
      if (s.note.x > W - NOTE_R - 4) {
        s.note.x = W - NOTE_R - 4;
        s.note.vx = -Math.abs(s.note.vx);
      }

      if (flight.kind === "up") {
        const afterHold = !!flight.afterHold;
        const midY = reach.midY;
        if (!afterHold && !flight.clearedMiddle && s.note.vy < 0 && s.note.y <= midY + 10 && s.note.y >= midY - 16) {
          const half = PADDLE_W / 2 + 6 + (s.stamps >= 1 ? CATCH_PAD_AFTER_STAMP : 0);
          const hit = Math.abs(s.note.x - s.copierX) < half;
          if (hit) {
            if (flight.sealed && !s.unmasked) {
              s.shatter = reduced.current ? 0.2 : 0.55;
              s.unmasked = true;
              s.flight = { kind: "idle" };
              s.note.vx = 0;
              s.note.vy = 0;
              s.note.x = s.playerX;
              s.note.y = H - 36;
              showHud("ORIGIN MISMATCH · COPIER UNMASKED", 2);
              onLog("good", `ORIGIN MISMATCH. Desk ${fakeId.current} is the relay (inkqneue).`);
              onLog("out", "He's marked. Land a clean rally he never touches.");
              onMark(fakeId.current);
              emitTelemetry();
              return;
            }
            if (flight.sealed && s.unmasked) {
              showHud("SEALED · NO COPY", 0.6);
              flight.clearedMiddle = true;
            } else {
              s.stamps += 1;
              s.flash = 0.45;
              showHud(`STAMP ${s.stamps}/${STAMPS_TO_LOSE}`, 1.2);
              onLog("bad", `Session stamp banked (${s.stamps}/${STAMPS_TO_LOSE}). The rally keeps going.`);
              s.flight = { kind: "hold", sealed: false, verify: flight.verify, t: RELAY_HOLD_S };
              emitTelemetry();
              return;
            }
          }
        }
        if (!afterHold && s.note.y < midY - 18) flight.clearedMiddle = true;

        // Reached origin gate
        if (s.note.y <= 42) {
          const relayed = afterHold === true;
          const speed = (H - 80) / NOTE_TRIP_S;
          if (relayed) {
            const fi = fakeIndex();
            s.note.x = desks.current[fi]!.cx;
            s.note.y = desks.current[fi]!.y + 8;
          } else {
            s.note.y = 42;
            if (flight.sealed) {
              showHud("ORIGIN OK", 0.8);
              onLog("good", "ORIGIN OK. Sealed note reached the real server.");
            }
          }
          s.note.vy = speed;
          s.note.vx *= 0.4;
          s.flight = {
            kind: "down",
            sealed: flight.sealed,
            verify: flight.verify,
            relayed,
          };
        }
      } else if (flight.kind === "down") {
        // Player paddle
        const paddleY = H - 28;
        if (s.note.vy > 0 && s.note.y + NOTE_R >= paddleY - 2 && s.note.y < paddleY + 12) {
          if (Math.abs(s.note.x - s.playerX) < PADDLE_W / 2 + NOTE_R) {
            // Rally complete
            endRally(flight.relayed, flight.sealed);
            return;
          }
        }
        if (s.note.y > H + 20) {
          // Missed return — end without stamp/win
          s.flight = { kind: "idle" };
          s.note.x = s.playerX;
          s.note.y = H - 36;
          s.note.vx = 0;
          s.note.vy = 0;
          showHud("Dropped the return. Space to serve again.", 1.4);
          emitTelemetry();
        }
      }
    };

    const drawNote = (x: number, y: number, sealed: boolean, verify: boolean) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(-0.08);
      ctx.fillStyle = verify ? "#98d0fb" : sealed ? "#efe339" : "#e8dcc0";
      ctx.strokeStyle = sealed ? "#00ff1e" : verify ? "#4df6ff" : "#846f4c";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.rect(-10, -7, 20, 14);
      ctx.fill();
      ctx.stroke();
      if (verify) {
        ctx.fillStyle = "#0c100e";
        ctx.font = "7px \"Share Tech Mono\", monospace";
        ctx.fillText("MFA", -7, 3);
      }
      ctx.restore();
    };

    const draw = () => {
      const s = sim.current;
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = "#12160f";
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "#1a2218";
      for (let y = 0; y < H; y += 12) ctx.fillRect(0, y, W, 1);

      // Slim chalkboard strip — leave court room
      ctx.fillStyle = "#0e2a18";
      ctx.fillRect(8, 4, W - 16, 18);
      ctx.strokeStyle = "#2a5a3a";
      ctx.strokeRect(8.5, 4.5, W - 17, 17);
      ctx.fillStyle = "#8ecf9a";
      ctx.font = "11px \"Share Tech Mono\", monospace";
      ctx.fillText("RELAY · Space serve · ←→ paddle · P passkey", 12, 16);

      // Origin gate (real site) — short label, no overflow
      ctx.fillStyle = "#1a2820";
      ctx.fillRect(128, 28, 104, 28);
      ctx.strokeStyle = "#00ff1e";
      ctx.strokeRect(128.5, 28.5, 103, 27);
      // shield notch
      ctx.fillStyle = "#00ff1e";
      ctx.beginPath();
      ctx.moveTo(180, 32);
      ctx.lineTo(186, 36);
      ctx.lineTo(180, 44);
      ctx.lineTo(174, 36);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#00ff1e";
      ctx.font = "10px \"Share Tech Mono\", monospace";
      ctx.fillText("ORIGIN", 134, 40);
      ctx.fillStyle = "#6a756f";
      ctx.font = "9px \"Share Tech Mono\", monospace";
      ctx.fillText("inkqueue.io", 134, 51);

      const reach = reachBounds();
      if (markedRef.current) {
        const d = desks.current.find((x) => x.seat.id === markedRef.current);
        if (d) {
          const lo = Math.max(0, d.i - COPIER_REACH);
          const hi = Math.min(desks.current.length - 1, d.i + COPIER_REACH);
          const L = desks.current[lo]!;
          const R = desks.current[hi]!;
          ctx.fillStyle = "rgba(239, 227, 57, 0.08)";
          ctx.fillRect(L.x, L.y - 4, R.x + R.w - L.x, L.h + 8);
          ctx.strokeStyle = "rgba(239, 227, 57, 0.45)";
          ctx.strokeRect(L.x + 0.5, L.y - 3.5, R.x + R.w - L.x - 1, L.h + 7);
        }
      }

      // Middle row: WAF / login-page gates (browser chrome + URL)
      desks.current.forEach((d) => {
        const isFake = d.seat.fake;
        const shown = s.unmasked && isFake;
        const host = d.seat.label.replace("accounts.", "");
        ctx.fillStyle = shown ? "#2a1410" : "#1c221c";
        ctx.fillRect(d.x, d.y, d.w, d.h);
        ctx.strokeStyle = shown ? "#ff5100" : "#3a4a40";
        ctx.strokeRect(d.x + 0.5, d.y + 0.5, d.w - 1, d.h - 1);
        // title bar
        ctx.fillStyle = shown ? "#4a2018" : "#243028";
        ctx.fillRect(d.x + 1, d.y + 1, d.w - 2, 10);
        ctx.fillStyle = shown ? "#ff5100" : "#6a756f";
        ctx.beginPath();
        ctx.arc(d.x + 7, d.y + 6, 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = shown ? "#ffb347" : "#4a5a50";
        ctx.beginPath();
        ctx.arc(d.x + 14, d.y + 6, 2, 0, Math.PI * 2);
        ctx.fill();
        // URL / gate strip
        ctx.fillStyle = "#0c100e";
        ctx.fillRect(d.x + 3, d.y + 14, d.w - 6, 11);
        ctx.strokeStyle = shown ? "#ff5100" : "#2a5a3a";
        ctx.strokeRect(d.x + 3.5, d.y + 14.5, d.w - 7, 10);
        // mini shield (WAF gate)
        ctx.strokeStyle = shown ? "#ff5100" : "#efe339";
        ctx.beginPath();
        ctx.moveTo(d.x + d.w / 2, d.y + 28);
        ctx.lineTo(d.x + d.w / 2 + 5, d.y + 31);
        ctx.lineTo(d.x + d.w / 2, d.y + 38);
        ctx.lineTo(d.x + d.w / 2 - 5, d.y + 31);
        ctx.closePath();
        ctx.stroke();
        ctx.fillStyle = shown ? "#ff5100" : "#c8d6cf";
        ctx.font = "9px \"Share Tech Mono\", monospace";
        ctx.fillText(d.seat.id, d.x + 20, d.y + 9);
        ctx.fillStyle = shown ? "#ffb347" : "#8ecf9a";
        ctx.font = "8px \"Share Tech Mono\", monospace";
        const short = host.length > 10 ? `${host.slice(0, 9)}…` : host;
        ctx.fillText(short, d.x + 5, d.y + 23);
      });

      // Copier = sliding WAF edge
      ctx.fillStyle = s.flash > 0 ? "#00ff1e" : "#3a3226";
      ctx.fillRect(s.copierX - PADDLE_W / 2, reach.midY - PADDLE_H / 2, PADDLE_W, PADDLE_H);
      ctx.strokeStyle = "#efe339";
      ctx.strokeRect(s.copierX - PADDLE_W / 2 + 0.5, reach.midY - PADDLE_H / 2 + 0.5, PADDLE_W - 1, PADDLE_H - 1);
      ctx.fillStyle = "#efe339";
      ctx.font = "8px \"Share Tech Mono\", monospace";
      ctx.fillText("WAF", s.copierX - 8, reach.midY + 3);

      // Player paddle
      ctx.fillStyle = "#1c1812";
      ctx.fillRect(s.playerX - PADDLE_W / 2, H - 32, PADDLE_W, PADDLE_H + 4);
      ctx.strokeStyle = "#98d0fb";
      ctx.strokeRect(s.playerX - PADDLE_W / 2 + 0.5, H - 31.5, PADDLE_W - 1, PADDLE_H + 3);
      ctx.fillStyle = "#98d0fb";
      ctx.font = "10px \"Share Tech Mono\", monospace";
      ctx.fillText("YOU", s.playerX - 10, H - 20);

      if (s.flight.kind !== "idle" || armedRef.current) {
        const sealed =
          s.flight.kind === "up" || s.flight.kind === "down" || s.flight.kind === "hold"
            ? s.flight.sealed
            : sealArmedRef.current;
        const verify =
          s.flight.kind === "up" || s.flight.kind === "down" || s.flight.kind === "hold"
            ? s.flight.verify
            : false;
        if (s.flight.kind !== "idle") drawNote(s.note.x, s.note.y, sealed, verify);
        else if (armedRef.current) drawNote(s.playerX, H - 40, sealArmedRef.current, false);
      }

      if (s.shatter > 0 && !reduced.current) {
        ctx.strokeStyle = `rgba(255,81,0,${s.shatter})`;
        for (let i = 0; i < 6; i += 1) {
          const a = (i / 6) * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(s.copierX, reach.midY);
          ctx.lineTo(s.copierX + Math.cos(a) * 28, reach.midY + Math.sin(a) * 16);
          ctx.stroke();
        }
      }

      if (s.hudMsg) {
        ctx.fillStyle = "rgba(7,11,9,0.82)";
        ctx.fillRect(24, H / 2 - 14, W - 48, 28);
        ctx.fillStyle = "#efe339";
        ctx.font = "12px \"Share Tech Mono\", monospace";
        ctx.fillText(s.hudMsg, 32, H / 2 + 4);
      }
    };

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      step(dt, now);
      draw();
      if (now - uiAt > 100) {
        uiAt = now;
        const s = sim.current;
        setHud({
          stamps: s.stamps,
          charges: s.charges,
          unmasked: s.unmasked,
          msg: s.hudMsg
            || (!armedRef.current
              ? "pass opens the court."
              : s.flight.kind === "idle"
                ? "Space serves. ← → paddle. Type in the CLI anytime."
                : "Rally live — arrows only."),
          inFlight: s.flight.kind !== "idle",
        });
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    function onKey(event: KeyboardEvent) {
      if (!armedRef.current || sim.current.ended) return;
      // Terminal input always wins — never eat keys while typing commands.
      if (typingInTerminal(event)) return;
      const down = event.type === "keydown";
      // Arrows only (WASD left free for passkey / seats / etc.)
      if (event.key === "ArrowLeft") {
        sim.current.left = down;
        event.preventDefault();
      } else if (event.key === "ArrowRight") {
        sim.current.right = down;
        event.preventDefault();
      } else if (down && event.key === " ") {
        event.preventDefault();
        serve();
      }
    }
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);

    function onClick(event: MouseEvent) {
      if (!armedRef.current || sim.current.ended) return;
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const x = ((event.clientX - rect.left) / rect.width) * W;
      const y = ((event.clientY - rect.top) / rect.height) * H;
      for (const d of desks.current) {
        if (x >= d.x && x <= d.x + d.w && y >= d.y && y <= d.y + d.h) {
          onMark(d.seat.id);
          break;
        }
      }
    }
    canvas.addEventListener("click", onClick);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
      canvas.removeEventListener("click", onClick);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- court mounts once per key
  }, []);

  // Do not steal focus from the terminal when the court opens.

  return (
    <aside
      ref={paneRef}
      tabIndex={-1}
      className="inbound classroom"
      data-stamps={hud.stamps}
      data-charges={hud.charges}
      data-unmasked={hud.unmasked ? 1 : 0}
      data-flight={hud.inFlight ? 1 : 0}
    >
      <header className="inbound-top">
        <span className="vt">CLASSROOM</span>
        <span className="pips" aria-label={`Stamps ${hud.stamps} of ${STAMPS_TO_LOSE}, passkeys ${hud.charges}`}>
          {hud.unmasked ? "UNMASKED" : `${hud.stamps}/${STAMPS_TO_LOSE}`}
          <i className={hud.charges > 0 ? "on" : ""} />
          <i className={hud.charges > 1 ? "on" : ""} />
          <i className={hud.unmasked ? "on" : ""} />
        </span>
      </header>
      <div className="seal-track" aria-hidden="true">
        <div className="seal-bar" style={{ width: `${(hud.stamps / STAMPS_TO_LOSE) * 100}%` }} />
      </div>
      <canvas
        ref={canvasRef}
        className="inbound-field classroom-field"
        width={W}
        height={H}
        aria-label="Classroom relay rally. Space serves. Arrow keys paddle. Type commands in the terminal."
      />
      <p className="inbound-note">{hud.msg}</p>
    </aside>
  );
}
