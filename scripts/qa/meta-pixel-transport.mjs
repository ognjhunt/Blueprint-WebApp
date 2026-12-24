// Called by meta-conversion-local.mjs --verify or --sdk-dir. All HTTP
// responses are local fixtures. Saved vendor scripts are optional.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium, expect } from "@playwright/test";

async function localResponse(fixture, request, url) {
  const response = { status: 200, headers: {} };
  await fixture({ method: request.method(), url: url.pathname,
    headers: { ...request.headers(), host: url.host } }, {
    setHeader(key, value) { response.headers[key] = value; },
    set statusCode(value) { response.status = value; },
    end(body) { response.body = body instanceof Uint8Array ? Buffer.from(body) : body; },
  });
  return response;
}

// CI can exercise the same frame and receiver without a cached vendor script.
const fixtureSdk = `
  (() => {
    let pixel;
    const receive = (method, name, data, options) => {
      if (method === "init") pixel = name;
      if (method !== "track" && method !== "trackCustom") return;
      const query = new URLSearchParams({id: pixel, ev: name, dl: location.href, eid: options.eventID});
      new Image().src = "https://www.facebook.com/tr/?" + query;
    };
    window.fbq.callMethod = receive;
    for (const args of window.fbq.queue) receive(...args);
  })();
`;

