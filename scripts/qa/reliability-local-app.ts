/** Disposable emulator-backed normal UI. No schedulers, real mail, or provider dispatch. */
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import path from 'node:path';
import zlib from 'node:zlib';
import { mkdir, readFile } from 'node:fs/promises';
const project = process.env.GOOGLE_CLOUD_PROJECT;
if (!/^demo-blueprint-reliability(?:-a|-b)?$/.test(project ?? '') || !/^127\.0\.0\.1:[0-9]{1,5}$/.test(process.env.FIRESTORE_EMULATOR_HOST ?? '')
    || !/^127\.0\.0\.1:[0-9]{1,5}$/.test(process.env.FIREBASE_STORAGE_EMULATOR_HOST ?? '')) throw new Error('Disposable demo project and local emulators are required');
if (Object.keys(process.env).some(key => /^(OPENAI_API_KEY|DEEPSEEK_API_KEY|ANTHROPIC_API_KEY|RESEND_API_KEY|FIREBASE_SERVICE_ACCOUNT_JSON|GOOGLE_APPLICATION_CREDENTIALS)$/.test(key))) throw new Error('Live credentials prohibited');
const port = Number(process.env.RELIABILITY_APP_PORT);
function loopbackHost(host: string) { return ['127.0.0.1', 'localhost', '[::1]', '::1'].includes(host); }
function assertLocal(input: any, override?: any) {
  const hostname = override && typeof override === 'object' && (override.hostname ?? override.host)
    || (input instanceof URL ? input.hostname : typeof input === 'string' ? new URL(input).hostname : input?.hostname ?? input?.host ?? 'localhost');
  if (!loopbackHost(String(hostname).replace(/:\d+$/, ''))) throw new Error('Reliability harness blocked external dispatch');
}
for (const module of [http, https]) {
  const request = module.request.bind(module), get = module.get.bind(module);
  module.request = ((input: any, ...args: any[]) => { assertLocal(input, args[0]); return (request as any)(input, ...args); }) as typeof module.request;
  module.get = ((input: any, ...args: any[]) => { assertLocal(input, args[0]); return (get as any)(input, ...args); }) as typeof module.get;
}
/**
 * The edge's on-the-fly compression (`QA_EDGE_COMPRESSION=1` only): brotli at quality 4 for compressible types when the
 * request accepts `br`. Streams (wraps write/end); leaves HEAD, 204, 206, 304, ranges, media and already-encoded
 * responses as they are. A compressed response's strong ETag becomes weak, as an edge makes it.
 */
