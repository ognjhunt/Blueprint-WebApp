// Local-only integration exercise for the website's opt-in measurement path.
// Start from the project root with node scripts/qa/meta-conversion-local.mjs.
// All business outcomes are fixtures. The SDK is simulated by default. With
// --sdk-dir the browser replays saved scripts offline. No live events are sent.
import { build } from "esbuild";
import { createServer } from "node:http";
import { AsyncLocalStorage } from "node:async_hooks";
import assert from "node:assert/strict";
import { randomBytes, createHash } from "node:crypto";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import { resolve } from "node:path";
import { parseArgs } from "node:util";

const { values, positionals } = parseArgs({
  allowPositionals: true, options: { "browser-only": { type: "boolean" }, "sdk-dir": { type: "string" }, verify: { type: "boolean" } },
});
const sdkDir = values["sdk-dir"];
const automated = Boolean(values.verify || sdkDir);
const capi = !values["browser-only"] && (!sdkDir || values.verify);
const pixel = positionals[0] ?? "1234567890";
if (positionals.length > 1 || !/^[1-9]\d{5,24}$/.test(pixel)) throw Error("Expected only the numeric public Pixel ID.");
if (sdkDir !== undefined && !sdkDir.trim()) throw Error("Expected a local SDK directory.");
const host = "127.0.0.1";
const settings = {
  NODE_ENV: "production", FULLSHIFT_META_ENABLED: "1", FULLSHIFT_ANALYTICS: "on",
  META_PIXEL_ID: pixel, VITE_META_PIXEL_ID: pixel,
  ...(capi ? {
    FULLSHIFT_META_CAPI_ENABLED: "1", META_CAPI_ACCESS_TOKEN: "offline-placeholder",
  } : {}),
  BLUEPRINT_REQUEST_REVIEW_TOKEN_SECRET: randomBytes(32).toString("hex"),
};
const server = await build({
  stdin: { contents: `
    export { recordOutcome } from "./server/utils/measurement";
    export { serveMetaPixelFrame } from "./server/utils/metaPixelFrame";
    export { BRAND } from "./client/src/data/brand";
  `, resolveDir: process.cwd() },
  bundle: true, write: false, platform: "node", format: "cjs",
  plugins: [{ name: "only-in-memory", setup(builder) {
    builder.onResolve({ filter: /\/(firebaseAdmin|logger)$/ }, args =>
      ({ path: args.path, namespace: "fixtures" }));
    builder.onLoad({ filter: /.*/, namespace: "fixtures" }, () => ({ contents: `
      export const logger = {warn: () => { throw Error("Unexpected delivery failure"); }};
      export const dbAdmin = {collection: () => ({
        doc: () => ({create: async () => {}}),
        where: () => ({limit: () => ({get: async () => ({ empty: true, docs: [] })})})
      })};
    ` }));
  }}],
});
const mod = { exports: {} };
const requests = new AsyncLocalStorage();
const sandbox = {
  module: mod, require: createRequire(import.meta.url), AbortSignal, URL, Buffer, process: { env: settings },
  fetch: async (url, options) => {
    const receipts = requests.getStore();
    assert.ok(receipts, "Unexpected test transport");
    assert.equal(url, "https://graph.facebook.com/v25.0/" + pixel + "/events");
    const body = JSON.parse(options.body);
    assert.deepEqual(Object.keys(body), ["data"]);
    assert.equal(body.data.length, 1);
    const [row] = body.data;
    assert.deepEqual(Object.keys(row).sort(), ["action_source", "event_id", "event_name", "event_source_url", "event_time", "user_data"]);
    assert.equal(row.action_source, "website");
    assert.equal(row.event_source_url, BRAND.origin + "/post");
    assert.ok(Math.abs(Date.now() / 1000 - row.event_time) < 30);
    assert.deepEqual(Object.keys(row.user_data).sort(), ["client_ip_address", "client_user_agent"]);
    assert.equal(row.user_data.client_ip_address, "192.0.2.1");
    assert.ok(!options.body.includes("private-test-marker"));
    receipts.push({name: row.event_name, id: row.event_id});
    return { ok: true, json: async () => ({ events_received: 1 }) };
  },
};
runInNewContext(server.outputFiles[0].text, sandbox);
const { recordOutcome, serveMetaPixelFrame, BRAND } = mod.exports;

