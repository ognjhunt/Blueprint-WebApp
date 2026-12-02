/**
 * Lane C, case 1 and 2 (stress test of 2026-11-29): Find jobs and the company's job page, as an approved deployment
 * company, over many listed described jobs (no video) of every kind and a few jobs with a video.
 *
 * - Find jobs: each described card says "No video yet", each video card "Video"; "Has a video", the search (a kind, a
 *   place), the "1 of N from one site" chip and its filter give the right sets and counts; an empty result says so.
 * - The job page of every described job: the site's sentence as companies read it, the summary chips beside it with
 *   their label, the quick answers, "No video yet" and "Ask for a video", and nothing that names the site.
 * - The job summary PDF of each: the sentence, the summary chips, no site identity.
 *
 * Observations go to qa-2026-11-29/c/findjobs.jsonl; the outbox of every job to outbox/findjobs.json.
 */
import { test, expect } from "@playwright/test";
import { EVIDENCE, SCREENS, companyC, companyCall, dumpOutbox, leaksOf, log, makeCompany, postDescribed, postWithVideo, proveByEmail,
  proveByYourJobs, type SiteJob } from "./qa-c-lib";
import { companyBrowser, firestoreDoc, jobRecord, outbox, signIn } from "../helpers/journey";
import { pdfText } from "../../server/tests/helpers/pdfText";
import { SUMMARY_LINE_LABEL } from "../../client/src/lib/jobSummaryLine";
import { NO_VIDEO_YET_SUMMARY } from "../../client/src/lib/videoAsk";
import fs from "node:fs";

type Row = { key: string; task: string; family: string; place?: string; photon?: { city: string; state: string }; region: string;
  taps?: number; site?: "S1" | "S2" };

/** One described job of every kind the keyword reading gives, and of each READER_JOB_KINDS kind. */
const ROWS: Row[] = [
  { key: "material-handling", task: "Pick bottles from the bin and place them on the conveyor.", family: "Material handling",
    photon: { city: "Columbus", state: "Ohio" }, region: "Columbus, Ohio, United States", taps: 8, site: "S1" },
  { key: "case-packing", task: "Pack the glass jars into shipping cases at the end of the line.", family: "Case packing",
    photon: { city: "Columbus", state: "Ohio" }, region: "Columbus, Ohio, United States", taps: 2, site: "S1" },
  { key: "inspection", task: "Inspect each machined bracket for scratches and set rejects aside.", family: "Quality inspection",
    place: "Dayton, OH", region: "Ohio, United States", site: "S1" },
  { key: "machine-tending-cnc", task: "Load raw blanks into the CNC lathe and unload finished parts to the tray.", family: "Machine tending",
    place: "Austin, TX", region: "Texas, United States", taps: 4, site: "S2" },
  { key: "machine-tending-molding", task: "Unload molded parts from the injection molding machine onto the cart.", family: "Machine tending",
    place: "Austin, Texas", region: "Texas, United States", site: "S2" },
  { key: "depalletizing", task: "Take each carton off the incoming pallet and place it on the conveyor.", family: "Depalletizing",
    place: "Reno, NV", region: "Nevada, United States", taps: 3 },
  { key: "carton-palletizing", task: "Stack the cartons from the conveyor onto the pallet.", family: "Palletizing",
    photon: { city: "Reno", state: "Nevada" }, region: "Reno, Nevada, United States", taps: 8 },
  { key: "palletizing", task: "Palletize the bags of flour coming off the packing line.", family: "Palletizing", place: "Fresno, CA",
    region: "California, United States" },
  { key: "pallet-handling", task: "Move full pallets from the stretch wrapper to the dock door.", family: "Pallet handling",
    place: "12 Testfield Road, Fresno, CA", region: "California, United States", taps: 1 },
  { key: "unloading", task: "Unload the cartons from the back of the truck onto the dock.", family: "Unloading", place: "Springfield",
    region: "United States", taps: 2 },
  { key: "dishes", task: "Load dirty dishes into the dishwasher rack after each service.", family: "Dish handling", place: "Boise, ID",
    region: "Idaho, United States" },
  { key: "packaging", task: "Pack online orders into mailer bags before the courier arrives.", family: "Packaging", place: "Boise, Idaho",
    region: "Idaho, United States", taps: 2 },
  { key: "cleaning", task: "Mop the hard floors in the lobby every evening.", family: "Cleaning", place: "Tampa, FL",
    region: "Florida, United States", taps: 3 },
  // READER_JOB_KINDS "transport": the keyword category "Transport" carries it (C-5, owner-approved).
  { key: "transport", task: "Carry linen carts between the laundry room and each floor.", family: "Transport", place: "Tampa, FL",
    region: "Florida, United States", taps: 2 },
  { key: "transport-move", task: "Move totes from receiving to the stockroom on the second floor.", family: "Transport",
    place: "Omaha, NE", region: "Nebraska, United States" },
  // READER_JOB_KINDS "other".
  { key: "other-fold", task: "Fold towels into thirds and stack them on the shelf.", family: "Other", place: "Omaha, NE",
    region: "Nebraska, United States", taps: 5 },
  { key: "other-scrape", task: "Scrape cake batter from the mixing bowl into the baking pans.", family: "Other", place: "Salem, OR",
    region: "Oregon, United States" },
  // A lower-case business named in the sentence: the name check takes it out before a company reads it.
  { key: "named-business", task: "Pick returned shoes for harbor fresh foods from the bins and place them on the shelf.", family: "Material handling",
    place: "Salem, OR", region: "Oregon, United States", taps: 1 },
];