const EDGE_COMPRESSIBLE = /^(?:text\/|application\/(?:javascript|x-javascript|json|manifest\+json|xml|wasm)|image\/svg\+xml)/i;
function edgeCompression(req: import('express').Request, res: import('express').Response, next: import('express').NextFunction) {
  if (req.method === 'HEAD' || !/\bbr\b/i.test(String(req.headers['accept-encoding'] ?? ''))) return next();
  const write = res.write.bind(res) as (...args: any[]) => boolean;
  const end = res.end.bind(res) as (...args: any[]) => any;
  const writeHead = res.writeHead.bind(res) as (...args: any[]) => any;
  let brotli: zlib.BrotliCompress | null = null;
  let decided = false;
  const decide = () => {
    if (decided || res.headersSent) { decided = true; return; }
    decided = true;
    const type = String(res.getHeader('content-type') ?? '');
    if ([204, 206, 304].includes(res.statusCode) || res.getHeader('content-encoding') || res.getHeader('content-range')
      || !EDGE_COMPRESSIBLE.test(type)) return;
    res.setHeader('Content-Encoding', 'br');
    const vary = String(res.getHeader('vary') ?? '');
    if (!/accept-encoding/i.test(vary)) res.setHeader('Vary', vary ? `${vary}, Accept-Encoding` : 'Accept-Encoding');
    res.removeHeader('Content-Length');
    const etag = res.getHeader('etag');
    if (typeof etag === 'string' && !etag.startsWith('W/')) res.setHeader('ETag', `W/${etag}`);
    brotli = zlib.createBrotliCompress({ params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } });
    brotli.on('data', (chunk: Buffer) => write(chunk));
    brotli.on('end', () => end());
  };
  res.writeHead = ((statusCode: number, ...rest: any[]) => {
    res.statusCode = statusCode;
    const reason = typeof rest[0] === 'string' ? rest.shift() : undefined;
    const headers = rest[0];
    if (headers && typeof headers === 'object' && !Array.isArray(headers)) for (const [name, value] of Object.entries(headers))
      if (value !== undefined) res.setHeader(name, value as any);
    decide();
    return reason === undefined ? writeHead(statusCode) : writeHead(statusCode, reason);
  }) as typeof res.writeHead;
  res.write = ((chunk: any, encoding?: any, callback?: any) => {
    decide();
    if (!brotli) return write(chunk, encoding, callback);
    if (typeof encoding === 'function') { callback = encoding; encoding = undefined; }
    brotli.write(typeof chunk === 'string' ? Buffer.from(chunk, encoding || 'utf8') : chunk, callback);
    return true;
  }) as typeof res.write;
  res.end = ((chunk?: any, encoding?: any, callback?: any) => {
    if (typeof chunk === 'function') { callback = chunk; chunk = undefined; }
    if (typeof encoding === 'function') { callback = encoding; encoding = undefined; }
    decide();
    if (!brotli) return end(chunk, encoding, callback);
    if (callback) res.once('finish', callback);
    if (chunk !== undefined && chunk !== null) brotli.write(typeof chunk === 'string' ? Buffer.from(chunk, encoding || 'utf8') : chunk);
    brotli.end();
    return res;
  }) as typeof res.end;
  next();
}
const originalFetch = globalThis.fetch;
globalThis.fetch = ((input: any, options?: any) => { assertLocal(input instanceof Request ? input.url : input); return originalFetch(input, { ...options, redirect: 'error' }); }) as typeof fetch;
// Probe the emulator TCP ports before importing routes; there is no production fallback.
for (const dependencyPort of [process.env.FIRESTORE_EMULATOR_HOST, process.env.FIREBASE_STORAGE_EMULATOR_HOST].map(host => Number(String(host).split(':')[1]))) await new Promise<void>((resolve, reject) => {
  const socket = net.connect(dependencyPort, '127.0.0.1'); socket.setTimeout(2000);
  socket.once('connect', () => { socket.destroy(); resolve(); }); socket.once('error', reject); socket.once('timeout', () => { socket.destroy(); reject(new Error('Local emulator unavailable')); });
});
const [{ default: express }, { createServer: createVite }, { default: react }, { csrfProtection, csrfCookieHandler }, { default: intake }, { default: uploads }, { default: brief }] = await Promise.all([
  import('express'), import('vite'), import('@vitejs/plugin-react'), import('../../server/middleware/csrf'), import('../../server/routes/inbound-request'), import('../../server/routes/self-capture-uploads'), import('../../server/routes/site-task-brief'),
]);
const app = express();
// Deployed server trusts its one ingress hop; this local harness trusts loopback proxies only.
app.set('trust proxy', 'loopback');
// Opt-in (perf measurement, 2026-12-12): compress responses as production's edge does (Cloudflare serves text, scripts and
// JSON as brotli), so a throttled run times the bytes a site really downloads. Unset, nothing here changes any response.
if (process.env.QA_EDGE_COMPRESSION === '1') app.use(edgeCompression);
app.use(express.json({ limit: '8mb' }));
app.get('/api/csrf', csrfCookieHandler); app.get('/api/csrf-token', csrfCookieHandler);
app.use('/api/inbound-request', csrfProtection, intake);
app.use('/api/self-capture/uploads', uploads); app.use('/api/site-task-brief', brief);
// The post page reads the companies that take the described kind of job (owner, 2026-12-16): the real handler, on the
// emulators, as the server mounts it (`server/routes.ts`).
const { default: publicJobOffers } = await import('../../server/routes/public-job-offers');
app.use('/api/public/job-offers', publicJobOffers);
app.use('/api/task-updates', csrfProtection, (await import('../../server/routes/task-updates')).default);
// A variant harness (scripts/qa/answer-journey-local-app.ts) sets this before importing
// this file to mount more real routers and its own health; the plain harness has none.
const extend = (globalThis as { __reliabilityHarnessExtension?: (app: import('express').Express) => Promise<void> }).__reliabilityHarnessExtension;
if (extend) await extend(app);
app.get('/api/reliability/health', (_req, res) => res.json({ layer: 'real-handlers/firebase-emulators/no-provider', project, code: 'local working tree', providerDispatchEnabled: false, schedulersEnabled: false, notificationDeliveryEnabled: false }));
app.use('/api', (_req, res) => res.status(404).json({ error: 'Route outside scoped reliability harness' }));
// CI prepares /workspace (ci.yml, "Prepare the harness's scratch directory"). Where it cannot be made (a Mac's root volume
// is read-only), the same scratch directory goes in the checkout's ignored output/ instead, so the harness starts locally.
const output = await (async () => {
  for (const dir of ['/workspace/reliability-program/emulator-ui', path.resolve('output/reliability-program/emulator-ui')]) {
    try { await mkdir(path.join(dir, 'no-env'), { recursive: true }); return dir; }
    catch (error) { if (!dir.startsWith('/workspace/')) throw error; }
  }
  throw new Error('No scratch directory for the harness');
})();
// Concurrent scoped runners share no Vite cache or default HMR listener.
// Reuse this app's loopback server; source changes are tested by an explicit relaunch.
const server = http.createServer(app);
// Opt-in (stress test 2026-12-03): a built client, served by production's own `serveStatic`, in place of Vite's dev
// server, to time pages as a site loads them (a few bundles, not some 170 source modules). Unset, Vite serves the source.
const builtClient = process.env.QA_CLIENT_DIST ? path.resolve(process.env.QA_CLIENT_DIST) : null;
const vite = builtClient ? null : await createVite({ configFile: false, root: path.resolve('client'), envDir: path.join(output, 'no-env'), cacheDir: path.join(output, `vite-cache-${port}`), plugins: [react()], resolve: { alias: { '@': path.resolve('client/src') } }, server: { middlewareMode: true, hmr: { server }, watch: null, fs: { allow: [path.resolve('.'), path.resolve('node_modules')] } }, appType: 'spa' });
if (vite) {
  // The pages the server renders itself (`server/routes/public-job-pages.ts`) start from the document Vite serves.
  const { setShellProvider } = await import('../../server/utils/publicShell');
  setShellProvider(async (_pathname, url) => vite.transformIndexHtml(url, await readFile(path.resolve('client/index.html'), 'utf8')));
  app.use(vite.middlewares);
}
else (await import('../../server/vite')).serveStatic(app, builtClient!);
server.listen(port, '127.0.0.1', () => console.log(`Disposable reliability UI listening on http://127.0.0.1:${port}${builtClient ? ' (built client)' : ''}`));
for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, async () => { server.closeAllConnections(); await vite?.close(); server.close(() => process.exit(0)); });
