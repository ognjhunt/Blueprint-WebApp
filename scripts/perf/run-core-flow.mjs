/**
 * The perf runner: N passes of the core flow (`core-flow.ts`), each against a freshly started app on an emptied database.
 *
 *   node scripts/perf/run-core-flow.mjs --label baseline --dist output/perf/baseline/public --iterations 5 --profile both
 *   node scripts/perf/run-core-flow.mjs --label my-change --rebuild --iterations 5 --profile both   (builds dist/ into output/perf/my-change)
 *   node scripts/perf/run-core-flow.mjs --summarize-only --label baseline                             (re-read iter files)
 *   Diagnostics (off by default): --coverage, --waterfall, --shifts (every layout shift of each navigation step, with the
 *     elements that moved), --cpuprofile <stepId>, --shots <dir> (a full-page screenshot of each navigation step, taken after
 *     its figures; for comparing how pages look between builds, not for timing runs),
 *     --server-trace (HTTP requests, Firestore transactions with every attempt, and writes, from inside the app process,
 *     to <profile>/iter-<n>.server-trace.jsonl; read it with `node scripts/perf/server-trace-report.mjs <file>`)
 *   Transport (off by default): --h2 serves the pages over HTTP/2, as production does behind Cloudflare, through a local TLS
 *     front (`h2-front.mjs` on https://127.0.0.1:4443, a self-signed certificate under output/perf/h2-cert) that forwards to
 *     the app's HTTP/1.1. Without it Chromium opens at most 6 connections to the app, so a cold load of many small chunks
 *     queues them on the throttled phone profile (a 1 kB chunk took 570 ms). The front is this runner's own child: started
 *     once before the passes (it only forwards, so it outlives each pass's app) and stopped at the end, on a failed pass and
 *     on SIGINT/SIGTERM. The app is started with QA_PUBLIC_ORIGIN=https://127.0.0.1:4443, which the launcher makes its
 *     APP_URL: the links the server makes (the job page it opens after "Post my job", emailed links) are then on the
 *     front's origin, as production's are on its public one, not on the app's own http://127.0.0.1:4183 (the post form
 *     opens the job page only on its own origin). The passes get `--base https://127.0.0.1:4443 --ignore-https-errors
 *     --trust-spki <key hash>` and NODE_TLS_REJECT_UNAUTHORIZED=0 (for the harness's own requests to the front); every
 *     pass, summary.json and summary.md are labelled h2.
 *
 * For each pass: stop this runner's own app (never anything else), clear the Firestore and Auth emulators over REST, start
 * `scripts/qa/answer-journey-local-app.mjs` on 4183 with the given built client, the edge's compression
 * (`QA_EDGE_COMPRESSION=1`) and, with --h2, the front's origin as its public one (`QA_PUBLIC_ORIGIN`), time its cold start
 * to the first healthy answer, run one pass, read the server's CPU and RSS from /proc (the child node process that listens,
 * and its children), stop the app. Writes
 * output/perf/results/<label>/<profile>/iter-<n>.json, then summary.json and summary.md for the label, and prints the tables.
 * The Firebase emulators are never stopped.
 */
