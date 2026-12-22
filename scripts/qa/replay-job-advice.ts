import { digest } from "./job-advice-scorecard";
// Replay a single synthetic benchmark arm against a local production build.
// Chromium has no network access to the site, provider, database or email.
import { calculatorMisses, type Calculator } from "./job-advice-quality";
import { chromium, expect } from "@playwright/test";
import { readFileSync } from "node:fs";
import { resolve, sep } from "node:path";
import { ADVICE_VERSION, type JobAdvice } from "../../client/src/lib/jobAdvice";
import { jobHeadline, MATCH_HEADING } from "../../client/src/lib/taskUpdates";
import { currentDemos } from "../../client/src/data/jobDemos";
import { requestSchema } from "../../server/utils/taskUpdateInput";
import { casesFor, type Scenario } from "./job-advice-cases";
import { prepare, reviewMisses } from "./job-advice-benchmark";

const root = resolve(process.env.JOB_REPLAY_BUILD || "dist/public");
const origin = "http://127.0.0.1:4173";
type Row = { scenario?: string; suite?: string; model?: string; group?: string; id: string; advice?: JobAdvice; error?: string };
const rows: Row[] = readFileSync(process.argv[2], "utf8").trim().split("\n").map(x => JSON.parse(x));
const suite = rows[0].suite ?? "full";
const scenarios = casesFor(suite);
if (rows.some(r => (r.suite ?? "full") !== suite || r.group !== rows[0].group || r.model !== rows[0].model))
  throw Error("Mixed runs");
