import type { LogDraft, Round } from "./types";

// Play order (plan): Trojan, MFA fatigue, AiTM, Infostealer, then the Worm as the big one.
export const QUEUE = ["trojan", "mfa", "aitm", "infostealer", "worm"];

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
    whois: "whois queueindex-support.help\nRegistered 11 days ago. No organization on the record.\nThe callback number in the signature is the print-room copier.\nverify checks who signed the file.",
    verify: "verify QueueIndex_4.0.exe\nCertificate is self-signed. Common name: queueindex-support.help.\nThat is not the publisher of QueueIndex 3.8.1, the copy already on this box.",
    inspect: "inspect QueueIndex_4.0.exe\nRequested rights: local admin, at install and at every launch.\nAn indexer does not need to own the box.",
    netstat: "netstat -b QueueIndex_4.0.exe\nOpens a session outbound on first launch to 185.0.2.66:443.\nThe real indexer never leaves the machine.",
    autoruns: "autoruns QueueIndex_4.0.exe\nAdds scheduled task 'QueueIndex Update' at every logon.\nIt plans to stay.",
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

/** Trojan console verbs that x-ray one hull panel each. Order matches TROJAN.panels. */
export const TROJAN_XRAY: Record<string, string> = {
  verify: "Signer",
  inspect: "Rights",
  netstat: "Network",
  autoruns: "Startup",
};
/** Panels that must be x-rayed before a core hit seals the horse. */
export const CORE_OPENS_AT = 3;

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
    inspect: "inspect reset portal\nLooks like Inkqueue's login.\nIt terminates TLS itself, then replays your password to the real site.\nSession cookie is copied before you ever land on inkqueue.io.\nOnly a sealed note (passkey) is bound to the real origin.",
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

/** The worm's command server. sinkhole needs this host (or enough of it). */
export const WORM_C2 = "cdn.patchpush-deploy.net";

const WORM: Round = {
  id: "worm",
  legit: false,
  infects: "files",
  processName: "patch-push.ps1",
  ticket: {
    code: "INC-669",
    title: "FILE SHARES TIMING OUT",
    from: "files-01@shop.local",
    body: "Shares keep dropping. Some workstations show a patch notice nobody scheduled.",
  },
  vendor: {
    handle: "PatchPush Deploy Team",
    pitch: [
      "Critical patch for your file servers.",
      "Our script pushes it to every host for you, no reboots.",
      "Just say accept and we'll take it from here.",
    ],
    staged: "SCRIPT    patch-push.ps1    → \\\\*\\ADMIN$    staged 2 min ago",
    smile: "No reboots. Promise 😊",
  },
  intel: {
    whois: "whois patchpush-deploy.net\nRegistered 3 days ago. No vendor relationship on file.\nPayload banner in the script: I'M THE CREEPER: CATCH ME IF YOU CAN",
    verify: "verify --callback\nThe 'deploy team' number goes to voicemail.\nNo change request for a patch push exists.",
    inspect: "inspect patch-push.ps1\nCopies itself to every reachable host over SMB (port 445), then runs from there.\nEach new host scans for the next one. It is heading for FILES-01.",
  },
  panels: [
    { name: "Spread", finding: "Copies itself host to host over SMB." },
    { name: "Target", finding: "Heads for the file server." },
    { name: "Beacon", finding: "Phones a command server once it lands." },
  ],
  lesson: {
    avoid: "Patch fast. Close exposed services (SMB, RDP). Segment the network.",
    detect: "Scanning spikes. The same odd process on many hosts. Outbound beacons. EDR alerts.",
    remove: "Isolate. Close the hole before cleaning. Clean every host together or it comes back. Block the command server.",
  },
};

const MFA: Round = {
  id: "mfa",
  legit: false,
  infects: "identity",
  processName: "Inkqueue Authenticator",
  ticket: {
    code: "INC-670",
    title: "MFA PROMPTS WON'T STOP",
    from: "desk.user@shop.local",
    body: "My phone keeps buzzing with sign-in approvals. I'm not even logged in. Do I just approve them so it stops?",
  },
  vendor: {
    handle: "Inkqueue Vendor Help Desk",
    pitch: [
      "Vendor help desk here, we're syncing your MFA.",
      "Just tap approve when it pops up. Might be a few.",
    ],
    staged: "PUSH    Inkqueue Authenticator    14 pending    from 4 locations",
    smile: "Approve and we're all done 😊",
  },
  intel: {
    whois: "whois inkqueue-vendor-helpdesk (chat)\nThe chat handle was created this morning.\nInkqueue's real support never asks you to approve anything.",
    verify: "verify --callback\nInkqueue support's published number has no open sync job for this shop.\nThere is no such thing as an MFA sync you approve.",
    inspect: "inspect sign-in log\nThe password for desk.user was used 14 times in 3 minutes, from VPS and proxy addresses.\nSomeone already has her password. The prompts are them knocking.",
  },
  panels: [
    { name: "Flood", finding: "Prompts she didn't start." },
    { name: "Source", finding: "Sign-ins from VPS and proxy IPs." },
    { name: "Number", finding: "Only her screen shows the real number." },
  ],
  lesson: {
    avoid: "Number matching or phishing-resistant MFA. Never approve a prompt you didn't start.",
    detect: "A burst of prompts you didn't trigger means someone already has the password.",
    remove: "Deny, report, change the password, revoke sessions.",
  },
};

