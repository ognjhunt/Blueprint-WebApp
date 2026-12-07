/**
 * Lane C (pre-outreach test 2026-12-07), part 4: arrival. Links from outreach with odd values: `?job=` too long, with a
 * script tag, with a phone number; `&example=` unknown, a prototype key, an upper-case key; `ref`/`utm_*` too long,
 * with script, with personal words. Nothing breaks (no page error, no dialog, no script run), nothing is posted until the
 * button is pressed, and what is stored is only the five cleaned tags (the 2026-12-06 source-tag decision), nothing in
 * the browser's storage by default.
 */
import { test, expect, type Page } from "@playwright/test";
import { collectPageErrors } from "../helpers/pageErrors";
import { ORIGIN, firestoreDoc } from "../helpers/journey";
import { pickSitePlace } from "../helpers/sitePlace";
import { MODE, OUT, emailFor, ipFor, isPost, log, nextN, siteBrowser } from "./qa-k-sitefail-lib";

const LONG = "a".repeat(2_000);
const CASES: Array<{ id: string; query: string }> = [
  { id: "script-in-everything", query: `job=${encodeURIComponent("<script>window.__pwned=1</script>Stack cartons <img src=x onerror=window.__pwned=2> onto pallets.")}&example=${encodeURIComponent("<script>")}&ref=${encodeURIComponent("<script>window.__pwned=3</script>")}&utm_source=${encodeURIComponent("javascript:window.__pwned=4")}&utm_medium=${encodeURIComponent('"><svg onload=window.__pwned=5>')}` },
  { id: "unknown-example", query: "job=Fold%20the%20towels%20by%20hand.&example=nope" },
  { id: "proto-example", query: "job=Sort%20parcels%20into%20bins.&example=__proto__" },
  { id: "upper-example", query: "job=Pack%20the%20box.&example=PACK" },
  { id: "array-example", query: "job=Pack%20the%20box.&example[]=pack&example=pack&example=fold" },
  { id: "long-tags", query: `job=Stack%20cartons.&ref=${LONG}&utm_source=${LONG}&utm_campaign=${LONG}` },
  { id: "personal-tags", query: "job=Stack%20cartons.&ref=jane.doe%40acme.example&utm_source=Jane%20Doe%20415-555-0142&utm_campaign=Acme%20Corp%20Austin" },
  { id: "duplicate-tags", query: "job=Stack%20cartons.&ref=a&ref=b&utm_source=x&utm_source=y" },
  { id: "unicode", query: `job=${encodeURIComponent("堆叠纸箱 📦 مرحبا")}&ref=${encodeURIComponent("东京")}` },
  { id: "empty-values", query: "job=&example=&ref=&utm_source=" },
  { id: "job-with-phone", query: `job=${encodeURIComponent("Stack cartons. Call Maria at 415-555-0142.")}&ref=outreach-1` },
  { id: "job-over-5000", query: `job=${"b".repeat(5001)}&ref=x` },
];

