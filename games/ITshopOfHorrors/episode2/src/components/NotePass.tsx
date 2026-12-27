import { useEffect, useRef, useState } from "react";
import ConsoleTag, { FieldNote } from "@/components/ConsoleTag";
import { CONSOLE_TIME, prefersReduced, typingInTerminal } from "@/game/feel";
import { AITM_FAKE_HOSTS, AITM_SEATS, type AitmSeat } from "@/game/rounds";

const W = 360;
const H = 260;

/** Tuning knobs — playtest: harder chase, still beatable. */
const NOTE_TRIP_S = 2;
const COPIER_REACH = 1;
const REACH_PAD_AFTER_STAMP = 0.4;
const COPIER_SPEED_BASE = 0.92;
const COPIER_SPEED_GROW = 0.09;
const MIRROR_LAG_S = 0.08;
const CHASE_LIVE = 0.75;
const RELAY_HOLD_S = 0.35;
const STAMPS_TO_LOSE = 3;
const PASSKEY_MAX = 2;
const PADDLE_W = 56;
const PADDLE_H = 10;
const NOTE_R = 7;
const PLAYER_SPEED = 220;
const CATCH_PAD_AFTER_STAMP = 10;
/** Clean Pong exchanges before an ignored lure completes the insert. */
const PREAMBLE_EXCHANGES = 3;
/** Extra exchanges bought by each successful block/deny of the portal lure. */
const RESIST_BONUS = 2;
/** Same-direction returns in a row before he reads your pattern. */
const PATTERN_AFTER = 2;
/** Outbound |vx| under this counts as a center shot. */
const AIM_CENTER_VX = 35;
/** Most desk switches per run (one after each banked stamp). */
const MAX_SWITCHES = 2;
/** The single dim while he moves desks. Never shorter than 250 ms. */
const SWITCH_DIP_S = 0.3;

export type CourtTelemetry = {
  fakeSeat: string;
  fakeHost: string;
  unmasked: boolean;
  stamps: number;
  charges: number;
  lastHops: string[];
  lastRttMs: number;
  lastRelayed: boolean;
  inFlight: boolean;
  seats: AitmSeat[];
  copierPresent: boolean;
  luring: boolean;
  pendingFake: string;
};

type Flight =
  | { kind: "idle" }
  | { kind: "up"; sealed: boolean; verify: boolean; afterHold?: boolean; clearedMiddle?: boolean }
  | { kind: "hold"; sealed: boolean; verify: boolean; t: number }
  | { kind: "down"; sealed: boolean; verify: boolean; relayed: boolean };

function pickFake(): string {
  return AITM_SEATS[Math.floor(Math.random() * AITM_SEATS.length)]!.id;
}

function seatsClean(): AitmSeat[] {
  return AITM_SEATS.map((seat) => ({
    id: seat.id,
    label: "accounts.inkqueue.io",
    fake: false,
  }));
}

function seatsWithFake(fakeId: string, host: string): AitmSeat[] {
  return AITM_SEATS.map((seat) => ({
    id: seat.id,
    label: seat.id === fakeId ? host : "accounts.inkqueue.io",
    fake: seat.id === fakeId,
  }));
}

type Aim = "LEFT" | "CENTER" | "RIGHT";

function aimOf(vx: number): Aim {
  if (vx < -AIM_CENTER_VX) return "LEFT";
  if (vx > AIM_CENTER_VX) return "RIGHT";
  return "CENTER";
}

