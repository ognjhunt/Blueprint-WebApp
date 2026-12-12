/**
 * Read a server trace (scripts/perf/server-trace.mjs, written by `run-core-flow.mjs --server-trace`) and print, for each
 * slow HTTP request, the timeline of its transactions: every attempt, and for each failed or slow attempt the other
 * transactions and writes that overlapped it in time and touched the same documents, with their call sites.
 *
 *   node scripts/perf/server-trace-report.mjs <iter-N.server-trace.jsonl> [--min-ms 1000] [--path <substring>] [--slow-attempt-ms 500]
 *   node scripts/perf/server-trace-report.mjs <file> --aborts      (every aborted attempt, whatever request it belongs to)
 */
import fs from 'node:fs';

const argv = process.argv.slice(2);
const file = argv.find(a => !a.startsWith('--') && !/^\d+$/.test(a));
const opt = (name, fallback) => { const at = argv.indexOf(`--${name}`); return at >= 0 ? argv[at + 1] : fallback; };
if (!file) { console.error('usage: server-trace-report.mjs <file.server-trace.jsonl> [--min-ms N] [--path substr] [--aborts]'); process.exit(2); }
const minMs = Number(opt('min-ms', '1000'));
const slowAttemptMs = Number(opt('slow-attempt-ms', '500'));
const pathFilter = opt('path', '');

const events = fs.readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
const http = new Map(events.filter(e => e.t === 'http').map(e => [e.id, e]));
const txs = new Map(events.filter(e => e.t === 'tx').map(e => [e.id, e]));
const attempts = events.filter(e => e.t === 'attempt');
const batches = events.filter(e => e.t === 'batch');
const reads = events.filter(e => e.t === 'read');
const attemptsOf = id => attempts.filter(a => a.tx === id).sort((a, b) => a.n - b.n);

const stripKind = w => w.replace(/^[a-z]+:/, '');
function docsOf(unit) {
  const docs = new Map(); // path -> Set of 'r' | 'q' | 'w'
  const add = (p, how) => { if (!docs.has(p)) docs.set(p, new Set()); docs.get(p).add(how); };
  for (const r of unit.reads ?? []) add(r.p, 'r');
  for (const q of unit.queries ?? []) for (const d of q.docs) add(d, 'q');
  for (const w of unit.writes ?? []) add(stripKind(w), 'w');
  return docs;
}
const ms = n => `${Math.round(n)}`.padStart(6);
const owner = req => { const h = http.get(req); return h ? `${h.m} ${h.path}` : 'no request (background)'; };
const short = p => p.replace(/\/([A-Za-z0-9_-]{16,})/g, (_, id) => `/${id.slice(0, 6)}…`);

function overlaps(at) {
  const mine = docsOf(at);
  const out = [];
  for (const other of attempts) {
    if (other === at || other.tx === at.tx || other.e < at.s || other.s > at.e) continue;
    const theirs = docsOf(other);
    const shared = [...mine.keys()].filter(p => theirs.has(p));
    if (!shared.length) continue;
    const tx = txs.get(other.tx) ?? { id: other.tx, site: [other.site ?? '?'], req: other.req };
    out.push({ kind: 'tx', at: other, tx, shared: shared.map(p => `${short(p)} [me ${[...mine.get(p)].join('')} / them ${[...theirs.get(p)].join('')}]`) });
  }
  for (const b of batches) {
    if (b.e < at.s || b.s > at.e) continue;
    const theirs = new Set((b.writes ?? []).map(stripKind));
    const shared = [...mine.keys()].filter(p => theirs.has(p));
    if (shared.length) out.push({ kind: 'batch', b, shared: shared.map(p => `${short(p)} [me ${[...mine.get(p)].join('')} / them w]`) });
  }
  return out;
}

function printAttempt(at, zero, indent = '    ') {
  const outcome = at.ok ? 'ok' : `FAILED ${at.code} ${at.msg?.replace(/\s+/g, ' ').slice(0, 80)} (${at.phase})`;
  const commit = at.commitS ? ` commit ${ms(at.commitS - zero)}→${ms(at.commitE - zero)}` : '';
  console.log(`${indent}attempt ${at.n}: ${ms(at.s - zero)} → ${ms(at.e - zero)} (${Math.round(at.ms)} ms)${commit}  ${outcome}`);
  const reads = (at.reads ?? []).map(r => `${short(r.p)} ${Math.round(r.ms)}ms`);
  const queries = (at.queries ?? []).map(q => `${short(q.q)} → ${q.docs.length} docs ${Math.round(q.ms)}ms`);
  if (reads.length) console.log(`${indent}  reads:   ${reads.join('; ')}`);
  if (queries.length) console.log(`${indent}  queries: ${queries.join('; ')}`);
  if (at.writes?.length) console.log(`${indent}  writes:  ${at.writes.map(short).join('; ')}`);
  if (at.ok && at.ms < slowAttemptMs) return;
  for (const o of overlaps(at)) {
    if (o.kind === 'tx') {
      const st = o.at.ok ? 'ok' : `failed ${o.at.code}`;
      console.log(`${indent}  ↔ tx#${o.tx.id} attempt ${o.at.n} ${ms(o.at.s - zero)}→${ms(o.at.e - zero)} (${st}) ${o.tx.site.slice(0, 2).join(' <- ')}  [from ${owner(o.tx.req)}]`);
    } else {
      console.log(`${indent}  ↔ write ${ms(o.b.s - zero)}→${ms(o.b.e - zero)} ${o.b.site.slice(0, 2).join(' <- ')}  [from ${owner(o.b.req)}]`);
    }
    for (const s of o.shared) console.log(`${indent}      ${s}`);
  }
}

