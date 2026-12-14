import { mockExternalFonts } from "./helpers/static-assets";
import { expect, test, type Page } from "@playwright/test";

/**
 * The home page's header plays the logo's animation once a visit ("Twin puts the dot on the i", `BrandMotion`): the
 * overlay comes a moment after the page settles, then goes, leaving the whole still logo; a second home page in the same
 * tab does not play it; under reduced motion it never comes. The page's clock runs the timers; the animation's own
 * clock is moved to its end rather than waited out.
 */
test.beforeEach(mockExternalFonts);
test.beforeEach(async ({ page }) => {
  await page.route("**/api/**", async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    await route.fulfill({ contentType: "application/json", body: JSON.stringify(pathname === "/api/csrf" ? { csrfToken: "local-review-token" } : { ok: true }) });
  });
});

const overlay = (page: Page) => page.locator("header .ms-brand-motion, header .ms-brand-motion-dot");
const logo = (page: Page) => page.locator("header a.ms-brand");

async function stillLogoIsWhole(page: Page) {
  await expect(overlay(page)).toHaveCount(0);
  await expect(logo(page)).not.toHaveClass(/ms-brand-playing/);
  await expect(logo(page).locator(".ms-brand-mark")).toBeVisible();
  await expect(logo(page).locator(".ms-wordmark-dot")).toBeVisible();
}

test("the home page's header plays once, then shows the whole still logo; not again in the same tab", async ({ page }) => {
  await page.clock.install();
  await page.goto("/");
  await expect(logo(page)).toHaveAttribute("aria-label", "Fullshift home");
  await expect(overlay(page)).toHaveCount(0);
  await page.clock.runFor(1200);
  await expect(overlay(page)).toHaveCount(2);
  await expect(logo(page)).toHaveClass(/ms-brand-playing/);
  await expect(logo(page).locator(".ms-brand-mark")).toBeHidden();
  await expect(logo(page).locator(".ms-wordmark-dot")).toBeHidden();
  for (const svg of await overlay(page).all()) await expect(svg).toHaveAttribute("aria-hidden", "true");
  await overlay(page).evaluateAll((svgs) => svgs.forEach((svg) => (svg as SVGSVGElement).setCurrentTime(5.6)));
  await page.clock.runFor(7200);
  await stillLogoIsWhole(page);

  // The same tab, the home page again (a new page load): the still logo only.
  await page.goto("/jobs");
  await page.goto("/");
  await page.clock.runFor(3000);
  await stillLogoIsWhole(page);
});

test("never plays when the device asks for reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.install();
  await page.goto("/");
  await page.clock.runFor(3000);
  await stillLogoIsWhole(page);
});

test("never plays off the home page", async ({ page }) => {
  await page.clock.install();
  await page.goto("/jobs");
  await page.clock.runFor(3000);
  await stillLogoIsWhole(page);
});
