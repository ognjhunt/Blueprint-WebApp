/**
 * Lane B, case 2: a job started without a video under an older statement (v5, v3: a start page opened before 2026-11-29
 * sends them, and the intake still records them). Under v3, whose words share nothing, it is not listed until its site
 * presses the one-press v7 agreement on its page (`/:token/description-consent`, `describedConsentWrite`); then it is listed
 * once its poster is proven. Under v5, whose words share the job but name neither its answers nor its city and state, it is
 * listed at once as its card only (owner, 2026-12-02; `olderJobCard.ts`), and the same press lists it in full. A job
 * outside the United States is offered no agreement and pressing it anyway lists nothing.
 */
import { test, expect } from "@playwright/test";
import { ORIGIN, jobRecord, csrf, outbox, autoSend, firestoreDoc } from "../helpers/journey";
import { approvedCompany, companyView, dumpOutbox, emailedLink, laneIp, note, openOwnerLinkApi, postDescribed, shot, siteBrowser,
  siteEmail, siteStatus, tokenOfUrl, waitAccess, V3, V5, V7, type LaneCompany } from "./qa-b-helpers";
import { SITE_START_CONSENT_DESCRIBED_V10 } from "../../client/src/lib/siteStartConsent";

test.describe.configure({ mode: "serial", timeout: 300_000 });
let companies: LaneCompany[] = [];
const TASK = "Pick up each tote from the end of the packing table and place it on the outbound cart.";

test.beforeAll(async ({ request }) => {
  companies = [await approvedCompany(request, "cobbleford", 11)];
});

const agree = async (request: Parameters<typeof csrf>[0], token: string, statementVersion = V7) =>
  request.post(`${ORIGIN}/api/site-task-brief/${encodeURIComponent(token)}/description-consent`,
    { headers: await csrf(request), data: { statementVersion } });

test("a v5 job: listed as its card at once, then in full after the one press, sent once; a second press changes nothing", async ({ browser, request }) => {
  const missing: string[] = [];
  const email = siteEmail("older-v5");
  const posted = await postDescribed(request, { email, task: TASK, ip: laneIp(2, 1), version: V5 }, "2-older-v5-proven");
  expect(posted.status, JSON.stringify(posted.body)).toBe(201);
  // v5's words share the job: listed as its card only, with no proof needed for a card (owner, 2026-12-02).
  await waitAccess(request, posted.requestId, { listed: true, reason: "job_card_only" });
  const link = await emailedLink(request, posted.requestId);
  await openOwnerLinkApi(request, tokenOfUrl(link));
  await expect.poll(async () => (await jobRecord(request, posted.requestId)).sends.length, { timeout: 30_000 }).toBeGreaterThanOrEqual(1);
  // A company reads the card: its description, its kind and the country.
  expect((await companyView(request, companies[0], posted.requestId)).jobStatus).toBe(200);
  const before = await siteStatus(request, tokenOfUrl(link));
  expect(before?.companyStatus?.described).toMatchObject({ posted: false, listed: false, agreementAvailable: true, card: true });
  expect(before?.companyStatus?.sharing).toMatchObject({ state: "visible", card: true });

  // The page shows v7 word for word beside its one button; the press lists it.
  const { context, page } = await siteBrowser(browser, laneIp(2, 1), missing);
  await page.goto(link);
  const agreement = page.getByTestId("described-agreement");
  await expect(agreement).toBeVisible({ timeout: 30_000 });
  await expect(agreement).toContainText(SITE_START_CONSENT_DESCRIBED_V10);
  await shot(page, "2-older-v5-agreement");
  const pressed = page.waitForResponse(response => response.url().endsWith("/description-consent"));
  await agreement.getByRole("button", { name: "Post my job", exact: true }).click();
  expect((await pressed).status()).toBe(200);
  await waitAccess(request, posted.requestId, { listed: true, reason: "no_video_yet" });
  await expect.poll(async () => (await jobRecord(request, posted.requestId)).sends.length, { timeout: 30_000 }).toBeGreaterThanOrEqual(1);
  await expect(page.getByTestId("described-status")).toContainText("Live", { timeout: 30_000 });
  await shot(page, "2-older-v5-after-agreement");
  const stored = await firestoreDoc(request, `inboundRequests/${posted.requestId}`) as any;
  expect(stored.request.description_authority).toMatchObject({ granted: true, statement_version: V7, recorded_by: "signed_owner_link" });
  expect(stored.request.description_authority_earlier.map((row: any) => row.statement_version)).toEqual([V5]);
  const sends = (await jobRecord(request, posted.requestId)).sends;

  // Pressed again (a stale page, a double press): refused, nothing changes, nothing more is sent.
  const again = await agree(request, tokenOfUrl(link));
  expect(again.status()).toBe(409);
  await autoSend(request);
  const after = await firestoreDoc(request, `inboundRequests/${posted.requestId}`) as any;
  expect(after.request.description_authority_earlier).toHaveLength(1);
  expect((await jobRecord(request, posted.requestId)).sends.map(send => send.id)).toEqual(sends.map(send => send.id));
  await dumpOutbox(request, "2-older-v5-proven", [posted.requestId]);
  await context.close();
  expect(missing).toEqual([]);
});