import { spawn, spawnSync, execFileSync } from "node:child_process";
import { X509Certificate, createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readPasses, summarize, tables } from "./stats.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
process.chdir(root);
const argv = process.argv.slice(2);
const arg = (name, fallback) => { const at = argv.indexOf(`--${name}`); return at >= 0 && argv[at + 1] && !argv[at + 1].startsWith("--") ? argv[at + 1] : fallback; };
const flag = name => argv.includes(`--${name}`);
const label = arg("label");
if (!label || !/^[A-Za-z0-9._-]+$/.test(label)) { console.error("--label <name> (letters, digits, . _ -) is required"); process.exit(2); }
const iterations = Number(arg("iterations", "5"));
const profileArg = arg("profile", "both");
const profiles = profileArg === "both" ? ["desktop", "phone"] : [profileArg];
if (!profiles.every(p => ["desktop", "phone"].includes(p)) || !(iterations >= 1)) { console.error("--profile desktop|phone|both, --iterations N"); process.exit(2); }
const phoneIterations = Number(arg("phone-iterations", String(iterations)));
const PORT = 4183, BASE = `http://127.0.0.1:${PORT}`;
const H2 = flag("h2"), H2_PORT = 4443, H2_BASE = `https://127.0.0.1:${H2_PORT}`, H2_CERT_DIR = "output/perf/h2-cert";
const H2_TRANSPORT = "HTTP/2 over TLS through a local front (scripts/perf/h2-front.mjs) that forwards to the app's HTTP/1.1, as production is HTTP/2 behind Cloudflare";
const FIRESTORE = process.env.FIRESTORE_EMULATOR_HOST ?? "127.0.0.1:8080";
const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? "127.0.0.1:9099";
const PROJECT = "demo-blueprint-reliability";
const resultsDir = path.join("output/perf/results", label);
fs.mkdirSync(resultsDir, { recursive: true });
const CLK_TCK = Number(execFileSync("getconf", ["CLK_TCK"]).toString().trim()) || 100;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// ------------------------------------------------------------------------------------------------- the built client
let dist = arg("dist");
if (flag("rebuild")) {
  console.log(`Building the client into output/perf/${label} …`);
  const env = { ...process.env, VITE_FIREBASE_API_KEY: "local-fixture-key", VITE_FIREBASE_AUTH_DOMAIN: "localhost", VITE_FIREBASE_PROJECT_ID: PROJECT,
    VITE_FIREBASE_STORAGE_BUCKET: `${PROJECT}.appspot.com`, VITE_FIREBASE_MESSAGING_SENDER_ID: "123456", VITE_FIREBASE_APP_ID: "1:123456:web:fixture", BLUEPRINT_E2E: "1" };
  const built = spawnSync("npm", ["run", "build"], { stdio: "inherit", env });
  if (built.status !== 0) { console.error("npm run build failed"); process.exit(1); }
  fs.rmSync(path.join("output/perf", label), { recursive: true, force: true });
  fs.cpSync("dist", path.join("output/perf", label), { recursive: true });
  dist = path.join("output/perf", label, "public");
}
dist ??= "output/perf/baseline/public";
dist = path.relative(root, path.resolve(dist));
if (!flag("summarize-only") && !fs.existsSync(path.join(dist, "index.html"))) { console.error(`No built client at ${dist}/index.html`); process.exit(2); }

// ----------------------------------------------------------------------------------------------------- the app
let app = null; // { launcher, pid }
const pidFile = path.join(resultsDir, "app.pid");
const descendants = pid => {
  const out = [];
  const walk = p => {
    let children = [];
    try { children = fs.readdirSync(`/proc/${p}/task`).flatMap(task => fs.readFileSync(`/proc/${p}/task/${task}/children`, "utf8").trim().split(/\s+/).filter(Boolean)).map(Number); }
    catch { /* gone */ }
    for (const child of children) { out.push(child); walk(child); }
  };
  walk(pid);
  return out;
};
const cpuTicks = pid => {
  try {
    const stat = fs.readFileSync(`/proc/${pid}/stat`, "utf8");
    const fields = stat.slice(stat.lastIndexOf(")") + 2).split(" ");
    // utime stime cutime cstime are fields 14-17 (1-based), i.e. 11-14 after the command.
    return Number(fields[11]) + Number(fields[12]) + Number(fields[13]) + Number(fields[14]);
  } catch { return 0; }
};
const rssKb = pid => { try { return Number(/VmRSS:\s+(\d+)/.exec(fs.readFileSync(`/proc/${pid}/status`, "utf8"))?.[1] ?? 0); } catch { return 0; } };
const healthy = async () => { try { return (await fetch(`${BASE}/api/reliability/health`)).ok; } catch { return false; } };

async function stopApp() {
  if (!app) return;
  const { launcher, server } = app;
  app = null;
  try { process.kill(launcher.pid, "SIGTERM"); } catch { /* already gone */ }
  for (let n = 0; n < 100 && (launcher.exitCode === null && launcher.signalCode === null); n++) await sleep(50);
  for (const pid of [server, launcher.pid]) { try { process.kill(pid, 0); process.kill(pid, "SIGKILL"); } catch { /* gone */ } }
  for (let n = 0; n < 100 && await healthy(); n++) await sleep(50);
  fs.rmSync(pidFile, { force: true });
}

async function startApp(tracePath = null) {
  if (await healthy()) throw new Error(`Something else answers on ${BASE}; this runner starts and stops only its own app. Stop it first.`);
  const log = fs.openSync(path.join(resultsDir, "app.log"), "a");
  const started = Date.now();
  const env = { ...process.env, QA_CLIENT_DIST: dist, QA_EDGE_COMPRESSION: "1", ANSWER_JOURNEY_APP_PORT: String(PORT),
    ...(tracePath ? { QA_SERVER_TRACE: tracePath } : {}) };
  // With --h2 the app's public origin is the front's, so the links it makes are where the browser is; without it, never.
  if (H2) env.QA_PUBLIC_ORIGIN = H2_BASE; else delete env.QA_PUBLIC_ORIGIN;
  const launcher = spawn(process.execPath, ["scripts/qa/answer-journey-local-app.mjs"], { env, stdio: ["ignore", log, log] });
  app = { launcher, server: null };
  fs.writeFileSync(pidFile, String(launcher.pid));
  for (;;) {
    if (launcher.exitCode !== null) throw new Error(`The app exited (${launcher.exitCode}); see ${resultsDir}/app.log`);
    if (await healthy()) break;
    if (Date.now() - started > 120_000) throw new Error("The app did not answer its health check in 120 s");
    await sleep(25);
  }
  const coldStartMs = Date.now() - started;
  app.server = descendants(launcher.pid)[0] ?? null;
  return { coldStartMs, launcherPid: launcher.pid, serverPid: app.server };
}
const serverCpuSeconds = pid => (cpuTicks(pid) + descendants(pid).reduce((total, child) => total + cpuTicks(child), 0)) / CLK_TCK;

