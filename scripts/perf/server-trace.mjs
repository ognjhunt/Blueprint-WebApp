/**
 * Opt-in server trace for perf runs (2026-12-12). Loaded into the harness app process only when the launcher
 * gets QA_SERVER_TRACE (see scripts/qa/answer-journey-local-app.mjs); unset, nothing loads this file.
 *
 * Writes one JSON object per line to the file named by QA_SERVER_TRACE:
 *  - {t:'http'}    every HTTP request: method, path pattern, status, start/end (epoch ms)
 *  - {t:'tx'}      every Firestore transaction: call site (frames under server/), owning request, start/end, outcome
 *  - {t:'attempt'} each attempt of a transaction: start/end, documents read (and query results), documents written,
 *                  commit start/end, and the error code and message when the attempt fails
 *  - {t:'batch'}   every non-transactional write (doc.set/update/create/delete and batch.commit): paths, start/end
 * Patches @google-cloud/firestore prototypes in place; the app code is not touched.
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { AsyncLocalStorage } from 'node:async_hooks';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const target = process.env.QA_SERVER_TRACE;
if (target) install(path.resolve(root, target));

function install(file) {
  const fd = fs.openSync(file, 'a');
  const pid = process.pid;
  const now = () => performance.timeOrigin + performance.now();
  const r3 = n => Math.round(n * 1000) / 1000;
  const emit = obj => { try { fs.writeSync(fd, JSON.stringify({ pid, ...obj }) + '\n'); } catch { /* trace only */ } };
  const als = new AsyncLocalStorage();
  let seq = 0;

  const SERVER_FRAME = /\(?((?:file:\/\/)?[^\s()]*\/(?:server|scripts\/qa)\/[^\s()]+?:\d+:\d+)\)?$/;
  function callSites() {
    const limit = Error.stackTraceLimit;
    Error.stackTraceLimit = 40;
    const stack = new Error().stack ?? '';
    Error.stackTraceLimit = limit;
    const frames = [];
    for (const line of stack.split('\n').slice(1)) {
      if (line.includes('node_modules') || line.includes('server-trace.mjs')) continue;
      const m = line.trim().match(SERVER_FRAME);
      if (!m) continue;
      const fn = line.trim().replace(/^at\s+/, '').replace(/\s*\(.*$/, '').replace(/^async\s+/, '');
      const loc = m[1].replace(/^file:\/\//, '').replace(root + '/', '');
      frames.push(fn && !fn.includes('/') ? `${fn} ${loc}` : loc);
      if (frames.length >= 4) break;
    }
    return frames;
  }
  const pattern = url => {
    const p = String(url ?? '').split('?')[0];
    return p.split('/').map((s, i) => (i >= 3 && ((s.length >= 12 && /\d/.test(s)) || /^\d+$/.test(s)) ? ':id' : s)).join('/');
  };

  // HTTP: one context per request, so transactions and writes know which request started them.
  const origEmit = http.Server.prototype.emit;
  http.Server.prototype.emit = function (event, req, res) {
    if (event !== 'request') return origEmit.apply(this, arguments);
    const ctx = { req: ++seq, m: req.method, path: pattern(req.url), s: now() };
    let done = false;
    const finish = how => {
      if (done) return;
      done = true;
      ctx.e = now();
      emit({ t: 'http', id: ctx.req, m: ctx.m, path: ctx.path, status: res.statusCode, how, s: r3(ctx.s), e: r3(ctx.e), ms: r3(ctx.e - ctx.s) });
    };
    res.once('finish', () => finish('finish'));
    res.once('close', () => finish('close'));
    return als.run(ctx, () => origEmit.apply(this, arguments));
  };
  const reqId = () => als.getStore()?.req ?? null;

  const require = createRequire(path.join(root, 'package.json'));
  const fsRoot = path.dirname(require.resolve('@google-cloud/firestore/package.json'));
  const load = rel => require(path.join(fsRoot, 'build/src', rel));
  const { Firestore } = load('index.js');
  const { Transaction } = load('transaction.js');
  const { WriteBatch } = load('write-batch.js');

  const docPath = ref => (ref && typeof ref.path === 'string' ? ref.path : String(ref));
  const describeQuery = q => {
    try {
      const o = q._queryOptions;
      const coll = [...(o.parentPath?.segments ?? []), o.collectionId].join('/');
      const filters = (o.filters ?? []).map(f => {
        try { return `${f.field?.formattedName ?? f.field}${f.op}${JSON.stringify(f.value)}`; } catch { return '?'; }
      });
      return `${o.allDescendants ? 'group:' : ''}${coll}${filters.length ? `[${filters.join(',')}]` : ''}${o.limit ? ` limit ${o.limit}` : ''}`;
    } catch { return 'query'; }
  };

  // Write kinds, recorded on every WriteBatch (a transaction's writes go through its own batch too).
  for (const kind of ['create', 'set', 'update', 'delete']) {
    const orig = WriteBatch.prototype[kind];
    WriteBatch.prototype[kind] = function (ref, ...rest) {
      (this.__kinds ??= []).push(`${kind}:${docPath(ref)}`);
      return orig.call(this, ref, ...rest);
    };
  }
  const origReset = WriteBatch.prototype._reset;
  WriteBatch.prototype._reset = function () { this.__kinds = []; return origReset.call(this); };

  // Non-transactional writes: public commit() (doc.set/update/create/delete all go through it).
  const origCommit = WriteBatch.prototype.commit;
  WriteBatch.prototype.commit = function () {
    const ev = { t: 'batch', id: ++seq, req: reqId(), site: callSites(), writes: [...(this.__kinds ?? [])], s: now() };
    const done = (ok, err) => {
      ev.e = now();
      emit({ ...ev, s: r3(ev.s), e: r3(ev.e), ms: r3(ev.e - ev.s), ok, ...(err ? { code: err.code ?? null, msg: String(err.message ?? err).slice(0, 300) } : {}) });
    };
    const p = origCommit.apply(this, arguments);
    p.then(() => done(true), err => done(false, err));
    return p;
  };

  // Transactions: site captured where the app calls db.runTransaction, carried to the Transaction via the function.
  const sites = new WeakMap();
  const origRun = Firestore.prototype.runTransaction;
  Firestore.prototype.runTransaction = function (updateFunction, options) {
    if (typeof updateFunction !== 'function') return origRun.apply(this, arguments);
    const wrapped = tx => updateFunction(tx);
    sites.set(wrapped, { site: callSites(), req: reqId(), s: now(), readOnly: !!options?.readOnly, maxAttempts: options?.maxAttempts ?? null });
    return origRun.call(this, wrapped, options);
  };

  const origTxRun = Transaction.prototype.runTransaction;
  Transaction.prototype.runTransaction = function (updateFunction) {
    const info = sites.get(updateFunction) ?? { site: callSites(), req: reqId(), s: now() };
    this.__trace = { id: ++seq, ...info, attempts: 0 };
    const tr = this.__trace;
    const p = origTxRun.apply(this, arguments);
    const done = (ok, err) => {
      const e = now();
      emit({ t: 'tx', id: tr.id, req: tr.req, site: tr.site, readOnly: tr.readOnly || undefined, s: r3(tr.s), e: r3(e), ms: r3(e - tr.s), attempts: tr.attempts, ok,
        ...(err ? { code: err.code ?? null, msg: String(err.message ?? err).slice(0, 300) } : {}) });
    };
    p.then(() => done(true), err => done(false, err));
    return p;
  };

  const origOnce = Transaction.prototype.runTransactionOnce;
  Transaction.prototype.runTransactionOnce = function () {
    const tr = this.__trace;
    if (!tr) return origOnce.apply(this, arguments);
    const at = { n: ++tr.attempts, s: now(), reads: [], queries: [], commitS: null, commitE: null };
    tr.cur = at;
    const done = (ok, err) => {
      const e = now();
      const writes = [...(this._writeBatch?.__kinds ?? [])];
      emit({ t: 'attempt', tx: tr.id, req: tr.req, site: tr.site[0] ?? null, n: at.n, s: r3(at.s), e: r3(e), ms: r3(e - at.s), ok,
        commitS: at.commitS && r3(at.commitS), commitE: at.commitE && r3(at.commitE), reads: at.reads, queries: at.queries, writes,
        ...(err ? { code: err.code ?? null, msg: String(err.message ?? err).slice(0, 400), phase: at.commitS ? 'commit' : 'callback' } : {}) });
    };
    const p = origOnce.apply(this, arguments);
    p.then(() => done(true), err => done(false, err));
    return p;
  };

  const origGet = Transaction.prototype.get;
  Transaction.prototype.get = function (refOrQuery) {
    const at = this.__trace?.cur;
    const p = origGet.apply(this, arguments);
    if (at) {
      const t0 = now();
      p.then(res => {
        if (Array.isArray(res?.docs)) at.queries.push({ q: describeQuery(refOrQuery), docs: (res?.docs ?? []).map(d => d.ref.path), s: r3(t0), ms: r3(now() - t0) });
        else if (res && 'exists' in res) at.reads.push({ p: docPath(refOrQuery), exists: !!res?.exists, s: r3(t0), ms: r3(now() - t0) });
      }, () => {});
    }
    return p;
  };
  const origGetAll = Transaction.prototype.getAll;
  Transaction.prototype.getAll = function (...refs) {
    const at = this.__trace?.cur;
    const p = origGetAll.apply(this, refs);
    if (at) {
      const t0 = now();
      p.then(snaps => { for (const s of snaps ?? []) at.reads.push({ p: s.ref.path, exists: !!s.exists, s: r3(t0), ms: r3(now() - t0), all: true }); }, () => {});
    }
    return p;
  };
  const origTxCommit = Transaction.prototype.commit;
  Transaction.prototype.commit = function () {
    const at = this.__trace?.cur;
    if (at) at.commitS = now();
    const p = origTxCommit.apply(this, arguments);
    if (at) p.then(() => { at.commitE = now(); }, () => { at.commitE = now(); });
    return p;
  };

  // Non-transactional reads (doc.get, query.get, db.getAll): only those taking 20 ms or more, to keep the file small.
  const READ_MIN_MS = 20;
  const readEvent = (what, s, result) => {
    const e = now();
    if (e - s < READ_MIN_MS) return;
    emit({ t: 'read', req: reqId(), site: callSites.cached ?? [], what, s: r3(s), e: r3(e), ms: r3(e - s), ...result });
  };
  const { DocumentReference } = load('reference/document-reference.js');
  const { Query } = load('reference/query.js');
  const origDocGet = DocumentReference.prototype.get;
  DocumentReference.prototype.get = function () {
    const s = now(); const site = callSites(); const p = origDocGet.apply(this, arguments);
    p.then(() => { callSites.cached = site; readEvent(this.path, s, {}); callSites.cached = null; }, () => {});
    return p;
  };
  const origQueryGet = Query.prototype.get;
  Query.prototype.get = function () {
    const s = now(); const site = callSites(); const p = origQueryGet.apply(this, arguments);
    p.then(res => { callSites.cached = site; readEvent(describeQuery(this), s, { docs: (res?.docs ?? []).map(d => d.ref.path) }); callSites.cached = null; }, () => {});
    return p;
  };
  const origGetAllDb = Firestore.prototype.getAll;
  Firestore.prototype.getAll = function (...refs) {
    const s = now(); const site = callSites(); const p = origGetAllDb.apply(this, refs);
    p.then(snaps => { callSites.cached = site; readEvent('getAll', s, { docs: (snaps ?? []).map(d => d.ref.path) }); callSites.cached = null; }, () => {});
    return p;
  };

  emit({ t: 'start', file: path.relative(root, file), firestore: require(path.join(fsRoot, 'package.json')).version, at: r3(now()) });
}