const INFOSTEALER: Round = {
  id: "infostealer",
  legit: false,
  infects: "t3",
  processName: "browser_update_v131.exe",
  ticket: {
    code: "INC-671",
    title: "BROWSER SAYS UPDATE REQUIRED",
    from: "T3-CHAOS-38B",
    body: "A banner says my browser is out of date and my saved passwords are at risk. There's a download button right there.",
  },
  vendor: {
    handle: "BrowserSafe Updates",
    pitch: [
      "Your browser is out of date.",
      "Grab our update to keep your saved passwords safe.",
    ],
    staged: "DOWNLOAD    browser_update_v131.exe    3 MB    from browsersafe-dl.top",
    smile: "Your passwords will thank you 😊",
  },
  intel: {
    whois: "whois browsersafe-dl.top\nRegistered 6 days ago. Hosted on a bulletproof provider.\nBrowsers update themselves. They don't send you to a download site.",
    verify: "verify browser_update_v131.exe\nUnsigned. The real browser on this box is already current.",
    inspect: "inspect browser_update_v131.exe\nCopies itself to AppData\\Local\\Temp as chrome.exe.\nOpens the browser's Login Data and Cookies, zips them, and uploads the bag.",
  },
  panels: [
    { name: "Source", finding: "A download site, not the browser's own updater." },
    { name: "Disguise", finding: "Runs as chrome.exe from Temp." },
    { name: "Grab", finding: "Opens saved passwords and cookies." },
  ],
  lesson: {
    avoid: "No cracked software or download-site \"updates\". Use a password manager rather than browser storage. Phishing-resistant MFA.",
    detect: "EDR alerts, credential exposure alerts, sign-ins from places you've never been.",
    remove: "Clean or reimage the device first. Then, from a clean device, reset every saved password, revoke sessions and rotate keys.",
  },
};

export const ROUNDS: Record<string, Round> = { trojan: TROJAN, mfa: MFA, aitm: AITM, infostealer: INFOSTEALER, worm: WORM };

export type AitmSeat = { id: string; label: string; fake?: boolean };

/** Desk shells — fake host is assigned per run in NotePass. */
export const AITM_SEATS: AitmSeat[] = [
  { id: "B1", label: "accounts.inkqueue.io" },
  { id: "B2", label: "accounts.inkqueue.io" },
  { id: "B3", label: "accounts.inkqueue.io" },
  { id: "B4", label: "accounts.inkqueue.io" },
];

/** Names the copier answers to, in order: first insert, then each desk switch. */
export const AITM_FAKE_HOSTS = ["accounts.inkqneue.io", "accounts.lnkqueue.io", "inkqueue-login.io"];

export const TAB_LESSON: LogDraft = {
  kind: "ticket",
  text: "TAB flips between this console and the field. While you type here, the field slows.",
};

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

function queueLine(moreQueued?: boolean): LogDraft {
  return moreQueued
    ? { kind: "out", text: "Something else is still in the queue." }
    : { kind: "out", text: "QUEUE CLEAR. Nothing else is routed to this console." };
}

