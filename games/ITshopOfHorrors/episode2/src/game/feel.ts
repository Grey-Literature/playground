// Shared feel for every arcade pane.

/** While the console input has focus during a fight, the field runs at this speed. */
export const CONSOLE_TIME = 0.35;

/** How long the TAB ⇄ CONSOLE chip shows the first time a fight is armed. */
export const TAB_HINT_MS = 6000;

export function prefersReduced(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function typingInTerminal(event: KeyboardEvent): boolean {
  const t = event.target;
  return (
    t instanceof HTMLInputElement
    || t instanceof HTMLTextAreaElement
    || (t instanceof HTMLElement && t.isContentEditable)
  );
}

function consoleInput(): HTMLInputElement | null {
  const el = document.getElementById("cmd");
  return el instanceof HTMLInputElement ? el : null;
}

export function focusConsole(): void {
  consoleInput()?.focus();
}

export function blurConsole(): void {
  consoleInput()?.blur();
}

/** How the player answered the vendor before arming a fight. */
export type StartMode = "ignored" | "accepted" | "denied";

/** A console verb handed to the active pane. `n` increments per command. */
export type ArcadeCmd = { n: number; word: string; arg: string };

export type PaneLogKind = "out" | "good" | "bad" | "ticket" | "vendor" | "file" | "t3";

/** Props shared by the panes that take console verbs (Worm, MFA, Infostealer). */
export interface PaneProps {
  armed: boolean;
  start: StartMode;
  cmd: ArcadeCmd;
  slow: boolean;
  hint: boolean;
  onSpill: () => void;
  onClear: () => void;
  onLog: (kind: PaneLogKind, text: string) => void;
}
