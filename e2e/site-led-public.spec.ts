import { mockExternalFonts } from "./helpers/static-assets";
import { expect, test, type Page } from "@playwright/test";

test.beforeEach(mockExternalFonts);

// Every submission is intercepted. These tests never send an inquiry or email.
test.beforeEach(async ({ page }) => {
  await page.route("**/api/**", async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    await route.fulfill({ contentType: "application/json", body: JSON.stringify(pathname === "/api/csrf" ? { csrfToken: "local-review-token" } : { ok: true }) });
  });
});

test("the Terms and Privacy Policy link to the previous versions, which stay published", async ({ page }) => {
  for (const [path, previous, heading] of [["/terms", "/terms/previous", "Terms of Service"], ["/privacy", "/privacy/previous", "Privacy Policy"]]) {
    await page.goto(path);
    const link = page.locator("article").getByRole("link", { name: "previous version" });
    await expect(link).toHaveAttribute("href", previous);
    await link.click();
    await expect(page).toHaveURL(new RegExp(`${previous}$`));
    await expect(page.locator(".minimal-site h1")).toHaveText(heading);
    await expect(page.getByText(/^Previous version, effective/)).toBeVisible();
  }
});

test("the check button and email reassurance are visible without scrolling on short screens", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-29T12:00:00Z"));
  for (const [width, height] of [[320, 568], [375, 800], [390, 720], [890, 720], [1280, 680], [1280, 720], [1366, 768], [1600, 720]]) {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    await expect(page.locator(".legal-update-banner")).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const hero = page.locator(".hero-box");
    const check = hero.getByRole("button", { name: "Check my job" });
    for (const action of [check, hero.locator("#home-free")]) {
      await expect(action, `${width} x ${height}`).toBeInViewport({ ratio: 1 });
      // Intersection alone misses a fixed panel covering the button.
      expect(await action.evaluate(el => {
        const { left, top, width, height } = el.getBoundingClientRect();
        return [2, height / 2, height - 2].every(y => el.contains(document.elementFromPoint(left + width / 2, top + y)));
      }), `${width} x ${height}`).toBe(true);
    }
  }
});