const responses = new Map(rows.map(r => [r.id, r]));
if (rows.length !== scenarios.length || scenarios.some(s => !responses.has(s.id))) throw Error("Expected one complete single-model run");
for (const scenario of scenarios) {
  const recorded = responses.get(scenario.id)?.scenario;
  if (recorded && recorded !== digest(scenario)) throw Error("Changed scenario " + scenario.id);
}
const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE });
async function replay(s: Scenario) {
  const { task, matchingTask } = prepare(s);
  const ceiling = s.expected?.ceiling;
  const requested = s.expected?.targetPace;
  const beyond = ceiling && requested && ceiling < requested * (s.expected?.periodHours ?? 1);
  const required = beyond ? undefined : requested;
  const edited = !!(s.answer || s.selectedPriority || s.overrides);
  const original = edited ? prepare({ ...s, answer: undefined, selectedPriority: undefined, overrides: undefined }).task : task;
  const { advice } = responses.get(s.id)!;
  const missed = reviewMisses(s, advice);
  let visible: { answer: string; diagram: unknown } | undefined;
  let calculator: Calculator | undefined;
  function finish(mode: string) {
    console.log(JSON.stringify({ suite, id: s.id, mode, missed, visible, calculator, attempt: digest(responses.get(s.id)) }));
    if (missed.length) process.exitCode = 1;
  }
  const page = await browser.newPage({ serviceWorkers: "block", viewport: { width: 390, height: 900 } });
  page.setDefaultTimeout(12000);
  try {
    const writes: { path: string; body: any }[] = [];
    await page.addInitScript(() => localStorage.setItem("blueprint_cookie_consent", JSON.stringify({ necessary: true, analytics: false, marketing: false })));
    await page.route("**/*", async route => {
      const req = route.request(), url = new URL(req.url()), path = url.pathname;
      if (url.origin !== origin) return route.abort();
      if (req.method() === "POST") {
        writes.push({ path, body: req.postDataJSON() });
        // A recorded answer with a correction belongs only to the edited job.
        if (path === "/api/job-check" && edited && writes.length === 1) return route.fulfill({ status: 503 });
        if (path === "/api/job-check") return route.fulfill({ status: advice ? 200 : 503, json: advice ?? {} });
        return route.fulfill({ json: { ok: true } });
      }
      if (path === "/api/csrf") return route.fulfill({ json: { csrfToken: "synthetic-csrf" } });
      if (path.startsWith("/api/")) return route.fulfill({ json: { companies: [], items: [], questions: [] } });
      if (!["document", "script", "stylesheet", "font"].includes(req.resourceType()) && !path.startsWith("/job-examples/")) return route.abort();
      const file = resolve(root, "." + (path === "/" ? "/index.html" : path));
      if (!file.startsWith(root + sep)) return route.abort();
      return route.fulfill({ path: file });
    });
    await page.goto(origin, { waitUntil: "load" });
    await page.locator(".pp-hero textarea").fill(s.words);
    expect(writes).toHaveLength(0);
    await page.getByRole("button", { name: "Check my job", exact: true }).click();
    await expect(page.locator("#start-task")).toHaveValue(s.words);
    expect(new URL(page.url()).search).toBe("");
    const check = (text: string) => ({ path: "/api/job-check", body: { consent: ADVICE_VERSION, task: text } });
    await expect.poll(() => writes).toEqual([check(original)]);
    if (edited) {
      await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
      await page.getByRole("button", { name: "Edit job", exact: true }).click();
      expect(task.startsWith(original)).toBe(true);
      await page.locator("#start-task").fill(s.words + "\n" + task.slice(original.length).trim());
      await page.getByRole("button", { name: "Check my job", exact: true }).click();
    }
    if (advice?.facts) await expect(page.locator(".dj-result h1")).toBeVisible();
    else await expect(page.locator(".dj-advice")).toContainText("Try again");
    if (advice?.approach) await expect(page.locator(".dj-advice")).toContainText(advice.approach);
    if (advice?.limitation) await expect(page.locator(".dj-advice")).toContainText(advice.limitation);
    const checks = edited ? [check(original), check(task)] : [check(task)];
    expect(writes).toEqual(checks);
    if (advice?.uncertain && advice.question && !advice.facts?.steps.length) {
      await expect(page.getByLabel(advice.question)).toBeVisible();
      await expect(page.locator(".dj-availability")).toBeHidden();
      if (s.expected) missed.push("unexpected clarification");
      finish("clarification");
      return;
    }
    await expect(page.locator(".dj-watch-updates .dj-update-address button, .dj-result-updates > summary")).toBeVisible();
    const direct = await page.locator(".dj-watch-updates").isVisible();
    const cta = page.locator(direct ? ".dj-update-address button" : ".dj-result-updates > summary");
    await expect(cta).toBeVisible();
    if (direct) {
      await expect(page.locator(".dj-result h1")).toHaveText(jobHeadline(advice, !!beyond) ?? MATCH_HEADING);
      if (advice?.focus) await expect(page.locator(".dj-match-context")).toContainText(advice.focus, { ignoreCase: true });
      if (advice?.match && !advice.uncertain) await expect(page.locator(".dj-match-card")).toContainText(advice.match);
      await expect(page.getByText("Compare costs")).toHaveCount(0);
    }
    if (advice?.split && !advice.illustration) {
      await expect(page.locator(".dj-fork dt")).toHaveText([advice.split.normal, advice.split.exception]);
      await expect(page.locator(".dj-fork dd")).toHaveText(advice.workflow!.slice(1).map(x => x.label));
    }
    const demo = currentDemos().find(d => d.id === advice?.demoId);
    const link = page.locator(".dj-demo");
    if (demo) {
      await expect(link).toHaveAttribute("href", demo.href);
      await expect(link).toHaveAttribute("rel", "noopener noreferrer");
      await expect(link).toContainText(demo.title);
    } else await expect(link).toHaveCount(0);
    if (advice?.related === false) await expect(page.locator(".dj-result-source")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    // Grade the page as presented, before opening the form. Never send hidden
    // fields, calculator examples, the private payload or the grading notes.
    visible = await page.locator(".dj-result").evaluate(node => {
      const diagram = node.querySelector("figure.dj-job-visual");
      const paths = Array.from(node.querySelectorAll(".dj-fork dl div"), div => ({
        when: div.querySelector("dt")?.textContent, action: div.querySelector("dd")?.textContent,
      }));
      return {
        answer: Array.from(node.querySelectorAll<HTMLElement>(".dj-match-context, h1, .dj-result-source, .dj-advice, .dj-outlook, .dj-match-card h3, .dj-match-card fieldset > p:first-child, .dj-match-fields > summary, .dj-demo, .dj-goals-summary, .dj-target-only, .dj-availability, .dj-result-updates > summary, .dj-update-address button, .dj-roundup, .dj-watch-privacy, .dj-check-extras > .dj-result-private"))
          .filter(el => el.getClientRects().length).map(el => el.innerText).join("\n"),
        diagram: paths.length ? { check: node.querySelector(".dj-fork-check")?.textContent, alternatives: paths }
          : diagram?.querySelector("ol") ? { sequence: Array.from(diagram.querySelectorAll("li"), step => step.textContent) }
          : diagram ? { image: diagram.querySelector("img")?.alt, caption: diagram.querySelector("figcaption")?.textContent } : null,
      };
    });
    const captures = process.env.JOB_REPLAY_SCREENSHOTS;
    if (captures) await page.screenshot({ path: resolve(captures, s.id + ".png"), fullPage: true });
    if (direct && s.ledger) {
      const l = s.ledger;
      const toggle = page.locator(".dj-match-fields > summary");
      await toggle.click();
      const section = page.locator(".dj-match-groups details").filter({ hasText: "Staffing and pay" });
      await section.locator("summary").click();
      for (const [name, expected] of [
        ["people", l.people], ["teamHours", l.hours && l.people ? l.people * l.hours : undefined], ["pay", l.wage],
      ] as const) {
        if (expected === undefined && l.examples) continue;
        const value = await section.locator('input[name="' + name + '"]').inputValue();
        if ((value ? Number(value) : undefined) !== expected) missed.push("calculator " + name);
      }
      const payroll = (await section.locator("p[aria-live] strong").allInnerTexts())[0];
      if (payroll !== (l.payroll == null ? undefined : "$" + l.payroll.toLocaleString("en-US"))) missed.push("calculator payroll");
      if (captures) await page.screenshot({ path: resolve(captures, s.id + "-staffing.png"), fullPage: true });
      await toggle.click();
    } else if (s.ledger && await page.getByText("Compare costs").isVisible()) {
      const toggle = page.locator(".dj-describe-more > summary").filter({ hasText: "Compare costs" }).first();
      await toggle.click();
      const section = page.locator(".dj-estimate");
      await expect(section).toBeVisible();
      const read = async (key: string) => {
        const value = await section.locator("#start-" + key).inputValue();
        return value === "" ? null : Number(value);
      };
      calculator = { people: await read("people"), hours: await read("week-hours"), wage: await read("pay"),
        pace: await read("per-hour"), examples: (await section.locator("#start-estimate-note").innerText()).includes("Example numbers"),
        payroll: (await section.locator(".dj-band-figure strong").allInnerTexts())[0] ?? "", text: await section.innerText() };
      if (captures) await page.screenshot({ path: resolve(captures, s.id + "-costs.png"), fullPage: true });
      missed.push(...calculatorMisses(s, calculator));
      if (s.expected?.perHour && advice?.baseline?.unit && !(await section.locator('label[for="start-per-hour"]').innerText())
        .toLowerCase().startsWith(advice.baseline.unit.toLowerCase() + " ")) missed.push("calculator output unit");
      await toggle.click();
    }
    if (!direct) await cta.click();
    else {
      await expect(page.getByLabel("Email for updates")).toBeVisible();
      await expect(page.locator('input[name="roundup"]')).not.toBeChecked();
    }
    if (s.siteState !== undefined && advice) {
      // reviewMisses already counted a missing extraction. Still exercise
      // the customer's recovery path and verify the actual saved state.
      const field = page.getByLabel("Job state");
      if (advice.siteState || direct) await expect(field).toBeHidden();
      else await expect(field).toBeVisible();
      await expect(field).toHaveValue(advice.siteState ?? "");
      if (!advice.siteState && s.siteState) {
        if (direct) {
          await page.locator(".dj-match-fields > summary").click();
          await page.getByText("Location and output", { exact: true }).click();
        }
        await field.selectOption(s.siteState);
      }
    }
    await page.getByLabel("Email for updates").fill("updates@example.test");
    if (direct) await cta.click();
    else await page.getByRole("button", { name: "Get updates" }).click();
    await page.getByLabel("Verification code").fill("123456");
    const saved = requestSchema.parse(writes[checks.length].body);
    expect(saved.roundup).toBeUndefined();
    expect(saved.details?.wage).toBeUndefined();
    expect([saved.task, saved.context].filter(Boolean).join(" ")).toBe(matchingTask);
    if (advice?.facts && !advice.uncertain) {
      expect(saved.kind).toBe(advice.kind);
      expect(saved.requirements).toMatchObject(advice.facts);
    }
    if (s.siteState !== undefined && advice) expect(saved.state ?? null).toBe(s.siteState);
    for (const excerpt of s.preserve ?? []) if (!saved.task.includes(excerpt)) missed.push("lost requirement: " + excerpt);
    if (s.ledger) {
      const c = saved.criterion;
      const price = c?.barrier === "price" ? c : undefined;
      const { rate, item, setup, unchanged } = s.ledger;
      if (price?.maximum?.value !== (rate ?? item) || (price?.maximum && price.maximum.unit !== (item ? "usd_item" : "usd_robot_hour")))
        missed.push("saved service limit");
      if (price?.setupMaximum !== setup) missed.push("saved setup limit");
      if (unchanged && !saved.requirements?.retained) missed.push("saved retention");
      if (requested && (c && "minimum" in c ? c.minimum?.value : undefined) !== required)
        missed.push("saved minimum");
    }
    const e = s.expected;
    if (e && advice) {
      const c = saved.criterion;
      const goals = page.locator(".dj-goals-summary");
      if (e.ranked) {
        await expect(goals.locator("h2")).toContainText(s.goal === "quality" ? "Quality first" : "Output first");
        expect(saved.requirements?.constraints).toContain(advice.priorityQuote);
        const lead = goals.locator("dd").first();
        if (s.goal === "quality") await expect(lead).toContainText("%");
        if (s.goal === "output") await expect(lead).not.toContainText("%");
      }
      if (e.secondary) expect(saved.requirements?.secondary).toContain(e.secondary);
      if (e.perPeriod) await expect(goals).toContainText(e.perPeriod.join(" → "));
      if (e.noPace || e.perPeriod) {
        // Coverage-only jobs can have no numeric goals section at all.
        await expect(page.locator(".dj-goals-summary, .dj-target-only").filter({ hasText: /per hour/i })).toHaveCount(0);
        expect(c && "minimum" in c && c.minimum).toBeFalsy();
      }
      for (const m of e.metrics ?? []) {
        const unit = { percent: "%", seconds: " s", minutes: " min", hours: " h", count: "" }[m.unit];
        const today = m.current === undefined ? "" : m.current + unit + " → ";
        await expect(goals).toContainText(today + m.bound + m.target + unit);
        const quantities = saved.requirements?.quantities.join(" ") ?? "";
        expect(quantities).toContain(String(m.target));
        if (m.current !== undefined) expect(quantities).toContain(String(m.current));
      }
      if (e.perHour && e.targetPace) {
        const fmt = (n: number) => n.toLocaleString("en-US");
        const hours = e.ceiling != null && e.errors ? e.periodHours ?? 1 : 1;
        await expect(goals).toContainText(fmt(e.perHour * hours) + " → " + fmt(e.targetPace * hours));
        expect(c && "minimum" in c ? c.minimum?.value : undefined).toBe(required);
      }
      if (ceiling != null) {
        const bound = goals.locator(".dj-capacity");
        await expect(bound.locator("strong")).toContainText(ceiling.toLocaleString("en-US") + " ");
        if (beyond && requested) {
          const shortfall = requested * (e.periodHours ?? 1) - ceiling;
          await expect(bound).toContainText(shortfall.toLocaleString("en-US") + " short of your goal");
        }
        for (const quote of advice.capacity?.quotes ?? []) if (!saved.requirements?.quantities.includes(quote)) missed.push("saved capacity");
        if (!advice.target || !saved.requirements?.quantities.includes(advice.target.quote)) missed.push("saved goal");
      }
      if (e.pay) {
        await expect(page.locator(direct ? '[name="pay"]' : "#start-pay")).toHaveValue(String(e.pay));
        expect(task).toContain(String(e.pay));
        expect(JSON.stringify(saved)).not.toContain(String(e.pay));
      }
      if (e.errors) await expect(page.locator(".dj-goals-summary")).toContainText(e.errors[0] + "% → <" + e.errors[1] + "%");
      if (e.maximum) expect(c).toMatchObject({ maximum: { value: e.maximum, unit: "usd_robot_hour" } });
      if (e.setupMaximum) expect(c).toMatchObject({ setupMaximum: e.setupMaximum });
      if (e.retained) expect(saved.requirements?.retained).toBeTruthy();
    }
    if (s.id === "dallas") {
      expect(saved.state).toBe("TX");
      expect(saved.criterion).toMatchObject({ barrier: "price", maximum: { value: 35 }, minimum: { value: 112.5 } });
      await expect(page.locator(".dj-goals-summary")).toContainText("50.0%");
      await expect(page.locator(direct ? '[name="pay"]' : "#start-pay")).toHaveValue("22");
    }
    await page.getByRole("button", { name: "Verify my email" }).click();
    await expect(page.getByText("Email verified")).toBeVisible();
    expect(writes.map(w => w.path)).toEqual([...checks.map(c => c.path), "/api/task-updates/request", "/api/task-updates/verify"]);
    expect(writes[checks.length + 1].body.request).toEqual(writes[checks.length].body);
    if (saved.kind !== s.kind && !s.alternateKinds?.includes(saved.kind)) missed.push("saved category");
    if (s.goal && saved.requirements?.primary !== s.goal) missed.push("saved priority");
    finish(advice ? "reviewed" : "local fallback");
  } catch (err) {
    missed.push("failed journey");
    finish("failed");
    console.error(s.id, String(err).slice(0, 500));
    process.exitCode = 1;
  } finally { await page.close(); }
}
try {
  const queue = scenarios.filter(s => !process.argv[3] || process.argv.slice(3).includes(s.id));
  if (!queue.length) throw Error("No matching scenarios");
  await Promise.all([0, 1, 2, 3].map(async () => {
    for (let item = queue.shift(); item; item = queue.shift()) await replay(item);
  }));
} finally { await browser.close(); }
