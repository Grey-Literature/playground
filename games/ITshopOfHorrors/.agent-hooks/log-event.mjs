#!/usr/bin/env node
// =============================================================================
// log-event.mjs: one shared logger for the jam's AI-LOG.md
// -----------------------------------------------------------------------------
// WHAT: Every agent hook and the git post-commit hook call this same script.
//       The first argument says who is calling:
//         node .agent-hooks/log-event.mjs claude   (Claude Code hooks, JSON on stdin)
//         node .agent-hooks/log-event.mjs grok     (Grok hooks, JSON on stdin)
//         node .agent-hooks/log-event.mjs git      (git post-commit hook, no stdin)
//         node .agent-hooks/log-event.mjs report   (prints a logbook helper for you)
//         node .agent-hooks/log-event.mjs decision "text"   (adds your own line)
//         node .agent-hooks/log-event.mjs wrong "text"
//         node .agent-hooks/log-event.mjs note "text"
//       Any other agent name (gemini, codex...) is captured raw only, so
//       you can see its payloads before writing an adapter for it.
// WHY:  "Sync the script, not the hook configs" (the Nov 27 plan). Each agent
//       keeps a thin config that points here, and the format lives in one file.
//       Node instead of sh because the repo already needs Node (Vite), it reads
//       JSON without jq, and the same command runs on ChromeOS Linux, macOS and
//       Windows.
// RULES THIS SCRIPT KEEPS:
//   - It never prints to stdout during a hook. Claude Code adds a
//     UserPromptSubmit hook's stdout to Claude's context, and we don't want
//     the logger talking to Claude.
//   - It always exits 0, even on errors, so a logging bug can never block a
//     prompt, a tool call or a commit. Errors go to <tmp>/ai-log/errors.log.
//   - It keeps prompts short and scrubs things that look like secrets before
//     anything reaches the log.
// =============================================================================

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// -----------------------------------------------------------------------------
// 1. Settings (all optional, set as environment variables)
// WHY: so you can change behaviour without editing the script.
// -----------------------------------------------------------------------------
const PROMPTS = (process.env.AI_LOG_PROMPTS || 'gist').toLowerCase(); // off | gist | full
const CAPTURE = process.env.AI_LOG_CAPTURE === '1';  // also dump raw hook payloads to <tmp>/ai-log/
const TZ = process.env.AI_LOG_TZ || undefined;       // e.g. America/Chicago (ChromeOS Linux often runs on UTC)
const GIST_LEN = 140;   // max characters of a prompt in "Asked:"
const SAID_LEN = 160;   // max characters of Claude's reply in "said:"
const CMD_LEN = 120;    // max characters per logged command
const MAX_CMDS = 6;     // commands logged per turn before "+N more"

// -----------------------------------------------------------------------------
// 2. Where things live
// WHY: the log sits beside the .agent-hooks folder, so whichever folder you
//      put .agent-hooks in (repo root or games/ITshopOfHorrors) is the folder
//      that gets an AI-LOG.md. Per-session scratch state goes in the OS temp
//      folder, never in the repo.
// -----------------------------------------------------------------------------
const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(SCRIPT_DIR);                    // folder that holds .agent-hooks/
const LOG = process.env.AI_LOG || path.join(ROOT, 'AI-LOG.md');
const STATE_DIR = path.join(os.tmpdir(), 'ai-log');
const REPO_ROOT = findUp(ROOT, '.git') || ROOT;           // paths in the log are shown repo-relative

const LOG_HEADER = `# AI log

Written by .agent-hooks/log-event.mjs: one entry per agent turn and one per git commit.
Your own lines: start a line with "decision:", "wrong:" or "note:" in a prompt or a commit message,
or run \`node .agent-hooks/log-event.mjs decision "..."\`, and it lands here too.
Read this before you push: it becomes public with the repo.

`;

// -----------------------------------------------------------------------------
// 3. Entry point and safety net
// WHY: whatever goes wrong, exit 0 and say nothing on stdout.
// -----------------------------------------------------------------------------
// (The call that starts everything is at the very bottom of the file, so
//  every helper below is defined before it runs.)
const ADAPTERS = {
  claude: (ev) => turnAdapter(ev, 'Claude'),
  grok: (ev) => turnAdapter(normalizeGrok(ev), 'Grok'),
};