const client = await build({
  bundle: true, platform: "browser", write: false, jsx: "automatic",
  alias: { "@": resolve("client/src") },
  // The interactive fixture uses loopback. The offline browser already
  // routes the canonical HTTPS origin to this fixture in memory.
  define: { "process.env.NODE_ENV": '"production"',
    ...(automated ? {} : { "window.location.protocol": '"https:"', "window.location.hostname": JSON.stringify(BRAND.hosts[0]) }),
    "import.meta.env": JSON.stringify({ VITE_FULLSHIFT_ANALYTICS: "on", VITE_META_PIXEL_ID: pixel }) },
  stdin: { resolveDir: process.cwd(), loader: "tsx", contents: `
    import { createRoot } from "react-dom/client";
    import { CookieConsent, openCookieSettings } from "@/components/CookieConsent";
    import { installVisitMetrics, measureResponse, measurementHeaders } from "@/lib/visitMetrics";
    import { CHOICES_CHANGED, currentChoices } from "@/lib/measurementConsent";
    const out = document.querySelector("output");
    const browser = [], api = [];
    const count = (events, name) => events.filter(e => e.name === name).length;
    function update() {
      const c = currentChoices();
      const synced = api.filter(e => browser.some(b => b.name === e.name && b.id === e.id)).length;
      out.textContent = [
        "Analytics " + (c.analytics ? "on" : "off") + " · Meta " + (c.marketing ? "on" : "off"),
        "Pixel frame " + (document.querySelector('iframe') ? "present" : "absent"),
        "PageView " + count(browser, "PageView"),
        ...["JobCheckCompleted", "WaitlistSignup", "CompleteRegistration", "Lead"].map(name =>
          name + " · browser " + count(browser, name) + " · server " + count(api, name)),
        "Matched event names and IDs " + synced + " of " + api.filter(e => e.name !== "WaitlistSignup").length,
      ].join("\\n");
    }
    addEventListener("message", e => {
      if (e.source !== document.querySelector("iframe")?.contentWindow || e.origin !== "null" || !e.data?.sample) return;
      browser.push(e.data.sample);
      update();
    });
    installVisitMetrics();
    createRoot(document.getElementById("preferences")).render(<CookieConsent/>);
    document.getElementById("settings").onclick = openCookieSettings;
    window.addEventListener(CHOICES_CHANGED, update);
    document.getElementById("exercise").onclick = async function(){
      this.disabled = true;
      try {
        for (const action of ["check_failed", "check_completed", "waitlist_joined", "email_requested", "wrong_code", "email_verified", "used_code"]) {
          const response = await fetch("/fixture/" + action, { method: "POST", headers: measurementHeaders(action.startsWith("check_") ? "check" : "conversion") });
          if (["check_failed", "wrong_code", "used_code"].includes(action)) {
            if (response.ok || response.headers.has("X-Fullshift-Conversion")) throw Error("Unexpected conversion on failure");
            continue;
          }
          if (action === "waitlist_joined" && response.headers.has("X-Fullshift-Conversion")) throw Error("Waitlist membership leaked");
          if (!response.ok) throw Error("Local fixture failed");
          api.push(...await response.json());
          measureResponse(response);
          // A UI retry must not generate a second registration.
          if (action === "email_verified") measureResponse(response);
        }
        update();
        document.getElementById("runs").textContent = "Completed examples " + (++runs);
      } finally { this.disabled = false; }
    };
    let runs = 0;
    update();
  ` },
});
const page = `<!doctype html><meta charset="utf-8"><title>Fullshift · Local conversion check</title>
<style>body{max-width:760px;margin:6vh auto;padding:1em;background:#f6f5ef;font:18px/1.5 system-ui;color:#20221f}
h1{letter-spacing:-.04em;margin:0}small{font-weight:650;color:#276456}button{background:white;border:1px solid #bbb;border-radius:8px;padding:12px;font:600 15px system-ui;cursor:pointer;margin-right:10px}
#exercise,.site-button-alt{background:#173c34;color:#fff}output{display:block;font:16px/2 monospace;white-space:pre-wrap;padding:20px;background:white;border-radius:10px;margin:18px 0}
dialog{border:0;border-radius:16px;max-width:600px;padding:24px}dialog::backdrop{background:#0005}.site-dialog-head{display:flex;align-items:center;justify-content:space-between}
fieldset{border:0;padding:0}label{display:block;margin-top:12px}input{width:18px;height:18px}svg{width:18px}aside{margin-top:30px}#runs{font-size:14px}</style>
<small>FULLSHIFT &nbsp; / &nbsp; PRIVATE TEST</small><h1>Website conversions</h1>
<p>Try a failed and a successful job check, a first waitlist signup and a separate legacy code verification. The last confirmation is replayed once. All outcomes are local fixtures.</p>
<output aria-live="polite"></output>
<input type="hidden" name="job" value="private-test-marker job text">
<input type="hidden" name="email" value="private-test-marker@example.invalid">
<button id="settings">Cookie preferences</button><button id="exercise">Run example</button><p id="runs"></p>
<div id="preferences"></div><script src="/app.js"></script>`;