export function winLines(
  round: Round,
  how: "sealed" | "contained" | "passkeyed",
  opts: { cpuReady?: boolean; moreQueued?: boolean },
): LogDraft[] {
  if (round.id === "aitm") {
    return [
      { kind: "good", text: "SEALED RETURN. The session came back bound to the real origin. Nothing to copy." },
      { kind: "good", text: "The minpin 🛡️ ate the relay portal." },
      { kind: "good", text: `${round.ticket.code} resolved. Change the password from a bookmark, not the mail.` },
      queueLine(opts.moreQueued),
    ];
  }
  if (round.id === "mfa") {
    return [
      { kind: "good", text: "Only her sign-in got through. Every other prompt was denied." },
      { kind: "good", text: "The minpin 🛡️ ate the push flood." },
      { kind: "good", text: `${round.ticket.code} resolved. Her password still needs changing: somebody had it.` },
      queueLine(opts.moreQueued),
    ];
  }
  if (round.id === "infostealer") {
    return [
      { kind: "good", text: "Nothing left the station. The fake chrome.exe is dead." },
      { kind: "good", text: "The minpin 🛡️ ate browser_update_v131.exe." },
      { kind: "good", text: `${round.ticket.code} resolved. Move the saved passwords into the manager for good.` },
      queueLine(opts.moreQueued),
    ];
  }
  if (round.id === "worm") {
    return [
      { kind: "good", text: "NO ROUTE. The worm starved in its own segment." },
      { kind: "good", text: "The minpin 🛡️ ate patch-push.ps1." },
      { kind: "good", text: `${round.ticket.code} resolved. FILES-01 stays green.` },
      queueLine(opts.moreQueued),
    ];
  }

  const rows: LogDraft[] = [
    { kind: "good", text: how === "sealed" ? "QUARANTINED" : "CONTAINED" },
    { kind: "good", text: `${round.vendor.handle} is gone. The minpin 🛡️ enjoyed lunch.` },
  ];
  if (opts.cpuReady) {
    rows.push({ kind: "good", text: `${round.ticket.code} resolved. The guest already had the processor.` });
    rows.push(queueLine(opts.moreQueued));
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
    rows.push(queueLine(moreQueued));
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
      : round.id === "mfa"
        ? [
            { kind: "bad", text: "One approve was all it took. The attacker is signed in as desk.user." },
            { kind: "bad", text: "A flood of prompts you didn't start means your password is already out." },
            { kind: "bad", text: `${round.ticket.code} failed. ${round.infects.toUpperCase()} is INFECTED.` },
          ]
      : round.id === "infostealer"
        ? [
            { kind: "bad", text: "He boarded with the bag. Saved passwords and session cookies are on a market by morning." },
            { kind: "bad", text: "Reimage first. Then reset every password from a clean machine." },
            { kind: "bad", text: `${round.ticket.code} failed. The T3 itself is INFECTED.` },
          ]
      : round.id === "worm"
        ? [
            { kind: "bad", text: "The worm reached FILES-01 again. The bots kept the door open." },
            { kind: "bad", text: "Close the hole before cleaning. Clean every host together, or it comes back." },
            { kind: "bad", text: `${round.ticket.code} failed. ${round.infects.toUpperCase()} is INFECTED.` },
          ]
        : [
            { kind: "bad", text: "The trojan reached the console. The shell cracked. Tiny soldiers pour out." },
            { kind: "bad", text: "The software update was malicious." },
            { kind: "bad", text: `${round.ticket.code} failed. ${round.infects.toUpperCase()} is INFECTED.` },
          ];
  rows.push(queueLine(moreQueued));
  return rows;
}

export function seatsListing(seats: AitmSeat[] = AITM_SEATS): string {
  return [
    "CLASSROOM RELAY COURT",
    "ROW A  YOU                 paddle + folded note",
    ...seats.map((seat) => `ROW B  desk ${seat.id}           ${seat.label}`),
    "ROW C  SERVER              accounts.inkqueue.io",
    "mark outlines a reach band. passkey arms a sealed note. Only a sealed return wins.",
  ].join("\n");
}

export function helpFor(round: Round | undefined): string {
  const shared = [
    "help       list commands",
    "status     lamps, hunger, queue",
    "whois      who is offering",
    "verify     callback and certificate",
    "inspect    what they want you to trust",
    "Tab        flip between console and field (the field slows while you type)",
  ];
  if (!round || round.id === "trojan") {
    return [
      ...shared,
      "netstat    where the file connects",
      "autoruns   what it plants at logon",
      "           verify / inspect / netstat / autoruns each x-ray a panel on the horse.",
      `           ${CORE_OPENS_AT} panels x-rayed opens its core to a sealing shot.`,
      "accept     invite it in. it comes faster",
      "deny       close the chat. it keeps coming",
      "defend     arm the right pane and fly",
      "vm         show the guest",
      "cpu add    give the guest another processor",
    ].join("\n");
  }
  if (round.id === "mfa") {
    return [
      ...shared,
      "accept     let the 'sync' run (the flood starts harder)",
      "deny       close the chat (a quieter first wave)",
      "phone      open her authenticator (defend works too)",
      "           ↑↓ pick a prompt · D denies · A approves",
      "call       ring desk.user on her desk phone: she reads you her number",
      "signins    where each pending prompt comes from",
      "report     report the flood: a brief quiet (once)",
    ].join("\n");
  }
  if (round.id === "infostealer") {
    return [
      ...shared,
      "accept     run the 'update' (he starts with a full-ish bag)",
      "deny       skip it (the train leaves later)",
      "patrol     walk the platform (defend works too)",
      "           arrows or a click move · creds shy away from you · Space tags",
      "ps         who's on the platform, and where each runs from",
      "handles    who has the password store open",
    ].join("\n");
  }
  if (round.id === "worm") {
    return [
      ...shared,
      "accept     let their script run (two entry points, faster)",
      "deny       refuse the script (one entry point, slower start)",
      "contain    arm the grid (defend works too)",
      "scan       show where each head is going next",
      "close smb  shut file sharing: no more hops, slower spread (once)",
      "beacons    list where infected hosts are calling",
      "sinkhole H point the command host H at nothing",
    ].join("\n");
  }
  return [
    ...shared,
    "seats      print the classroom desk labels",
    "mark ID    outline that desk's reach band (assist only; after AiTM inserts)",
    "trace      last hop path after a return",
    "ping       last return time (relayed reads ~350ms slower)",
    "passkey    seal the next note (uses a charge; P in the pane). Only a sealed return wins.",
    "seal       same as passkey",
    "block      resist the secure-portal lure (deny/reject same)",
    "accept     follow the lure into the proxy (follow same)",
    "pass       open the court — Space serves; the volley stays continuous",
  ].join("\n");
}