async function main(who, args) {
  if (who === 'report') return report();
  if (['decision', 'wrong', 'note'].includes(who)) return addOwnLine(who, args.join(' '));
  if (who === 'git') return gitAdapter();

  const raw = await readStdin();
  if (CAPTURE || !ADAPTERS[who]) capture(who || 'unknown', raw);  // unknown agents: capture only
  if (!ADAPTERS[who] || !raw.trim()) return;
  ADAPTERS[who](JSON.parse(raw));
}

// =============================================================================
// 4. Turn adapter (Claude Code and Grok)
// -----------------------------------------------------------------------------
// WHAT: turns hook events into ONE log entry per turn:
//         ## 2026-12-05 14:05 | Grok | turn 3 · session a1b2c3d4
//         Asked: <first line of your prompt>
//
//         - decision: <your "decision:" line, word for word>
//         - wrong: <your "wrong:" line, word for word>
//         - M src/rounds/trojan.ts
//         - A src/ui/StatusBoard.tsx
//         - ran: `npm run check`
//         - said: <first sentence of the reply>
// HOW:  UserPromptSubmit opens the turn, PostToolUse adds files and commands,
//       Stop writes the entry. Events are kept in a small temp file per
//       session until Stop, so a turn lands as one block, not scattered lines.
// WHY ONE ENTRY PER TURN: a line per tool call would bury the log; a turn is
//       "what was asked and what changed", which is what the logbook needs.
// Grok sends camelCase keys plus Claude's snake_case aliases, and its Cursor
// preset names tools Write / StrReplace / Shell with the path on `path`.
// A Stop at session teardown carries a reason other than end_turn; ignore it.
// =============================================================================
const GROK_EVENTS = {
  session_start: 'SessionStart',
  session_end: 'SessionEnd',
  user_prompt_submit: 'UserPromptSubmit',
  pre_tool_use: 'PreToolUse',
  post_tool_use: 'PostToolUse',
  post_tool_use_failure: 'PostToolUseFailure',
  stop: 'Stop',
  stop_cancelled: 'StopCancelled',
  stop_failure: 'StopFailure',
};

const FILE_TOOLS = new Set(['Write', 'write', 'Edit', 'StrReplace', 'MultiEdit', 'NotebookEdit', 'EditNotebook', 'search_replace', 'hashline_edit']);
const CMD_TOOLS = new Set(['Bash', 'PowerShell', 'Shell', 'run_terminal_command']);

function normalizeGrok(ev) {
  const snake = String(ev.hookEventName || '');
  const input = ev.tool_input || ev.toolInput || {};
  return {
    ...ev,
    hook_event_name: ev.hook_event_name || GROK_EVENTS[snake] || snake,
    session_id: ev.session_id || ev.sessionId || 'unknown',
    prompt: ev.prompt || ev.user_prompt || ev.userPrompt || ev.message || '',
    tool_name: ev.tool_name || ev.toolName,
    tool_input: input,
    tool_response: ev.tool_response || ev.toolResult || ev.tool_result,
    last_assistant_message: ev.last_assistant_message || ev.lastAssistantMessage || '',
    source: ev.source || ev.startSource,
  };
}

