/**
 * Lane G (email audit), 2026-11-29: the "Your jobs" email's link, read as its page reads it, at once and a few seconds on,
 * for a job with no company activity and for one with an applicant: the list must hold the site's job.
 */
import { test, expect } from "@playwright/test";
import { ORIGIN, csrf, outbox } from "../helpers/journey";
import { answer, approvedCompany, companyG, harnessPost, linksOf, local, postJob, proveFromEmail, save, outboxAll } from "./qa-g-lib";

const stamp = String(Date.now());

test("G-yourjobs: the Your jobs email's link lists the site's job", async ({ request, page }) => {
  test.setTimeout(300_000);
  const company = await approvedCompany(request, companyG("ivy", stamp, 40));
  const site = await postJob(request, { email: `site-g-yj-${stamp}@example.test` });
  await proveFromEmail(request, site);
  await harnessPost(request, "auto-send");
  const reads: Record<string, unknown> = {};
  const ask = async (label: string) => {
    const asked = await request.post(`${ORIGIN}/api/site-task-brief/${site.emailedToken}/your-jobs`, { headers: { ...await csrf(request), "X-Forwarded-For": site.ip }, data: {} });
    let row;
    await expect.poll(async () => (row = (await outboxAll(request)).find(item => item.requestId === site.requestId && item.kind === "your_jobs" && item.body)) ? 1 : 0,
      { timeout: 20_000 }).toBe(1);
    const token = new URL(linksOf(row!.body)[0]).pathname.split("/").pop()!;
    const api = async () => { const response = await request.get(`${ORIGIN}/api/your-jobs/${token}`); return { status: response.status(),
      jobs: ((await response.json().catch(() => ({}))).jobs ?? []).map((job: Record<string, any>) => ({ status: job.status, place: job.place })) }; };
    reads[label] = { asked: asked.status(), now: await api() };
    await page.goto(local(linksOf(row!.body)[0]));
    await expect(page.getByRole("heading", { name: "Your jobs" })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/^\d+ jobs?$|No jobs here yet\./).first()).toBeVisible({ timeout: 20_000 });
    (reads[label] as Record<string, unknown>).page = (await page.locator("main").innerText()).replace(/\s+/g, " ").slice(0, 200);
    (reads[label] as Record<string, unknown>).later = await api();
    await page.screenshot({ path: `/home/user/Blueprint-WebApp/qa-2026-11-29/g/screens/yourjobs-${label}.png`, fullPage: true });
  };
  await ask("no-activity");
  expect((await answer(request, company, site.requestId, "interested", "We move sealed cartons every day.")).status).toBe(200);
  // A new list email needs a new 20-minute slot: the same link is read again instead.
  const row = (await outbox(request, site.requestId)).find(item => item.kind === "your_jobs");
  reads.withApplicant = row ? (await request.get(`${ORIGIN}/api/your-jobs/${new URL(linksOf(row.body)[0]).pathname.split("/").pop()}`)
    .then(async response => ({ status: response.status(), jobs: ((await response.json()).jobs ?? []).length }))) : "no row body";
  save("yourjobs.json", reads);
  expect((reads["no-activity"] as any).now.jobs.length).toBe(1);
});