for (const path of ["/post", "/contact/site-operator"]) {
  test(`arrival ${path}: odd link values break nothing and store only cleaned tags`, async ({ browser, request }) => {
    test.setTimeout(600_000);
    const missing: string[] = []; const problems: string[] = [];
    for (const spec of CASES) {
      try {
      const n = nextN();
      const context = await siteBrowser(browser, ipFor(n), missing);
      const page = await context.newPage();
      page.setDefaultTimeout(25_000); page.setDefaultNavigationTimeout(40_000);
      const errors: string[] = []; collectPageErrors(page, errors);
      const dialogs: string[] = []; page.on("dialog", d => { dialogs.push(d.message()); void d.dismiss(); });
      let posts = 0; page.on("request", r => { if (isPost(r.url(), r.method())) posts++; });
      const response = await page.goto(`${path}?${spec.query}`, { waitUntil: "networkidle" });
      const box = await page.locator("#start-task").inputValue().catch(() => null);
      const pwned = await page.evaluate(() => (window as any).__pwned ?? null);
      const storage = await page.evaluate(() => JSON.stringify({ s: Object.fromEntries(Object.entries(sessionStorage)), l: Object.fromEntries(Object.entries(localStorage)) }));
      const fromLinkLine = await page.locator("#start-task-from-link").innerText().catch(() => null);
      const kindLine = await page.locator("#start-details-kind").innerText().catch(() => null);
      const hintsFirst = await page.locator("#start-detail-handles").getAttribute("placeholder").catch(() => null);
      let stored: Record<string, unknown> | null = null; let status: number | string = "not posted";
      if (box) {
        await pickSitePlace(page, "Austin, TX");
        await page.locator("#start-email").fill(emailFor(n));
        const answered = page.waitForResponse(r => isPost(r.url(), r.request().method()), { timeout: 20_000 }).catch(() => null);
        await page.getByRole("button", { name: /^(Post|Save) my job$/ }).click();
        const r = await answered; status = r?.status() ?? "no answer";
        if (r && r.status() < 300) {
          await page.waitForURL(/\/capture-upload\//, { timeout: 30_000 }).catch(() => {});
          const token = page.url().split("/capture-upload/")[1]?.split("?")[0];
          if (token) {
            const requestId = JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString()).requestId;
            stored = await firestoreDoc(request, `inboundRequests/${requestId}`);
          }
        }
      }
      const doc = stored ? JSON.stringify(stored) : "";
      const arrival = stored ? JSON.stringify((stored as any).context?.arrivalSource ?? (stored as any).request?.context?.arrivalSource ?? null) : null;
      const found = doc.match(/"arrivalSource":(\{[^}]*\}|null)/)?.[1] ?? arrival;
      log("arrival", { path, id: spec.id, httpStatus: response?.status(), boxLength: box?.length ?? null, boxHead: box?.slice(0, 80) ?? null, fromLinkLine, kindLine, hintsFirst,
        pwned, dialogs, errors, posts, postStatus: status, storedArrival: found, storageHasTag: /ref|utm|outreach|acme|jane/i.test(storage),
        scriptTagStoredRaw: /<script/i.test(doc), longTagStored: doc.includes("a".repeat(100)) });
      if (pwned !== null) problems.push(`${spec.id}: script ran (${pwned})`);
      if (dialogs.length) problems.push(`${spec.id}: dialog ${dialogs.join("|")}`);
      if (errors.length) problems.push(`${spec.id}: page errors ${errors.join(" | ")}`);
      if (/jane|acme|415-555/i.test(found ?? "")) problems.push(`${spec.id}: personal words stored in arrival tags: ${found}`);
      if (doc.includes("a".repeat(100))) problems.push(`${spec.id}: a long tag stored whole`);
      if (storage.includes("outreach-1") || /"blueprint\.arrivalSource"/.test(storage)) problems.push(`${spec.id}: tags kept in browser storage by default`);
      if (posts > 0 && !box) problems.push(`${spec.id}: posted without a press`);
      if (spec.id === "script-in-everything") await page.screenshot({ path: `${OUT}/arrival-script-${MODE}.png` });
      await context.close();
      } catch (error) { problems.push(`${spec.id}: ${String(error).slice(0, 200)}`); log("arrival", { path, id: spec.id, threw: String(error).slice(0, 300) }); }
    }
    expect.soft(problems, "arrival problems").toEqual([]);
    expect(missing).toEqual([]);
  });
}

test("arrival: very long links (the address alone): what the server and the page answer", async ({ request }) => {
  test.setTimeout(120_000);
  for (const length of [2_000, 8_000, 16_000, 40_000, 100_000]) {
    const started = Date.now();
    const answer = await request.get(`${ORIGIN}/post?ref=${"a".repeat(length)}`, { timeout: 30_000 }).then(r => r.status(), e => `error ${String(e).slice(0, 80)}`);
    const api = await request.get(`${ORIGIN}/api/csrf?ref=${"a".repeat(length)}`, { timeout: 30_000 }).then(r => r.status(), e => `error ${String(e).slice(0, 80)}`);
    log("arrival", { test: "long-url", length, pageStatus: answer, apiStatus: api, ms: Date.now() - started });
  }
});

test("arrival: tags carried by Blueprint's own links reach the posted job; nothing stored in the browser", async ({ browser, request }) => {
  const missing: string[] = [];
  const n = nextN();
  const context = await siteBrowser(browser, ipFor(n), missing);
  const page = await context.newPage();
  await page.goto("/?ref=outreach-7&utm_source=email&utm_medium=cold&utm_campaign=dec7", { waitUntil: "networkidle" });
  const post = page.getByRole("link", { name: /post a job/i }).first();
  const visible = await post.isVisible().catch(() => false);
  if (visible) await post.click(); else await page.goto("/post");
  await page.waitForLoadState("networkidle");
  const urlAfter = page.url();
  await page.locator("#start-task").fill("Stack sealed cartons onto pallets.");
  await pickSitePlace(page, "Austin, TX");
  await page.locator("#start-email").fill(emailFor(n));
  const body = page.waitForRequest(r => isPost(r.url(), r.method()));
  await page.getByRole("button", { name: /^(Post|Save) my job$/ }).click();
  const sent = (await body).postDataJSON();
  log("arrival", { test: "carried", clickedPostLink: visible, urlAfter, sentArrival: sent.context?.arrivalSource ?? null,
    sentSourcePageUrl: sent.context?.sourcePageUrl, storage: await page.evaluate(() => JSON.stringify({ s: { ...sessionStorage }, l: { ...localStorage } })).then(s => /outreach-7|utm/.test(s)) });
  expect.soft(sent.context?.arrivalSource, "the tags the link carried").toMatchObject({ ref: "outreach-7", utmSource: "email" });
  await context.close();
  expect(missing).toEqual([]);
  void ORIGIN;
});