function turnAdapter(ev, agent) {
  const id = ev.session_id || 'unknown';
  const meta = readMeta(id);
  meta.agent = agent || meta.agent || 'Claude';
  if (ev.model) meta.model = ev.model;
  writeMeta(id, meta);

  switch (ev.hook_event_name) {
    // --- Session boundaries --------------------------------------------------
    // WHY: shows where one sitting ends and the next begins. The "started"
    //      line is written only when the first turn lands, so sessions where
    //      nothing happened leave no trace.
    case 'SessionStart': {
      const kinds = {
        startup: 'started', resume: 'resumed', clear: 'started (after /clear)', fork: 'forked',
        new: 'started', load: 'resumed',
      };
      if (kinds[ev.source]) { meta.header = kinds[ev.source]; meta.headerDone = false; }
      // "compact" keeps going in the same session, so it gets no new header.
      writeMeta(id, meta);
      return;
    }

    // --- You sent a prompt ---------------------------------------------------
    // WHY: "what was asked". Only a short gist by default (first line, pasted
    //      blocks dropped, secrets scrubbed). Your decision:/wrong:/note: lines
    //      are kept word for word because they are the honest part of the log.
    case 'UserPromptSubmit': {
      if (readTurn(id).length) flushTurn(id, meta, { interrupted: true }); // last turn never reached Stop
      const prompt = redact(stripPasted(String(ev.prompt || '')));  // scrub before clipping, so no half-key survives
      const marks = [];
      const others = [];
      for (const line of prompt.split(/\r?\n/)) {
        const m = line.match(/^\s*(decision|wrong|note)\s*:\s*(.+)$/i);
        if (m) marks.push({ kind: m[1].toLowerCase(), text: m[2].trim() });
        else others.push(line);
      }
      const rest = others.join('\n').trim();
      let gist;
      if (PROMPTS === 'off') gist = '(prompt not logged)';
      else gist = rest ? clip(firstLine(rest), GIST_LEN) : '(only notes)';
      appendTurn(id, { k: 'prompt', t: Date.now(), gist, full: PROMPTS === 'full' ? rest : '', marks });
      return;
    }

    // --- The agent changed a file or ran a command ----------------------------
    // WHY: "what the AI changed". A = created, M = modified, same letters as
    //      git. Read-only commands (ls, cat, grep, git status...) are skipped
    //      because they change nothing. Note: PostToolUse only fires when the
    //      tool succeeded, and a file rewritten by a shell command shows up
    //      under "ran", not as A/M.
    case 'PostToolUse': {
      const tool = ev.tool_name;
      const input = ev.tool_input || {};
      if (FILE_TOOLS.has(tool)) {
        const file = input.file_path || input.path || input.notebook_path || input.target_notebook;
        if (!file || samePath(file, LOG)) return;   // don't log edits to the log itself
        const created = (tool === 'Write' || tool === 'write') && ev.tool_response && ev.tool_response.type === 'create';
        appendTurn(id, { k: 'file', op: created ? 'A' : 'M', path: showPath(file) });
      } else if (CMD_TOOLS.has(tool)) {
        const command = redact(String(input.command || '').trim());
        if (command && !isReadOnly(command)) appendTurn(id, { k: 'cmd', cmd: clip(firstLine(command), CMD_LEN) });
      }
      return;
    }

    // --- The agent finished answering ----------------------------------------
    // WHY: closes the turn and writes its entry, with the first sentence of
    //      the reply so you can see what it thought it did. Grok also fires
    //      Stop when the session closes; that one is not a turn.
    case 'Stop': {
      if (ev.reason && ev.reason !== 'end_turn') return;
      flushTurn(id, meta, { said: firstSentence(redact(ev.last_assistant_message || '')) });
      return;
    }

    case 'StopCancelled': {
      flushTurn(id, meta, { interrupted: true });
      return;
    }

    // --- Session closed -------------------------------------------------------
    // WHY: marks the end of a sitting with its turn count, then cleans up the
    //      temp files. Sessions with no turns write nothing.
    case 'SessionEnd': {
      if (readTurn(id).length) flushTurn(id, meta, { interrupted: true });
      if (meta.turns > 0) {
        const who = meta.agent || 'Claude';
        appendLog(`## ${stamp()} | ${who} | session ${shortId(id)} ended (${ev.reason || 'other'}) · ${meta.turns} turn${meta.turns === 1 ? '' : 's'}\n\n`);
      }
      removeState(id);
      return;
    }
  }
}

