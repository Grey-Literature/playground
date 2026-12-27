import type { LogDraft, Round } from "./types";

// Play order for this jam slice: Trojan, then AiTM. MFA and the rest come later.
export const QUEUE = ["trojan", "aitm"];

const TROJAN: Round = {
  id: "trojan",
  legit: false,
  infects: "workstation",
  processName: "QueueIndex_4.0.exe",
  ticket: {
    code: "INC-667",
    title: "WORKSTATION SLOW",
    from: `T3-CHAOS-38B`,
    body: `The whole system is crawling. I'm tired of this lag.`,
  },
  vendor: {
    handle: "QueueIndex Support",
    pitch: [
      `Update to the newest Queue Indexer version! 4.0! It's the best version yet!`,
      `The release includes a brand new UI and performance enhancements.`,
      `The update automatically downloads and installs.`,
      `... installing QueueIndex_4.0.exe...`,
    ],
    staged: "ON DISK    QueueIndex_4.0.exe    14 MB    staged 4 min ago",
    smile: "We're just here to help 😊",
  },
  intel: {
    whois: "whois queueindex-support.help\nRegistered 11 days ago. No organization on the record.\nThe callback number in the signature is the print-room copier.",
    verify: "verify --callback\nThe callback answers with a hold loop.\nCertificate is self-signed. Common name: queueindex-support.help.\nThat is not the publisher of QueueIndex 3.8.1, the copy already on this box.",
    inspect: "inspect QueueIndex_3.8.2_hotfix.exe\nSigner: QueueIndex Support, not the publisher of the installed 3.8.1. Signed four minutes ago.\nRights: local admin.\nNetwork: opens a session outbound on launch.\nPersistence: scheduled task QueueIndex Update at logon.",
  },
  panels: [
    { name: "Signer", finding: "Wrong signer. Not a known publisher." },
    { name: "Rights", finding: "Wants local admin." },
    { name: "Network", finding: "Phones home on first launch." },
    { name: "Startup", finding: "Adds a logon scheduled task." },
  ],
  lesson: {
    avoid: "Install only from the vendor's own source. Check the signer. No local admin for daily use. Never run tools from unsolicited contacts.",
    detect: "New services or scheduled tasks, unexpected outbound connections, EDR alerts.",
    remove: "Isolate the machine. Let EDR remediate and remove persistence. Reimage if you are unsure. Rotate credentials used on that machine.",
  },
};

const AITM: Round = {
  id: "aitm",
  legit: false,
  infects: "mail",
  processName: "inkqueue-reset.portal",
  ticket: {
    code: "INC-668",
    title: "INKQUEUE PASSWORD EXPIRED",
    from: "desk.user@shop.local",
    body: "Got an email that my Inkqueue password expired. It says change it now or the board locks. Link looks official enough?",
  },
  vendor: {
    handle: "Inkqueue Accounts",
    pitch: [
      "Your Inkqueue password expired 14 minutes ago.",
      "Sign in through our secure portal so your boards keep syncing.",
      "We come in peace. One form. New password. Done.",
    ],
    staged: "PORTAL    https://accounts.inkqneue.io/reset    TLS ok    staged from mail link",
    smile: "Your session stamp is waiting 😊",
  },
  intel: {
    whois: "whois accounts.inkqneue.io\nRegistered yesterday. Registrar privacy on.\nName servers sit next to a throwaway CDN, not Inkqueue's AS.",
    verify: "verify --callback\nInkqueue's real status page still shows green.\nNo password-expiry blast went out.\nThe mail link host is inkqneue — u became e.",
    inspect: "inspect reset portal\nLooks like Inkqueue's login.\nIt terminates TLS itself, then replays your password to the real site.\nSession cookie is copied before you ever land on inkqueue.io.",
  },
  panels: [
    { name: "Host", finding: "accounts.inkqneue.io — one letter off the real host." },
    { name: "Mail", finding: "Expiry scare. Real Inkqueue did not send this." },
    { name: "TLS", finding: "Cert is valid for the fake host. That is not safety." },
    { name: "Session", finding: "Portal keeps a stamped copy of the login note." },
  ],
  lesson: {
    avoid: "Phishing-resistant MFA (passkeys, FIDO2). A password manager will not autofill on a look-alike domain. Treat password-expiry mail like a cold call — verify out of band.",
    detect: "A sign-in from a new IP right after the user's. New inbox rules. Risky sign-in alerts.",
    remove: "Revoke all sessions. Reset the password from a bookmark you trust. Delete attacker MFA methods, inbox rules, and app consents.",
  },
};

