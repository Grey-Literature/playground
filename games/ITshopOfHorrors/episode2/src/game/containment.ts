import type { SystemId } from "./types";

// Three red internal systems, or the T3 itself. One round cannot reach this.
export const INFECT_LIMIT = 3;

export function breached(infected: SystemId[]): boolean {
  if (infected.includes("t3")) return true;
  return infected.filter((id) => id !== "t3").length >= INFECT_LIMIT;
}