// Writes one turn's entry to the log (and the session header first, if due).
function flushTurn(id, meta, { said = '', interrupted = false } = {}) {
  const events = readTurn(id);
  clearTurn(id);
  if (!events.length) return;

  const who = meta.agent || 'Claude';
  if (!meta.headerDone) {
    const model = meta.model ? ` (${meta.model})` : '';
    appendLog(`## ${stamp()} | ${who}${model} | session ${shortId(id)} ${meta.header || 'logging started'}\n\n`);
    meta.headerDone = true;
  }
  meta.turns = (meta.turns || 0) + 1;
  writeMeta(id, meta);

  const prompt = events.find((e) => e.k === 'prompt');
  const files = new Map();   // path -> A/M; A wins if a new file was also edited
  const cmds = [];
  for (const e of events) {
    if (e.k === 'file') files.set(e.path, files.get(e.path) === 'A' ? 'A' : e.op);
    if (e.k === 'cmd') cmds.push(e.cmd);
  }

  const when = stamp(new Date(prompt ? prompt.t : Date.now()));
  const out = [`## ${when} | ${who} | turn ${meta.turns} · session ${shortId(id)}${interrupted ? ' · interrupted' : ''}`];
  out.push(`Asked: ${prompt ? prompt.gist : '(not captured)'}`);
  if (prompt && prompt.full) out.push('', ...prompt.full.split(/\r?\n/).map((l) => `> ${l}`));

  const list = [];
  for (const m of (prompt ? prompt.marks : [])) list.push(`- ${m.kind}: ${m.text}`);
  for (const [p, op] of files) list.push(`- ${op} ${p}`);
  for (const c of cmds.slice(0, MAX_CMDS)) list.push(`- ran: \`${c.replace(/`/g, "'")}\``);
  if (cmds.length > MAX_CMDS) list.push(`- ran: +${cmds.length - MAX_CMDS} more`);
  if (said) list.push(`- said: ${said}`);
  if (list.length) out.push('', ...list);
  out.push('', '');
  appendLog(out.join('\n'));
}

// =============================================================================
// 5. Git adapter (called by .githooks/post-commit)
// -----------------------------------------------------------------------------
// WHAT: the Nov 27 commit hook, same format:
//         ## 2026-12-05 15:10 | Tasha with Claude | 1a2b3c4
//         Add the Trojan round
//
//         - A src/rounds/trojan.ts
//         - M src/App.tsx
//       plus any "decision:", "wrong:" or "note:" lines from the commit body.
// WHY:  the safety net. It catches work from agents that have no hooks yet,
//       and your own commits. Emails are dropped so they don't go public.
//       If .agent-hooks isn't at the repo root, only commits that touch files
//       under its folder are logged, so other games' commits stay out.
// =============================================================================
function gitAdapter() {
  // A rebase replays old commits; logging them again would duplicate entries.
  if ((process.env.GIT_REFLOG_ACTION || '').startsWith('rebase')) return;

  const git = (...a) => execFileSync('git', a, { cwd: REPO_ROOT, encoding: 'utf8' }).trim();
  const noEmail = (s) => s.replace(/\s*<[^>]*>/g, '').trim();

  const author = noEmail(git('log', '-1', '--format=%an'));
  const coauthors = noEmail(git('log', '-1', '--format=%(trailers:key=Co-Authored-By,valueonly,separator=%x2C )'));
  const when = stamp(new Date(git('log', '-1', '--format=%aI')));
  const hash = git('log', '-1', '--format=%h');
  const subject = git('log', '-1', '--format=%s');
  const body = git('log', '-1', '--format=%b');

  const scope = toPosix(path.relative(REPO_ROOT, ROOT));          // '' when at repo root
  const logRel = toPosix(path.relative(REPO_ROOT, LOG));
  const inScope = (p) => !scope || p === scope || p.startsWith(scope + '/');

  const files = [];
  let touched = false;
  for (const line of git('diff-tree', '--root', '--no-commit-id', '--name-status', '-r', '-M', 'HEAD').split('\n')) {
    if (!line) continue;
    const [status, a, b] = line.split('\t');
    const p = b || a;
    if (p === logRel || !inScope(p) && !inScope(a)) continue;
    touched = true;
    files.push(b ? `- ${status[0]} ${a} → ${b}` : `- ${status[0]} ${a}`);
  }
  if (scope && !touched) return;   // commit was about something else in the repo

  const marks = [];
  for (const line of body.split('\n')) {
    const m = line.match(/^\s*(decision|wrong|note)\s*:\s*(.+)$/i);
    if (m) marks.push(`- ${m[1].toLowerCase()}: ${m[2].trim()}`);
  }

  const out = [`## ${when} | ${author}${coauthors ? ` with ${coauthors}` : ''} | ${hash}`, subject];
  if (marks.length || files.length) out.push('', ...marks, ...files);
  out.push('', '');
  appendLog(out.join('\n'));
  // No commit from in here: that would fire this hook again in a loop.
}

