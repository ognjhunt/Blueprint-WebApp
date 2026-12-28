import { mockExternalFonts } from "./helpers/static-assets";
import { TYPED_STARTERS, fullerTypedExample } from "../client/src/lib/jobExamples";
import { test, expect } from "@playwright/test";

test.beforeEach(mockExternalFonts);

test("homepage explains the offer and shows both paths and a labeled example", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Could a robot handle this task?");
  const header = page.getByRole("banner");
  await expect(header.getByRole("link", { name: "Sign in" })).toHaveCount(0);
  const main = page.locator("main");
  await expect(main).toContainText("Describe one task. See what a robot could do today and what could get in the way.");
  // The hero (2026-12-10): the description box, six example buttons, Continue and "I deploy robots".
  // Posting is off until both sides are ready (owner, 2026-12-21): nothing on the page offers it. The box is the check, so
  // the header has no second button for it here; the closing band has the one link.
  await expect(page.getByRole("link", { name: /^Post / })).toHaveCount(0);
  await expect(header.getByRole("link", { name: "Check my job" })).toHaveCount(0);
  const starts = main.getByRole("link", { name: "Check my job", exact: true });
  await expect(starts).toHaveCount(1);
  await expect(starts.first()).toHaveAttribute("href", "/post");
  await expect(main.getByRole("link", { name: "I deploy robots" }).first()).toHaveAttribute("href", "/jobs");
  const hero = main.locator(".pp-hero");
  await expect(hero.getByRole("textbox", { name: "What does your team do by hand, and what makes it tricky?" })).toBeVisible();
  await expect(hero.getByRole("group", { name: "Start from an example" }).getByRole("button")).toHaveCount(6);
  await expect(hero.getByRole("button", { name: "Check my job" })).toBeVisible();
  await expect(main).not.toContainText("For now, jobs are shown to deployment companies only from sites in the United States.");
  const steps = main.getByRole("list", { name: "How it works for sites" }).getByRole("listitem");
  await expect(steps).toHaveCount(3);
  // Describe and post (owner, 2026-11-29): a video is optional, a small aside under the steps.
  // Owner, 2026-12-16: describe, estimate, browse.
  await expect(steps).toContainText(["Describe your job", "See what’s possible and what it could cost", "Hear when a company could help"]);
  await expect(steps.nth(0)).toContainText("Your own words. No account, no email.");
  // The company's three steps are behind the switch (2026-12-10), with a link to the application on Find jobs.
  await expect(main.getByRole("list", { name: "How it works for deployment companies" })).toHaveCount(0);
  await expect(main).toContainText("Add a video any time.");
  await main.getByRole("tab", { name: "For deployment companies" }).click();
  const companySteps = main.getByRole("list", { name: "How it works for deployment companies" }).getByRole("listitem");
  await expect(companySteps).toHaveCount(3);
  await expect(companySteps).toContainText(["Request access", "We verify your company", "Respond to a job"]);
  await expect(main.getByRole("link", { name: "Request access", exact: true })).toHaveAttribute("href", "/jobs#partner-application");
  await expect(main.getByText("Add a video any time.")).toBeHidden();
  await main.getByRole("tab", { name: "For sites" }).click();
  await expect(steps).toHaveCount(3);
  // The header (2026-12-09): the companies' page where there is room, no "How it works"; the footer carries it too.
  // Site audit, 2026-12-17: signed out it is "For robot providers".
  const nav = page.getByRole("navigation", { name: "Main navigation" });
  await expect(nav.getByRole("link", { name: "For robot providers" })).toHaveAttribute("href", "/jobs");
  await expect(page.locator("header").getByRole("link", { name: "How it works" })).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Footer navigation" }).getByRole("link", { name: "For robot providers" })).toHaveAttribute("href", "/jobs");
  // Owner, 2026-12-10: the hero's example card plays six computer-made clips, with example company answers.
  const card = main.getByRole("region", { name: "Example job" });
  await expect(card).toBeVisible();
  await expect(card).toContainText("Computer-made, not a real site");
  // One video per clip, stacked; only the active one is shown to anyone (the others are aria-hidden and not visible).
  await expect(card.locator("video")).toHaveCount(6);
  await expect(card.locator("video:not([aria-hidden])")).toHaveCount(1);
  await expect(card.locator("video:not([aria-hidden])")).toBeVisible();
  await expect(card).toContainText("1 of 6");
  // Owner, 2026-12-16: under each clip, its own example estimate in place of the example answers, marked as such;
  // still no count of views or responses, which the job page does not show.
  const estimate = card.getByRole("list", { name: "Example estimate" });
  await expect(estimate).toHaveCount(1);
  await expect(estimate).toContainText("Today");
  await expect(card).toContainText("Example figures.");
  // The two robots and the job's pace are on the card (owner, 2026-12-16).
  await expect(estimate).toContainText("Company C · 2 robots at $18 an hour");
  await expect(card).toContainText("1 person packing 40 orders an hour, 80 hours a week at $17 an hour. Example figures.");
  await expect(card.getByRole("list", { name: "Example responses" })).toHaveCount(0);
  await expect(card).not.toContainText("views");
  await card.getByRole("button", { name: "Next example" }).click();
  await expect(card).toContainText("2 of 6");
  // The second example shows its own estimate (owner, 2026-12-16: "Build the figures").
  await expect(estimate).toHaveCount(1);
  await expect(estimate).toContainText("Company B · $0.13 a piece");
  await expect(main).not.toContainText(/pick-up-and-put-down|safety check|which did best|top AI robots|pilot|vendor|integrator/);
});