/** Where a note at (x, y) moving (vx, vy) crosses row ty, folding wall bounces. */
function interceptX(x: number, y: number, vx: number, vy: number, ty: number): number {
  if (vy >= 0) return x;
  const t = (ty - y) / vy;
  const lo = NOTE_R + 4;
  const hi = W - NOTE_R - 4;
  const span = hi - lo;
  let px = x + vx * t - lo;
  px = ((px % (2 * span)) + 2 * span) % (2 * span);
  return lo + (px > span ? 2 * span - px : px);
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

function noteSpeed() {
  return (H - 80) / NOTE_TRIP_S;
}

export default function NotePass({
  running,
  armed,
  markedId,
  sealArmed,
  resistNonce,
  followNonce,
  slow,
  hint,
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
  sealArmed: boolean;
  /** App increments when player block/deny/rejects the portal lure. */
  resistNonce: number;
  /** App increments when player accept/follows the portal lure. */
  followNonce: number;
  /** Console has focus mid-volley: the court runs at CONSOLE_TIME. */
  slow: boolean;
  hint: boolean;
  onConsumeSeal: () => void;
  /** Mark a desk, or clear the mark (null) when he moves. */
  onMark: (id: string | null) => void;
  onSpill: () => void;
  onClear: () => void;
  onLog: (kind: "out" | "good" | "bad" | "ticket" | "vendor" | "file", text: string) => void;
  onTelemetry: (state: CourtTelemetry) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const paneRef = useRef<HTMLElement>(null);
  const reduced = useRef(prefersReduced());

  // Pending attacker desk chosen up front; seats stay clean until lure completes.
  const pendingFake = useRef(pickFake());
  const fakeId = useRef("");
  const fakeHost = useRef(AITM_FAKE_HOSTS[0]!);
  const seats = useRef(seatsClean());
  const desks = useRef(deskGeom(seats.current));

  const runningRef = useRef(running);
  const armedRef = useRef(armed);
  const markedRef = useRef(markedId);
  const sealArmedRef = useRef(sealArmed);
  const slowRef = useRef(slow);
  slowRef.current = slow;
  runningRef.current = running;
  armedRef.current = armed;
  markedRef.current = markedId;
  sealArmedRef.current = sealArmed;

  const resistSeen = useRef(0);
  const followSeen = useRef(0);
  const resistNonceRef = useRef(resistNonce);
  const followNonceRef = useRef(followNonce);
  resistNonceRef.current = resistNonce;
  followNonceRef.current = followNonce;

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
    exchanges: 0,
    threatExchanges: 0,
    flash: 0,
    shatter: 0,
    insertFlash: 0,
    lureGlow: 0,
    hudMsg: "",
    hudT: 0,
    ended: false,
    lastHops: ["you", "accounts.inkqueue.io"] as string[],
    lastRttMs: 0,
    lastRelayed: false,
    tripStart: 0,
    serveSealed: false,
    copierPresent: false,
    served: false,
    luring: false,
    insertAt: PREAMBLE_EXCHANGES,
    /** Court time in seconds; slows with the console so ping stays honest. */
    clock: 0,
    aims: [] as Aim[],
    pattern: null as Aim | null,
    hunting: false,
    switches: 0,
    pendingSwitch: false,
    dip: 0,
    unsealedNagged: 0,
  });

  const [hud, setHud] = useState({
    stamps: 0,
    charges: PASSKEY_MAX,
    unmasked: false,
    msg: "pass opens the court. Space starts clean Pong.",
    inFlight: false,
    copierPresent: false,
    luring: false,
  });

  const emitTelemetry = () => {
    const s = sim.current;
    onTelemetry({
      fakeSeat: fakeId.current || pendingFake.current,
      fakeHost: fakeHost.current,
      unmasked: s.unmasked,
      stamps: s.stamps,
      charges: s.charges,
      lastHops: s.lastHops,
      lastRttMs: s.lastRttMs,
      lastRelayed: s.lastRelayed,
      inFlight: s.flight.kind !== "idle",
      seats: seats.current,
      copierPresent: s.copierPresent,
      luring: s.luring,
      pendingFake: pendingFake.current,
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
    if (import.meta.env.DEV) {
      // Dev-only test hook; stripped from the build (release script checks).
      const w = window as unknown as { __ep2?: Record<string, unknown> };
      w.__ep2 = { ...(w.__ep2 ?? {}), aitm: { sim: sim.current, fake: () => fakeId.current } };
    }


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

    const pendingIndex = () => AITM_SEATS.findIndex((d) => d.id === pendingFake.current);

    const startLure = () => {
      const s = sim.current;
      if (s.luring || s.copierPresent) return;
      s.luring = true;
      s.lureGlow = 1;
      const id = pendingFake.current;
      showHud(`SECURE PORTAL? · desk ${id}`, 2.2);
      onLog("vendor", `Inkqueue Accounts: Your session needs a secure portal. Continue through desk ${id}.`);
      onLog("file", `REDIRECT    https://accounts.inkqneue.io/reset    (one letter off)`);
      onLog("out", "block / deny resists the lure. accept / follow walks traffic into the proxy.");
      emitTelemetry();
    };

    const insertCopier = (reason: "ignored" | "followed" | "forced") => {
      const s = sim.current;
      if (s.copierPresent) return;
      const id = pendingFake.current;
      fakeId.current = id;
      seats.current = seatsWithFake(id, fakeHost.current);
      desks.current = deskGeom(seats.current);
      const fi = fakeIndex();
      s.copierX = desks.current[fi]!.cx;
      s.copierPresent = true;
      s.luring = false;
      s.insertFlash = reduced.current ? 0.4 : 1.2;
      s.threatExchanges = 0;
      const why =
        reason === "followed"
          ? "You followed the portal. Traffic is on the relay."
          : reason === "forced"
            ? "The redirect completed. Middle hop is live."
            : "Lure ignored long enough — the proxy slid into the path.";
      showHud(`AiTM IN PATH · desk ${id}`, 2);
      onLog("bad", `${why} Desk ${id} hosts ${fakeHost.current}.`);
      onLog("out", "Only a SEALED return wins now. P (or passkey) seals the next note. A sealed note that hits him unmasks him.");
      emitTelemetry();
    };

    const resistLure = () => {
      const s = sim.current;
      if (!s.luring || s.copierPresent) {
        onLog("out", s.copierPresent ? "He's already in the path." : "No portal lure is up yet.");
        return;
      }
      s.insertAt += RESIST_BONUS;
      s.lureGlow = 0.35;
      showHud("LURE BLOCKED · bought time", 1.6);
      onLog("good", `Portal blocked. Insert delayed (needs ${s.insertAt} exchanges; at ${s.exchanges}).`);
      emitTelemetry();
    };

    const followLure = () => {
      const s = sim.current;
      if (s.copierPresent) {
        onLog("out", "Already on the relay path.");
        return;
      }
      if (!s.luring) startLure();
      onLog("bad", "ACCEPTED. You steered the session into the look-alike portal.");
      insertCopier("followed");
    };

    const doSwitch = () => {
      const s = sim.current;
      s.pendingSwitch = false;
      s.switches += 1;
      const cur = fakeId.current;
      const options = AITM_SEATS.map((d) => d.id).filter((id) => id !== cur);
      const id = options[Math.floor(Math.random() * options.length)]!;
      fakeHost.current = AITM_FAKE_HOSTS[Math.min(s.switches, AITM_FAKE_HOSTS.length - 1)]!;
      fakeId.current = id;
      pendingFake.current = id;
      seats.current = seatsWithFake(id, fakeHost.current);
      desks.current = deskGeom(seats.current);
      s.copierX = desks.current[fakeIndex()]!.cx;
      s.unmasked = false;
      s.dip = reduced.current ? 0 : SWITCH_DIP_S;
      onMark(null);
      showHud(`HE MOVED · desk ${id}`, 1.8);
      onLog("bad", `The lights dipped. He moved: desk ${id} now answers as ${fakeHost.current}. Your mark is stale.`);
      emitTelemetry();
    };

    const bankStamp = () => {
      const s = sim.current;
      s.stamps += 1;
      s.flash = 0.45;
      if (s.switches < MAX_SWITCHES && s.stamps < STAMPS_TO_LOSE) s.pendingSwitch = true;
    };

    const takeSeal = () => {
      const s = sim.current;
      if (sealArmedRef.current && s.charges > 0) {
        s.charges -= 1;
        s.serveSealed = true;
        onConsumeSeal();
        return true;
      }
      if (sealArmedRef.current && s.charges <= 0) {
        onLog("out", "No passkey charges. Land a clean return to refill.");
      }
      s.serveSealed = false;
      return false;
    };

    const launchUp = (fromPaddle: boolean) => {
      const s = sim.current;
      const sealed = takeSeal();
      if (s.copierPresent) s.threatExchanges += 1;
      s.exchanges += 1;
      const verify = s.copierPresent && s.threatExchanges === 2;
      s.flight = { kind: "up", sealed, verify };
      s.tripStart = s.clock;
      const speed = noteSpeed();
      if (fromPaddle) {
        const offset = (s.note.x - s.playerX) / (PADDLE_W / 2);
        s.note.vx = Math.max(-140, Math.min(140, offset * 130));
        s.note.y = H - 40;
      } else {
        s.note.x = s.playerX;
        s.note.y = H - 40;
        s.note.vx = (Math.random() - 0.5) * 40;
      }
      s.note.vy = -speed;

      // He reads your shots: a pattern from earlier returns aims him at this one.
      s.hunting = false;
      if (fromPaddle && s.copierPresent) {
        const aim = aimOf(s.note.vx);
        s.hunting = s.pattern === aim;
        s.aims.push(aim);
        if (s.aims.length > PATTERN_AFTER) s.aims.shift();
        const read = s.aims.length >= PATTERN_AFTER && s.aims.every((a) => a === aim) ? aim : null;
        if (read && read !== s.pattern) {
          showHud(`PATTERN DETECTED: SUBJECT AIMS ${read}`, 1.6);
          onLog("bad", `PATTERN DETECTED: SUBJECT AIMS ${read}. He'll be waiting there. Change it up.`);
        }
        s.pattern = read;
      }
      emitTelemetry();
    };

    const serve = () => {
      const s = sim.current;
      if (!armedRef.current || s.ended || s.flight.kind !== "idle") return;
      s.served = true;
      launchUp(false);
      showHud(s.copierPresent ? "VOLLEY" : "CLEAN PONG — no one in the middle yet", 1.2);
    };

    const onPlayerReturn = (relayed: boolean, sealed: boolean) => {
      const s = sim.current;
      const rtt = Math.round((s.clock - s.tripStart) * 1000);
      s.lastRttMs = relayed ? rtt + 350 : rtt;
      s.lastRelayed = relayed;
      if (relayed && s.copierPresent) {
        s.lastHops = ["you", `inkqneue-edge (${fakeId.current})`, "accounts.inkqueue.io"];
      } else {
        s.lastHops = ["you", "accounts.inkqueue.io"];
        if (s.charges < PASSKEY_MAX) s.charges += 1;
      }

      if (s.copierPresent && s.threatExchanges === 2) {
        showHud("MFA ✓", 1.0);
        onLog("good", "MFA ✓ — VERIFY IT'S YOU returned.");
        if (relayed) {
          window.setTimeout(() => {
            if (s.ended) return;
            showHud("STAMP COPIED ANYWAY", 1.8);
            onLog("bad", "STAMP COPIED ANYWAY. The relay kept a session copy through MFA.");
          }, reduced.current ? 400 : 1000);
        }
      }

      // Win only after the copier exists, on a clean *sealed* return.
      if (s.copierPresent && !relayed) {
        if (sealed) {
          finishWin();
          return;
        }
        showHud("CLEAN · but unsealed", 1.0);
        if (s.unsealedNagged < 2) {
          s.unsealedNagged += 1;
          onLog("ticket", "Clean, but unsealed. The session is still copyable. Seal a note (P / passkey) and bring it home.");
        }
      }

      if (relayed && s.stamps >= STAMPS_TO_LOSE) {
        finishLose();
        return;
      }

      // Preamble: advertise the lure, then insert if ignored long enough.
      if (!s.copierPresent && !s.luring && s.exchanges >= 1) {
        startLure();
      }
      if (!s.copierPresent && s.luring && s.exchanges >= s.insertAt) {
        insertCopier("ignored");
      }

      // Continuous Pong — bounce straight back up (no Space).
      launchUp(true);
    };

    const step = (rawDt: number, now: number) => {
      const s = sim.current;
      if (s.ended || !runningRef.current) return;
      const dt = rawDt * (slowRef.current && armedRef.current ? CONSOLE_TIME : 1);
      s.clock += dt;
      s.dip = Math.max(0, s.dip - dt);
      s.flash = Math.max(0, s.flash - dt);
      s.shatter = Math.max(0, s.shatter - dt);
      s.insertFlash = Math.max(0, s.insertFlash - dt);
      if (s.luring) s.lureGlow = 0.45 + 0.55 * Math.abs(Math.sin(now / 280));
      s.hudT = Math.max(0, s.hudT - dt);
      if (s.hudT <= 0) s.hudMsg = "";

      // App-driven lure verbs
      if (resistNonceRef.current > resistSeen.current) {
        resistSeen.current = resistNonceRef.current;
        resistLure();
      }
      if (followNonceRef.current > followSeen.current) {
        followSeen.current = followNonceRef.current;
        followLure();
      }

      if (armedRef.current) {
        if (s.left) s.playerX -= PLAYER_SPEED * dt;
        if (s.right) s.playerX += PLAYER_SPEED * dt;
        s.playerX = Math.max(PADDLE_W / 2 + 8, Math.min(W - PADDLE_W / 2 - 8, s.playerX));
        const ms = s.clock * 1000;
        s.mirrorQueue.push({ t: ms, x: s.playerX });
        while (s.mirrorQueue.length && ms - s.mirrorQueue[0]!.t > MIRROR_LAG_S * 1000) {
          s.mirrorQueue.shift();
        }
      }

      const reach = reachBounds();
      if (s.copierPresent) {
        const lagged = s.mirrorQueue[0]?.x ?? s.playerX;
        const f = s.flight;
        const readShot = s.hunting && f.kind === "up" && !f.afterHold && !f.clearedMiddle && s.note.y > reach.midY;
        const target = readShot
          ? interceptX(s.note.x, s.note.y, s.note.vx, s.note.vy, reach.midY)
          : lagged * (1 - CHASE_LIVE) + s.playerX * CHASE_LIVE;
        const copierSpeed = PLAYER_SPEED * (COPIER_SPEED_BASE + COPIER_SPEED_GROW * Math.max(0, s.threatExchanges));
        const dx = target - s.copierX;
        const stepX = Math.sign(dx) * Math.min(Math.abs(dx), copierSpeed * dt);
        s.copierX = Math.max(reach.minX + PADDLE_W / 2, Math.min(reach.maxX - PADDLE_W / 2, s.copierX + stepX));
      }

      // He relocates between rallies: while the note is low, or after a drop.
      if (
        s.pendingSwitch
        && (s.flight.kind === "idle" || (s.flight.kind === "down" && s.note.y > reach.midY + 30))
      ) {
        doSwitch();
      }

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
          const fi = fakeIndex();
          s.note.x = desks.current[fi]!.cx;
          s.note.y = desks.current[fi]!.y - 4;
          const speed = noteSpeed();
          s.note.vx = (s.playerX - s.note.x) * 0.15;
          s.note.vy = -speed * 0.85;
          s.flight = { kind: "up", sealed: false, verify: flight.verify, afterHold: true };
        }
        return;
      }

      s.note.x += s.note.vx * dt;
      s.note.y += s.note.vy * dt;

      // Soft lane pull while the portal lure is up — traffic drifts toward the fake ORIGIN.
      if (s.luring && !s.copierPresent && flight.kind === "up") {
        const pi = pendingIndex();
        if (pi >= 0) {
          const tx = desks.current[pi]!.cx;
          s.note.vx += (tx - s.note.x) * 0.55 * dt;
        }
      }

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

        // Copier only exists after the lure succeeds
        if (s.copierPresent && !afterHold && !flight.clearedMiddle && s.note.vy < 0 && s.note.y <= midY + 10 && s.note.y >= midY - 16) {
          const half = PADDLE_W / 2 + 6 + (s.stamps >= 1 ? CATCH_PAD_AFTER_STAMP : 0);
          const hit = Math.abs(s.note.x - s.copierX) < half;
          if (hit) {
            if (flight.sealed && !s.unmasked) {
              s.shatter = reduced.current ? 0.2 : 0.55;
              s.unmasked = true;
              showHud("ORIGIN MISMATCH · COPIER UNMASKED", 2);
              onLog("good", `ORIGIN MISMATCH. Desk ${fakeId.current} is the relay (inkqneue).`);
              onLog("out", "He's marked. Land a clean return he never touches.");
              onMark(fakeId.current);
              // Keep volley alive — drop note to player for continuous play
              s.note.vy = noteSpeed() * 0.9;
              s.note.vx *= 0.3;
              s.flight = { kind: "down", sealed: false, verify: false, relayed: false };
              emitTelemetry();
              return;
            }
            if (flight.sealed && s.unmasked) {
              showHud("SEALED · NO COPY", 0.6);
              flight.clearedMiddle = true;
            } else {
              bankStamp();
              showHud(`STAMP ${s.stamps}/${STAMPS_TO_LOSE}`, 1.2);
              onLog("bad", `Session stamp banked (${s.stamps}/${STAMPS_TO_LOSE}). Volley continues.`);
              s.flight = { kind: "hold", sealed: false, verify: flight.verify, t: RELAY_HOLD_S };
              emitTelemetry();
              return;
            }
          }
        }
        if (!afterHold && s.note.y < midY - 18) flight.clearedMiddle = true;

        if (s.note.y <= 42) {
          const relayed = afterHold === true;
          const speed = noteSpeed();
          if (relayed) {
            const fi = fakeIndex();
            s.note.x = desks.current[fi]!.cx;
            s.note.y = desks.current[fi]!.y + 8;
          } else {
            s.note.y = 42;
            if (flight.sealed && s.copierPresent) {
              showHud("ORIGIN OK", 0.7);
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
        const paddleY = H - 28;
        if (s.note.vy > 0 && s.note.y + NOTE_R >= paddleY - 2 && s.note.y < paddleY + 12) {
          if (Math.abs(s.note.x - s.playerX) < PADDLE_W / 2 + NOTE_R) {
            onPlayerReturn(flight.relayed, flight.sealed);
            return;
          }
        }
        if (s.note.y > H + 20) {
          // Miss — the court waits for Space. Once he's in the path, a drop is a free copy.
          s.flight = { kind: "idle" };
          s.note.x = s.playerX;
          s.note.y = H - 36;
          s.note.vx = 0;
          s.note.vy = 0;
          if (s.copierPresent) {
            bankStamp();
            onLog("bad", `Dropped. He replayed the dropped session. Stamp ${s.stamps}/${STAMPS_TO_LOSE}.`);
            if (s.stamps >= STAMPS_TO_LOSE) {
              finishLose();
              return;
            }
            showHud(`DROPPED · he replayed it · STAMP ${s.stamps}/${STAMPS_TO_LOSE}`, 1.6);
          } else {
            showHud("Dropped. Space to restart the volley.", 1.2);
          }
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

      ctx.fillStyle = "#0e2a18";
      ctx.fillRect(8, 4, W - 16, 18);
      ctx.strokeStyle = "#2a5a3a";
      ctx.strokeRect(8.5, 4.5, W - 17, 17);
      ctx.fillStyle = "#8ecf9a";
      ctx.font = "11px \"Share Tech Mono\", monospace";
      ctx.fillText(
        s.copierPresent
          ? "RELAY · ←→ paddle · P seals · sealed return wins"
          : s.luring
            ? "LURE · secure portal glowing · block resists · accept follows"
            : "CLEAN PONG · Space start · ←→ · no one in the middle",
        12,
        16,
      );

      ctx.fillStyle = "#1a2820";
      ctx.fillRect(128, 28, 104, 28);
      ctx.strokeStyle = "#00ff1e";
      ctx.strokeRect(128.5, 28.5, 103, 27);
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
      if (s.copierPresent && markedRef.current) {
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

      desks.current.forEach((d) => {
        const isFake = !!d.seat.fake;
        const shown = s.unmasked && isFake;
        const isLure = s.luring && !s.copierPresent && d.seat.id === pendingFake.current;
        const host = isLure ? "inkqneue.io" : d.seat.label.replace("accounts.", "");
        const dim = !s.copierPresent && !isLure;
        ctx.fillStyle = shown ? "#2a1410" : isLure ? "#2a2410" : dim ? "#161a16" : "#1c221c";
        ctx.fillRect(d.x, d.y, d.w, d.h);
        ctx.strokeStyle = shown ? "#ff5100" : isLure ? `rgba(239,227,57,${0.4 + s.lureGlow * 0.6})` : dim ? "#2a322a" : "#3a4a40";
        ctx.lineWidth = isLure ? 2 : 1;
        ctx.strokeRect(d.x + 0.5, d.y + 0.5, d.w - 1, d.h - 1);
        ctx.lineWidth = 1;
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
        ctx.fillStyle = "#0c100e";
        ctx.fillRect(d.x + 3, d.y + 14, d.w - 6, 11);
        ctx.strokeStyle = shown ? "#ff5100" : "#2a5a3a";
        ctx.strokeRect(d.x + 3.5, d.y + 14.5, d.w - 7, 10);
        if (s.copierPresent || dim) {
          ctx.strokeStyle = shown ? "#ff5100" : dim ? "#2a3a30" : "#efe339";
          ctx.beginPath();
          ctx.moveTo(d.x + d.w / 2, d.y + 28);
          ctx.lineTo(d.x + d.w / 2 + 5, d.y + 31);
          ctx.lineTo(d.x + d.w / 2, d.y + 38);
          ctx.lineTo(d.x + d.w / 2 - 5, d.y + 31);
          ctx.closePath();
          ctx.stroke();
        }
        ctx.fillStyle = shown ? "#ff5100" : "#c8d6cf";
        ctx.font = "9px \"Share Tech Mono\", monospace";
        ctx.fillText(d.seat.id, d.x + 20, d.y + 9);
        ctx.fillStyle = shown ? "#ffb347" : isLure ? "#efe339" : dim ? "#4a5a50" : "#8ecf9a";
        ctx.font = "8px \"Share Tech Mono\", monospace";
        const short = host.length > 10 ? `${host.slice(0, 9)}…` : host;
        ctx.fillText(isLure ? short : dim ? "idle" : short, d.x + 5, d.y + 23);
        if (isLure) {
          ctx.fillStyle = "#efe339";
          ctx.font = "7px \"Share Tech Mono\", monospace";
          ctx.fillText("portal?", d.x + 4, d.y + d.h - 4);
        }
      });

      if (s.copierPresent) {
        const glow = s.insertFlash > 0 || s.flash > 0;
        ctx.fillStyle = glow ? "#00ff1e" : "#3a3226";
        ctx.fillRect(s.copierX - PADDLE_W / 2, reach.midY - PADDLE_H / 2, PADDLE_W, PADDLE_H);
        ctx.strokeStyle = s.insertFlash > 0 ? "#ff5100" : "#efe339";
        ctx.strokeRect(s.copierX - PADDLE_W / 2 + 0.5, reach.midY - PADDLE_H / 2 + 0.5, PADDLE_W - 1, PADDLE_H - 1);
        ctx.fillStyle = "#efe339";
        ctx.font = "8px \"Share Tech Mono\", monospace";
        ctx.fillText("WAF", s.copierX - 8, reach.midY + 3);
        if (s.pattern) {
          ctx.fillStyle = "#ff5100";
          ctx.font = "7px \"Share Tech Mono\", monospace";
          ctx.fillText(`reads ${s.pattern}`, s.copierX - 18, reach.midY + 14);
        }
      }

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

      if (s.shatter > 0 && s.copierPresent && !reduced.current) {
        ctx.strokeStyle = `rgba(255,81,0,${s.shatter})`;
        for (let i = 0; i < 6; i += 1) {
          const a = (i / 6) * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(s.copierX, reach.midY);
          ctx.lineTo(s.copierX + Math.cos(a) * 28, reach.midY + Math.sin(a) * 16);
          ctx.stroke();
        }
      }

      if (s.dip > 0) {
        // One dip while he moves desks. Not a strobe.
        ctx.fillStyle = "rgba(0,0,0,0.6)";
        ctx.fillRect(0, 0, W, H);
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
          copierPresent: s.copierPresent,
          luring: s.luring,
          msg: s.hudMsg
            || (!armedRef.current
              ? "pass opens the court."
              : s.flight.kind === "idle"
                ? (s.served ? "Space restarts. ← → paddle." : "Space starts clean Pong. ← → paddle.")
                : s.copierPresent
                  ? "Volley live — seal a note (P) and bring it home clean."
                  : s.luring
                    ? "Portal lure up — block resists, accept follows."
                    : "Clean Pong — wait for the lure."),
          inFlight: s.flight.kind !== "idle",
        });
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);

    function onKey(event: KeyboardEvent) {
      if (!armedRef.current || sim.current.ended) return;
      if (typingInTerminal(event)) return;
      const down = event.type === "keydown";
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
      if (!sim.current.copierPresent) return;
      const el = canvasRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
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
    // eslint-disable-next-line react-hooks/exhaustive-deps -- court mounts once per key; nonces via refs
  }, []);

  return (
    <aside
      ref={paneRef}
      tabIndex={-1}
      className={slow ? "inbound classroom slowed" : "inbound classroom"}
      data-slow={slow ? 1 : 0}
      data-stamps={hud.stamps}
      data-charges={hud.charges}
      data-unmasked={hud.unmasked ? 1 : 0}
      data-flight={hud.inFlight ? 1 : 0}
      data-copier={hud.copierPresent ? 1 : 0}
    >
      <header className="inbound-top">
        <span className="vt">CLASSROOM</span>
        <span className="pips" aria-label={hud.copierPresent ? `Stamps ${hud.stamps} of ${STAMPS_TO_LOSE}` : "Clean preamble"}>
          {hud.copierPresent ? (hud.unmasked ? "UNMASKED" : `${hud.stamps}/${STAMPS_TO_LOSE}`) : "PONG"}
          <i className={hud.charges > 0 ? "on" : ""} />
          <i className={hud.charges > 1 ? "on" : ""} />
          <i className={hud.copierPresent ? "on" : ""} />
        </span>
      </header>
      <div className="seal-track" aria-hidden="true">
        <div className="seal-bar" style={{ width: hud.copierPresent ? `${(hud.stamps / STAMPS_TO_LOSE) * 100}%` : "0%" }} />
      </div>
      <div className="field-wrap">
        <canvas
          ref={canvasRef}
          className="inbound-field classroom-field"
          width={W}
          height={H}
          aria-label="Classroom relay. Space starts the volley. AiTM inserts mid-volley. Arrows move the paddle. Only a sealed return wins."
        />
        <ConsoleTag slow={slow} hint={hint} />
      </div>
      <FieldNote slow={slow} caption={hud.msg} />
    </aside>
  );
}
