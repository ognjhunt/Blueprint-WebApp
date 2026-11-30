/**
 * Stress test 2026-11-29, H-26 (owner-approved): the targets lane H measured as passing WCAG 2.5.8 only by their spacing
 * reach 24 x 24 px. Layout needs a browser, so this is a browser check, on the core journey's harness (real handlers,
 * Firebase emulators, an outbox that never reaches a mail provider). Synthetic addresses only (`@example.test`, client
 * addresses 10.12.x.y). The company website on its page, an applicant's website link and "Why" are measured on their
 * own screens by lane H's screen walk (`qa-h-screens.spec.ts`), rerun with this change.
 *
 * Not changed, so not checked: "Back to Blueprint" in the job page's header (H-19): the header is off limits.
 */
import { test, expect, type Locator } from "@playwright/test";
import { localOnly, applyAndApprove, companyBrowser, type Company } from "../helpers/journey";

test.describe.configure({ timeout: 240_000 });

const stamp = String(Date.now()).slice(-6);
const letters = (value: string) => value.replace(/\d/g, digit => "abcdefghij"[Number(digit)]);
let ip = 20;
const nextIp = () => `10.12.${ip++}.${(Number(stamp.slice(-2)) % 200) + 20}`;

async function size(target: Locator) {
  await expect(target).toBeVisible({ timeout: 30_000 });
  const box = await target.boundingBox();
  return { width: Math.round((box?.width ?? 0) * 10) / 10, height: Math.round((box?.height ?? 0) * 10) / 10 };
}
async function expectTarget(name: string, target: Locator) {
  const measured = await size(target);
  console.log(`target ${name}: ${measured.width} x ${measured.height}`);
  expect.soft(measured.width >= 24 && measured.height >= 24, `${name} is at least 24 x 24 px (it is ${measured.width} x ${measured.height})`).toBe(true);
}

test("sign-in and the signed-out job page: Forgot password? and the gate's Privacy Policy", async ({ page }) => {
  const missing: string[] = [];
  await page.context().setExtraHTTPHeaders({ "X-Forwarded-For": nextIp() });
  await localOnly(page.context(), missing);
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/sign-in");
    await expectTarget(`Forgot password? at ${width}`, page.getByRole("link", { name: "Forgot password?" }));
    await page.goto(`/jobs/qa-ui-${stamp}`);
    await expect(page.getByRole("heading", { level: 1, name: "Sign in to see this job" })).toBeVisible({ timeout: 30_000 });
    await expectTarget(`the gate's Privacy Policy at ${width}`, page.locator(".company-job-gate-form").getByRole("link", { name: "Privacy Policy" }));
  }
  expect(missing).toEqual([]);
});

test("an approved company: Back to jobs on a job it cannot see, the account's Sign out and its footer", async ({ browser, request }) => {
  const missing: string[] = [];
  const company: Company = { email: `co-ui-${stamp}@targets-robotics.example.test`, name: `Targets Robotics ${letters(stamp)}`,
    website: "https://targets-robotics.example.test", contact: "Robin Target", password: "lane-ui-company-pass", ip: nextIp() };
  await applyAndApprove(request, company);
  const { context, page } = await companyBrowser(browser, company, missing, `qa-ui-gone-${stamp}`, { viewport: { width: 390, height: 844 } });
  await expect(page.getByRole("heading", { level: 1, name: "This job is no longer available" })).toBeVisible({ timeout: 30_000 });
  await expectTarget("Back to jobs at 390", page.getByRole("link", { name: "Back to jobs" }));
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/settings/deployment-offer");
    await expect(page.getByRole("heading", { level: 1, name: "Your deployment offer" })).toBeVisible({ timeout: 30_000 });
    const footer = page.locator("footer.ws-footer");
    await expectTarget(`footer Privacy at ${width}`, footer.getByRole("link", { name: "Privacy" }));
    await expectTarget(`footer Terms at ${width}`, footer.getByRole("link", { name: "Terms" }));
    await expectTarget(`footer Cookie settings at ${width}`, footer.getByRole("button", { name: "Cookie settings" }));
    if (width >= 1024) await expectTarget(`Sign out at ${width}`, page.getByRole("button", { name: "Sign out" }));
  }
  await context.close();
  expect(missing).toEqual([]);
});

test("a site's job page whose status cannot be read: Try again", async ({ page }) => {
  const missing: string[] = [];
  await page.context().setExtraHTTPHeaders({ "X-Forwarded-For": nextIp() });
  await localOnly(page.context(), missing);
  await page.goto("/contact/site-operator");
  await page.locator("#start-task").fill("Pick up each sealed carton from the end of the conveyor and place it on the cart.");
  await page.locator("#start-location").fill("Austin, TX");
  await page.locator("#start-email").fill(`site-ui-${stamp}@example.test`);
  if (await page.locator("#start-region").count()) await page.locator("#start-region").selectOption("us");
  await page.getByRole("button", { name: "Post my job", exact: true }).click();
  await page.waitForURL(/\/capture-upload\/[^?]+\?step=taps$/, { timeout: 30_000 });
  const jobUrl = page.url().replace(/\?.*$/, "");
  await page.route("**/api/site-task-brief/*/status", route => route.fulfill({ status: 503, json: { error: "Synthetic outage." } }));
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(jobUrl);
    await expectTarget(`Try again at ${width}`, page.getByRole("button", { name: "Try again" }));
  }
  expect(missing).toEqual([]);
});