export async function checkPixelTransport({ origin, pixel, sdkDir, fixture, capi }) {
  const scripts = new Map([["/en_US/fbevents.js", fixtureSdk]]);
  if (sdkDir) {
    scripts.set("/en_US/fbevents.js", await readFile(join(sdkDir, "fbevents.js")));
    scripts.set("/signals/config/" + pixel, await readFile(join(sdkDir, pixel + ".js")));
  }
  const browser = await chromium.launch({ headless: !sdkDir, executablePath: process.env.CHROMIUM_PATH || undefined });
  try {
    // A person's browser: a driven or headless one is counted as automated and sends no advertising event.
    const context = await browser.newContext({ offline: true, serviceWorkers: "block",
      userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36" });
    await context.addInitScript(() => Object.defineProperty(navigator, "webdriver", { get: () => false }));
    context.setDefaultTimeout(8000);
    const events = [], serverEvents = [], unexpected = [];
    let frames = 0, loads = 0, analytics = 0;
    await context.route("**/*", async route => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin === origin) {
        if (url.pathname === "/measurement/meta-frame") {
          frames++;
          if (url.search || request.headers().referer) unexpected.push("query or referrer on frame");
        }
        if (url.pathname === "/api/measurement") analytics++;
        const result = await localResponse(fixture, request, url);
        if (url.pathname.startsWith("/fixture/") && result.body) serverEvents.push(...JSON.parse(result.body));
        return route.fulfill(result);
      }
      // Validate all vendor traffic, including the SDK configuration request.
      const headers = await request.allHeaders();
      const fields = [url.href, request.postData() || "", ...Object.values(headers)].join(" ");
      if (fields.includes("private-test-marker") || headers.cookie) unexpected.push("private field on vendor request");
      if (url.origin === "https://connect.facebook.net" && scripts.has(url.pathname)) {
        loads++;
        return route.fulfill({ contentType: "application/javascript", body: scripts.get(url.pathname) });
      }
      if (url.origin === "https://www.facebook.com" && url.pathname === "/tr/") {
        const params = new URLSearchParams(url.search);
        new URLSearchParams(request.postData() ?? "").forEach((v, k) => params.set(k, v));
        events.push({ params, referrer: headers.referer });
        return route.fulfill({ status: 204 });
      }
      unexpected.push(url.hostname);
      return route.abort();
    });

    const page = await context.newPage();
    const url = origin + "/post?utm_source=meta&utm_medium=paid_social&utm_content=991122334455667788&fbclid=private-test-marker";
    await page.goto(url);
    const run = async n => {
      await page.getByRole("button", { name: "Run example" }).click();
      await expect(page.locator("#runs")).toHaveText("Completed examples " + n);
    };
    const preferences = async (website, marketing) => {
      await page.getByRole("button", { name: "Cookie preferences" }).click();
      await page.getByRole("checkbox", { name: /Website analytics/ }).setChecked(website);
      await page.getByRole("checkbox", { name: /Meta advertising/ }).setChecked(marketing);
      await page.getByRole("button", { name: "Save preferences" }).click();
    };
    const names = () => events.map(({ params }) => params.get("ev"));
    await page.getByRole("button", { name: "Decline", exact: true }).click();
    await run(1);
    assert.deepEqual([frames, loads, events.length, serverEvents.length, analytics], [0, 0, 0, 0, 0]);

    await preferences(true, false);
    await run(2);
    assert.ok(analytics > 0);
    assert.deepEqual([frames, loads, events.length, serverEvents.length], [0, 0, 0, 0]);
    await preferences(false, true);
    const startMarketingOnly = analytics;
    await expect.poll(names).toEqual(["PageView"]);
    await expect(page.locator('iframe[title="Advertising measurement"]')).toHaveAttribute("sandbox", "allow-scripts");
    const conversions = ["JobCheckCompleted", "CompleteRegistration"];
    let expected = ["PageView", ...conversions];
    await run(3);
    await expect.poll(names).toEqual(expected);
    assert.equal(analytics, startMarketingOnly);

    await preferences(true, true);
    const savedChoices = await page.evaluate(() => localStorage.getItem("fullshift.measurement.preferences.v1"));
    assert.equal(JSON.parse(savedChoices).marketing, true);
    await run(4);
    expected = [...expected, ...conversions];
    await expect.poll(names).toEqual(expected);
    const pairs = events.filter(({ params }) => conversions.includes(params.get("ev")))
      .map(({ params }) => ({ name: params.get("ev"), id: params.get("eid") }));
    function verifyServer() {
      const waitlist = serverEvents.filter(e => e.name === "WaitlistSignup");
      assert.equal(waitlist.length, capi ? 2 : 0);
      assert.equal(new Set(waitlist.map(e => e.id)).size, waitlist.length);
      assert.ok(waitlist.every(e => /^[a-f0-9]{40}$/.test(e.id) && !pairs.some(p => p.id === e.id)));
      assert.deepEqual(serverEvents.filter(e => e.name !== "WaitlistSignup"), capi ? pairs : []);
    }
    verifyServer();

    // Refresh starts a new page load. The prior confirmations must stay consumed.
    await page.reload();
    expected.push("PageView");
    await expect.poll(names).toEqual(expected);
    await preferences(false, false);
    await expect(page.locator('iframe[title="Advertising measurement"]')).toHaveCount(0);
    await run(1);
    assert.equal(frames, 2);
    assert.deepEqual(names(), expected);
    verifyServer();
    // Restore a saved affirmative choice, then reload under each browser
    // privacy signal. The privacy override must win before startup.
    await page.close();
    const beforePrivacy = analytics;
    for (const signal of ["globalPrivacyControl", "doNotTrack"]) {
      const isolated = await context.newPage();
      await isolated.addInitScript(({ signal, savedChoices, origin }) => {
        if (location.origin !== origin) return;
        Object.defineProperty(navigator, signal, { value: signal === "doNotTrack" ? "1" : true });
        localStorage.setItem("fullshift.measurement.preferences.v1", savedChoices);
      }, { signal, savedChoices, origin });
      await isolated.goto(url);
      await isolated.getByRole("button", { name: "Run example" }).click();
      await expect(isolated.locator("#runs")).toHaveText("Completed examples 1");
      await isolated.close();
    }
    assert.equal(frames, 2);
    assert.equal(analytics, beforePrivacy);
    assert.deepEqual(names(), expected);
    verifyServer();
    assert.deepEqual(unexpected, []);
    for (const { params, referrer } of events) {
      assert.equal(params.get("id"), pixel);
      assert.equal(params.get("dl"), origin + "/measurement/meta-frame");
      assert.ok(!referrer && !params.get("rl"));
      assert.match(params.get("eid") ?? "", /^(?:[\da-f]{40}|[\da-f-]{36})$/i);
      assert.ok(![...params.keys()].some(key => key.startsWith("ud[")) && !params.has("fbc") && !params.has("fbp"));
    }
    assert.equal(new Set(events.map(({ params }) => params.get("eid"))).size, expected.length);
    console.log("Offline " + (sdkDir ? "cached" : "fixture") + " SDK passed: decline, analytics only, marketing only, both, refresh, withdrawal. " +
      events.length + " browser events; " + serverEvents.length + " local server events.");
  } finally {
    await browser.close();
  }
}
