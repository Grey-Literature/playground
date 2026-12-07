import type { LogDraft, Round } from "./types";

// Suggested play order, once the other rounds exist: trojan, mfa, aitm,
// infostealer, worm. Her list order in episode2-initial-plan.md stays the
// build priority. This slice only queues the Trojan.
export const QUEUE = ["trojan"];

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

export const ROUNDS: Record<string, Round> = { trojan: TROJAN };

export function introScript(round: Round): LogDraft[] {
  return [
    { kind: "boot", text: "T3-CONSOLE    LINK LOCAL    BADGE JR.TECH" },
    { kind: "out", text: "T3-CHAOS-38B is out sick. You're covering." },
    { kind: `out`, text: `E.S.C.A.L.A.T.E. got out last night. It is attempting to regain control.` },
    { kind: `out`, text: `You work the support queue. Stay vigilant. Not everything is a threat.` },
    { kind: `out`, text: `Hold back what you don't trust. The minpin 🛡️ eats what you quarantine. What you open, may infect T3-CHAOS-38B.` },
    { kind: `boot`, text: `CPU 98%    SEARCH INDEXER 4%    BOOT 11 MIN`, hold: !0 },
    { kind: `out`, text: `Every command lags.` },
    { kind: "ticket", text: `${round.ticket.code}  ${round.ticket.title}` },
    { kind: "ticket", text: `CONTACT: ${round.ticket.from}` },
    { kind: "t3", text: round.ticket.body },
    { kind: "vendor", text: `CONTACT:  ${round.vendor.handle}` },
    ...round.vendor.pitch.map((text) => ({ kind: "vendor" as const, text })),
    { kind: "file", text: round.vendor.staged },
    { kind: "vendor", text: round.vendor.smile },
    { kind: "out", text: "help lists the commands." },
  ];
}

export function pace(row: LogDraft): number {
  if (row.hold) return 1500;
  if (row.kind === "file") return 1000;
  if (row.kind === "vendor" || row.kind === "out") return 820;
  return 520;
}

export function winLines(round: Round, how: "sealed" | "contained", cpuReady: boolean): LogDraft[] {
  const rows: LogDraft[] = [
    { kind: "good", text: how === "sealed" ? "QUARANTINED" : "CONTAINED" },
    { kind: "good", text: `${round.vendor.handle} is gone. The minpin 🛡️ enjoyed lunch.` },
  ];
  if (cpuReady) {
    rows.push({ kind: "good", text: `${round.ticket.code} resolved. The guest already had the processor.` });
    rows.push({ kind: "out", text: "QUEUE CLEAR. Nothing else is routed to this console." });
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

export function cpuAddedLines(round: Round | undefined, threatStillLive: boolean): LogDraft[] {
  const rows: LogDraft[] = [
    { kind: "good", text: "vCPU 1 -> 2" },
    { kind: "good", text: "CPU 98% -> 31%" },
  ];
  if (threatStillLive) {
    rows.push({ kind: "out", text: "The guest has room. The file on disk is still inbound. The ticket stays open." });
  } else {
    rows.push({ kind: "good", text: `${round ? round.ticket.code : "INC"} resolved. The workstation can breathe.` });
    rows.push({ kind: "out", text: "QUEUE CLEAR. Nothing else is routed to this console." });
  }
  return rows;
}

export function loseLines(round: Round, queueClear: boolean): LogDraft[] {
  const rows: LogDraft[] = [
    { kind: "bad", text: "The trojan reached the console. The shell cracked. Tiny soldiers pour out." },
    { kind: "bad", text: "The software update was malicious." },
    { kind: "bad", text: `${round.ticket.code} failed. ${round.infects.toUpperCase()} is INFECTED.` },
  ];
  if (queueClear) rows.push({ kind: "out", text: "QUEUE CLEAR. Nothing else is routed to this console." });
  return rows;
}

export const HELP = [
  "help       list commands",
  "status     lamps, hunger, queue",
  "whois      who is offering",
  "verify     callback and certificate",
  "inspect    the file they want run",
  "accept     invite it in. it comes faster",
  "deny       close the chat. it keeps coming",
  "defend     arm the right pane and blow it up",
  "vm         show the guest",
  "cpu add    give the guest another processor",
].join("\n");
