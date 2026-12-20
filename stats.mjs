#!/usr/bin/env node
// Crew statistics: reads the dispatch logs in .crew/<worker>/logs/ into one
// out/stats.json, so the human can see what the local workers actually did —
// runs, steps, tokens, hours, tickets — without asking anyone.
//   node crew/stats.mjs [--out PATH] [--with-tests]
// Node only; this file touches no src/ file. Importing it renders and writes
// nothing: the CLI below runs only when this file is the entry point.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { FRAMES } from '../src/scene.js';

const ROOT = path.resolve(import.meta.dirname, '..');

// --- Pure helpers -----------------------------------------------------------

// Reads the contents of one JSONL dispatch log. A line that does not parse as
// JSON is skipped silently (logs can be cut off mid-write). Every event with
// a numeric timestamp updates firstTs (the smallest) and lastTs (the
// largest). Every event whose type is "step_finish" adds 1 to steps and
// part.tokens.input, part.tokens.output and part.cost to tokensIn, tokensOut
// and costUsd, each treated as 0 when missing. With no usable line at all,
// firstTs and lastTs are both 0.
export function readLog(text) {
  const stats = { steps: 0, tokensIn: 0, tokensOut: 0, costUsd: 0, firstTs: 0, lastTs: 0 };
  let first = null, last = null;
  for (const line of text.split('\n')) {
    let event;
    try { event = JSON.parse(line); } catch { continue; }
    if (!event || typeof event !== 'object') continue;
    if (Number.isFinite(event.timestamp)) {
      if (first === null || event.timestamp < first) first = event.timestamp;
      if (last === null || event.timestamp > last) last = event.timestamp;
    }
    if (event.type !== 'step_finish') continue;
    const part = event.part || {};
    const tokens = part.tokens || {};
    stats.steps += 1;
    stats.tokensIn += Number.isFinite(tokens.input) ? tokens.input : 0;
    stats.tokensOut += Number.isFinite(tokens.output) ? tokens.output : 0;
    stats.costUsd += Number.isFinite(part.cost) ? part.cost : 0;
  }
  stats.firstTs = first ?? 0;
  stats.lastTs = last ?? 0;
  return stats;
}

// Counts ticket statuses from an array of the first lines of ticket files.
// A line is counted by what follows "Status:" once trimmed: exactly "done",
// a string starting "in progress", or anything else as open. total is the
// array's length.
export function countStatuses(firstLines) {
  const counts = { total: firstLines.length, done: 0, inProgress: 0, open: 0 };
  for (const line of firstLines) {
    const at = line.indexOf('Status:');
    const value = at === -1 ? '' : line.slice(at + 'Status:'.length).trim();
    if (value === 'done') counts.done += 1;
    else if (value.startsWith('in progress')) counts.inProgress += 1;
    else counts.open += 1;
  }
  return counts;
}

// --- CLI --------------------------------------------------------------------

const readText = (file) => {
  try { return fs.readFileSync(file, 'utf8'); } catch { return ''; }
};

// One entry per directory under .crew/ that has a logs/ folder, sorted by
// name. Missing .crew/ gives an empty array.
function collectWorkers() {
  const workers = [];
  let names;
  try { names = fs.readdirSync(path.join(ROOT, '.crew')); } catch { return workers; }
  for (const name of names.sort()) {
    const logsDir = path.join(ROOT, '.crew', name, 'logs');
    let logs;
    try { logs = fs.readdirSync(logsDir).filter((f) => f.endsWith('.jsonl')); } catch { continue; }
    const worker = { name, runs: logs.length, steps: 0, tokensIn: 0, tokensOut: 0, costUsd: 0, modelSeconds: 0, tickets: [] };
    const seen = new Set();
    let seconds = 0;
    for (const log of logs.sort()) {
      let text;
      try { text = fs.readFileSync(path.join(logsDir, log), 'utf8'); } catch { continue; }
      const s = readLog(text);
      worker.steps += s.steps;
      worker.tokensIn += s.tokensIn;
      worker.tokensOut += s.tokensOut;
      worker.costUsd += s.costUsd;
      seconds += (s.lastTs - s.firstTs) / 1000;
      const ticket = /^(T-\d{3})\b/.exec(log);
      if (ticket) seen.add(ticket[1]);
    }
    worker.modelSeconds = Math.round(seconds);
    worker.tickets = [...seen].sort();
    workers.push(worker);
  }
  return workers;
}

