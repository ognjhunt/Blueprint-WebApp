// Local-only Safari integration exercise for the website's opt-in measurement path.
// Start from the project root with node scripts/qa/meta-conversion-local.mjs.
// All business outcomes are fixtures. The SDK and Graph API are replaced with
// local collectors. No credentials, live website, Firestore or email are used.
import { build } from "esbuild";
import { createServer } from "node:http";
import { randomBytes, createHash } from "node:crypto";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import { resolve } from "node:path";

const pixel = process.argv.slice(2).find(value => value !== "--browser-only") || "1234567890";
if (!/^[1-9]\d{5,24}$/.test(pixel)) throw Error("Expected only the numeric public Pixel ID.");
const host = "127.0.0.1";
const web = createServer();
const settings = {
  NODE_ENV: "production", FULLSHIFT_META_ENABLED: "1", FULLSHIFT_ANALYTICS: "on",
  META_PIXEL_ID: pixel, VITE_META_PIXEL_ID: pixel,
  ...(process.argv.includes("--browser-only") ? {} : {
    FULLSHIFT_META_CAPI_ENABLED: "1", META_CAPI_ACCESS_TOKEN: "offline-placeholder",
  }),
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
        where: () => ({limit: () => ({get: async () => ({ empty: true })})})
      })};
    ` }));
  }}],
});
const mod = { exports: {} };
const sandbox = {
  module: mod, require: createRequire(import.meta.url), AbortSignal, URL, Buffer, process: { env: settings },
  fetch: async () => { throw Error("External network disabled"); },
};
runInNewContext(server.outputFiles[0].text, sandbox);
const { recordOutcome, serveMetaPixelFrame, BRAND } = mod.exports;

const client = await build({
  bundle: true, platform: "browser", write: false, jsx: "automatic",
  alias: { "@": resolve("client/src") },
  // Only the in-memory test bundle models the canonical HTTPS host on loopback.
  define: { "process.env.NODE_ENV": '"production"', "window.location.protocol": '"https:"',
    "window.location.hostname": JSON.stringify(BRAND.hosts[0]),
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
        ...["JobCheckCompleted", "CompleteRegistration", "Lead"].map(name =>
          name + " · browser " + count(browser, name) + " · server " + count(api, name)),
        "Matched event names and IDs " + synced + " of " + api.length,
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
        for (const action of ["check_completed", "email_requested", "email_verified"]) {
          const response = await fetch("/fixture/" + action, { method: "POST", headers: measurementHeaders() });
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
<p>Simulated job check, code request and verified signup. The last confirmation is replayed once. Nothing leaves this Mac.</p>
<output aria-live="polite"></output>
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
web.on("request", async (req, res) => {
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
      send: html => fixtureFrame(html, res, origin),
    });
  }
  if (method !== "POST" || !/^\/fixture\/(check_completed|email_requested|email_verified)$/.test(path)) return end(404);
  const action = path.split("/").pop();
  const api = [];
  const capture = async (url, options) => {
    const body = JSON.parse(options.body);
    if (url !== "https://graph.facebook.com/v25.0/" + pixel + "/events" || body.data.length !== 1) throw Error("Unexpected test envelope");
    const [row] = body.data;
    if (Object.keys(row.user_data).sort().join(",") !== "client_ip_address,client_user_agent") throw Error("Unexpected test fields");
    api.push({name: row.event_name, id: row.event_id});
    return { ok: true, json: async () => ({ events_received: 1 }) };
  };
  sandbox.fetch = capture;
  recordOutcome(request, { set: (k, v) => res.setHeader(k, v) }, action, randomBytes(16).toString("hex"));
  await new Promise(resolve => setImmediate(resolve));
  res.setHeader("Content-Type", "application/json");
  end(200, JSON.stringify(api));
});
web.listen(0, host, () => {
  origin = "http://" + host + ":" + web.address().port;
  console.log("Private test in Safari — " + origin + "/post");
});