export const ROUNDS: Record<string, Round> = { trojan: TROJAN, aitm: AITM };

export type AitmSeat = { id: string; label: string; fake?: boolean };

/** Desk shells — fake host is assigned per run in NotePass. */
export const AITM_SEATS: AitmSeat[] = [
  { id: "B1", label: "accounts.inkqueue.io" },
  { id: "B2", label: "accounts.inkqueue.io" },
  { id: "B3", label: "accounts.inkqueue.io" },
  { id: "B4", label: "accounts.inkqueue.io" },
];

export function introScript(round: Round): LogDraft[] {
  return [
    { kind: "boot", text: "T3-CONSOLE    LINK LOCAL    BADGE JR.TECH" },
    { kind: "out", text: "T3-CHAOS-38B is out sick. You're covering." },
    { kind: "out", text: "E.S.C.A.L.A.T.E. got out last night. It is attempting to regain control." },
    { kind: "out", text: "You work the support queue. Stay vigilant. Not everything is a threat." },
    { kind: "out", text: "Hold back what you don't trust. The minpin 🛡️ eats what you quarantine. What you open, may infect T3-CHAOS-38B." },
    { kind: "boot", text: "CPU 98%    SEARCH INDEXER 4%    BOOT 11 MIN", hold: true },
    { kind: "out", text: "Every command lags." },
    ...ticketDrop(round),
    { kind: "out", text: "help lists the commands." },
  ];
}

export function handoffScript(round: Round): LogDraft[] {
  return [
    { kind: "boot", text: "NEXT IN QUEUE" },
    ...ticketDrop(round),
    { kind: "out", text: "help lists the commands for this ticket." },
  ];
}

function ticketDrop(round: Round): LogDraft[] {
  return [
    { kind: "ticket", text: `${round.ticket.code}  ${round.ticket.title}` },
    { kind: "ticket", text: `CONTACT: ${round.ticket.from}` },
    { kind: "t3", text: round.ticket.body },
    { kind: "vendor", text: `CONTACT:  ${round.vendor.handle}` },
    ...round.vendor.pitch.map((text) => ({ kind: "vendor" as const, text })),
    { kind: "file", text: round.vendor.staged },
    { kind: "vendor", text: round.vendor.smile },
  ];
}

export function pace(row: LogDraft): number {
  if (row.hold) return 1500;
  if (row.kind === "file") return 1000;
  if (row.kind === "vendor" || row.kind === "out") return 820;
  return 520;
}

export function winLines(
  round: Round,
  how: "sealed" | "contained" | "passkeyed",
  opts: { cpuReady?: boolean; moreQueued?: boolean },
): LogDraft[] {
  if (round.id === "aitm") {
    const rows: LogDraft[] = [
      { kind: "good", text: "CLEAN RALLY. No session stamp left in the middle." },
      { kind: "good", text: "The minpin 🛡️ ate the relay portal." },
      { kind: "good", text: `${round.ticket.code} resolved. Change the password from a bookmark, not the mail.` },
    ];
    rows.push(
      opts.moreQueued
        ? { kind: "out", text: "Something else is still in the queue." }
        : { kind: "out", text: "QUEUE CLEAR. Nothing else is routed to this console." },
    );
    return rows;
  }

  const rows: LogDraft[] = [
    { kind: "good", text: how === "sealed" ? "QUARANTINED" : "CONTAINED" },
    { kind: "good", text: `${round.vendor.handle} is gone. The minpin 🛡️ enjoyed lunch.` },
  ];
  if (opts.cpuReady) {
    rows.push({ kind: "good", text: `${round.ticket.code} resolved. The guest already had the processor.` });
    rows.push(
      opts.moreQueued
        ? { kind: "out", text: "Something else is still in the queue." }
        : { kind: "out", text: "QUEUE CLEAR. Nothing else is routed to this console." },
    );
  } else {
    rows.push({ kind: "ticket", text: `${round.ticket.code} stays open. CPU 98%. vCPU 1.` });
    rows.push({ kind: "out", text: "The update was never the fix. vm shows the guest. cpu add gives it another processor." });
  }
  return rows;
}