async function clearEmulators() {
  for (const url of [`http://${FIRESTORE}/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, `http://${AUTH}/emulator/v1/projects/${PROJECT}/accounts`]) {
    const response = await fetch(url, { method: "DELETE" }).catch(error => {
      throw new Error(`The emulator at ${new URL(url).host} does not answer (${error.cause?.code ?? error.message}). This runner never starts or stops the emulators; start them first.`);
    });
    if (!response.ok) throw new Error(`Clearing ${url} → ${response.status}`);
  }
}

// ------------------------------------------------------------------------------------------- the HTTP/2 front (--h2)
let front = null; // this runner's own h2-front.mjs child, never anything else
async function startFront() {
  const log = fs.createWriteStream(path.join(resultsDir, "h2-front.log"), { flags: "a" });
  const child = spawn(process.execPath, ["scripts/perf/h2-front.mjs", "--listen", String(H2_PORT), "--upstream", BASE, "--cert-dir", H2_CERT_DIR],
    { stdio: ["ignore", "pipe", "pipe"] });
  front = child;
  child.stderr.on("data", chunk => log.write(chunk));
  await new Promise((resolve, reject) => {
    let seen = "";
    const timer = setTimeout(() => reject(new Error(`The h2 front was not ready in 30 s; see ${resultsDir}/h2-front.log`)), 30_000);
    child.stdout.on("data", chunk => {
      log.write(chunk);
      if (seen === null) return;
      seen += chunk;
      if (seen.includes(`h2-front listening on ${H2_BASE}`)) { seen = null; clearTimeout(timer); resolve(); }
    });
    child.once("exit", code => { clearTimeout(timer); reject(new Error(`The h2 front exited (${code}) before it was ready; see ${resultsDir}/h2-front.log`)); });
  });
  // The certificate's key, for Chromium's --ignore-certificate-errors-spki-list (see core-flow.ts).
  const certificate = new X509Certificate(fs.readFileSync(path.join(H2_CERT_DIR, "cert.pem")));
  return createHash("sha256").update(certificate.publicKey.export({ type: "spki", format: "der" })).digest("base64");
}
async function stopFront() {
  if (!front) return;
  const child = front;
  front = null;
  try { child.kill("SIGTERM"); } catch { /* already gone */ }
  for (let n = 0; n < 60 && child.exitCode === null && child.signalCode === null; n++) await sleep(50);
  if (child.exitCode === null && child.signalCode === null) try { child.kill("SIGKILL"); } catch { /* gone */ }
}
// However this runner ends (a thrown error included), its front does not outlive it.
process.on("exit", () => { try { front?.kill("SIGTERM"); } catch { /* gone */ } });

for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, async () => { await stopApp(); await stopFront(); process.exit(130); });

// ------------------------------------------------------------------------------------------------------- the passes
const passthrough = [...(flag("coverage") ? ["--coverage"] : []), ...(flag("waterfall") ? ["--waterfall"] : []), ...(flag("shifts") ? ["--shifts"] : []),
  ...(arg("cpuprofile") ? ["--cpuprofile", arg("cpuprofile")] : []), ...(arg("shots") ? ["--shots", path.resolve(arg("shots"))] : [])];
