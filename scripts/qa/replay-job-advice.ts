// Replay a single synthetic benchmark arm against a local production build.
// Chromium has no network access to the site, provider, database or email.
import { chromium, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve, sep } from "node:path";
import { ADVICE_VERSION, type JobAdvice } from "../../client/src/lib/jobAdvice";
import { requestSchema } from "../../server/utils/taskUpdateInput";
import { scenarios, type Scenario } from "./job-advice-cases";
import { prepare } from "./job-advice-benchmark";

const root = resolve("dist/public");
const origin = "http://127.0.0.1:4173";
type Row = { id: string; advice?: JobAdvice; error?: string };
const rows: Row[] = readFileSync(process.argv[2], "utf8").trim().split("\n").map(x => JSON.parse(x));
const responses = new Map(rows.map(r => [r.id, r]));
if (rows.length !== scenarios.length || scenarios.some(s => !responses.has(s.id))) throw Error("Expected one complete single-model run");
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE });
async function replay(s: Scenario) {
  const { task } = prepare(s);
  const { advice } = responses.get(s.id)!;
  const page = await browser.newPage({ serviceWorkers: "block", viewport: { width: s.id === "dallas" ? 390 : 1280, height: 900 } });
  page.setDefaultTimeout(12000);
  try {
    const writes: { path: string; body: any }[] = [];
    await page.addInitScript(() => localStorage.setItem("blueprint_cookie_consent", JSON.stringify({ necessary: true, analytics: false, marketing: false })));
    await page.route("**/*", async route => {
      const req = route.request(), url = new URL(req.url()), path = url.pathname;
      if (url.origin !== origin) return route.abort();
      if (req.method() === "POST") {
        writes.push({ path, body: req.postDataJSON() });
        if (path === "/api/job-check") return route.fulfill({ status: advice ? 200 : 503, json: advice ?? {} });
        return route.fulfill({ json: { ok: true } });
      }
      if (path === "/api/csrf") return route.fulfill({ json: { csrfToken: "synthetic-csrf" } });
      if (path.startsWith("/api/")) return route.fulfill({ json: { companies: [], items: [], questions: [] } });
      if (!["document", "script", "stylesheet", "font"].includes(req.resourceType())) return route.abort();
      const file = resolve(root, "." + (path === "/" ? "/index.html" : path));
      if (!file.startsWith(root + sep)) return route.abort();
      return route.fulfill({ path: file });
    });
    await page.goto(origin);
    await page.locator(".pp-hero textarea").fill(s.words);
    await page.getByRole("button", { name: "Check my job", exact: true }).click();
    await expect(page.locator("#start-task")).toHaveValue(s.words);
    expect(new URL(page.url()).search).toBe("");
    if (s.selectedPriority) {
      const labels = { quality: "Quality", output: "More output", cost: "Lower cost", nights: "Cover nights", staffing: "Staffing" };
      await page.getByRole("button", { name: labels[s.selectedPriority], exact: true }).click();
    }
    if (s.answer) await page.locator(".dj-follow select").selectOption({ label: s.answer });
    if (s.overrides?.perHour) await page.locator("#start-per-hour").fill(String(s.overrides.perHour));
    await expect(page.locator("#ai-task")).toHaveText(task);
    expect(writes).toHaveLength(0);
    await page.getByRole("button", { name: "Check these steps with AI" }).click();
    await expect(page.locator(".dj-advice")).toContainText(advice ? advice.test ?? "AI found the steps" : "Try AI again");
    expect(writes).toEqual([{ path: "/api/job-check", body: { consent: ADVICE_VERSION, task } }]);
    await page.getByLabel("Email for updates").fill("updates@example.test");
    await page.getByRole("button", { name: /Confirm this task/ }).click();
    await page.getByLabel("Verification code").fill("123456");
    const saved = requestSchema.parse(writes[1].body);
    expect([saved.task, saved.context].filter(Boolean).join(" ")).toBe(task);
    if (advice?.facts && !advice.uncertain) {
      expect(saved.kind).toBe(advice.kind);
      expect(saved.requirements).toMatchObject(advice.facts);
    }
    if (s.id === "dallas") {
      expect(saved.state).toBe("TX");
      expect(saved.criterion).toMatchObject({ barrier: "price", maximum: { value: 35 }, minimum: { value: 112.5 } });
      await expect(page.locator(".dj-answer")).toContainText("50.0%");
      await expect(page.locator("#start-pay")).toHaveValue("22");
    }
    await page.getByRole("button", { name: "Verify my email" }).click();
    await expect(page.getByText("Email verified")).toBeVisible();
    expect(writes.map(w => w.path)).toEqual(["/api/job-check", "/api/task-updates/request", "/api/task-updates/verify"]);
    expect(writes[2].body.request).toEqual(writes[1].body);
    console.log(JSON.stringify({ id: s.id, mode: advice ? "reviewed" : "local fallback", categoryCorrect: saved.kind === s.kind }));
  } catch (err) {
    console.error(s.id, String(err).slice(0, 500));
    process.exitCode = 1;
  } finally { await page.close(); }
}
try {
  const queue = scenarios.filter(s => !process.argv[3] || process.argv.slice(3).includes(s.id));
  await Promise.all([0, 1].map(async () => {
    for (let item = queue.shift(); item; item = queue.shift()) await replay(item);
  }));
} finally { await browser.close(); }