// Also while the site-wide notice of the updated Terms sits above the page, until January 2, 2027.
for (const now of ["2026-12-29T12:00:00Z", "2027-01-03T12:00:00Z"]) test(`on a small phone the check is visible before scrolling and providers can use the footer, on ${now.slice(0, 10)}`, async ({ page }) => {
  await page.clock.setFixedTime(new Date(now));
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/");
  // The hero's box with its button is a site's way in; the header has no second one here while posting is off (owner,
  // 2026-12-21).
  const start = page.locator("main .pp-hero").getByRole("button", { name: "Check my job" });
  const companies = page.getByRole("navigation", { name: "Footer navigation" }).getByRole("link", { name: "For robot providers" });
  await expect(page.locator(".legal-update-banner")).toHaveCount(now < "2027" ? 1 : 0);
  await expect(start).toBeInViewport({ ratio: 1 });
  await expect(page.locator("main .pp-hero a[href='/jobs']")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await page.locator("main .pp-hero").getByRole("textbox").fill("Stack each sealed carton on the pallet by the dock door");
  await start.click();
  await expect(page).toHaveURL(/\/post$/);
  await expect(page.locator("#start-task")).toHaveValue("Stack each sealed carton on the pallet by the dock door");
  await page.goto("/");
  await companies.click();
  // Find jobs leads with what a company does next (owner, 2026-11-30; C-4): "Request access", to the application, and
  // "Already approved? Sign in"; the example jobs come after them.
  await expect(page.getByRole("heading", { name: "Find work your robots can do.", level: 1 })).toBeInViewport();
  const intro = page.locator(".find-jobs .fj-intro");
  await expect(intro.getByRole("heading", { name: "Request access" })).toBeInViewport();
  await expect(intro.getByLabel("Your name")).toBeInViewport();
  await expect(intro.getByRole("link", { name: "Sign in", exact: true })).toHaveAttribute("href", "/sign-in?next=%2Fcontact%2Frobot-team");
  await expect(intro.getByRole("link", { name: "See example jobs" })).toHaveAttribute("href", "#sample-job");
  // Owner, 2026-12-10: computer-made example jobs (clip plus made-up details) replaced the five real sample jobs, in the section the old links land on; the packing job leads (2026-12-14).
  const examples = page.locator("#sample-job");
  await expect(examples.getByRole("heading", { name: "Example jobs", level: 2 })).toBeAttached();
  await expect(examples.getByRole("tab")).toHaveText(["Order packing", "Pharmacy pickups", "Night restock", "Supply carts", "Café drinks", "Patch cords", "Tomato harvest"]);
  // Bench (2026-12-11): each is said to be made up, and its clip to be computer-made, not a real site.
  await expect(examples).toContainText("These are made up to show what you can learn from a job packet.");
  await expect(examples).toContainText("Computer-made, not a real site");
  await expect(examples.locator("video")).toHaveCount(1);
  await examples.getByRole("tab", { name: "Supply carts" }).click();
  await expect(examples.getByRole("heading", { name: "Move a supply cart into its bay" })).toBeVisible();
  await expect(examples.locator("video")).toHaveAttribute("poster", "/example-clip-posters/hospital-carts.webp");
  await expect(examples.locator("video")).toHaveCount(1);
  await expect(examples.getByText("Hear about the jobs you want.")).toBeVisible();
  await expect(page.getByRole("region", { name: "On a live job" })).toHaveCount(0);
  await expect(examples).not.toContainText(/Sample jobs|real deployment|YouTube/);
  // Bench's access page ("Request access"): the application beside the intro, and "‹ Find jobs" back to its place on Find jobs.
  await page.goto("/contact/robot-team");
  await expect(page.getByRole("heading", { name: "Request access", level: 1 })).toBeVisible();
  await expect(page.getByRole("form", { name: "Deployment company access request" })).toBeVisible();
  await expect(page.getByRole("main").getByRole("link", { name: "Find jobs", exact: true })).toHaveAttribute("href", "/jobs#partner-application");
});

// The phone header (Bench, 2026-12-11): one row, the brand, the site's button and the menu button; the menu, a modal panel,
// has every link. The site's steps are on the home page, a deployment company's on Find jobs.
test("on a phone the menu leads with ownership and providers can use the footer", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const header = page.locator("header.bare-site-head");
  // On the home page the box is the check, so the site's button is not in the header; on every other page it is.
  await page.goto("/");
  await expect(header.getByRole("button", { name: "Open menu" })).toBeVisible();
  await expect(header.getByRole("link", { name: "Check my job", exact: true })).toHaveCount(0);
  await page.goto("/questions");
  await expect(header.getByRole("link", { name: "How it works" })).toBeHidden();
  await expect(header.getByRole("link", { name: "For robot providers" })).toBeHidden();
  await expect(header.getByRole("link", { name: "Sign in", exact: true })).toBeHidden();
  const menuButton = header.getByRole("button", { name: "Open menu" });
  const brand = await header.getByRole("link", { name: "Fullshift home" }).boundingBox();
  for (const target of [header.getByRole("link", { name: "Check my job", exact: true }), menuButton]) {
    const box = (await target.boundingBox())!;
    expect(Math.abs(box.y + box.height / 2 - (brand!.y + brand!.height / 2))).toBeLessThan(4);
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.width).toBeGreaterThanOrEqual(44);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  // The menu: a modal dialog named "Menu", every link one per row; Escape closes it and the keyboard is back on the button.
  await expect(menuButton).toHaveAttribute("aria-expanded", "false");
  await expect(menuButton).toHaveAttribute("aria-controls", "site-menu");
  await menuButton.click();
  const menu = page.getByRole("dialog", { name: "Menu" });
  await expect(menu).toBeVisible();
  await expect(menuButton).toHaveAttribute("aria-expanded", "true");
  await expect(menu.getByRole("link")).toHaveText(["Home", "Robot ownership", "How it works", "Check my job", "Questions"]);
  await expect(menu.getByRole("link", { name: "Sign in" })).toHaveCount(0);
  for (const link of await menu.getByRole("link").all()) expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(menuButton).toHaveAttribute("aria-expanded", "false");
  await expect(menuButton).toBeFocused();
  await menuButton.click();
  await page.getByRole("dialog", { name: "Menu" }).getByRole("button", { name: "Close menu" }).click();
  await expect(page.getByRole("dialog", { name: "Menu" })).toBeHidden();
  await expect(menuButton).toBeFocused();

  await page.goto("/");
  await expect(page.getByRole("list", { name: "How it works for sites" })).toBeVisible();
  await page.getByRole("navigation", { name: "Footer navigation" }).getByRole("link", { name: "For robot providers" }).click();
  await expect(page).toHaveURL(/\/jobs$/);
  await expect(page.locator(".fj-intro + #sample-job")).toBeVisible();
});

test("old marketing links resolve to the minimal website without losing source context", async ({ page }) => {
  for (const [from, to] of [["/for-robot-teams", "/contact/robot-team"], ["/vision", "/"], ["/governance", "/privacy"]]) {
    await page.goto(`${from}?source=legacy-review`);
    await expect(page).toHaveURL(new RegExp(`${to.replaceAll("/", "\\/")}\\?source=legacy-review`));
    await expect(page.locator(".minimal-site h1")).toBeVisible();
  }
  await page.goto("/contact?source=legacy-review");
  await expect(page).toHaveURL(url => url.pathname + url.search === "/?source=legacy-review");
});