// countStatuses over the first line of each tickets/T-*.md.
function collectTickets() {
  let names;
  try { names = fs.readdirSync(path.join(ROOT, 'tickets')); } catch { return countStatuses([]); }
  const firstLines = names
    .filter((f) => f.startsWith('T-') && f.endsWith('.md'))
    .sort()
    .map((f) => readText(path.join(ROOT, 'tickets', f)).split('\n', 1)[0]);
  return countStatuses(firstLines);
}

function collectFrames() {
  const outDir = path.join(ROOT, 'out');
  let written = 0;
  try { written = fs.readdirSync(outDir).filter((f) => /^frame-.+\.png$/.test(f)).length; } catch {}
  return { written, total: FRAMES, film: fs.existsSync(path.join(outDir, 'film.mp4')) };
}

// Runs ./test.sh and reads its "# pass N" / "# fail N" summary lines; null
// when they cannot be read.
function runTests() {
  const r = spawnSync('./test.sh', { cwd: ROOT, encoding: 'utf8', timeout: 10 * 60000, maxBuffer: 1 << 26 });
  const out = (r.stdout || '') + (r.stderr || '');
  const pass = /^# pass (\d+)/m.exec(out);
  const fail = /^# fail (\d+)/m.exec(out);
  if (!pass || !fail) return null;
  return { pass: Number(pass[1]), fail: Number(fail[1]) };
}

// The parsed .crew/director.json when it exists and parses, else null. Nothing
// here writes it: it is where a director of any make records its own cost.
function collectDirector() {
  try { return JSON.parse(fs.readFileSync(path.join(ROOT, '.crew', 'director.json'), 'utf8')); } catch { return null; }
}

function printTable(workers, totals) {
  const head = ['worker', 'runs', 'steps', 'tokensIn', 'tokensOut', 'costUsd', 'modelSeconds', 'tickets'];
  const rows = [
    ...workers.map((w) => [w.name, w.runs, w.steps, w.tokensIn, w.tokensOut, w.costUsd, w.modelSeconds, w.tickets.join(', ')]),
    ['total', totals.runs, totals.steps, totals.tokensIn, totals.tokensOut, totals.costUsd, totals.modelSeconds, ''],
  ];
  const all = [head, ...rows];
  const widths = head.map((_, i) => Math.max(...all.map((r) => String(r[i]).length)));
  for (const r of all) {
    console.log(r.map((c, i) => (i === 0 || i === head.length - 1 ? String(c).padEnd(widths[i]) : String(c).padStart(widths[i]))).join('  '));
  }
}

function main(argv) {
  let outPath = path.join(ROOT, 'out', 'stats.json');
  let withTests = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--out' && argv[i + 1]) outPath = path.resolve(ROOT, argv[++i]);
    else if (argv[i] === '--with-tests') withTests = true;
  }

  const workers = collectWorkers();
  const totals = { runs: 0, steps: 0, tokensIn: 0, tokensOut: 0, costUsd: 0, modelSeconds: 0 };
  for (const w of workers) {
    totals.runs += w.runs;
    totals.steps += w.steps;
    totals.tokensIn += w.tokensIn;
    totals.tokensOut += w.tokensOut;
    totals.costUsd += w.costUsd;
    totals.modelSeconds += w.modelSeconds;
  }

  const stats = {
    generatedAt: new Date().toISOString(),
    workers,
    totals,
    tickets: collectTickets(),
    frames: collectFrames(),
    tests: withTests ? runTests() : null,
    director: collectDirector(),
  };

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(stats, null, 2) + '\n');
  printTable(workers, totals);
  console.log(`Wrote ${path.relative(ROOT, outPath) || outPath}`);
}

// The CLI only runs when this file is the entry point, never when imported.
if (process.argv[1] && process.argv[1].endsWith('stats.mjs')) main(process.argv.slice(2));
