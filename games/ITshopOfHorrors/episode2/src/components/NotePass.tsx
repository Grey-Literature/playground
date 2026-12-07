import { useEffect, useRef, useState } from "react";
import { AITM_FAKE_SEAT, AITM_SEATS } from "@/game/rounds";

const W = 360;
const H = 260;
/** Seconds from arm to the note reaching the server if nobody intervenes. Medium. */
const TRAVEL = 13;

export type NoteStatus = "quiet" | "inbound" | "armed" | "spilled" | "cleared" | "clear";

export default function NotePass({
  running,
  armed,
  markedId,
  sealed,
  onMark,
  onSeal,
  onSpill,
  onClear,
}: {
  running: boolean;
  armed: boolean;
  markedId: string | null;
  sealed: boolean;
  onMark: (id: string) => void;
  onSeal: () => void;
  onSpill: () => void;
  onClear: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const paneRef = useRef<HTMLElement>(null);
  const runningRef = useRef(running);
  const armedRef = useRef(armed);
  const markedRef = useRef(markedId);
  const sealedRef = useRef(sealed);
  runningRef.current = running;
  armedRef.current = armed;
  markedRef.current = markedId;
  sealedRef.current = sealed;

  const sim = useRef({
    progress: 0,
    cursor: 1,
    ended: false,
    flash: 0,
    armedAt: 0,
  });

  const [hud, setHud] = useState({ progress: 0, cursor: 1 });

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

    const finish = (how: "spill" | "clear") => {
      const s = sim.current;
      if (s.ended) return;
      s.ended = true;
      if (how === "spill") onSpill();
      else onClear();
    };

    const deskGeom = () => {
      const gap = 8;
      const dw = (W - 32 - gap * 3) / 4;
      const dh = 36;
      const y = 118;
      return AITM_SEATS.map((seat, i) => ({
        seat,
        x: 16 + i * (dw + gap),
        y,
        w: dw,
        h: dh,
      }));
    };

    const step = (dt: number) => {
      const s = sim.current;
      if (s.ended || !runningRef.current) return;
      s.flash = Math.max(0, s.flash - dt);

      if (armedRef.current) {
        if (s.armedAt === 0) s.armedAt = performance.now();
        s.progress = Math.min(1, s.progress + dt / TRAVEL);

        const desks = deskGeom();
        const noteY = 220 - s.progress * 180;
        const midY = desks[0].y + desks[0].h / 2;

        // Crossing the middle row: if the look-alike is unmarked, the kid stamps it.
        if (s.progress > 0.42 && s.progress < 0.55 && !markedRef.current) {
          s.flash = 0.35;
        }
        if (s.progress >= 0.5 && !markedRef.current) {
          finish("spill");
          return;
        }
        if (s.progress >= 0.5 && markedRef.current && markedRef.current !== AITM_FAKE_SEAT) {
          finish("spill");
          return;
        }

        // Reaching the server: need correct mark + passkey.
        if (s.progress >= 1) {
          if (markedRef.current === AITM_FAKE_SEAT && sealedRef.current) finish("clear");
          else finish("spill");
          return;
        }

        void noteY;
        void midY;
      } else if (!armedRef.current) {
        s.armedAt = 0;
        if (!markedRef.current && !sealedRef.current) s.progress = 0;
      }
    };

    const drawNote = (x: number, y: number, sealedNote: boolean) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(-0.12);
      ctx.fillStyle = sealedNote ? "#efe339" : "#e8dcc0";
      ctx.strokeStyle = sealedNote ? "#00ff1e" : "#846f4c";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.rect(-14, -10, 28, 20);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = sealedNote ? "#0c100e" : "#5a4a32";
      ctx.beginPath();
      ctx.moveTo(-8, -3);
      ctx.lineTo(8, -3);
      ctx.moveTo(-8, 2);
      ctx.lineTo(5, 2);
      ctx.stroke();
      if (sealedNote) {
        ctx.strokeStyle = "#00ff1e";
        ctx.beginPath();
        ctx.arc(8, -8, 5, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    };

    const draw = () => {
      const s = sim.current;
      ctx.clearRect(0, 0, W, H);

      // Classroom floor — not the Trojan void-field.
      ctx.fillStyle = "#12160f";
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = "#1a2218";
      for (let y = 0; y < H; y += 12) {
        ctx.fillRect(0, y, W, 1);
      }
      // chalkboard band
      ctx.fillStyle = "#0e2a18";
      ctx.fillRect(8, 8, W - 16, 42);
      ctx.strokeStyle = "#2a5a3a";
      ctx.strokeRect(8.5, 8.5, W - 17, 41);
      ctx.fillStyle = "#8ecf9a";
      ctx.font = "14px \"Share Tech Mono\", monospace";
      ctx.fillText("HAND-OFF  ·  pass the login note", 16, 26);
      ctx.fillStyle = "#6a756f";
      ctx.font = "12px \"Share Tech Mono\", monospace";
      ctx.fillText("server wants accounts.inkqueue.io", 16, 42);

      // Server desk (top)
      ctx.fillStyle = "#243028";
      ctx.fillRect(110, 58, 140, 32);
      ctx.strokeStyle = "#00ff1e";
      ctx.strokeRect(110.5, 58.5, 139, 31);
      ctx.fillStyle = "#00ff1e";
      ctx.font = "12px \"Share Tech Mono\", monospace";
      ctx.fillText("SERVER", 156, 72);
      ctx.fillStyle = "#6a756f";
      ctx.fillText("inkqueue.io", 148, 84);

      const desks = deskGeom();
      desks.forEach((d, i) => {
        const selected = armedRef.current && s.cursor === i;
        const marked = markedRef.current === d.seat.id;
        ctx.fillStyle = marked ? "#3a1810" : "#2a241c";
        ctx.fillRect(d.x, d.y, d.w, d.h);
        ctx.strokeStyle = selected ? "#efe339" : marked ? "#ff5100" : "#846f4c";
        ctx.lineWidth = selected ? 2 : 1;
        ctx.strokeRect(d.x + 0.5, d.y + 0.5, d.w - 1, d.h - 1);
        ctx.fillStyle = selected ? "#efe339" : "#c8d6cf";
        ctx.font = "11px \"Share Tech Mono\", monospace";
        ctx.fillText(d.seat.id, d.x + 6, d.y + 14);
        ctx.fillStyle = "#6a756f";
        ctx.font = "9px \"Share Tech Mono\", monospace";
        const short = d.seat.label.replace("accounts.", "");
        ctx.fillText(short.slice(0, 12), d.x + 4, d.y + 28);
        // photocopier kid hint on the fake desk — subtle, not a spoiler arrow
        if (d.seat.fake) {
          ctx.fillStyle = s.flash > 0 ? "#ff5100" : "#3a3226";
          ctx.fillRect(d.x + d.w / 2 - 4, d.y - 8, 8, 6);
        }
      });

      // Row label
      ctx.fillStyle = "#6a756f";
      ctx.font = "11px \"Share Tech Mono\", monospace";
      ctx.fillText("ROW B — middle desks", 16, 110);

      // You
      ctx.fillStyle = "#1c1812";
      ctx.fillRect(130, 200, 100, 36);
      ctx.strokeStyle = "#98d0fb";
      ctx.strokeRect(130.5, 200.5, 99, 35);
      ctx.fillStyle = "#98d0fb";
      ctx.font = "12px \"Share Tech Mono\", monospace";
      ctx.fillText("YOU", 168, 216);
      ctx.fillStyle = "#6a756f";
      ctx.fillText("login note", 152, 230);

      if (runningRef.current && (armedRef.current || s.progress > 0)) {
        const noteY = 210 - s.progress * (210 - 74);
        const noteX =
          s.progress < 0.35
            ? 180
            : s.progress < 0.65
              ? desks[s.cursor]?.x + desks[s.cursor].w / 2 || 180
              : 180;
        drawNote(noteX, noteY, sealedRef.current);
      } else if (runningRef.current) {
        drawNote(180, 188, sealedRef.current);
      }

      // Progress rail
      ctx.fillStyle = "#1c1812";
      ctx.fillRect(16, H - 14, W - 32, 4);
      ctx.fillStyle = sealedRef.current && markedRef.current === AITM_FAKE_SEAT ? "#00ff1e" : "#efe339";
      ctx.fillRect(16, H - 14, (W - 32) * s.progress, 4);
    };

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      step(dt);
      draw();
      if (now - uiAt > 120) {
        uiAt = now;
        setHud({ progress: sim.current.progress, cursor: sim.current.cursor });
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [onClear, onSpill]);

  useEffect(() => {
    if (armed) paneRef.current?.focus();
  }, [armed]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (!armedRef.current || sim.current.ended) return;
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        sim.current.cursor = Math.max(0, sim.current.cursor - 1);
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        sim.current.cursor = Math.min(AITM_SEATS.length - 1, sim.current.cursor + 1);
      } else if (event.key === "Enter") {
        event.preventDefault();
        const id = AITM_SEATS[sim.current.cursor]?.id;
        if (id) onMark(id);
      } else if (event.key === "p" || event.key === "P") {
        event.preventDefault();
        onSeal();
      } else return;
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onMark, onSeal]);

  // Reset sim when a new hand-off arms after a prior end (queue advance remounts via key).
  useEffect(() => {
    if (!armed) return;
    const s = sim.current;
    if (s.ended) {
      s.ended = false;
      s.progress = 0;
      s.armedAt = 0;
      s.flash = 0;
    }
  }, [armed]);

  const status: NoteStatus = !running
    ? "clear"
    : sim.current.ended && hud.progress >= 1 && markedId === AITM_FAKE_SEAT && sealed
      ? "cleared"
      : armed
        ? "armed"
        : "inbound";

  const caption = (() => {
    if (status === "cleared") return "Note delivered. No stamp left behind.";
    if (!running) return "Classroom quiet.";
    if (!armed) {
      return "Login note waiting. seats to read the desks. pass to start the hand-off.";
    }
    const markBit = markedId
      ? markedId === AITM_FAKE_SEAT
        ? "Look-alike marked."
        : "Wrong desk marked."
      : "← → pick a middle desk, Enter marks the look-alike.";
    const sealBit = sealed ? "Passkey on." : "P (or passkey) seals the note.";
    return `${markBit} ${sealBit}`;
  })();

  const pct = Math.round(hud.progress * 100);

  return (
    <aside ref={paneRef} tabIndex={-1} className="inbound classroom" data-progress={pct} data-cursor={hud.cursor}>
      <header className="inbound-top">
        <span className="vt">CLASSROOM</span>
        <span className="pips" aria-label={`Hand-off ${pct} percent`}>
          {armed ? `${pct}%` : "—"}
          <i className={markedId === AITM_FAKE_SEAT ? "on" : ""} />
          <i className={sealed ? "on" : ""} />
          <i className={armed ? "on" : ""} />
        </span>
      </header>
      <div className="seal-track" aria-hidden="true">
        <div className="seal-bar" style={{ width: `${pct}%` }} />
      </div>
      <canvas
        ref={canvasRef}
        className="inbound-field classroom-field"
        width={W}
        height={H}
        aria-label="Classroom note hand-off. Mark the look-alike desk and passkey the note."
      />
      <p className="inbound-note">{caption}</p>
    </aside>
  );
}