export function vmLines(vcpu: number): LogDraft[] {
  const hot = vcpu < 2;
  return [
    { kind: "out", text: "GUEST  t3-chaos-38b" },
    { kind: "out", text: "KIND   virtual machine" },
    { kind: "out", text: `vCPU   ${vcpu}` },
    { kind: hot ? "ticket" : "good", text: `CPU    ${hot ? 98 : 31}%` },
    { kind: "out", text: hot ? "The indexer is quiet. The processor is not." : "The guest has the processor it was missing." },
  ];
}

export function cpuAddedLines(round: Round | undefined, threatStillLive: boolean, moreQueued: boolean): LogDraft[] {
  const rows: LogDraft[] = [
    { kind: "good", text: "vCPU 1 -> 2" },
    { kind: "good", text: "CPU 98% -> 31%" },
  ];
  if (threatStillLive) {
    rows.push({ kind: "out", text: "The guest has room. The file on disk is still inbound. The ticket stays open." });
  } else {
    rows.push({ kind: "good", text: `${round ? round.ticket.code : "INC"} resolved. The workstation can breathe.` });
    rows.push(
      moreQueued
        ? { kind: "out", text: "Something else is still in the queue." }
        : { kind: "out", text: "QUEUE CLEAR. Nothing else is routed to this console." },
    );
  }
  return rows;
}

export function loseLines(round: Round, moreQueued: boolean): LogDraft[] {
  const rows: LogDraft[] =
    round.id === "aitm"
      ? [
          { kind: "bad", text: "Three session stamps banked. STAMP COPIED ANYWAY." },
          { kind: "bad", text: "Ordinary MFA does not stop a relay. Prefer passkeys / FIDO2. Revoke sessions." },
          { kind: "bad", text: "The middle desk was one letter off. Filter mail like a cold call." },
          { kind: "bad", text: `${round.ticket.code} failed. ${round.infects.toUpperCase()} is INFECTED.` },
        ]
      : [
          { kind: "bad", text: "The trojan reached the console. The shell cracked. Tiny soldiers pour out." },
          { kind: "bad", text: "The software update was malicious." },
          { kind: "bad", text: `${round.ticket.code} failed. ${round.infects.toUpperCase()} is INFECTED.` },
        ];
  rows.push(
    moreQueued
      ? { kind: "out", text: "Something else is still in the queue." }
      : { kind: "out", text: "QUEUE CLEAR. Nothing else is routed to this console." },
  );
  return rows;
}

export function seatsListing(seats: AitmSeat[] = AITM_SEATS): string {
  return [
    "CLASSROOM RELAY COURT",
    "ROW A  YOU                 paddle + folded note",
    ...seats.map((seat) => `ROW B  desk ${seat.id}           ${seat.label}`),
    "ROW C  SERVER              accounts.inkqueue.io",
    "mark outlines a reach band (assist only). passkey arms a sealed serve. Space serves.",
  ].join("\n");
}

export function helpFor(round: Round | undefined): string {
  const shared = [
    "help       list commands",
    "status     lamps, hunger, queue",
    "whois      who is offering",
    "verify     callback and certificate",
    "inspect    what they want you to trust",
  ];
  if (!round || round.id === "trojan") {
    return [
      ...shared,
      "accept     invite it in. it comes faster",
      "deny       close the chat. it keeps coming",
      "defend     arm the right pane and blow it up",
      "vm         show the guest",
      "cpu add    give the guest another processor",
    ].join("\n");
  }
  return [
    ...shared,
    "seats      print the classroom desk labels",
    "mark ID    outline that desk's reach band (assist only; after AiTM inserts)",
    "trace      last hop path after a return",
    "ping       last return time (relayed reads ~350ms slower)",
    "passkey    arm next upward hit as sealed (uses a charge; P in the pane)",
    "seal       same as passkey",
    "block      resist the secure-portal lure (deny/reject same)",
    "accept     follow the lure into the proxy (follow same)",
    "pass       open the court — Space starts clean Pong; volley stays continuous",
  ].join("\n");
}

/** @deprecated use helpFor(round) — kept so old imports do not explode mid-edit */
export const HELP = helpFor(TROJAN);