if (!flag("summarize-only")) {
  const h2Args = H2 ? ["--ignore-https-errors", "--trust-spki", await startFront()] : [];
  for (const profile of profiles) {
    const dir = path.join(resultsDir, profile);
    fs.mkdirSync(dir, { recursive: true });
    for (const old of fs.readdirSync(dir)) if (/^iter-/.test(old)) fs.rmSync(path.join(dir, old));
    const count = profile === "phone" ? phoneIterations : iterations;
    for (let n = 1; n <= count; n++) {
      console.log(`\n== ${label} · ${profile} · pass ${n} of ${count}`);
      await stopApp();
      await clearEmulators();
      const tracePath = flag("server-trace") ? path.join(dir, `iter-${n}.server-trace.jsonl`) : null;
      const server = await startApp(tracePath);
      const cpuBefore = serverCpuSeconds(server.serverPid);
      const out = path.join(dir, `iter-${n}.json`);
      const pass = spawnSync("npx", ["tsx", "scripts/perf/core-flow.ts", "--base", H2 ? H2_BASE : BASE, "--profile", profile, "--out", out, "--iter", String(n),
        ...passthrough, ...h2Args], { stdio: "inherit", env: { ...process.env, QA_EDGE_COMPRESSION: "1", ...(H2 ? { NODE_TLS_REJECT_UNAUTHORIZED: "0" } : {}) } });
      const cpuAfter = serverCpuSeconds(server.serverPid);
      const rss = rssKb(server.serverPid);
      await stopApp();
      if (fs.existsSync(out)) {
        const record = JSON.parse(fs.readFileSync(out, "utf8"));
        record.server = { coldStartMs: server.coldStartMs, cpuSeconds: +(cpuAfter - cpuBefore).toFixed(2), cpuSecondsIncludingStart: +cpuAfter.toFixed(2),
          rssMb: +(rss / 1024).toFixed(1), pid: server.serverPid, launcherPid: server.launcherPid, ...(tracePath ? { trace: tracePath } : {}) };
        record.meta.dist = dist;
        record.meta.label = label;
        if (H2) Object.assign(record.meta, { h2: true, http: H2_TRANSPORT });
        fs.writeFileSync(out, JSON.stringify(record, null, 1));
      }
      if (pass.status !== 0) { console.error(`\nPass ${n} (${profile}) failed; see ${out} and the screenshot beside it.`); await stopFront(); process.exit(1); }
    }
  }
  await stopFront();
}

// ----------------------------------------------------------------------------------------------------- the summary
const passesOf = Object.fromEntries(["desktop", "phone"].map(profile => [profile, readPasses(path.join(resultsDir, profile))]));
// Labelled from the passes too, so a label measured with --h2 stays labelled when it is summarized again without the flag.
const overH2 = Object.values(passesOf).flat().map(pass => pass.meta?.h2 === true);
const h2 = H2 || overH2.some(Boolean);
const summary = { label, dist, generatedAt: new Date().toISOString(), edgeCompression: "brotli q4 (QA_EDGE_COMPRESSION=1)",
  transport: h2 ? H2_TRANSPORT
    : "HTTP/1.1, 6 connections per host (local harness); production is HTTP/2 behind Cloudflare, so many-small-request waterfalls are somewhat overstated on the phone profile",
  ...(h2 ? { h2: true } : {}), profiles: {} };
const md = [`# Core flow: ${label}`, "", `Client: \`${dist}\`. Edge compression: brotli quality 4 on the fly (\`QA_EDGE_COMPRESSION=1\`).`,
  h2 ? "Transport: the pages were served over HTTP/2 through a local TLS front (`scripts/perf/h2-front.mjs`, a self-signed certificate the browser accepts) that forwards to the app over HTTP/1.1, as production serves them over HTTP/2 behind Cloudflare: a cold load's requests go out at once on one connection."
    : `Transport: ${summary.transport}.`,
  ...(h2 && overH2.some(over => !over) ? ["Mixed: some passes of this label were served over HTTP/1.1 (measured without `--h2`); compare like with like."] : []),
  "Phone: 390×844, mobile, 4× CPU throttle, 150 ms / 1.6 Mbps down / 750 kbps up. Desktop: 1280×900, unthrottled.",
  "No request interception: the browser's cache is on; outside hosts are blocked by host-resolver rules; Firebase Auth talks to its emulator over the real (throttled) network; the address is typed, with no suggestion provider answering.",
  "Each navigation step says how the app moved (document = a new document, route = in place) and its cache: cold = the browser's cache cleared first (a first visit, an emailed link, another day), warm = the same visit.",
  "The Firebase SDK shows its fixed-position emulator banner in these runs (it is not on production pages).", ""];
for (const profile of ["desktop", "phone"]) {
  const passes = passesOf[profile];
  if (!passes.length) continue;
  summary.profiles[profile] = summarize(passes);
  md.push(`## ${profile} (${passes.length} passes)`, "", tables(profile, summary.profiles[profile]));
}
fs.writeFileSync(path.join(resultsDir, "summary.json"), JSON.stringify(summary, null, 1));
fs.writeFileSync(path.join(resultsDir, "summary.md"), md.join("\n"));
console.log(`\n${md.join("\n")}\nWritten: ${resultsDir}/summary.json, ${resultsDir}/summary.md`);
