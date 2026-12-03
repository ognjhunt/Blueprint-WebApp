// Probe (stress test 2026-12-03, known gaps): a signed-in visitor's start form and /contact/robot-team when the sign-in
// is found after the page drew. Run against a production build made with placeholder Firebase settings
// (VITE_FIREBASE_API_KEY=probe-key ...) served by `BLUEPRINT_E2E=1 BLUEPRINT_E2E_STATIC=1 PORT=4191 npx tsx server/index.ts`:
//   node e2e/qa-stress/qa-probe-auth-late.mjs [outDir]
// Firebase's network is refused (network-request-failed), so a held session stays signed in as Firebase keeps it offline.
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const BASE = process.env.PROBE_BASE || "http://127.0.0.1:4191";
const OUT = process.argv[2] || "test-results/qa-probe-auth-late";
fs.mkdirSync(OUT, { recursive: true });
const KEY = "firebase:authUser:probe-key:[DEFAULT]";
const b64 = value => Buffer.from(JSON.stringify(value)).toString("base64url");
const now = Math.floor(Date.now() / 1000);
const jwt = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({ iss: "https://securetoken.google.com/probe-project", aud: "probe-project",
  auth_time: now, user_id: "probe-uid", sub: "probe-uid", iat: now, exp: now + 3600, email: "site-probe@example.test",
  email_verified: true, firebase: { identities: {}, sign_in_provider: "password" } })}.c2ln`;
const USER = { uid: "probe-uid", email: "site-probe@example.test", emailVerified: true, isAnonymous: false,
  providerData: [{ providerId: "password", uid: "site-probe@example.test", displayName: null, email: "site-probe@example.test",
    phoneNumber: null, photoURL: null }],
  stsTokenManager: { refreshToken: "probe-refresh", accessToken: jwt, expirationTime: Date.now() + 3600_000 },
  createdAt: "1700000000000", lastLoginAt: "1700000000000", apiKey: "probe-key", appName: "[DEFAULT]" };
const TYPED = "Move totes from the conveyor to the cart, about 200 an hour.";

async function contextWith(browser, where) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, baseURL: BASE });
  // Firebase's own services: refused, as offline (the held user stays; `reloadAndSetCurrentUserOrClear`).
  await context.route(/googleapis\.com|firebaseio\.com|gstatic\.com|google-analytics|googletagmanager/, route => route.abort("failed"));
  if (where === "local") await context.addInitScript(([key, user]) => { localStorage.setItem(key, JSON.stringify(user)); }, [KEY, USER]);
  if (where === "indexeddb") await context.addInitScript(([key, user]) => {
    // Firebase's IndexedDB persistence: database firebaseLocalStorageDb, store firebaseLocalStorage, keyPath fbase_key.
    const open = indexedDB.open("firebaseLocalStorageDb", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("firebaseLocalStorage", { keyPath: "fbase_key" });
    open.onsuccess = () => {
      const tx = open.result.transaction("firebaseLocalStorage", "readwrite");
      tx.objectStore("firebaseLocalStorage").put({ fbase_key: key, value: user });
      tx.oncomplete = () => open.result.close();
    };
  }, [KEY, USER]);
  return context;
}

async function shape(page) {
  return page.evaluate(() => ({
    h1: [...document.querySelectorAll("h1")].map(h => h.textContent?.trim()).filter(Boolean),
    mains: document.querySelectorAll("main").length,
    forms: document.querySelectorAll("form[aria-label='Start a job']").length,
    task: (document.querySelector("#start-task") || {}).value ?? null,
    rootChildren: document.getElementById("root")?.children.length ?? 0,
  }));
}

const results = {};
const browser = await chromium.launch();
async function run(name, fn) {
  const errors = [];
  try { results[name] = await fn(errors); } catch (error) { results[name] = { error: String(error).slice(0, 400) }; }
  results[name].consoleErrors = errors.slice(0, 10);
}
const watch = (page, errors) => page.on("console", m => { if (m.type() === "error" && !/googleapis|ERR_FAILED|firestore/i.test(m.text())) errors.push(m.text().slice(0, 200)); });

for (const where of ["none", "local", "indexeddb"]) {
  // A: the start form, loaded directly; typed in at once; then the sign-in is found.
  await run(`A-direct-${where}`, async errors => {
    const context = await contextWith(browser, where);
    const page = await context.newPage(); watch(page, errors);
    await page.goto("/contact/site-operator", { waitUntil: "domcontentloaded" });
    await page.locator("#start-task").waitFor();
    await page.locator("#start-task").click();
    await page.keyboard.type(TYPED, { delay: 5 });
    const typedAt = await shape(page);
    await page.waitForTimeout(6000);
    const after = await shape(page);
    await page.screenshot({ path: path.join(OUT, `A-direct-${where}.png`), fullPage: true });
    await context.close();
    return { typedAt, after, kept: after.task === TYPED };
  });
  // B: the home page first, then its link to the start form (a client-side move), typed in at once.
  await run(`B-from-home-${where}`, async errors => {
    const context = await contextWith(browser, where);
    const page = await context.newPage(); watch(page, errors);
    await page.goto("/", { waitUntil: "domcontentloaded" });
    await page.locator('a[href="/contact/site-operator"]').first().click();
    await page.locator("#start-task").waitFor();
    await page.locator("#start-task").click();
    await page.keyboard.type(TYPED, { delay: 5 });
    const typedAt = await shape(page);
    await page.waitForTimeout(6000);
    const after = await shape(page);
    await page.screenshot({ path: path.join(OUT, `B-from-home-${where}.png`), fullPage: true });
    await context.close();
    return { typedAt, after, kept: after.task === TYPED };
  });
  // D: /contact/robot-team, loaded directly: one page, never a second copy under the first.
  await run(`D-robot-team-${where}`, async errors => {
    const context = await contextWith(browser, where);
    const page = await context.newPage(); watch(page, errors);
    await page.goto("/contact/robot-team", { waitUntil: "domcontentloaded" });
    const early = await shape(page);
    await page.waitForTimeout(6000);
    const after = await shape(page);
    await page.screenshot({ path: path.join(OUT, `D-robot-team-${where}.png`), fullPage: true });
    await context.close();
    return { early, after };
  });
}
await browser.close();
fs.writeFileSync(path.join(OUT, "results.json"), JSON.stringify(results, null, 2));
console.log(JSON.stringify(results, null, 1));
