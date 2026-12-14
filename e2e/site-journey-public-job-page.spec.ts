/**
 * A job's public page (owner, 2026-12-08), end to end on the answer-journey harness: real handlers, Firebase emulators, the
 * name check scripted (`scriptedRedactor`, which finds "harbor fresh" and "Dana Whitfield" and nothing else). A site posts its
 * job under the new wording (v10: v7's line and "We also list your job on Blueprint's public jobs page, without your
 * business's name, address or contact details."), and the page `/jobs/<reference>` is read with JavaScript off: its content
 * is there for a crawler, the planted names and the site's address are not, it is in the sitemap and in /jobs.json, and the
 * site's own job page links to it. Synthetic `*.example.test` addresses only.
 */
import { expect, test } from "@playwright/test";
import { createHmac } from "node:crypto";
import { ORIGIN, localOnly } from "./helpers/journey";
import { pickSitePlace } from "./helpers/sitePlace";

test.describe.configure({ mode: "serial", timeout: 240_000 });

const SECRET = "harness-only-company-media-tickets";
const slugOf = (jobId: string) => `j-${createHmac("sha256", SECRET).update(`public-job-page:${jobId}`).digest("hex").slice(0, 32)}`;
const STAMP = String(Date.now()).slice(-6);
const ADDRESS = `77 Quokka Lane, Austin, TX ${STAMP}`;
const EMAIL = `site-public-${STAMP}@example.test`;
const TASK = [
  "Pick up each sealed carton from the end of the packing conveyor and place it on the cart beside it.",
  "The cartons come from harbor fresh and Dana Whitfield runs the line. About 200 an hour over one 8-hour shift.",
].join(" ");
const PLANTED = ["harbor fresh", "Dana", "Whitfield", "Quokka", EMAIL, "77 Quokka"];

test("a job posted under the new wording has a public page a crawler can read, with identity removed", async ({ browser, request }) => {
  const missing: string[] = [];
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, extraHTTPHeaders: { "X-Forwarded-For": `10.77.${(Number(STAMP.slice(-3)) % 200) + 20}.1` } });
  await localOnly(context, missing);
  const page = await context.newPage();
  await page.goto("/contact/site-operator", { waitUntil: "networkidle" });
  // The line under the button says it, and the form records the version of that line.
  await expect(page.locator("[data-consent-line]")).toContainText("We also list your job on Blueprint's public jobs page, without your business's name, address or contact details.");
  await page.locator("#start-task").fill(TASK);
  await pickSitePlace(page, ADDRESS);
  await page.locator("#start-email").fill(EMAIL);
  const posted = page.waitForRequest(req => req.method() === "POST" && new URL(req.url()).pathname === "/api/inbound-request");
  await page.getByRole("button", { name: "Post my job", exact: true }).click();
  expect((await posted).postDataJSON().descriptionAuthority).toEqual({ granted: true, statementVersion: "2026-12-08.v10" });
  await page.waitForURL(/\/capture-upload\/[^?]+\?step=taps$/, { timeout: 30_000 });
  const token = new URL(page.url()).pathname.split("/").pop()!;
  const requestId = JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString()).requestId as string;
  const slug = slugOf(requestId);

  // No page until the words have been screened: the first reads start the pass; read again until the page is there.
  let html = "";
  await expect.poll(async () => {
    await request.post(`${ORIGIN}/api/reliability/forget-shared-reads`);
    const response = await request.get(`${ORIGIN}/jobs/${slug}`);
    html = await response.text();
    return response.status();
  }, { timeout: 90_000, intervals: [1000] }).toBe(200);

  // The raw document, as a crawler that runs no JavaScript reads it.
  expect(html).toContain("<h1>");
  expect(html).toContain("Get access to see the full job");
  expect(html).toContain("sealed carton");
  expect(html).toMatch(/Texas|United States/);
  expect(html).toMatch(/>posted (today|\d+ days? ago)/);
  expect(html).toContain(`<link rel="canonical" href="https://tryblueprint.io/jobs/${slug}"`);
  expect(html).toContain('"@type":"Demand"');
  expect(html).not.toContain("JobPosting");
  for (const planted of [...PLANTED, requestId, token]) expect(html.toLowerCase(), planted).not.toContain(planted.toLowerCase());

  // With JavaScript off, the page a person would see is the same content.
  const plain = await browser.newContext({ javaScriptEnabled: false });
  const bare = await plain.newPage();
  await bare.goto(`${ORIGIN}/jobs/${slug}`);
  const visible = await bare.locator("body").innerText();
  expect(visible).toContain("Get access to see the full job");
  expect(visible).toContain("sealed carton");
  for (const planted of PLANTED) expect(visible.toLowerCase(), planted).not.toContain(planted.toLowerCase());
  await plain.close();

  // The sitemap and /jobs.json list it, never by the job's id.
  const sitemap = await (await request.get(`${ORIGIN}/sitemap.xml`)).text();
  expect(sitemap).toContain(`https://tryblueprint.io/jobs/${slug}`);
  expect(sitemap).toContain("https://tryblueprint.io/questions");
  const list = await (await request.get(`${ORIGIN}/jobs.json`)).text();
  expect(list).toContain(`/jobs/${slug}`);
  for (const planted of [...PLANTED, requestId]) expect(`${sitemap}${list}`.toLowerCase(), planted).not.toContain(planted.toLowerCase());

  // The app opens the same address: the title, the button, and "Get access to see the full job" carries the job's return path.
  const app = await context.newPage();
  await app.goto(`/jobs/${slug}`, { waitUntil: "networkidle" });
  await expect(app.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(app.getByRole("link", { name: "Get access to see the full job" })).toHaveAttribute("href", `/jobs?next=${encodeURIComponent(`/jobs/${slug}`)}#partner-application`);
  await expect(app.locator("body")).not.toContainText("Quokka");
  // /jobs lists it as one card in the one list of open jobs, under a count line; the old Live jobs box and Open now counts are gone.
  await app.goto("/jobs", { waitUntil: "networkidle" });
  const openJobs = app.locator("[data-open-jobs]");
  await expect(openJobs.locator("[data-open-jobs-count]")).toContainText(/^\d+ open jobs?/);
  await expect(openJobs.getByRole("listitem").first().getByRole("link")).toHaveAttribute("href", new RegExp(`^/jobs/${slug}$`));
  // Bench's rows (2026-12-11): the kind's drawn icon in its own square.
  await expect(openJobs.getByRole("listitem").first().locator(".pj-card-picture svg")).toBeVisible();
  await expect(app.locator("body")).not.toContainText(/Live jobs|Open now/);

  // The site's own job page links to its public page.
  await app.goto(`/capture-upload/${token}`, { waitUntil: "networkidle" });
  await expect(app.getByTestId("public-page-link")).toContainText("Your job's public page", { timeout: 30_000 });
  await expect(app.getByTestId("public-page-link").getByRole("link")).toHaveAttribute("href", `/jobs/${slug}`);

  // A reference that names no job answers 404.
  expect((await request.get(`${ORIGIN}/jobs/j-${"0".repeat(32)}`)).status()).toBe(404);
  await context.close();
  expect(missing).toEqual([]);
});
