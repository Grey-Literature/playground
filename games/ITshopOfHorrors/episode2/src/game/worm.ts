// Worm round: pure grid logic. No DOM, no timers — WormGrid drives it.
//
// The grid is the network. Three zones (workstations, users, servers) sit
// between two switch spines; each spine has a few one-cell gaps (switch ports).
// The worm grows host to host toward FILES-01. Patches are walls.

export const COLS = 18;
export const ROWS = 12;
export const CELL = 20;
/** Header strip above the grid, in px. */
export const TOP = 20;
/** Columns that are switch spines (walls with gaps). */
export const SPINES = [5, 11] as const;
const GAPS_PER_SPINE = [3, 4] as const;
const SERVER_COL = 15;
const OFFLINE_RATE = 0.08;

/** Tuning knobs. */
export const TICK_START_MS = 480;
export const TICK_DECAY = 0.96;
export const TICK_FLOOR_MS = 260;
export const STOCK_START = 3;
export const STOCK_MAX = 4;
export const STOCK_REGEN_S = 1.4;
/** accept: their script runs from two hosts, faster. deny: one host, slower start. */
export const ACCEPT_TICK = 0.85;
export const DENY_TICK = 1.15;
export const SMB_CLOSED_TICK = 1.3;
/** Every HOP_EVERY ticks (while SMB is open) it jumps up to HOP_RANGE cells, walls or not. */
export const HOP_EVERY = 8;
/** The hop target is telegraphed this many ticks before it lands. */
export const HOP_WARN = 3;
export const HOP_RANGE = 3;
export const MAX_HEADS = 4;
export const BEACON_EVERY_S = 1.2;
export const BEACON_SPEED = 120;
export const CHECKINS_TO_LOSE = 12;
export const RETRAP_SPEED = 1.15;
export const SCAN_AHEAD = 4;
export const SCAN_SHOW_S = 3;
export const REAPER_FREEZE_TICKS = 3;

export const BASE_FREE = 0;
export const BASE_OFFLINE = 1;
export const BASE_SPINE = 2;
export const BASE_SERVER = 3;

export const ST_NONE = 0;
export const ST_PATCH = 1;
export const ST_WORM = 2;
export const ST_BOT = 3;
export const ST_DARK = 4;

export interface Net {
  base: number[];
  state: number[];
  server: number[];
  /** Entry hosts on the far-left column. [0] always used; [1] only if the script was accepted. */
  entries: number[];
  /** The switch-port cells in each spine. */
  gaps: number[];
}

export const idx = (c: number, r: number) => r * COLS + c;
export const colOf = (i: number) => i % COLS;
export const rowOf = (i: number) => Math.floor(i / COLS);

export function neighbors(i: number): number[] {
  const c = colOf(i);
  const r = rowOf(i);
  const out: number[] = [];
  if (c > 0) out.push(i - 1);
  if (c < COLS - 1) out.push(i + 1);
  if (r > 0) out.push(i - COLS);
  if (r < ROWS - 1) out.push(i + COLS);
  return out;
}

export function passable(net: Net, i: number): boolean {
  return net.base[i] === BASE_FREE && net.state[i] === ST_NONE;
}

function pickRows(count: number, rand: () => number): number[] {
  for (let tries = 0; tries < 100; tries += 1) {
    const rows = new Set<number>();
    while (rows.size < count) rows.add(Math.floor(rand() * ROWS));
    const sorted = [...rows].sort((a, b) => a - b);
    if (sorted.every((row, i) => i === 0 || row - sorted[i - 1]! >= 2)) return sorted;
  }
  return Array.from({ length: count }, (_, i) => Math.floor(((i + 0.5) * ROWS) / count));
}

/** Multi-source BFS from the server over passable cells. -1 = no route. */
export function distField(net: Net): Int16Array {
  const dist = new Int16Array(COLS * ROWS).fill(-1);
  const queue: number[] = [];
  for (const s of net.server) {
    dist[s] = 0;
    queue.push(s);
  }
  for (let q = 0; q < queue.length; q += 1) {
    const cur = queue[q]!;
    for (const n of neighbors(cur)) {
      if (dist[n] !== -1 || !passable(net, n)) continue;
      dist[n] = dist[cur]! + 1;
      queue.push(n);
    }
  }
  return dist;
}

