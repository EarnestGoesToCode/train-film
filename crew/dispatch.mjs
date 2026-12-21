#!/usr/bin/env node
// Hands one ticket to a local Qwen worker and prints a short report.
//   node crew/dispatch.mjs qwen-1 T-014                 start a ticket
//   node crew/dispatch.mjs qwen-1 T-014 --send-back     fix it, using the notes in the ticket
// Free: OpenCode runs with its own data folder that holds no API key, and its
// config allows only the local Ollama provider.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const MODEL = 'ollama/qwen4:35b-a3b';
const MINUTES = Number(process.env.CREW_MINUTES || 90);
const die = (m) => { console.error(`dispatch: ${m}`); process.exit(2); };

const [worker, id, flag] = process.argv.slice(2);
if (!/^qwen-[12]$/.test(worker || '') || !/^T-\d{3}$/.test(id || '') || (flag && flag !== '--send-back'))
  die('usage: node crew/dispatch.mjs <qwen-1|qwen-2> <T-NNN> [--send-back]');
const sendBack = flag === '--send-back';

const tree = path.join(ROOT, '.worktrees', worker);
const git = (cwd, ...a) => {
  const r = spawnSync('git', a, { cwd, encoding: 'utf8' });
  return { ok: r.status === 0, out: (r.stdout || '').trimEnd(), err: (r.stderr || '').trim() };
};

const ticketFile = fs.readdirSync(path.join(ROOT, 'tickets')).find((f) => f.startsWith(`${id}-`));
if (!ticketFile) die(`no ticket ${id} in tickets/`);
const ticket = fs.readFileSync(path.join(ROOT, 'tickets', ticketFile), 'utf8');
const section = (ticket.split(/^## Files this ticket may touch.*$/m)[1] || '').split(/^(?:## |Read first)/m)[0];
const allowed = [...section.matchAll(/^- `?([^\s`]+)/gm)].map((m) => m[1]);
if (!allowed.length) die(`${ticketFile} lists no files under "Files this ticket may touch"`);

// OpenCode: PATH first, else the copy inside the desktop app (newest version).
function findOpencode() {
  const onPath = spawnSync('/bin/sh', ['-c', 'command -v opencode'], { encoding: 'utf8' }).stdout.trim();
  if (onPath) return onPath;
  const dir = path.join(os.homedir(), 'Library/Application Support/ai.opencode.desktop/cli');
  const found = (fs.existsSync(dir) ? fs.readdirSync(dir) : [])
    .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))
    .map((v) => path.join(dir, v, 'opencode-cli')).find((p) => fs.existsSync(p));
  return found || die('OpenCode not found: install the OpenCode app');
}
const opencode = findOpencode();
try { await fetch('http://127.0.0.1:11434/api/version'); } catch { die('Ollama is not running: brew services start ollama'); }

const state = path.join(ROOT, '.crew', worker);
fs.mkdirSync(path.join(state, 'logs'), { recursive: true });
const lock = path.join(state, 'lock');
try { fs.writeFileSync(lock, String(process.pid), { flag: 'wx' }); } catch {
  const pid = Number(fs.readFileSync(lock, 'utf8'));
  let alive = true;
  try { process.kill(pid, 0); } catch { alive = false; }
  if (alive) die(`${worker} is still working on a ticket (process ${pid}). Leave .worktrees/${worker} alone until it finishes`);
  fs.writeFileSync(lock, String(process.pid));
}
process.on('exit', () => fs.rmSync(lock, { force: true }));

if (git(tree, 'status', '--porcelain').out) die(`${worker} has uncommitted changes in .worktrees/${worker}; look at them first`);
if (!sendBack) {
  if (git(ROOT, 'log', '--oneline', `main..crew/${worker}`).out)
    die(`crew/${worker} has commits that are not in main; review and merge them first`);
  const ff = git(tree, 'merge', '--ff-only', 'main');
  if (!ff.ok) die(`cannot bring crew/${worker} up to main: ${ff.err}`);
}

// No Anthropic variable reaches the worker, and its data folder has no saved key.
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(ANTHROPIC|CLAUDE|OPENCODE)/.test(k)));
for (const d of ['data', 'state', 'cache']) env[`XDG_${d.toUpperCase()}_HOME`] = path.join(state, d);
env.XDG_CONFIG_HOME = path.join(ROOT, 'crew', 'config');

