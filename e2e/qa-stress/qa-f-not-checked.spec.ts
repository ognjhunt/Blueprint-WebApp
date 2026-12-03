/**
 * F-10 (stress test lane F, 2026-11-29; owner approved the fix): when the name check over the site's words keeps
 * failing, the site's page said "Companies do not see these words yet. We are taking names, addresses and contact
 * details out of them first." however many passes failed, and never that rewording may help, though some words can
 * never pass. Now, after three failed passes on the same words, "What companies read" says "We could not check these
 * words yet. Companies do not see them. Rewording may help."; before three it keeps the line it always had; reworded
 * words start again; and a later pass that succeeds shows the words.
 *
 * On the journey harness: the scripted name check is made to fail with `/api/reliability/redactor-fails`, and each failed
 * pass's back-off (a minute, then four) is stood in for by setting its row's end time back in the Firestore emulator, as
 * the unit tests' `forgetBackOff` does. Synthetic data only.
 */
import { test, expect, type APIRequestContext } from "@playwright/test";
import { postDescribed, proveByEmail, SCREENS } from "./qa-c-lib";
import { FIRESTORE_EMULATOR, ORIGIN, PROJECT } from "../helpers/journey";
import { COMPANIES_READ_NOT_CHECKED, COMPANIES_READ_PENDING, COMPANIES_READ_TITLE } from "../../client/src/lib/companiesRead";

test.use({ viewport: { width: 1280, height: 900 } });

const DOCS = `http://${FIRESTORE_EMULATOR}/v1/projects/${PROJECT}/databases/(default)/documents`;
const OWNER = { Authorization: "Bearer owner" };

/** The job's screening rows (not its budget docs): name, status and attempts. */
async function screeningRows(request: APIRequestContext, requestId: string) {
  const response = await request.get(`${DOCS}/inboundRequests/${requestId}/freeTextScreenings?pageSize=100`, { headers: OWNER });
  expect(response.ok(), await response.text()).toBe(true);
  const body = await response.json() as { documents?: Array<{ name: string; fields: Record<string, any> }> };
  return (body.documents ?? []).filter(doc => /\/[a-f0-9]{64}$/.test(doc.name)).map(doc => ({ name: doc.name,
    status: doc.fields.status?.stringValue as string | undefined, attempts: Number(doc.fields.attempts?.integerValue ?? 0) }));
}
/** A failed pass may be tried again at once: its back-off is stood in for, as the unit tests do. */
async function forgetBackOff(request: APIRequestContext, requestId: string) {
  for (const row of await screeningRows(request, requestId)) if (row.status === "failed") {
    const response = await request.patch(`http://${FIRESTORE_EMULATOR}/v1/${row.name}?updateMask.fieldPaths=endedAtMs`,
      { headers: OWNER, data: { fields: { endedAtMs: { integerValue: "0" } } } });
    expect(response.ok(), await response.text()).toBe(true);
  }
}
const failNext = async (request: APIRequestContext, calls: number) =>
  expect((await request.post(`${ORIGIN}/api/reliability/redactor-fails?calls=${calls}`)).ok()).toBe(true);

test("F-10: after three failed name checks on the same words the site is told rewording may help; reworded, they start again; a later pass shows them", async ({ browser, request }) => {
  test.setTimeout(300_000);
  const stamp = String(Date.now());
  const missing: string[] = [];
  const sentence = "Move sealed cartons from the conveyor to the cart.";
  // Failing from before the post: a job is listed as it is posted (owner, 2026-12-02), so its words are read at once.
  await failNext(request, 50);
  try {
    const job = await postDescribed(browser, missing, { n: 700, stamp, task: sentence });
    await proveByEmail(request, job);
    const read = job.page.getByRole("region", { name: COMPANIES_READ_TITLE });
    // Each load of the site's page reads its status, which starts the pass the back-off allows and waits for it.
    const seen: Array<{ failed: number; line: string }> = [];
    for (let load = 0; load < 6 && !seen.some(item => item.failed >= 3); load += 1) {
      // The first pass ran as the job was posted (owner, 2026-12-02: the name check starts at posting). The first load
      // keeps its back-off, so the page shows the words after that one failed pass, as a site opening its job then would;
      // each later load stands in for the back-off, so the load's own read starts the next pass.
      if (load > 0) await forgetBackOff(request, job.requestId);
      await job.page.goto(job.jobUrl);
      await expect(read).toBeVisible({ timeout: 60_000 });
      const failed = Math.max(0, ...(await screeningRows(request, job.requestId)).map(row => row.status === "failed" ? row.attempts : 0));
      const line = failed >= 3 ? COMPANIES_READ_NOT_CHECKED : COMPANIES_READ_PENDING;
      await expect(read.getByText(line, { exact: true }), `after ${failed} failed passes`).toBeVisible();
      await expect(read.getByText(failed >= 3 ? COMPANIES_READ_PENDING : COMPANIES_READ_NOT_CHECKED, { exact: true })).toHaveCount(0);
      if (!seen.some(item => item.failed === failed)) {
        seen.push({ failed, line });
        await job.page.screenshot({ path: `${SCREENS}/f10-after-${failed}-failed.png`, fullPage: true });
      }
    }
    expect(seen.map(item => item.failed)).toEqual(expect.arrayContaining([1, 2, 3]));
    // The site rewords its job: new words, no failed pass on them yet, so the line it always had.
    const reworded = "Move each sealed carton from the conveyor onto the cart.";
    const edited = await job.page.request.post(`${ORIGIN}/api/site-task-brief/${encodeURIComponent(job.token)}/confirm`,
      { data: { confirmedBy: "site", summary: reworded } });
    expect(edited.status(), await edited.text()).toBe(200);
    await job.page.goto(job.jobUrl);
    await expect(read).toBeVisible({ timeout: 60_000 });
    await expect(read.getByText(COMPANIES_READ_PENDING, { exact: true })).toBeVisible();
    await expect(read.getByText(COMPANIES_READ_NOT_CHECKED, { exact: true })).toHaveCount(0);
    await job.page.screenshot({ path: `${SCREENS}/f10-reworded.png`, fullPage: true });
    // The name check answers again: the next pass shows the words as companies read them.
    await failNext(request, 0);
    await forgetBackOff(request, job.requestId);
    await job.page.goto(job.jobUrl);
    await expect(read.getByText(`“${reworded}”`)).toBeVisible({ timeout: 60_000 });
    await expect(read.getByText(COMPANIES_READ_NOT_CHECKED, { exact: true })).toHaveCount(0);
    await job.page.screenshot({ path: `${SCREENS}/f10-checked.png`, fullPage: true });
    await job.context.close();
    expect(missing, "routes outside the harness").toEqual([]);
  } finally {
    await failNext(request, 0);
  }
});