test("a v3 job not proven yet: the press lists it (owner, 2026-12-02); its emailed link proves the poster; two presses at once record one agreement", async ({ request }) => {
  const posted = await postDescribed(request, { email: siteEmail("older-v3"), task: TASK, ip: laneIp(2, 2), version: V3 }, "2-older-v3");
  expect(posted.status, JSON.stringify(posted.body)).toBe(201);
  expect((await jobRecord(request, posted.requestId)).access).toEqual({ listed: false, reason: "older_statement" });
  const [one, two] = await Promise.all([agree(request, posted.token!), agree(request, posted.token!)]);
  note("2-older", `two concurrent presses: ${one.status()} ${two.status()}`);
  expect([one.status(), two.status()].sort()).toEqual([200, 409]);
  const stored = await firestoreDoc(request, `inboundRequests/${posted.requestId}`) as any;
  expect(stored.request.description_authority_earlier.map((row: any) => row.statement_version)).toEqual([V3]);
  await new Promise(resolve => setTimeout(resolve, 1_000));
  expect((await jobRecord(request, posted.requestId)).access).toEqual({ listed: true, reason: "no_video_yet" });
  expect((await siteStatus(request, posted.token!))?.companyStatus?.described).toMatchObject({ posted: true, listed: true, unproven: true });
  await openOwnerLinkApi(request, tokenOfUrl(await emailedLink(request, posted.requestId)));
  await waitAccess(request, posted.requestId, { listed: true });
  await expect.poll(async () => (await jobRecord(request, posted.requestId)).sends.length, { timeout: 30_000 }).toBeGreaterThanOrEqual(1);
  await dumpOutbox(request, "2-older-v3", [posted.requestId]);
});

test("outside the United States: no agreement is offered, a hand-made press is refused, and nothing is listed or sent", async ({ request }) => {
  // The start form saves a site outside the US under v3; a hand-made request names v7 for one.
  const v3 = await postDescribed(request, { email: siteEmail("nonus-v3"), task: TASK, ip: laneIp(2, 3), version: V3, region: "non_us",
    place: "Lyon, France" }, "2-non-us");
  const v7 = await postDescribed(request, { email: siteEmail("nonus-v7"), task: TASK, ip: laneIp(2, 4), version: V7, region: "non_us",
    place: "Leeds, United Kingdom" }, "2-non-us");
  note("2-older", `non-US posts: v3 ${v3.status} token=${Boolean(v3.token)}; v7 ${v7.status} token=${Boolean(v7.token)}`);
  for (const job of [v3, v7]) {
    expect(job.status, JSON.stringify(job.body)).toBe(201);
    expect((await jobRecord(request, job.requestId)).access.listed).toBe(false);
    // The emailed link, when there is one, is opened: still not listed.
    const links = (await outbox(request, job.requestId)).flatMap(row => [...row.body.matchAll(/\/capture-upload\/([A-Za-z0-9_.-]+)/g)].map(match => match[1]));
    for (const token of links) await openOwnerLinkApi(request, token);
    const token = job.token ?? links[0];
    if (token) {
      const status = await siteStatus(request, token);
      expect(status?.companyStatus?.described?.agreementAvailable).toBeUndefined();
      const pressed = await agree(request, token);
      expect(pressed.status()).toBe(409);
    }
    await autoSend(request);
    const record = await jobRecord(request, job.requestId);
    expect(record.access.listed).toBe(false);
    expect(record.sends).toEqual([]);
    note("2-older", `non-US ${job.requestId}: reason=${record.access.reason}`);
  }
  await dumpOutbox(request, "2-non-us", [v3.requestId, v7.requestId]);
});