// --window <requestId>: every transaction attempt and write that overlapped one request, whoever started it.
if (opt('window')) {
  const h = http.get(Number(opt('window')));
  console.log(`${h.m} ${h.path} → ${h.status} ${Math.round(h.ms)} ms (request #${h.id}); times from its start`);
  for (const at of attempts.filter(a => a.e >= h.s && a.s <= h.e).sort((a, b) => a.s - b.s)) {
    const tx = txs.get(at.tx);
    console.log(`  tx#${at.tx} ${(tx?.site ?? [at.site]).slice(0, 2).join(' <- ')}  [from ${owner(at.req)} #${at.req}]`);
    printAttempt(at, h.s, '    ');
  }
  for (const r of reads.filter(r => r.e >= h.s && r.s <= h.e && r.ms >= 100))
    console.log(`  read ${ms(r.s - h.s)} → ${ms(r.e - h.s)} (${Math.round(r.ms)} ms) ${short(r.what)} ${r.site.slice(0, 2).join(' <- ')} [from ${owner(r.req)} #${r.req}]`);
  process.exit(0);
}

if (argv.includes('--aborts')) {
  const t0 = events.find(e => e.t === 'http')?.s ?? 0;
  for (const at of attempts.filter(a => !a.ok)) {
    const tx = txs.get(at.tx);
    console.log(`tx#${at.tx} ${(tx?.site ?? [at.site]).slice(0, 2).join(' <- ')}  [from ${owner(at.req)}]  (times from the first request in the trace)`);
    printAttempt(at, t0);
  }
  process.exit(0);
}

const slow = [...http.values()].filter(h => h.ms >= minMs && h.path.includes(pathFilter) && !h.path.startsWith('/api/reliability/health'))
  .sort((a, b) => a.s - b.s);
for (const h of slow) {
  console.log(`\n${h.m} ${h.path} → ${h.status}  ${Math.round(h.ms)} ms  (request #${h.id}; times below are ms from its start)`);
  const mine = [...txs.values()].filter(t => t.req === h.id).sort((a, b) => a.s - b.s);
  const mineBatches = batches.filter(b => b.req === h.id);
  for (const t of mine) {
    const bg = t.e > h.e ? '  [still running after the response]' : '';
    console.log(`  tx#${t.id} ${t.site.slice(0, 3).join(' <- ')}  ${ms(t.s - h.s)} → ${ms(t.e - h.s)} (${Math.round(t.ms)} ms, ${t.attempts} attempt${t.attempts === 1 ? '' : 's'}, ${t.ok ? 'ok' : `failed ${t.code}`})${bg}`);
    for (const at of attemptsOf(t.id)) printAttempt(at, h.s);
  }
  for (const b of mineBatches) console.log(`  write ${ms(b.s - h.s)} → ${ms(b.e - h.s)} (${Math.round(b.ms)} ms) ${b.site.slice(0, 2).join(' <- ')}: ${b.writes.map(short).join('; ')}`);
  if (!mine.length && !mineBatches.length) console.log('  (no transactions or writes of its own)');
  for (const r of reads.filter(r => r.req === h.id && r.ms >= 200)) {
    console.log(`  read ${ms(r.s - h.s)} → ${ms(r.e - h.s)} (${Math.round(r.ms)} ms) ${short(r.what)} ${r.site.slice(0, 2).join(' <- ')}`);
    const docs = new Set([r.what, ...(r.docs ?? [])]);
    for (const at of attempts) {
      if (at.e < r.s || at.s > r.e) continue;
      const d = docsOf(at);
      const shared = [...docs].filter(p => d.has(p));
      if (!shared.length) continue;
      const tx = txs.get(at.tx);
      console.log(`    ↔ tx#${at.tx} attempt ${at.n} ${ms(at.s - h.s)}→${ms(at.e - h.s)} (${at.ok ? 'ok' : 'failed ' + at.code}) ${(tx?.site ?? [at.site]).slice(0, 2).join(' <- ')}  [from ${owner(at.req)}]`);
      for (const p of shared) console.log(`        ${short(p)} [them ${[...d.get(p)].join('')}]`);
    }
  }
}
