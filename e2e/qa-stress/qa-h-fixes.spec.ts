/**
 * Lane H of the stress test of 2026-11-29 (screens and accessibility): browser checks for the layout and accessibility
 * defects the screen walk (`qa-h-screens.spec.ts`) found and the lane fixed, each one only a browser can show. Same
 * harness as the core journey; synthetic addresses only (`@example.test`, client addresses 10.8.x.y).
 */
import { test, expect, type Page } from "@playwright/test";
import { localOnly } from "../helpers/journey";

test.describe.configure({ timeout: 240_000 });

const stamp = String(Date.now()).slice(-6);
let ip = 60;

async function postDescribed(page: Page, sentence = "Pick up each sealed carton from the end of the conveyor and place it on the cart.") {
  const missing: string[] = [];
  await page.context().setExtraHTTPHeaders({ "X-Forwarded-For": `10.8.${ip++}.${(Number(stamp.slice(-2)) % 200) + 20}` });
  await localOnly(page.context(), missing);
  await page.goto("/contact/site-operator");
  await page.locator("#start-task").fill(sentence);
  await page.locator("#start-location").fill("Austin, TX");
  await page.locator("#start-email").fill(`site-h-fix-${stamp}-${ip}@example.test`);
  if (await page.locator("#start-region").count()) await page.locator("#start-region").selectOption("us");
  await page.getByRole("button", { name: "Post my job", exact: true }).click();
  await page.waitForURL(/\/capture-upload\/[^?]+\?step=taps$/, { timeout: 30_000 });
  await expect(page.locator("#dj-taps-question")).toBeVisible({ timeout: 30_000 });
  return missing;
}

const focusedHeading = (page: Page) => page.evaluate(() => {
  const el = document.activeElement as HTMLElement | null;
  return el && /^H[1-6]$/.test(el.tagName) ? el.textContent : `${el?.tagName ?? "none"}`;
});

// H2: the job page's own steps ("See my job", "Add a video", "‹ Back to my job") put focus on the new step's heading.
test("a described job's steps on its page: focus goes to the new step's heading", async ({ page }) => {
  const missing = await postDescribed(page);
  await page.getByRole("button", { name: "Skip for now", exact: true }).press("Enter");
  await expect.poll(() => focusedHeading(page)).toBe("Your job is saved.");
  await page.getByRole("button", { name: "See my job", exact: true }).press("Enter");
  await expect.poll(() => focusedHeading(page)).toBe("Your job");
  await page.getByTestId("add-video-card").getByRole("button", { name: "Add a video", exact: true }).press("Enter");
  await expect.poll(() => focusedHeading(page)).toBe("Add a video");
  await page.getByRole("button", { name: "‹ Back to my job" }).press("Enter");
  await expect.poll(() => focusedHeading(page)).toBe("Your job");
  expect(missing).toEqual([]);
});

// H4: a quick-tap chip shows a focus ring when the keyboard reaches it (it had `outline: none`, only a border shade).
test("a quick-tap chip shows a focus ring", async ({ page }) => {
  const missing = await postDescribed(page);
  await page.locator("#dj-taps-question").focus();
  await page.keyboard.press("Tab");
  const chip = page.locator(".dj-chips button").first();
  await expect(chip).toBeFocused();
  const ring = await chip.evaluate(el => { const style = getComputedStyle(el); return { style: style.outlineStyle, width: parseFloat(style.outlineWidth) }; });
  expect(ring.style).not.toBe("none");
  expect(ring.width).toBeGreaterThanOrEqual(2);
  expect(missing).toEqual([]);
});

// H5: the job page has a main landmark holding the page's content (axe: landmark-one-main, region).
test("the job page has a main landmark", async ({ page }) => {
  const missing = await postDescribed(page);
  await expect(page.getByRole("main")).toHaveCount(1);
  await expect(page.getByRole("main")).toContainText(await page.locator("#dj-taps-question").innerText());
  expect(missing).toEqual([]);
});

// H6: a start form whose post failed with no answer keeps the keyboard on the one thing to press, "Recover saved job".
test("a failed post moves focus to Recover saved job", async ({ page }) => {
  const missing: string[] = [];
  await page.context().setExtraHTTPHeaders({ "X-Forwarded-For": `10.8.${ip++}.${(Number(stamp.slice(-2)) % 200) + 20}` });
  await localOnly(page.context(), missing);
  await page.route("**/api/inbound-request", route => route.fulfill({ status: 503, json: { message: "Synthetic outage." } }));
  await page.goto("/contact/site-operator");
  await page.locator("#start-task").fill("Move the boxes from the shelf to the cart.");
  await page.locator("#start-location").fill("Austin, TX");
  await page.locator("#start-email").fill(`site-h-fix-${stamp}-fail@example.test`);
  if (await page.locator("#start-region").count()) await page.locator("#start-region").selectOption("us");
  await page.getByRole("button", { name: "Post my job", exact: true }).press("Enter");
  await expect(page.getByText("Synthetic outage.", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Recover saved job" })).toBeFocused();
  expect(missing).toEqual([]);
});
