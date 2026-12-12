/**
 * A TLS HTTP/2 front, for measurement only: it answers the browser over HTTP/2 on loopback and forwards each request to the
 * local app over HTTP/1.1, so a throttled cold load fetches its many small chunks at once on one connection, as production
 * serves them (HTTP/2 behind Cloudflare), instead of six at a time over the app's own HTTP/1.1.
 *
 *   node scripts/perf/h2-front.mjs --listen 4443 --upstream http://127.0.0.1:4183 --cert-dir output/perf/h2-cert
 *
 * Normally started by `scripts/perf/run-core-flow.mjs --h2`. Listens on 127.0.0.1 only and forwards only to a loopback
 * upstream. The first start makes a self-signed certificate for 127.0.0.1 and localhost with `openssl` in the cert dir (taken
 * from the repo root; output/ is git-ignored); the measured browser is told to accept it. `allowHTTP1` keeps HTTP/1.1
 * clients (Node's fetch in the harness) working over the same TLS port.
 *
 * The app behind it runs with the front's origin as its public one: QA_PUBLIC_ORIGIN=https://127.0.0.1:<listen>, which
 * `scripts/qa/answer-journey-local-app.mjs` makes its APP_URL (the runner sets it with --h2). The links the server makes (the
 * job page the post form opens, emailed links) are then on the origin the browser is on; without it they point at the
 * app's own http origin, and the post form, which opens the job page only on its own origin, stays on "Your job is saved."
 *
 * Bodies stream both ways. Hop-by-hop and connection-specific headers are dropped both ways, with any the `connection`
 * header names and HTTP/2's pseudo-headers. `host` becomes the upstream's, and the front's own scheme and authority go as
 * X-Forwarded-Proto (https) and X-Forwarded-Host, replacing any the client sent, as a TLS-terminating proxy sends them (the
 * harness trusts loopback proxies, so the app's `req.protocol` is https). `origin` and `referer` pass as sent: they are on
 * the app's public origin. An absolute `location` on the upstream's origin is rewritten to the front's. Nothing else changes:
 * no `content-encoding` (the app already compresses as the edge does), no X-Forwarded-For of its own (the harness's passes as
 * sent, each actor's address), no WebSocket upgrades. A request's body is read whole and then forwarded; a request reset on a
 * reused kept-alive connection before any answer is sent once more on a new one. When the upstream does not answer, the
 * browser gets a 502. Prints
 * `h2-front listening on https://127.0.0.1:<port>` once ready; SIGTERM or SIGINT closes it.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import http2 from "node:http2";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const argv = process.argv.slice(2);
const arg = (name, fallback) => { const at = argv.indexOf(`--${name}`); return at >= 0 && argv[at + 1] && !argv[at + 1].startsWith("--") ? argv[at + 1] : fallback; };
const port = Number(arg("listen", "4443"));
const upstream = new URL(arg("upstream", "http://127.0.0.1:4183"));
const certDir = path.resolve(root, arg("cert-dir", "output/perf/h2-cert"));
if (!Number.isInteger(port) || port < 1 || port > 65535) { console.error("--listen <port>"); process.exit(2); }
if (upstream.protocol !== "http:" || !/^(127\.0\.0\.1|localhost)$/.test(upstream.hostname) || upstream.pathname !== "/") {
  console.error("--upstream http://127.0.0.1:<port> (the local app, over HTTP/1.1)"); process.exit(2);
}

// ------------------------------------------------------------------------------------------- the self-signed certificate
const keyPath = path.join(certDir, "key.pem"), certPath = path.join(certDir, "cert.pem");
if (!fs.existsSync(keyPath) || !fs.existsSync(certPath)) {
  fs.mkdirSync(certDir, { recursive: true });
  // ECDSA P-256, as Cloudflare's edge certificates are by default.
  execFileSync("openssl", ["req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1", "-nodes", "-days", "825",
    "-subj", "/CN=127.0.0.1", "-addext", "subjectAltName=IP:127.0.0.1,DNS:localhost", "-keyout", keyPath, "-out", certPath],
    { stdio: ["ignore", "ignore", "inherit"] });
  fs.chmodSync(keyPath, 0o600);
}

// --------------------------------------------------------------------------------------------------------- forwarding
const agent = new http.Agent({ keepAlive: true });
/** Dropped both ways (RFC 9110 §7.6.1, RFC 9113 §8.2.2), with every header the `connection` header names. */
const HOP_BY_HOP = new Set(["connection", "keep-alive", "proxy-connection", "transfer-encoding", "upgrade", "te", "http2-settings"]);
const forwardable = headers => {
  const named = new Set(String(headers.connection ?? "").toLowerCase().split(",").map(token => token.trim()).filter(Boolean));
  return Object.fromEntries(Object.entries(headers).filter(([name, value]) => value !== undefined && !name.startsWith(":")
    && !HOP_BY_HOP.has(name) && !named.has(name)));
};
/** `value` with the origin `from` replaced by `to`, when it is that origin or a URL on it; otherwise unchanged. */
const rebase = (value, from, to) => typeof value === "string" && value.startsWith(from) && (value.length === from.length || "/?#".includes(value[from.length]))
  ? to + value.slice(from.length) : value;
