import { useEffect, useRef, useState } from "react";
import type { LogLine } from "@/game/types";

export default function Terminal({
  lines,
  disabled,
  notice,
  onSubmit,
  onFocusChange,
}: {
  lines: LogLine[];
  disabled: boolean;
  notice?: string;
  onSubmit: (command: string) => void;
  /** Reports whether the command line has focus (the field slows while it does). */
  onFocusChange?: (focused: boolean) => void;
}) {
  const [draft, setDraft] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const history = useRef<string[]>([]);
  const cursor = useRef(-1);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [lines]);

  useEffect(() => {
    if (!disabled) inputRef.current?.focus();
    else inputRef.current?.blur();
  }, [disabled]);

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (disabled) return;
    const text = draft;
    setDraft("");
    cursor.current = -1;
    if (!text.trim()) return;
    history.current.push(text);
    onSubmit(text);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      // Esc hands the keys back to the field. Tab does the same (App handles it).
      event.preventDefault();
      inputRef.current?.blur();
      return;
    }
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    const list = history.current;
    if (!list.length) return;
    const next = event.key === "ArrowUp"
      ? Math.min(cursor.current + 1, list.length - 1)
      : cursor.current - 1;
    cursor.current = next;
    setDraft(next < 0 ? "" : list[list.length - 1 - next]);
  }

  return (
    <div className="terminal">
      <div className="log" aria-live="polite">
        {lines.map((entry) => (
          <p key={entry.id} className={`line ${entry.kind}`}>{entry.text}</p>
        ))}
        <div ref={endRef} />
      </div>
      {notice && <p className="notice">{notice}</p>}
      <form className="cmdline" onSubmit={submit}>
        <label className="prompt" htmlFor="cmd">jr.tech&gt;</label>
        <input
          id="cmd"
          ref={inputRef}
          value={draft}
          disabled={disabled}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          aria-label="Command"
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={onKeyDown}
          onFocus={() => onFocusChange?.(true)}
          onBlur={() => onFocusChange?.(false)}
        />
      </form>
    </div>
  );
}
