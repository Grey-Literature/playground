export type SystemId = "t3" | "mail" | "files" | "identity" | "workstation";

export const SYSTEMS: { id: SystemId; label: string }[] = [
  { id: "t3", label: "T3" },
  { id: "mail", label: "MAIL" },
  { id: "files", label: "FILES" },
  { id: "identity", label: "IDENTITY" },
  { id: "workstation", label: "WORKSTATION" },
];

export interface Lesson {
  avoid: string;
  detect: string;
  remove: string;
}

export interface Panel {
  name: string;
  finding: string;
}

export interface Round {
  id: string;
  legit: boolean;
  infects: SystemId;
  processName: string;
  ticket: { code: string; title: string; from: string; body: string };
  vendor: { handle: string; pitch: string[]; staged: string; smile: string };
  /** Console verbs that print a finding: whois, verify, inspect, plus any round extras. */
  intel: Record<string, string>;
  panels: Panel[];
  lesson: Lesson;
}

export type LineKind = "boot" | "ticket" | "vendor" | "file" | "cmd" | "out" | "good" | "bad" | "t3";

export interface LogDraft {
  kind: LineKind;
  text: string;
  hold?: boolean;
}

export interface LogLine extends LogDraft {
  id: number;
}

let seq = 0;

export function line(kind: LineKind, text: string): LogLine {
  seq += 1;
  return { id: seq, kind, text };
}

export function lines(rows: LogDraft[]): LogLine[] {
  return rows.map((row) => line(row.kind, row.text));
}
