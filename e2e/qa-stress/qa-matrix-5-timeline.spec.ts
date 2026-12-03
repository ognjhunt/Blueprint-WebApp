/**
 * Stress test 2026-12-03, matrix part 5: where the time goes between "Post my job" and the first quick question
 * (invariant 7, first question < 3 s; parts 1 and 4 found 3.1 to 3.9 s on some rows). Each case posts one job on the
 * real start form and records, from the post's answer: every request the job page makes (start and end, its kind,
 * tokens left out), the job page's own navigation timing, and when the first question (or the end of the taps) shows.
 * Reads only what the browser already sees; writes `test-results/qa-matrix/_summary/timeline-<run>.json`.
 *   flock /tmp/blueprint-audit-emulators.lock npx -y firebase-tools@13.35.1 emulators:exec --only firestore,storage,auth \
 *     --project demo-blueprint-reliability --config firebase.json \
 *     "npx playwright test --config playwright.qa-matrix.config.ts e2e/qa-stress/qa-matrix-5-timeline.spec.ts --trace off"
 */
import { expect, test, type Request } from "@playwright/test";
import { ORIGIN } from "../helpers/journey";
import { pickSitePlace } from "../helpers/sitePlace";
import { RUN, newWatch, save, siteContext, siteEmailFor, watchPage } from "./qa-matrix-lib";

test.describe.configure({ mode: "serial", timeout: 120_000 });

const CASES = [
  { id: "tl-tote-390", viewport: "390", text: "Move each tote from the end of the conveyor to the cart, about 200 an hour." },
  { id: "tl-tote-1280", viewport: "1280", text: "Move each tote from the end of the conveyor to the cart, about 200 an hour." },
  { id: "tl-mop-390", viewport: "390", text: "Mop the packing hall floor every night after the last shift." },
  { id: "tl-mop-1280", viewport: "1280", text: "Mop the packing hall floor every night after the last shift." },
  { id: "tl-pallet-390", viewport: "390",
    text: "Stack sealed cartons from the end of the packing line onto a wood pallet in a 5-layer pattern. Cartons weigh up to 40 lb, about 300 an hour over two shifts." },
] as const;

const timelines: unknown[] = [];
test.beforeAll(async ({ request }) => {
  expect((await request.post(`${ORIGIN}/api/reliability/job-brief?on=1`)).ok()).toBe(true);
});
test.afterAll(() => { save("_summary", `timeline-${RUN}.json`, timelines); });

for (const item of CASES) {
  test(item.id, async ({ browser }) => {
    const watch = newWatch();
    const { context } = await siteContext(browser, item.viewport, watch);
    const page = await context.newPage();
    watchPage(page, watch);
    await page.goto("/contact/site-operator", { waitUntil: "networkidle" });
    await page.locator("#start-task").fill(item.text);
    await pickSitePlace(page, "Austin, TX", { country: "US", city: "Austin", state: "TX" });
    await page.locator("#start-email").fill(siteEmailFor(item.id));
    const button = page.getByRole("button", { name: "Post my job", exact: true });
    await expect(button).toBeEnabled({ timeout: 30_000 });

    const started = new Map<Request, number>();
    const rows: Array<{ what: string; kind: string; startMs: number; endMs: number | null; failed?: string }> = [];
    let answeredAt = 0;
    const at = () => Date.now() - answeredAt;
    const name = (request: Request) => {
      const url = new URL(request.url());
      return `${request.method()} ${url.origin === ORIGIN ? "" : url.origin}${url.pathname.replace(/[A-Za-z0-9_-]{40,}(?:\.[A-Za-z0-9_-]+)?/g, "<token>")}`;
    };
    context.on("request", request => { if (answeredAt) started.set(request, at()); });
    const close = (request: Request, failed?: string) => {
      const startMs = started.get(request);
      if (startMs === undefined) return;
      rows.push({ what: name(request), kind: request.resourceType(), startMs, endMs: at(), ...(failed ? { failed } : {}) });
    };
    context.on("requestfinished", request => close(request));
    context.on("requestfailed", request => close(request, request.failure()?.errorText ?? "failed"));

    const answered = page.waitForResponse(response => response.request().method() === "POST" && new URL(response.url()).pathname === "/api/inbound-request");
    const pressed = Date.now();
    await button.click();
    await answered;
    answeredAt = Date.now();
    const postMs = answeredAt - pressed;
    await page.waitForURL(/\/capture-upload\/[^?]+\?step=taps$/, { timeout: 30_000, waitUntil: "commit" });
    const committedMs = at();
    const question = page.locator("#dj-taps-question").or(page.locator(".dj-posted h1"))
      .or(page.getByRole("heading", { level: 1, name: "Your job" })).first();
    await expect(question).toBeVisible({ timeout: 30_000 });
    const shownMs = at();
    const shown = (await question.innerText().catch(() => "")).slice(0, 80);
    await page.waitForLoadState("load").catch(() => undefined);
    const navigation = await page.evaluate(() => {
      const entry = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
      const scripts = (performance.getEntriesByType("resource") as PerformanceResourceTiming[])
        .filter(resource => resource.initiatorType === "script" || /\.js(\?|$)/.test(resource.name));
      return entry ? { responseEndMs: Math.round(entry.responseEnd), domInteractiveMs: Math.round(entry.domInteractive),
        domContentLoadedMs: Math.round(entry.domContentLoadedEventEnd), loadMs: Math.round(entry.loadEventEnd),
        scripts: scripts.length, scriptKb: Math.round(scripts.reduce((sum, resource) => sum + (resource.encodedBodySize || 0), 0) / 1024),
        lastScriptEndMs: Math.round(Math.max(0, ...scripts.map(resource => resource.responseEnd))) } : null;
    });
    await page.waitForTimeout(500);
    rows.sort((a, b) => a.startMs - b.startMs);
    const timeline = { id: item.id, viewport: item.viewport, postMs, committedMs, firstShownMs: shownMs, shown, navigation,
      requests: rows.filter(row => row.startMs <= shownMs + 200), watch };
    timelines.push(timeline);
    save(item.id, "timeline.json", timeline);
    await context.close();
  });
}