// =============================================================================
// 6. Your own lines, without asking Claude
// -----------------------------------------------------------------------------
// WHAT: node .agent-hooks/log-event.mjs decision "kept the timer frozen, not hidden"
//       In Claude Code you can type it after "!" so it runs in your shell and
//       never goes to the model.
// WHY:  the logbook asks for YOUR decisions and what the AI got wrong. This is
//       the quickest way to write one down the moment it happens.
// =============================================================================
function addOwnLine(kind, text) {
  text = text.trim();
  if (!text) { console.error(`usage: node log-event.mjs ${kind} "what happened"`); return; }
  let me = process.env.AI_LOG_ME || '';
  if (!me) { try { me = execFileSync('git', ['config', 'user.name'], { cwd: ROOT, encoding: 'utf8' }).trim(); } catch {} }
  appendLog(`## ${stamp()} | ${me || 'me'} | ${kind}\n\n- ${kind}: ${text}\n\n`);
  console.log(`Added to ${path.basename(LOG)}: ${kind}: ${text}`);
}

// =============================================================================
// 7. Report: a head start on the five logbook questions
// -----------------------------------------------------------------------------
// WHAT: node .agent-hooks/log-event.mjs report
//       Reads AI-LOG.md and prints tools and models seen, turns and commits by
//       who, files touched, and every decision/wrong line, grouped under the
//       five questions. It only reads; you still write the answers.
// =============================================================================
function report() {
  let text = '';
  try { text = fs.readFileSync(LOG, 'utf8'); } catch { console.log(`No log yet at ${LOG}`); return; }

  const heads = [...text.matchAll(/^## (\d{4}-\d\d-\d\d \d\d:\d\d) \| (.+?) \| (.+)$/gm)];
  const models = new Set();
  const sessions = new Set();
  const turnsBy = {};
  const commitsBy = {};
  const coauthors = {};
  for (const [, , who, what] of heads) {
    const model = who.match(/\(([^)]+)\)/);
    if (model) models.add(model[1]);
    const name = who.replace(/\s*\([^)]*\)/, '').split(' with ')[0].trim();
    if (/^turn \d+/.test(what)) turnsBy[name] = (turnsBy[name] || 0) + 1;
    const s = what.match(/session (\w+)/);
    if (s) sessions.add(s[1]);
    if (/^[0-9a-f]{7,}$/.test(what.trim())) {
      commitsBy[name] = (commitsBy[name] || 0) + 1;
      for (const c of (who.split(' with ')[1] || '').split(',').map((x) => x.trim()).filter(Boolean)) {
        coauthors[c] = (coauthors[c] || 0) + 1;
      }
    }
  }
  const files = new Set([...text.matchAll(/^- [AMDRC] (.+)$/gm)].map((m) => m[1]));
  const lines = (kind) => {
    const found = [];
    let day = '';
    for (const l of text.split('\n')) {
      const h = l.match(/^## (\d{4}-\d\d-\d\d)/);
      if (h) day = h[1];
      const m = l.match(new RegExp(`^- ${kind}: (.+)$`));
      if (m) found.push(`- ${day}: ${m[1]}`);
    }
    return found.length ? found.join('\n') : '- (none logged yet)';
  };
  const count = (o) => Object.entries(o).map(([k, v]) => `${k} (${v})`).join(', ') || 'none';
  const span = heads.length ? `${heads[0][1]} to ${heads[heads.length - 1][1]}` : 'empty';

  console.log(`# Logbook helper from ${path.basename(LOG)} (${heads.length} entries, ${span})

## 1. Tools
- Agent turns logged: ${count(turnsBy)} across ${sessions.size} session(s)
- Models seen: ${[...models].join(', ') || 'none recorded'}
- Co-authors on commits: ${count(coauthors)}
- Add anything the hooks can't see (image tools, sound tools, other chats).

## 2. Who made the code
- Commits by author: ${count(commitsBy)}
- Files touched (turns and commits): ${files.size}
- Old Episode 1 code you reused: list it here yourself.

## 3. Who made the art and sound
- Not tracked by the hooks. Fill in.

## 4. Three decisions you made
${lines('decision')}

## 5. One thing AI got wrong
${lines('wrong')}

## Notes
${lines('note')}`);
}

// =============================================================================
// 8. Helpers
// =============================================================================

// --- Log file: create with a header on first write, then append ------------
function appendLog(s) {
  if (!fs.existsSync(LOG)) fs.writeFileSync(LOG, LOG_HEADER);
  fs.appendFileSync(LOG, redact(s));
}

// --- Per-session state in the temp folder ------------------------------------
// WHY: hooks run as separate processes, so the turn has to be remembered
//      somewhere between UserPromptSubmit and Stop. Appending one JSON line
//      per event is safe even when Claude runs tools in parallel.
const safeId = (id) => String(id).replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 80);
const shortId = (id) => String(id).slice(0, 8);
const metaFile = (id) => path.join(STATE_DIR, `${safeId(id)}.json`);
const turnFile = (id) => path.join(STATE_DIR, `${safeId(id)}.turn.jsonl`);
function readMeta(id) { try { return JSON.parse(fs.readFileSync(metaFile(id), 'utf8')); } catch { return { turns: 0 }; } }
function writeMeta(id, meta) { fs.mkdirSync(STATE_DIR, { recursive: true }); fs.writeFileSync(metaFile(id), JSON.stringify(meta)); }
function appendTurn(id, e) { fs.mkdirSync(STATE_DIR, { recursive: true }); fs.appendFileSync(turnFile(id), JSON.stringify(e) + '\n'); }
function readTurn(id) {
  try {
    return fs.readFileSync(turnFile(id), 'utf8').split('\n').filter(Boolean).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });
  } catch { return []; }
}
function clearTurn(id) { try { fs.unlinkSync(turnFile(id)); } catch {} }
function removeState(id) { clearTurn(id); try { fs.unlinkSync(metaFile(id)); } catch {} }