const reason = error => error?.code ?? error?.message ?? "closed";

function onRequest(req, res) {
  const frontHost = req.headers[":authority"] ?? req.headers.host ?? `127.0.0.1:${port}`;
  const frontOrigin = `https://${frontHost}`;
  const headers = forwardable(req.headers);
  headers.host = upstream.host;
  headers["x-forwarded-proto"] = "https";
  headers["x-forwarded-host"] = frontHost;
  let answered = false; // the upstream's response was read to its end, or the exchange is over
  const fail = error => {
    if (answered) return;
    answered = true;
    console.error(`h2-front: ${req.method} ${req.url}: upstream ${reason(error)}`);
    if (!res.headersSent) {
      res.writeHead(502, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" });
      res.end(`h2-front: the upstream did not answer (${reason(error)})\n`);
    } else res.destroy(); // mid-body: the browser sees a failed response, not a short one
  };
  // The body is read whole before it is forwarded, so a request can be sent again: a kept-alive connection the app closes
  // just as the front reuses it (the app drops idle connections after 5 s) resets the request before any answer, and Node
  // marks such a request `reusedSocket` for this one retry on a fresh connection. A POST lost to that race failed a pass
  // (a video upload, 2026-12-12) that the app itself had not refused. Bodies in the flow are small (the video is 13 kB).
  const chunks = [];
  let current = null;
  const send = (body, retried) => {
    if (body.length && headers["content-length"] === undefined) headers["content-length"] = String(body.length);
    const proxied = current = http.request({ hostname: upstream.hostname, port: upstream.port || 80, method: req.method, path: req.url, headers,
      agent: retried ? false : agent });
    let responded = false;
    proxied.on("response", answer => {
      responded = true;
      const out = forwardable(answer.headers);
      if (out.location !== undefined) out.location = rebase(out.location, upstream.origin, frontOrigin);
      try { res.writeHead(answer.statusCode, out); }
      catch (error) { answer.resume(); fail(error); return; } // a header HTTP/2 refuses: a 502 that names it, not a crash
      answer.on("end", () => { answered = true; });
      answer.on("error", fail);
      answer.on("aborted", () => fail(new Error("aborted")));
      answer.pipe(res);
    });
    proxied.on("error", error => {
      if (!retried && !responded && !answered && proxied.reusedSocket && error.code === "ECONNRESET") {
        console.error(`h2-front: ${req.method} ${req.url}: a kept-alive connection was reset before an answer; sent again on a new one`);
        send(body, true);
        return;
      }
      fail(error);
    });
    proxied.end(body);
  };
  // The browser went away (a cancelled request, a reset stream): stop the upstream request too.
  res.on("close", () => { if (!answered) { answered = true; current?.destroy(); } });
  req.on("error", () => { if (!answered) { answered = true; current?.destroy(); } });
  req.on("data", chunk => chunks.push(chunk));
  req.on("end", () => { if (!answered) send(Buffer.concat(chunks), false); });
}

// ------------------------------------------------------------------------------------------------------------- server
const server = http2.createSecureServer({ key: fs.readFileSync(keyPath), cert: fs.readFileSync(certPath), allowHTTP1: true }, onRequest);
const sockets = new Set();
server.on("connection", socket => { sockets.add(socket); socket.on("close", () => sockets.delete(socket)); });
server.on("error", error => {
  console.error(`h2-front: ${error.code === "EADDRINUSE" ? `something else listens on 127.0.0.1:${port}` : error.message}`);
  process.exit(1);
});
server.listen(port, "127.0.0.1", () => console.log(`h2-front listening on https://127.0.0.1:${port}`));
for (const signal of ["SIGTERM", "SIGINT"]) process.once(signal, () => {
  server.close(() => process.exit(0));
  for (const socket of sockets) socket.destroy();
  agent.destroy();
  setTimeout(() => process.exit(0), 2000).unref();
});