test("the hero's example button fills the box and Continue opens /post with those words, not in the address", async ({ page }) => {
  await page.goto("/");
  const hero = page.locator("main .pp-hero");
  const box = hero.getByRole("textbox", { name: "What does your team do by hand, and what makes it tricky?" });
  // Owner, 2026-12-17: the button adds what the site wants to improve, the same words Tab takes.
  await hero.getByRole("button", { name: "Fold towels" }).click();
  await expect(box).toHaveValue("Fold clean towels and linens from a laundry cart and stack them by size. We're short staffed and cannot find people to hire.");
  await box.press("Control+End");
  await box.pressSequentially(" Hotel laundry.");
  await hero.getByRole("button", { name: "Check my job" }).click();
  await expect(page).toHaveURL(/\/post$/);
  await expect(page.locator("#start-task")).toHaveValue("Fold clean towels and linens from a laundry cart and stack them by size. We're short staffed and cannot find people to hire. Hotel laundry.");
  // A full reload keeps the words through the saved draft.
  await page.reload();
  await expect(page.locator("#start-task")).toHaveValue("Fold clean towels and linens from a laundry cart and stack them by size. We're short staffed and cannot find people to hire. Hotel laundry.");
});

test("an unchanged Tab-only starter opens a preview and an edit can be checked", async ({ page }) => {
  const checks: string[] = [];
  await page.route("**/api/job-check", route => {
    checks.push(route.request().postDataJSON().task);
    return route.fulfill({ status: 503, json: {} });
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const box = page.locator(".hero-box textarea");
  const words = fullerTypedExample(TYPED_STARTERS[1]);
  // Clearing the box advances to the next placeholder, held still while focused.
  for (let i = 0; i < TYPED_STARTERS.length; i++) {
    await box.press("Tab");
    if (await box.inputValue() === words) break;
    await box.fill("");
  }
  await expect(box).toHaveValue(words);
  await page.locator(".hero-box button[type=submit]").click();
  await expect(page.locator(".dj-example-label")).toHaveText("Example");
  await expect(page.locator(".dj-result h1")).toHaveText("Pick pharmacy orders");
  await page.getByRole("button", { name: "Edit job" }).click();
  const task = words + " Our shelves are 20 inches deep.";
  await page.locator("#start-task").fill(task);
  expect(checks).toEqual([]);
  await page.locator('.dj-advice [data-measure-target="check_job"]').click();
  await expect(page.getByRole("button", { name: "Try again", exact: true })).toBeVisible();
  expect(checks).toEqual([task]);
});

test("trying examples keeps the description recoverable until the visitor edits again", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/");
  const hero = page.locator(".hero-box");
  const box = hero.getByRole("textbox");
  const examples = hero.locator(".hero-starter");
  const restore = hero.getByRole("button", { name: "Restore my text" });
  const task = "We load 450 cases a shift.\n  Some boxes arrive crushed.";
  await examples.first().click();
  await expect(restore).toHaveCount(0);
  await box.fill(task);
  await examples.first().click();
  await expect(box).not.toHaveValue(task);
  await examples.last().click();
  await restore.click();
  await expect(box).toHaveValue(task);
  await expect(box).toBeFocused();
  await expect(restore).toHaveCount(0);
  await expect(page).toHaveURL(/\/$/);

  await examples.first().click();
  await box.press("ControlOrMeta+z");
  await expect(box).toHaveValue(task);
  await expect(restore).toHaveCount(0);
  await examples.last().click();
  await box.pressSequentially(" Twice daily.");
  await expect(restore).toHaveCount(0);
});

// Owner, 2026-12-17: "why is 'check my job' enabled with just placeholder text/without my own input?" (then "Build all
// three"). An empty box stays on the home page and says what to do; the closing band's link opens the empty form.
test("Check my job with an empty box stays here and says what to do; the closing band's link opens the empty form", async ({ page }) => {
  await page.goto("/");
  const hero = page.locator("main .pp-hero");
  const box = hero.getByRole("textbox", { name: "What does your team do by hand, and what makes it tricky?" });
  const button = hero.getByRole("button", { name: "Check my job" });
  await expect(hero.getByRole("alert")).toHaveCount(0);
  await expect(button).toBeEnabled();
  await button.click();
  await expect(page).toHaveURL(/\/$/);
  await expect(box).toBeFocused();
  // A desktop with a keyboard: the line names Tab, as the hint in the box does.
  await expect(hero.getByRole("alert")).toHaveText("Describe your job first, or press Tab to use the example.");
  await expect(box).toHaveAttribute("aria-invalid", "true");
  await box.press("Tab");
  await expect(box).not.toHaveValue("");
  await expect(hero.getByRole("alert")).toHaveCount(0);
  await page.locator("main").getByRole("link", { name: "Check my job", exact: true }).click();
  await expect(page).toHaveURL(/\/post$/);
  await expect(page.locator("#start-task")).toHaveValue("");
});

test("the job form stays close to the subtitle even with a tall example card", async ({ page }) => {
  await page.setViewportSize({ width: 1365, height: 800 });
  await page.goto("/");
  const hero = page.locator(".home-hero-left");
  await expect(hero.getByRole("textbox", { name: "What does your team do by hand, and what makes it tricky?" })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const gap = () => hero.evaluate(column => {
    const subtitle = column.querySelector(".pp-hero-sub")!.getBoundingClientRect();
    const form = column.querySelector(".hero-box")!.getBoundingClientRect();
    return Math.round(form.top - subtitle.bottom);
  });
  expect(await gap()).toBe(29);
  await page.setViewportSize({ width: 390, height: 844 });
  expect(await gap()).toBe(22);
});

// Owner, 2026-12-17: Tab in the empty box takes the example the placeholder shows, adds what the site wants to improve,
// and stays in the box. The next Tab moves on. Native undo empties the box again.
test("Tab in the empty hero box takes the example shown, and the next Tab moves on", async ({ page }) => {
  const fuller = TYPED_STARTERS.map(fullerTypedExample);
  // A video can be read here (the test server says it cannot, and the box then drops "Add video" once it is idle).
  await page.route("**/api/public/job-check-video", route => route.fulfill({ json: { available: true } }));
  await page.goto("/");
  const hero = page.locator("main .pp-hero");
  const box = hero.getByRole("textbox", { name: "What does your team do by hand, and what makes it tricky?" });
  await box.focus();
  await expect(hero.locator(".hero-box-tab-hint")).toHaveText("Press Tab to use this example");
  await page.keyboard.press("Tab");
  await expect(box).toBeFocused();
  const value = await box.inputValue();
  expect(fuller).toContain(value);
  await expect(hero.locator(".hero-box-tab-hint")).toHaveCount(0);
  await page.keyboard.type(" Two shifts.");
  await expect(box).toHaveValue(`${value} Two shifts.`);
  // The next control is "Add video", inside the box (owner, 2026-12-21); the one after it is the first example.
  await page.keyboard.press("Tab");
  await expect(hero.getByRole("button", { name: "Add video" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(hero.getByRole("group", { name: "Start from an example" }).getByRole("button").first()).toBeFocused();

  await page.reload();
  await box.focus();
  await page.keyboard.press("Tab");
  expect(fuller).toContain(await box.inputValue());
  await page.keyboard.press("ControlOrMeta+z");
  await expect(box).toHaveValue("");
  await expect(box).toBeFocused();
});

// Owner, 2026-12-17: "just add the second sentence in genreal for the placeholders". Where the box has room the
// placeholder types the fuller example and the box rests tall enough for it, so its height never changes as it types; on a
// phone it types the short sentence and the box keeps its height.
test("the placeholder types the fuller example where the box has room, at a steady height, and the short one on a phone", async ({ page }) => {
  const box = page.locator("main .pp-hero").getByRole("textbox", { name: "What does your team do by hand, and what makes it tricky?" });
  const watch = () => box.evaluate((el: HTMLTextAreaElement) => new Promise<{ heights: number[]; longest: string }>(done => {
    const heights = new Set<number>(); let longest = "";
    const id = setInterval(() => { heights.add(el.offsetHeight); if (el.placeholder.length > longest.length) longest = el.placeholder; }, 25);
    setTimeout(() => { clearInterval(id); done({ heights: [...heights], longest }); }, 9000);
  }));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  const wide = await watch();
  expect(wide.heights).toEqual([121]);
  expect(wide.longest).toBe(`e.g. ${fullerTypedExample(TYPED_STARTERS[0])}`);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const phone = await watch();
  // 112 px and one line at the bottom for "Add video" (owner, 2026-12-21: inside the box).
  expect(phone.heights).toEqual([135]);
  expect(phone.longest).toBe(`e.g. ${TYPED_STARTERS[0]}`);
});

for (const [ad, kind, title, prompt] of [
  ["120252725164200564", "pack", "Pack orders", "Pick the items"],
  ["120252737493370564", "fold", "Fold towels", "Fold clean towels"],
  ["120252737435520564&fs_example=pick", "pick", "Pick items", "Pick boxed items"],
  ["120252725030760564", "palletize", "Stack cases", "Take cases"],
  ["6789123456&utm_term=120252725030750564&fs_example=sort", "sort", "Feed parcels", "Feed boxes"],
  ["6789123456&utm_term=120252725030750564&fs_example=totes", "totes", "Move totes", "Take totes"],
] as const) {
  test(`campaign ad opens on ${kind} before and after hydration`, async ({ page }) => {
    test.skip(process.env.BLUEPRINT_E2E_STATIC !== "1", "Requires the built home documents.");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const errors: string[] = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("console", message => {
      if (/prerendered page did not match|hydration failed/i.test(message.text())) errors.push(message.text());
    });
    const response = await page.goto("/?utm_source=ig&utm_medium=paid_social&utm_campaign=120252725030740564&utm_content=" + ad);
    const html = await response!.text();
    expect(html).toContain(`data-home-example="${kind}"`);
    const summary = html.match(/id="home-summary"[^>]*>([^<]+)/)?.[1];
    expect(summary).toMatch(/^See if a robot could .+ Free\. No email needed\.$/);
    expect(html.match(/class="hero-example-title">([^<]+)/)?.[1]).toBe(title);
    expect(html.match(/class="bare-example-name">([^<]+)/)?.[1]).toContain(title);
    const box = page.locator(".hero-box textarea");
    await expect(box).toHaveAttribute("placeholder", new RegExp(prompt));
    await expect(box).toHaveValue("");
    await expect(page.locator(".hero-starter").first()).toHaveText(title);
    await expect(page.locator(".bare-example-name:visible")).toContainText(title);
    const slug = { sort: "sort-parcels", totes: "move-totes", pack: "pack-orders", pick: "pick-shelves", fold: "fold-towels", palletize: "palletize" }[kind];
    const video = page.locator(".clip-media video:not([aria-hidden])");
    await expect(video).toHaveAttribute("poster", `/example-clip-posters/${slug}.webp`);
    await video.scrollIntoViewIfNeeded();
    await expect.poll(() => video.evaluate((el: HTMLVideoElement) => el.videoWidth)).toBeGreaterThan(0);
    const source = await video.evaluate((el: HTMLVideoElement) => new URL(el.currentSrc).pathname);
    expect([`/example-clips/${slug}.av1.mp4`, `/example-clips/${slug}.mp4`]).toContain(source);
    await expect(video).toHaveJSProperty("paused", true);
    await page.locator(".hero-starter").first().click();
    await expect(page.locator("#home-summary")).toHaveText(summary!);
    await expect(box).toHaveValue(new RegExp(prompt));
    if (kind === "pick" || kind === "sort") {
      const words = await box.inputValue();
      const checks: string[] = [];
      await page.route("**/api/job-check", route => {
        checks.push(route.request().postDataJSON().task);
        return route.fulfill({ status: 503, json: {} });
      });
      await page.locator(".hero-box").getByRole("button", { name: "Check my job" }).click();
      const result = page.locator(".dj-result");
      await expect(result.locator("h1")).toHaveText(kind === "pick" ? "Pick boxes from shelves" : "Feed parcels onto a sorter");
      await expect(result).toContainText(kind === "pick" ? "labels look alike" : "mailers stick together");
      await expect(result.locator(".dj-job-visual img")).toHaveAttribute("src", `/example-clip-posters/${slug}.webp`);
      await result.getByRole("button", { name: "Edit job" }).click();
      await expect(page.locator("#start-task")).toHaveValue(words);
      expect(checks).toEqual([]);
    }
    expect(errors).toEqual([]);
  });
}