// --- Capture mode: raw payloads, for writing new adapters ---------------------
// WHY: before adding Gemini, Codex or Grok, run their hooks with
//      AI_LOG_CAPTURE=1 (or an agent name this script doesn't know) and read
//      <tmp>/ai-log/capture-<agent>.jsonl to see exactly what they send.
//      It stays in the temp folder because raw payloads hold full prompts.
function capture(who, raw) {
  fs.mkdirSync(STATE_DIR, { recursive: true });
  fs.appendFileSync(path.join(STATE_DIR, `capture-${safeId(who)}.jsonl`), raw.trim().replace(/\r?\n/g, ' ') + '\n');
}

// --- Secret scrubbing -----------------------------------------------------------
// WHY: the log is committed and public. These patterns catch the common key
//      formats and "password=..." style values. It's a net, not a guarantee,
//      so still skim the log before you push.
function redact(s) {
  return s
    .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, '[redacted key]')
    .replace(/\b(?:sk|pk|rk)-[A-Za-z0-9_-]{16,}/g, '[redacted]')
    .replace(/\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}/g, '[redacted]')
    .replace(/\bgithub_pat_[A-Za-z0-9_]{20,}/g, '[redacted]')
    .replace(/\bxox[abpr]-[A-Za-z0-9-]{10,}/g, '[redacted]')
    .replace(/\bAKIA[0-9A-Z]{16}\b/g, '[redacted]')
    .replace(/\bAIza[0-9A-Za-z_-]{30,}/g, '[redacted]')
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, '[redacted]')
    .replace(/(Bearer\s+)[A-Za-z0-9._~+/=-]{12,}/gi, '$1[redacted]')
    .replace(/(\w*(?:password|passwd|pwd|secret|token|api[_-]?key|apikey)\w*\s*[=:]\s*)("[^"]*"|'[^']*'|[^\s`'"]+)/gi, '$1[redacted]')
    .replace(/\b[A-Za-z0-9_+-]{32,}\b/g, (m) => (/\d.*\d/.test(m) && /[A-Za-z]/.test(m) ? '[redacted]' : m));
}