// Swap only the frame's network transport and allowed parent for this local response.
// Keep the real sandbox, message validation, queue and event names. The test policy
// denies external requests even if the SDK implementation changes.
function fixtureFrame(html, res, origin) {
  const original = html.match(/<script>([\s\S]+)<\/script>/)[1];
  const script = original.replace(JSON.stringify(BRAND.origin), JSON.stringify(origin))
    .replace("document.head.appendChild(sdk);", `
      fbq.callMethod = function(method, name, _, opts) {
        if (method === "track" || method === "trackCustom") {
          window.parent.postMessage({sample:{name:name,id:opts.eventID}}, origins[0]);
        }
      };
    `);
  if (script.includes("appendChild(sdk)") || !script.includes(JSON.stringify(origin))) throw Error("Unexpected Pixel frame");
  const hash = createHash("sha256").update(script).digest("base64");
  res.setHeader("Content-Security-Policy", "sandbox allow-scripts; default-src 'none'; frame-ancestors 'self'; script-src 'sha256-" + hash + "'");
  res.end(html.replace(original, script));
}

let origin;
async function fixture(req, res) {
  const method = req.method;
  const path = req.url;
  const end = (status, value = "") => { res.statusCode = status; res.end(value); };
  if (req.headers.host !== new URL(origin).host || (method === "POST" && req.headers.origin !== origin)) return end(403);
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Security-Policy", "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; frame-src 'self'; frame-ancestors 'none'");
  if (path === "/" || path === "/post") {
    res.setHeader("Content-Type", "text/html; charset=utf-8");
    return res.end(page);
  }
  if (path === "/app.js") {
    res.setHeader("Content-Type", "text/javascript");
    return res.end(client.outputFiles[0].contents);
  }
  if (path === "/api/csrf") return end(200, JSON.stringify({ csrfToken: "offline" }));
  if (path === "/api/measurement") return end(204);
  const request = {
    get: (key) => req.headers[key.toLowerCase()], headers: req.headers, ip: "192.0.2.1",
    originalUrl: path, hostname: BRAND.hosts[0],
  };
  if (path === "/measurement/meta-frame") {
    return serveMetaPixelFrame(request, {
      set: obj => { for (const key in obj) res.setHeader(key, obj[key]); },
      setHeader: (key, val) => res.setHeader(key, val), sendStatus: end,
      type() { res.setHeader("Content-Type", "text/html"); return this; },
      send: html => automated ? res.end(html) : fixtureFrame(html, res, origin),
    });
  }
  if (method !== "POST" || !/^\/fixture\/(check_failed|check_completed|waitlist_joined|email_requested|wrong_code|email_verified|used_code)$/.test(path)) return end(404);
  const action = path.split("/").pop();
  if (action === "wrong_code" || action === "used_code") return end(400);
  const api = [];
  requests.run(api, () => recordOutcome(request, { set: (k, v) => res.setHeader(k, v) }, action, randomBytes(16).toString("hex")));
  await new Promise(resolve => setImmediate(resolve));
  res.setHeader("Content-Type", "application/json");
  end(action === "check_failed" ? 503 : 200, JSON.stringify(api));
}

if (automated) {
  // Never serve the unmodified SDK frame on a listening socket.
  origin = BRAND.origin;
  const { checkPixelTransport } = await import("./meta-pixel-transport.mjs");
  await checkPixelTransport({ origin, pixel, sdkDir, fixture, capi });
} else {
  const web = createServer(fixture);
  web.listen(0, host, () => {
    origin = "http://" + host + ":" + web.address().port;
    console.log("Private test in Safari — " + origin + "/post");
  });
}
