import { expect, type Page } from "@playwright/test";
import { pickSitePlace } from "./sitePlace";

/**
 * The start of a site's job as it works since 2026-11-29 (owner: "the video is optional and on request"): the start
 * form's three fields and "Post my job", the job page's quick taps (left with "Skip for now"), then "Add a video" on the
 * job page, the recording agreement there (the add-video statement, "Agree and continue") and the upload. Returns the job page's address, the
 * start form's request body and a `link` that opens the job page, as the old film-first helpers returned.
 */
export async function postThenAddVideo(page: Page, input: { email: string; address: string; task: string; video: string }) {
  await page.goto("/contact/site-operator", { waitUntil: "networkidle" });
  await expect(page.locator("#start-footage")).toHaveCount(0);
  await page.locator("#start-task").fill(input.task);
  // The country comes only from a picked address (owner, 2026-12-01).
  await pickSitePlace(page, input.address);
  await page.locator("#start-email").fill(input.email);
  const posted = page.waitForRequest(request => request.method() === "POST"
    && /\/api\/(inbound-request|workspace\/capture-start)$/.test(new URL(request.url()).pathname));
  const answered = page.waitForResponse(response => response.request().method() === "POST"
    && /\/api\/(inbound-request|workspace\/capture-start)$/.test(new URL(response.url()).pathname));
  await page.getByRole("button", { name: "Post my job", exact: true }).click();
  const body = (await posted).postDataJSON();
  expect((await answered).status()).toBeLessThan(300);
  // A described job: v7, no recording grant at posting.
  expect(body.descriptionAuthority).toEqual({ granted: true, statementVersion: "2026-12-08.v10" });
  expect(body.consentAttestation).toBeNull();
  await page.waitForURL(/\/capture-upload\/[^?]+\?step=taps$/, { timeout: 30_000 });
  const jobUrl = page.url().split("?")[0];
  await page.getByRole("button", { name: "Skip for now", exact: true }).click({ timeout: 30_000 });
  await page.getByRole("button", { name: "See my job", exact: true }).click();
  await page.getByTestId("add-video-card").getByRole("button", { name: "Add a video", exact: true }).click();
  // Filming keeps its own agreement at this moment: the add-video statement and "Agree and continue".
  await page.getByRole("button", { name: "Agree and continue", exact: true }).click();
  const uploaded = page.waitForResponse(response => response.request().method() === "POST"
    && /\/api\/self-capture\/uploads\/[^/]+(?:\/parts\/complete)?$/.test(new URL(response.url()).pathname), { timeout: 60_000 });
  await page.locator('input[type="file"]').first().setInputFiles(input.video);
  expect((await uploaded).status()).toBeLessThan(300);
  // The page says "Video received." until the job's own view loads; once it has, the first look's line says it instead
  // (whichever comes first: the upload's response above is the proof the video is saved).
  await expect(page.getByText("Video received.", { exact: true }).first()
    .or(page.getByText("We're watching your video.", { exact: true }).first())).toBeVisible({ timeout: 60_000 });
  const link = { getAttribute: async (_name: "href") => jobUrl, click: async () => { await page.goto(jobUrl); } };
  return { link, body, jobUrl };
}
