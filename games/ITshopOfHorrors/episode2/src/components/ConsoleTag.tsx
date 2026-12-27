// Console time, shared by every arcade pane.
// ConsoleTag: the one-time TAB ⇄ CONSOLE chip over the field.
// FieldNote: the caption under the field, which says when the field is slowed.
// (The dim itself is CSS on .inbound.slowed, so nothing covers the play area.)
export default function ConsoleTag({ slow, hint }: { slow: boolean; hint: boolean }) {
  if (!hint || slow) return null;
  return <div className="tab-chip" aria-hidden="true">TAB ⇄ CONSOLE · the field slows while you type</div>;
}

export function FieldNote({ slow, caption }: { slow: boolean; caption: string }) {
  return slow
    ? <p className="inbound-note slow-note">CONSOLE · the field is slowed · Tab or Esc ⇄ field</p>
    : <p className="inbound-note">{caption}</p>;
}