// --- Text shaping ------------------------------------------------------------------
function stripPasted(s) {
  return s.replace(/<pasted_content\b[^>]*>[\s\S]*?<\/pasted_content>/g, '[pasted text]');
}
function firstLine(s) { return (s.split(/\r?\n/).find((l) => l.trim()) || '').trim().replace(/\s+/g, ' '); }
function clip(s, n) { return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s; }
function firstSentence(s) {
  const text = s.replace(/```[\s\S]*?```/g, ' ').split(/\r?\n/).map((l) => l.replace(/^[#>*\s-]+/, '').trim()).find(Boolean) || '';
  const m = text.match(/^.*?[.!?](?=\s|$)/);
  return clip((m ? m[0] : text).replace(/\*\*/g, ''), SAID_LEN);
}

// --- Commands that only look, never change ---------------------------------------
// WHY: "what the AI changed" stays readable if looking around isn't logged.
const READ_ONLY = new Set(['ls', 'cat', 'head', 'tail', 'grep', 'rg', 'find', 'pwd', 'echo', 'wc', 'which', 'type', 'file',
  'stat', 'tree', 'less', 'more', 'diff', 'du', 'df', 'env', 'printenv', 'date', 'whoami', 'cd', 'sort', 'uniq', 'jq', 'true',
  'get-childitem', 'get-content', 'get-item', 'get-location', 'select-string', 'test-path', 'write-output', 'write-host',
  'dir', 'gci', 'gc', 'sls', 'resolve-path', 'measure-object']);
const GIT_READ_ONLY = new Set(['status', 'diff', 'log', 'show', 'branch', 'remote', 'rev-parse', 'ls-files', 'blame', 'grep', 'describe']);
function isReadOnly(command) {
  return command.split(/&&|\|\||;|\|/).every((seg) => {
    const words = seg.trim().replace(/^(\w+=\S*\s+)+/, '').split(/\s+/);
    const [w0 = '', w1 = ''] = words.map((w) => w.toLowerCase());
    if (!w0) return true;
    if (w0 === 'git') return GIT_READ_ONLY.has(w1);
    if (w0 === 'sed') return w1 === '-n';
    return READ_ONLY.has(w0);
  });
}

// --- Paths -------------------------------------------------------------------------
// WHY: repo-relative paths read better and don't leak your user name;
//      anything outside the repo shows with ~ for your home folder.
function toPosix(p) { return p.split(path.sep).join('/'); }
function samePath(a, b) { return path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase(); }
function showPath(p) {
  const abs = path.resolve(p);
  const rel = path.relative(REPO_ROOT, abs);
  if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) return toPosix(rel);
  const home = os.homedir();
  if (abs.toLowerCase().startsWith(home.toLowerCase())) return '~/' + toPosix(path.relative(home, abs));
  return toPosix(abs);
}
function findUp(dir, name) {
  for (let d = dir; ; d = path.dirname(d)) {
    if (fs.existsSync(path.join(d, name))) return d;
    if (path.dirname(d) === d) return null;
  }
}

// --- Time ---------------------------------------------------------------------------
// WHY: one clock for every entry. Set AI_LOG_TZ if a machine runs on UTC.
function stamp(date = new Date()) {
  const opts = { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' };
  let parts;
  try { parts = new Intl.DateTimeFormat('en-US', { ...opts, timeZone: TZ }).formatToParts(date); }
  catch { parts = new Intl.DateTimeFormat('en-US', opts).formatToParts(date); }
  const p = Object.fromEntries(parts.map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
}

// --- stdin and errors -----------------------------------------------------------------
async function readStdin() {
  if (process.stdin.isTTY) return '';
  const chunks = [];
  for await (const c of process.stdin) chunks.push(c);
  return Buffer.concat(chunks).toString('utf8');
}
function logError(err) {
  try {
    fs.mkdirSync(STATE_DIR, { recursive: true });
    fs.appendFileSync(path.join(STATE_DIR, 'errors.log'), `${new Date().toISOString()} ${process.argv.slice(2).join(' ')}: ${err && err.stack || err}\n`);
  } catch {}
}

// =============================================================================
// Start (last line on purpose: see section 3)
// =============================================================================
process.on('uncaughtException', (err) => { logError(err); process.exit(0); });
const [cmd = '', ...rest] = process.argv.slice(2);
main(cmd.toLowerCase(), rest)
  .catch(logError)
  .finally(() => { process.exitCode = 0; });