// Owner, 2026-12-29: "Send them home". The home page's box is the same check, so its page opens only with something to show.
test("a visit to the check page with nothing to show opens the home page; a link's job and an emailed link stay", async ({ page }) => {
  const home = "Could a robot handle this task?";
  await page.goto("/questions");
  for (const address of ["/post?utm_source=newsletter", "/contact/site-operator?utm_source=newsletter"]) {
    await page.goto(address);
    await expect(page).toHaveURL(url => url.pathname + url.search === "/?utm_source=newsletter");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(home);
    await expect(page.locator(".hero-box textarea")).toBeEditable();
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://fullshift.us/");
  }
  await page.goto("/post?job=Fold+towels");
  await expect(page.getByRole("form", { name: "Check your job" })).toBeVisible();
  await expect(page.locator("#start-task")).toHaveValue("Fold towels");
  await page.goto("/post#stop-updates");
  await expect(page).toHaveURL(/\/post#stop-updates$/);
  await expect(page.getByRole("heading", { level: 1 })).not.toHaveText(home);
});

test("the site page is the start form alone, on a phone too", async ({ page }) => {
  for (const viewport of [{ width: 1536, height: 1024 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    await page.goto("/contact/site-operator?job=Fold+towels");
    await expect(page.getByRole("form", { name: "Check your job" })).toBeVisible();
    await expect(page.getByText("How this works", { exact: true })).toHaveCount(0);
    await expect(page.locator("#gate-sceneStability")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Send inquiry" })).toHaveCount(0);
  }
});

test("ownership and how it works keep the job in progress on phones and desktop", async ({ page }) => {
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    const draft = page.locator(".hero-box textarea");
    const words = "Pack orders and check for leaks.";
    await draft.fill(words);
    for (const [link, id] of [["Robot ownership", "ownership"], ["How it works", "how-it-works"]]) {
      const menu = page.getByRole("dialog", { name: "Menu" });
      if (width === 390) await page.getByRole("button", { name: "Open menu" }).click();
      const nav = width === 390 ? menu : page.getByRole("navigation", { name: "Main navigation" });
      await nav.getByRole("link", { name: link }).click();
      await expect(menu).toBeHidden();
      await expect(page).toHaveURL(new RegExp("#" + id + "$"));
      await expect(page.locator("#" + id + " h2")).toBeInViewport();
      await expect(draft).toHaveValue(words);
    }
  }
});

test("the public pages show how a site checks a job and how companies review jobs", async ({ page }) => {
  await page.goto("/");
  const siteSteps = page.getByRole("list", { name: "How it works for sites" });
  await expect(siteSteps).toContainText("Show us one job");
  await expect(siteSteps).toContainText("Check the evidence");
  await expect(siteSteps).toContainText("Check each shift");
  await expect(siteSteps).toContainText("Keep it running");
  await expect(page.getByText("What you can count on")).toHaveCount(0);

  await page.goto("/how-it-works");
  await expect(page).toHaveURL(/\/#how-it-works$/);

  await page.goto("/partners");
  await expect(page).toHaveURL(/\/jobs$/);
  await expect(page.locator("main")).toContainText("See what businesses need before you make a site visit.");
  await expect(page.locator("main")).not.toContainText("You answer in a minute.");
});

test("old pricing reaches the free beta page with one CTA", async ({ page }) => {
  await page.goto("/pricing?source=legacy-review#scope");
  await expect(page).toHaveURL(/\/questions\?source=legacy-review#scope$/);
  await expect(page.locator("h1")).toHaveText("Questions");
  await expect(page.locator("main")).toContainText("Free for everyone.");
  await expect(page.getByText("No. You can request a private review with Fullshift.")).toBeVisible();
  await expect(page.locator("main .bare-button")).toHaveCount(1);
  await expect(page.locator("main").getByRole("link", { name: "Check my job" })).toHaveAttribute("href", "/post");
  await expect(page.locator("main")).not.toContainText("$2,500");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://fullshift.us/questions");
});

test("Request access centers the heading and form, keeping the heading visible on short screens", async ({ page }) => {
  await page.goto("/jobs");
  const application = page.locator("#partner-application");
  await expect(application.getByRole("heading", { name: "Request access" })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  for (const [width, height] of [[1440, 1050], [390, 844], [320, 480]]) {
    await page.setViewportSize({ width, height });
    // The page measures the form again on the frame after a resize. On a busy machine the jump below could come first and
    // use the height from before it, so wait for the new one.
    await expect.poll(() => application.evaluate((element: HTMLElement) =>
      element.style.getPropertyValue("--application-half-height") === `${element.offsetHeight / 2}px`)).toBe(true);
    await page.goto("/jobs#sample-job");
    await page.goto("/jobs#partner-application");
    await expect(page).toHaveURL(/#partner-application$/);
    await expect.poll(() => application.evaluate(element => {
      const bounds = element.getBoundingClientRect();
      const target = Math.min(bounds.top + scrollY, Math.max(16, (innerHeight - bounds.height) / 2));
      return Math.abs(bounds.top - target);
    })).toBeLessThan(2);
  }
});