const prompt = `You are ${worker}, a coding worker. Your current folder is your own git worktree, on branch crew/${worker}.
Work only inside this folder. Change only the files the ticket lists. Do not edit tickets/, do not switch branch, merge or push.
1. Read the ticket below and the files it names.
2. ${sendBack ? 'This ticket was SENT BACK. The work so far is already committed here. Fix only what the latest "Send-back" notes ask for.' : 'Write the code and the tests the ticket asks for.'}
3. Run the ticket's test and fix what fails.
4. Commit on this branch with a message that starts with "${id}: ".
5. End with a report of at most 8 lines: what changed, choices you made, the test result. Never claim a test passes unless you saw it pass.

--- TICKET ---
${ticket}`;

const start = git(tree, 'rev-parse', 'HEAD').out;
const t0 = Date.now();
const log = path.join(state, 'logs', `${id}-${new Date(t0).toISOString().replace(/[:.]/g, '-')}.jsonl`);
const logFd = fs.openSync(log, 'w');
const child = spawn(opencode, ['run', '--standalone', '--agent', 'worker', '--model', MODEL, '--format', 'json',
  '--title', `${id} ${worker}`, prompt], { cwd: tree, env, stdio: ['ignore', logFd, logFd], detached: true });
const stop = () => { try { process.kill(-child.pid, 'SIGTERM'); } catch {} };
let timedOut = false;
const timer = setTimeout(() => { timedOut = true; stop(); }, MINUTES * 60000);
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => { stop(); process.exit(130); });
const code = await new Promise((r) => { child.on('close', r); child.on('error', () => r(127)); });
clearTimeout(timer);

// What the worker said last, and proof that only the local model was used.
let said = '', steps = 0, cost = 0;
const errors = [];
for (const line of fs.readFileSync(log, 'utf8').split('\n')) {
  let e; try { e = JSON.parse(line); } catch { continue; }
  if (e.type === 'text') said = e.part?.text || said;
  if (e.type === 'step_finish') { steps++; cost += e.part?.cost || 0; }
  if (e.type === 'error') errors.push(JSON.stringify(e.error ?? e).slice(0, 300));
}

// The script checks the work itself, so the director need not spend tokens on it.
const tests = spawnSync('./test.sh', { cwd: tree, encoding: 'utf8', env, timeout: 10 * 60000, maxBuffer: 1 << 26 });
const tout = (tests.stdout || '') + (tests.stderr || '');
const count = (k) => (tout.match(new RegExp(`^(?:ℹ|#) ${k} (\\d+)`, 'm')) || [])[1] ?? '?';
const failing = [...new Set([...tout.matchAll(/^\s*(?:✖|not ok \d+ -) (.+)$/gm)].map((m) => m[1].replace(/ \([\d.]+ms\).*/, '')))].filter((n) => n !== 'failing tests:');
const range = sendBack ? `main...HEAD` : `${start}..HEAD`;
const commits = git(tree, 'log', '--oneline', `${start}..HEAD`).out;
const changed = git(tree, 'diff', '--name-only', range).out.split('\n').filter(Boolean);
const outside = changed.filter((f) => !allowed.includes(f));
const dirty = git(tree, 'status', '--porcelain').out;
const good = code === 0 && !timedOut && tests.status === 0 && commits && !outside.length && !dirty;

console.log(`${id} ${worker}: ${good ? 'READY FOR REVIEW' : 'NEEDS ATTENTION'} (${Math.round((Date.now() - t0) / 60000)} min, ${steps} steps, ${MODEL}, API cost $${cost})`);
if (timedOut) console.log(`Stopped after ${MINUTES} minutes.`);
else if (code !== 0) console.log(`Worker exited with code ${code}.`);
if (errors.length) console.log(`Error: ${errors.at(-1)}`);
console.log(`Tests, run by this script: ${tests.status === 0 ? 'pass' : 'FAIL'} (${count('pass')} pass, ${count('fail')} fail)`);
for (const n of failing.slice(0, 6)) console.log(`  failing: ${n}`);
console.log(`Commits: ${commits ? commits.split('\n').slice(0, 4).join('; ') : 'NONE'}`);
console.log(`Diff: ${git(tree, 'diff', '--shortstat', range).out.trim() || 'empty'}`);
if (outside.length) console.log(`FILES OUTSIDE THE TICKET: ${outside.join(', ')}`);
if (dirty) console.log(`UNCOMMITTED:\n${dirty.split('\n').slice(0, 8).join('\n')}`);
console.log(`Worker says: ${said.trim().slice(0, 900) || '(nothing)'}`);
console.log(`Full log, only if needed: ${path.relative(ROOT, log)}`);
process.exit(good ? 0 : 1);
