import { expect, type APIRequestContext, type Page } from "@playwright/test";

/**
 * The start of a site's job as it works since 2026-11-29 (owner: "the video is optional and on request"): the start
 * form's three fields and "Post my job", the job page's quick taps (left with "Skip for now"), then "Add a video" on the
 * job page, the recording agreement there (v6, "Agree and continue") and the upload. Returns the job page's address, the
 * start form's request body and a `link` that opens the job page, as the old film-first helpers returned.
 */
export async function postThenAddVideo(page: Page, input: { email: string; address: string; task: string; video: string }) {
  await page.goto("/contact/site-operator", { waitUntil: "networkidle" });
  await expect(page.locator("#start-footage")).toHaveCount(0);
  await page.locator("#start-task").fill(input.task);
  await page.locator("#start-location").fill(input.address);
  await page.locator("#start-email").fill(input.email);
  await page.locator("#start-region").selectOption("us");
  const posted = page.waitForRequest(request => request.method() === "POST"
    && /\/api\/(inbound-request|workspace\/capture-start)$/.test(new URL(request.url()).pathname));
  const answered = page.waitForResponse(response => response.request().method() === "POST"
    && /\/api\/(inbound-request|workspace\/capture-start)$/.test(new URL(response.url()).pathname));
  await page.getByRole("button", { name: "Post my job", exact: true }).click();
  const body = (await posted).postDataJSON();
  expect((await answered).status()).toBeLessThan(300);
  // A described job: v7, no recording grant at posting.
  expect(body.descriptionAuthority).toEqual({ granted: true, statementVersion: "2026-11-29.v7" });
  expect(body.consentAttestation).toBeNull();
  await page.waitForURL(/\/capture-upload\/[^?]+\?step=taps$/, { timeout: 30_000 });
  const jobUrl = page.url().split("?")[0];
  await page.getByRole("button", { name: "Skip for now", exact: true }).click({ timeout: 30_000 });
  await page.getByRole("button", { name: "See my job", exact: true }).click();
  await page.getByTestId("add-video-card").getByRole("button", { name: "Add a video", exact: true }).click();
  // Filming keeps its own agreement at this moment: the v6 sentence and "Agree and continue".
  await page.getByRole("button", { name: "Agree and continue", exact: true }).click();
  const uploaded = page.waitForResponse(response => response.request().method() === "POST"
    && /\/api\/self-capture\/uploads\/[^/]+(?:\/parts\/complete)?$/.test(new URL(response.url()).pathname), { timeout: 60_000 });
  await page.locator('input[type="file"]').first().setInputFiles(input.video);
  expect((await uploaded).status()).toBeLessThan(300);
  await expect(page.getByText("Video received.", { exact: true }).first()).toBeVisible({ timeout: 60_000 });
  const link = { getAttribute: async (_name: "href") => jobUrl, click: async () => { await page.goto(jobUrl); } };
  return { link, body, jobUrl };
}

/**
 * The site opens the job link we emailed it (its token carries `via: "email"`), as it does from its inbox: that read proves
 * the poster (`recordPosterEmailProof`). A job posted from its description reaches companies only once its poster is
 * proven, with or without a video (owner, 2026-11-29). Read before any delivery pass: a sent row's body is cleared.
 */
export async function openEmailedJobLink(request: APIRequestContext, requestId: string, email: string, origin = "http://127.0.0.1:4183") {
  const viaEmail = (token: string) => {
    try { return JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString("utf8")).via === "email"; } catch { return false; }
  };
  let token: string | undefined;
  await expect.poll(async () => {
    const response = await request.get(`${origin}/api/reliability/outbox?requestId=${encodeURIComponent(requestId)}`);
    const rows = ((await response.json()).rows ?? []) as Array<{ to: string; body: string }>;
    token = rows.filter(row => row.to === email.toLowerCase()).map(row => /\/capture-upload\/([A-Za-z0-9_.-]+)/.exec(row.body ?? "")?.[1])
      .find((value): value is string => Boolean(value) && viaEmail(value as string));
    return Boolean(token);
  }, { timeout: 15_000 }).toBe(true);
  const read = await request.get(`${origin}/api/site-task-brief/${token}/status`);
  expect(read.ok(), await read.text()).toBe(true);
  await expect.poll(async () => {
    const job = await request.get(`${origin}/api/reliability/job?requestId=${encodeURIComponent(requestId)}`);
    return (await job.json()).access?.reason;
  }, { timeout: 15_000 }).not.toBe("poster_not_proven");
}