export function generate(rand: () => number = Math.random): Net {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const base = new Array<number>(COLS * ROWS).fill(BASE_FREE);
    const gaps: number[] = [];
    SPINES.forEach((col, s) => {
      for (let r = 0; r < ROWS; r += 1) base[idx(col, r)] = BASE_SPINE;
      for (const r of pickRows(GAPS_PER_SPINE[s]!, rand)) {
        base[idx(col, r)] = BASE_FREE;
        gaps.push(idx(col, r));
      }
    });
    const sr = 3 + Math.floor(rand() * 5);
    const server = [idx(SERVER_COL, sr), idx(SERVER_COL + 1, sr), idx(SERVER_COL, sr + 1), idx(SERVER_COL + 1, sr + 1)];
    for (const s of server) base[s] = BASE_SERVER;

    const e0 = 1 + Math.floor(rand() * (ROWS - 2));
    let e1 = e0;
    while (Math.abs(e1 - e0) < 5) e1 = Math.floor(rand() * ROWS);
    const entries = [idx(0, e0), idx(0, e1)];

    const nearServer = new Set(server.flatMap((s) => [s, ...neighbors(s)]));
    const nearGap = new Set(gaps.flatMap((g) => neighbors(g)));
    for (let i = 0; i < base.length; i += 1) {
      if (base[i] !== BASE_FREE) continue;
      if (colOf(i) === 0 || nearServer.has(i) || nearGap.has(i)) continue;
      if (rand() < OFFLINE_RATE) base[i] = BASE_OFFLINE;
    }

    const net: Net = { base, state: new Array<number>(COLS * ROWS).fill(ST_NONE), server, entries, gaps };
    const dist = distField(net);
    if (entries.every((e) => dist[e]! > 0)) return net;
  }
  throw new Error("worm grid: no reachable layout");
}

function floodSize(net: Net, from: number, cap = 80): number {
  const seen = new Set<number>([from]);
  const queue = [from];
  for (let q = 0; q < queue.length && seen.size < cap; q += 1) {
    for (const n of neighbors(queue[q]!)) {
      if (seen.has(n) || !passable(net, n)) continue;
      seen.add(n);
      queue.push(n);
    }
  }
  return seen.size;
}

export type HeadMove = { kind: "move"; to: number } | { kind: "server" } | { kind: "dead" };

/** One head's next move: into the server, toward it, or (no route) toward the most room. */
export function moveHead(net: Net, head: number, dist: Int16Array, rand: () => number = Math.random): HeadMove {
  const ns = neighbors(head);
  if (ns.some((n) => net.base[n] === BASE_SERVER)) return { kind: "server" };
  const open = ns.filter((n) => passable(net, n));
  if (!open.length) return { kind: "dead" };
  const routed = open.filter((n) => dist[n]! >= 0);
  if (routed.length) {
    const best = Math.min(...routed.map((n) => dist[n]!));
    const ties = routed.filter((n) => dist[n] === best);
    return { kind: "move", to: ties[Math.floor(rand() * ties.length)]! };
  }
  let pick = open[0]!;
  let room = -1;
  for (const n of open) {
    const size = floodSize(net, n);
    if (size > room) {
      room = size;
      pick = n;
    }
  }
  return { kind: "move", to: pick };
}

export function headHasRoute(net: Net, head: number, dist: Int16Array): boolean {
  return neighbors(head).some((n) => net.base[n] === BASE_SERVER || (passable(net, n) && dist[n]! >= 0));
}

/** The greedy path a head would take, for `scan`. */
export function plannedPath(net: Net, head: number, dist: Int16Array, steps = SCAN_AHEAD): number[] {
  const out: number[] = [];
  let cur = head;
  const taken = new Set<number>();
  for (let k = 0; k < steps; k += 1) {
    const next = neighbors(cur)
      .filter((n) => !taken.has(n) && (net.base[n] === BASE_SERVER || (passable(net, n) && dist[n]! >= 0)))
      .sort((a, b) => (net.base[a] === BASE_SERVER ? -1 : dist[a]!) - (net.base[b] === BASE_SERVER ? -1 : dist[b]!))[0];
    if (next === undefined) break;
    out.push(next);
    if (net.base[next] === BASE_SERVER) break;
    taken.add(next);
    cur = next;
  }
  return out;
}

/** Where an SMB hop would land: a routed host within HOP_RANGE of the worm, closest to the server. */
export function hopTarget(net: Net, dist: Int16Array, rand: () => number = Math.random): number {
  const worm: number[] = [];
  for (let i = 0; i < net.state.length; i += 1) if (net.state[i] === ST_WORM) worm.push(i);
  const candidates: number[] = [];
  for (let i = 0; i < net.base.length; i += 1) {
    if (!passable(net, i) || dist[i]! < 1) continue;
    const c = colOf(i);
    const r = rowOf(i);
    if (worm.some((w) => Math.max(Math.abs(colOf(w) - c), Math.abs(rowOf(w) - r)) <= HOP_RANGE)) {
      candidates.push(i);
    }
  }
  if (!candidates.length) return -1;
  candidates.sort((a, b) => dist[a]! - dist[b]!);
  const top = candidates.slice(0, 3);
  return top[Math.floor(rand() * top.length)]!;
}

/** A free, routed host to restart from on the far-left side (phase 2 re-trap). */
export function respawnPoint(net: Net, dist: Int16Array): number {
  const preferred = net.entries[0]!;
  if (passable(net, preferred) && dist[preferred]! > 0) return preferred;
  for (let c = 0; c < SPINES[0]; c += 1) {
    for (let r = 0; r < ROWS; r += 1) {
      const i = idx(c, r);
      if (passable(net, i) && dist[i]! > 0) return i;
    }
  }
  return -1;
}

/** One ring of the starve flood: passable cells next to the frontier. */
export function floodRing(net: Net, frontier: number[]): number[] {
  const next = new Set<number>();
  for (const f of frontier) for (const n of neighbors(f)) if (passable(net, n)) next.add(n);
  return [...next];
}