test.use({ viewport: { width: 1440, height: 900 } });

test("Find jobs and the job page over listed described jobs of every kind and jobs with a video", async ({ browser, request }) => {
  test.setTimeout(1_500_000);
  const stamp = String(Date.now());
  const missing: string[] = [];
  const siteEmail = { S1: `site-c-s1-${stamp}@example.test`, S2: `site-c-s2-${stamp}@example.test` };
  const jobs: Array<SiteJob & { row: Row }> = [];
  let n = 100;
  for (const row of ROWS) {
    const job = await postDescribed(browser, missing, { n: n++, stamp, task: row.task, place: row.place, photon: row.photon, taps: row.taps,
      email: row.site ? siteEmail[row.site] : undefined });
    const third = row.site === "S1" && jobs.filter(other => other.row.site === "S1").length === 2;
    if (third) {
      // The site's third job of the day from one address: no job link email is sent (finding C-3). What its page says.
      const rows = await outbox(request, job.requestId);
      const stored = await firestoreDoc(request, `inboundRequests/${job.requestId}`);
      await job.page.goto(job.jobUrl);
      await expect(job.page.getByTestId("described-status")).toBeVisible({ timeout: 60_000 });
      log("findjobs", { step: "third-job-same-email", outboxKinds: rows.map(item => item.kind),
        suppression: stored?.intake_message_suppression ?? null,
        statusText: await job.page.getByTestId("described-status").innerText() });
      await job.page.screenshot({ path: `${SCREENS}/third-job-no-email.png`, fullPage: true });
      await proveByYourJobs(request, job);
    } else await proveByEmail(request, job);
    jobs.push({ ...job, row });
    log("findjobs", { step: "posted", key: row.key, requestId: job.requestId });
  }
  // A described job whose poster never opened the emailed link: listed all the same (owner, 2026-12-02: "post and done"),
  // its card saying the poster's email is not verified yet.
  const unproven = await postDescribed(browser, missing, { n: n++, stamp, task: "Pick lemons from the crate and place them in the tray." });
  expect((await jobRecord(request, unproven.requestId)).access).toMatchObject({ listed: true, reason: "no_video_yet" });
  const videoJobs: SiteJob[] = [];
  for (const [index, task] of ["Pick up the sealed carton from the end of the conveyor and place it on the cart.",
    "Pick the boxed kettle from the shelf and place it in the tote.", "Move the sealed carton from the table to the cart."].entries()) {
    videoJobs.push(await postWithVideo(browser, request, missing, { n: n++, stamp, task, place: index === 0 ? "Denver, CO" : "Austin, TX" }));
    log("findjobs", { step: "posted-video", requestId: videoJobs[videoJobs.length - 1].requestId });
  }

  const company = companyC("lumen", stamp, 1);
  await makeCompany(request, company, "no_terms");
  const { context, page } = await companyBrowser(browser, company, missing, jobs[0].requestId);
  const companyToken = await signIn(request, company.email, company.password);

  // ---- The list as the API gives it.
  const list = await companyCall(request, companyToken, company, "GET", "/api/site-worlds/tasks");
  expect(list.status).toBe(200);
  const items = list.json.items as Array<Record<string, any>>;
  fs.writeFileSync(`${EVIDENCE}/findjobs-list.json`, JSON.stringify(items, null, 2));
  const byId = new Map(items.map(item => [item.id, item]));
  expect.soft(byId.has(unproven.requestId), "an unproven described job is listed").toBe(true);
  expect.soft(byId.get(unproven.requestId)?.validated?.emailVerified, "its poster's email not verified yet").toBe(false);
  const ours = [...jobs.map(job => job.requestId), ...videoJobs.map(job => job.requestId), unproven.requestId];
  expect.soft(items.length, "every listed job of this run, and no other").toBe(ours.length);
  for (const job of jobs) {
    const item = byId.get(job.requestId);
    expect.soft(item, `${job.row.key} is listed`).toBeTruthy();
    if (!item) continue;
    expect.soft(item.hasVideo, `${job.row.key} hasVideo`).toBe(false);
    expect.soft(item.described, `${job.row.key} described`).toBe(true);
    expect.soft(item.taskFamily, `${job.row.key} kind`).toBe(job.row.family);
    expect.soft(item.region, `${job.row.key} place`).toBe(job.row.region);
    if (job.row.key !== "named-business") expect.soft(item.sentence, `${job.row.key} sentence`).toBe(job.row.task);
    else expect.soft(item.sentence).not.toMatch(/harbor fresh/i);
    log("findjobs", { step: "card", key: job.row.key, family: item.taskFamily, region: item.region, sentence: item.sentence,
      summaryLine: item.summaryLine ?? null, headline: item.headline, siteJobs: item.siteJobs ?? null, siteRef: Boolean(item.siteRef) });
  }
  for (const job of videoJobs) expect.soft(byId.get(job.requestId)?.hasVideo, "video job hasVideo").toBe(true);
  const s1 = jobs.filter(job => job.row.site === "S1").map(job => byId.get(job.requestId));
  const s2 = jobs.filter(job => job.row.site === "S2").map(job => byId.get(job.requestId));
  expect.soft(new Set(s1.map(item => item?.siteRef)).size, "one site reference for S1").toBe(1);
  expect.soft(s1.map(item => item?.siteJobs), "S1 counts").toEqual([3, 3, 3]);
  expect.soft(s2.map(item => item?.siteJobs), "S2 counts").toEqual([2, 2]);
  expect.soft(s1[0]?.siteRef === s2[0]?.siteRef, "two sites, two references").toBe(false);
  const singles = jobs.filter(job => !job.row.site).map(job => byId.get(job.requestId));
  expect.soft(singles.filter(item => item?.siteRef || item?.siteJobs).length, "a one-job site gets no chip").toBe(0);
  // No site identity anywhere on the list.
  const secrets = [...jobs.map(job => job.email), siteEmail.S1, siteEmail.S2, "Testfield", "harbor fresh"];
  expect.soft(leaksOf(list.text, secrets), "the list names no site").toEqual([]);

  // ---- Find jobs in the browser.
  await page.goto("/contact/robot-team");
  const browse = page.getByRole("region", { name: "Find jobs" });
  const count = browse.getByRole("status").first();
  await expect(count).toHaveText(`${ours.length} jobs`, { timeout: 60_000 });
  await page.screenshot({ path: `${SCREENS}/findjobs-all.png`, fullPage: true });
  const cards = browse.locator("li.opportunity-card");
  await expect(cards).toHaveCount(ours.length);
  for (const job of jobs) {
    const card = page.locator(`li#job-${job.requestId}`);
    await expect.soft(card.locator(".dj-video-tag-none"), `${job.row.key} No video yet`).toHaveText("No video yet");
    await expect.soft(card.getByText("Video", { exact: true }), `${job.row.key} no Video tag`).toHaveCount(0);
    const item = byId.get(job.requestId);
    if (item?.summaryLine) {
      await expect.soft(card.getByRole("group", { name: SUMMARY_LINE_LABEL }), `${job.row.key} summary`).toBeVisible();
      await expect.soft(card.locator(".opportunity-sentence"), `${job.row.key} sentence beside`).toHaveText(item.sentence);
    }
  }
  for (const job of videoJobs) {
    const card = page.locator(`li#job-${job.requestId}`);
    await expect.soft(card.locator(".dj-video-tag").filter({ hasText: "Video" }), "video tag").toHaveCount(1);
    await expect.soft(card.locator(".dj-video-tag-none")).toHaveCount(0);
  }
  // "Has a video": only the video jobs.
  await browse.getByLabel("Has a video").check();
  await expect.soft(count).toHaveText(`${videoJobs.length} jobs`);
  expect.soft(await cards.count()).toBe(videoJobs.length);
  expect.soft(page.url(), "the filter in the address").toContain("video=1");
  await page.screenshot({ path: `${SCREENS}/findjobs-has-video.png`, fullPage: true });
  // A job opened from the filtered list, then "Back to jobs": the filter is kept.
  await cards.first().getByRole("link", { name: /View job/ }).click();
  await page.getByRole("link", { name: "Back to jobs" }).first().waitFor({ timeout: 60_000 });
  const back = await page.getByRole("link", { name: "Back to jobs" }).first().getAttribute("href");
  log("findjobs", { step: "back-link-after-has-video", back });
  expect.soft(back, "Back to jobs keeps Has a video").toContain("video=1");
  await page.goto("/contact/robot-team?video=1");
  await expect(count).toHaveText(`${videoJobs.length} jobs`, { timeout: 60_000 });
  await browse.getByLabel("Has a video").uncheck();
  // Search by kind and by place.
  const search = browse.getByRole("searchbox", { name: "Search jobs" });
  for (const [term, expected] of [["Machine tending", jobs.filter(job => job.row.family === "Machine tending").length],
    // The unproven job (posted in Austin, TX, listed as it is posted since 2026-12-02) is found by its state too.
    ["Texas", jobs.filter(job => job.row.region.includes("Texas")).length + videoJobs.filter(job => job.place.includes("TX")).length
      + (unproven.place.includes("TX") ? 1 : 0)],
    ["Columbus", jobs.filter(job => job.row.region.includes("Columbus")).length],
    ["Cleaning", jobs.filter(job => job.row.family === "Cleaning").length]] as const) {
    await search.fill(term);
    const seen = Number((await count.innerText()).split(" ")[0]);
    log("findjobs", { step: "search", term, expected, seen });
    expect.soft(seen, `search ${term}`).toBe(expected);
  }
  await search.fill("zzqx no such job");
  await expect.soft(count).toHaveText("0 jobs");
  await expect.soft(browse.getByRole("heading", { name: "No jobs match these filters." })).toBeVisible();
  await page.screenshot({ path: `${SCREENS}/findjobs-empty.png`, fullPage: true });
  await browse.getByRole("button", { name: "Clear filters" }).click();
  await expect.soft(count).toHaveText(`${ours.length} jobs`);
  // One site: the chip on a card of S1, then the filter.
  const s1Card = page.locator(`li#job-${jobs[0].requestId}`);
  await expect.soft(s1Card.getByRole("button", { name: "1 of 3 from one site" })).toBeVisible();
  await expect.soft(page.locator(`li#job-${jobs[3].requestId}`).getByRole("button", { name: "1 of 2 from one site" })).toBeVisible();
  await expect.soft(page.locator(`li#job-${jobs[6].requestId}`).locator(".opportunity-label-site")).toHaveCount(0);
  await s1Card.getByRole("button", { name: "1 of 3 from one site" }).click();
  await expect.soft(count).toHaveText("3 jobs");
  await expect.soft(browse.getByRole("button", { name: /Jobs from one site/ })).toBeVisible();
  await page.screenshot({ path: `${SCREENS}/findjobs-one-site.png`, fullPage: true });
  // One site and Has a video: no job has both.
  await browse.getByLabel("Has a video").check();
  await expect.soft(count).toHaveText("0 jobs");
  await expect.soft(browse.getByRole("heading", { name: "No jobs match these filters." })).toBeVisible();
  await browse.getByRole("button", { name: "Clear filters" }).click();
  await expect.soft(count).toHaveText(`${ours.length} jobs`);
  // A phone's width: no page scroll sideways.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: `${SCREENS}/findjobs-phone.png`, fullPage: true });
  expect.soft(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), "Find jobs fits a phone").toBe(false);
  await page.setViewportSize({ width: 1440, height: 900 });

  // ---- The job page and the PDF of every described job.
  for (const [index, job] of jobs.entries()) {
    const item = byId.get(job.requestId)!;
    const api = await companyCall(request, companyToken, company, "GET", `/api/site-worlds/jobs/${job.requestId}`);
    expect.soft(api.status, `${job.row.key} page`).toBe(200);
    const pageJson = api.json?.item;
    expect.soft(leaksOf(api.text, [job.email, "Testfield", "harbor fresh", job.place.split(",")[0] === job.row.region.split(",")[0] ? "" : job.place]),
      `${job.row.key} page API names no site`).toEqual([]);
    await page.goto(`/jobs/${job.requestId}`);
    const region = page.getByRole("region", { name: "Job", exact: true });
    await expect(region).toBeVisible({ timeout: 60_000 });
    const theJob = region.getByRole("region", { name: "The job" });
    await expect.soft(theJob.locator("blockquote"), `${job.row.key} blockquote`).toHaveText(item.sentence);
    if (pageJson?.summaryLine) {
      const group = region.getByRole("group", { name: SUMMARY_LINE_LABEL });
      await expect.soft(group, `${job.row.key} summary chips`).toBeVisible();
      await expect.soft(group.locator(".summary-line-label"), `${job.row.key} summary label`).toHaveText(SUMMARY_LINE_LABEL);
    } else log("findjobs", { step: "no-summary", key: job.row.key, sentence: pageJson?.sentence });
    const glance = region.getByRole("region", { name: "At a glance" });
    await expect.soft(glance).toBeVisible();
    if ((job.row.taps ?? 0) > 0) await expect.soft(glance.getByText("The site's own answers. Blueprint has not checked them."),
      `${job.row.key} answers hint`).toBeVisible();
    const video = region.getByRole("region", { name: "The video" });
    await expect.soft(video.getByTestId("no-video-yet")).toContainText("No video yet");
    await expect.soft(video.getByRole("button", { name: "Ask for a video" })).toBeVisible();
    await expect.soft(region.getByRole("region", { name: "Simulation of the site" })).toHaveCount(0);
    await expect.soft(region.getByRole("button", { name: /Ask for a simulation/ })).toHaveCount(0);
    await expect.soft(region.getByText(/\bpilot\b/i)).toHaveCount(0);
    const shown = await page.locator("body").innerText();
    expect.soft(leaksOf(shown, [job.email, "Testfield", "harbor fresh", "@example.test"]), `${job.row.key} page names no site`).toEqual([]);
    expect.soft(shown, `${job.row.key} place`).toContain(job.row.region);
    if (index < 4 || job.row.key === "named-business" || job.row.key === "pallet-handling")
      await page.screenshot({ path: `${SCREENS}/jobpage-${job.row.key}.png`, fullPage: true });
    if (index === 0) {
      // A phone's width: no page scroll sideways.
      await page.setViewportSize({ width: 390, height: 844 });
      await page.screenshot({ path: `${SCREENS}/jobpage-${job.row.key}-phone.png`, fullPage: true });
      expect.soft(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), "the job page fits a phone").toBe(false);
      await page.setViewportSize({ width: 1440, height: 900 });
    }
    // The job summary (PDF).
    const pdf = await companyCall(request, companyToken, company, "GET", `/api/site-worlds/jobs/${job.requestId}/summary.pdf`);
    expect.soft(pdf.status, `${job.row.key} pdf`).toBe(200);
    expect.soft(pdf.headers["content-type"]).toBe("application/pdf");
    const disposition = pdf.headers["content-disposition"] ?? "";
    expect.soft(disposition).toMatch(/^attachment; filename="job-summary-[a-z0-9]{1,8}\.pdf"$/);
    const text = pdf.status === 200 ? pdfText(pdf.bytes).replace(/\s+/g, " ") : "";
    if (index === 0) fs.writeFileSync(`${EVIDENCE}/jobpage-${job.row.key}.pdf`, pdf.bytes);
    fs.appendFileSync(`${EVIDENCE}/findjobs-pdf-text.txt`, `\n=== ${job.row.key} ${job.requestId}\n${text}\n`);
    expect.soft(text, `${job.row.key} pdf sentence`).toContain(item.sentence.replace(/\s+/g, " "));
    if (pageJson?.summaryLine) expect.soft(text, `${job.row.key} pdf summary`).toContain(SUMMARY_LINE_LABEL);
    expect.soft(text, `${job.row.key} pdf no video yet`).toContain(NO_VIDEO_YET_SUMMARY);
    expect.soft(text).not.toContain("being prepared");
    expect.soft(leaksOf(text, [job.email, "Testfield", "harbor fresh", "@example.test"]), `${job.row.key} pdf names no site`).toEqual([]);
  }
  // The page's own button saves the PDF under its short name.
  await page.goto(`/jobs/${jobs[0].requestId}`);
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download the job summary (PDF)" }).click();
  const saved = await download;
  log("findjobs", { step: "download", suggested: saved.suggestedFilename() });
  expect.soft(saved.suggestedFilename()).toMatch(/^job-summary-[a-z0-9]{1,8}\.pdf$/);

  await dumpOutbox(request, "findjobs", [...jobs, unproven, ...videoJobs]);
  await context.close();
  for (const job of [...jobs, unproven, ...videoJobs]) await job.context.close();
  log("findjobs", { step: "missing-routes", missing });
  expect(missing).toEqual([]);
});
