import { expect, test } from "@playwright/test";

// Terms 2027-01-02.1 are published ahead of their date; these read the pages once they are in force, so they read the same on
// either side of January 2, 2027. The test at the end reads them before it.
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date("2027-01-03T12:00:00Z"));
  await page.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.hostname !== "127.0.0.1") return route.abort();
    if (url.pathname.startsWith("/api/")) return route.fulfill({ json: {} });
    return route.continue();
  });
});

// Refunds left the product copy (launch copy, 2026-11-20): the cost row says only "Free for everyone.". The page itself left
// with Terms 2026-11-21.1 (owner, 2026-11-21: no outside customer ever bought a pre-beta balance); its address lands on
// the Terms, which hold no refund clause.
test("the cost row links no refunds, and the old refunds address lands on the Terms on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/beta");
  const cost = page.locator("#scope");
  await expect(cost).toContainText("Free for everyone.");
  await expect(cost.getByRole("link", { name: /Refunds/ })).toHaveCount(0);
  await page.goto("/refunds");
  await expect(page).toHaveURL(/\/terms$/);
  await expect(page.getByRole("heading", { name: "Terms of Service", exact: true, level: 1 })).toBeVisible();
  await expect(page.locator("article")).not.toContainText(/refund|unused balance/i);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

/**
 * The Terms and Privacy Policy in force since 2027-01-02.1 (owner, 2026-12-24: the approximate location of a website visit; a
 * notice on the website, not an email, before a material change; "Switch simulation off"). The previous ones are 2026-12-23.2,
 * which say in every test below what the current pages say, except on simulations: the current pages no longer offer one.
 * Privacy 2027-01-02.2 (owner, the same day: one sentence about a video) replaced Privacy 2027-01-02.1 before it took effect.
 * Privacy 2026-12-28.1 (owner, 2026-12-28: see who used an outreach link) replaced that and is in force the same day.
 */
const CURRENT = { id: "2027-01-02.3", version: "Version 2027-01-02.3.", effective: "Effective January 2, 2027" };
const CURRENT_PRIVACY = { id: "2026-12-29.1", version: "Version 2026-12-29.1.", effective: "Effective December 29, 2026" };

// Privacy 2026-12-23.1 (owner, 2026-12-22): website analytics and Meta advertising measurement start on in the United States;
// everyone else is asked. Since 2026-12-23.2 the previous policy is 2026-12-23.1, which says the same; the 2026-12-15.1 policy,
// which asked everyone, is kept unrouted and pinned in client/tests/legalPages.pinned.test.ts.
test("privacy page offers deletion and says where website measurement starts on, as the previous one does", async ({ page }) => {
  await page.goto("/privacy");
  await expect(page.getByRole("link", { name: "account deletion in Settings" })).toHaveAttribute("href", "/settings?privacy=1");
  await expect(page.getByText(/United States time zone, website analytics and Meta advertising measurement start on when you visit, and you can turn them off at any time\. Everywhere else they stay off until you allow them\./)).toBeVisible();
  await expect(page.getByRole("button", { name: "open your privacy choices", exact: true })).toBeVisible();
  // Privacy 2027-01-02.2 (owner, 2026-12-24): a video on the home page's job check is never shown to a company.
  await expect(page.locator("article")).toContainText("A video on a posted job is optional and is for deployment companies to look at.");
  await expect(page.getByRole("link", { name: "previous version", exact: true })).toHaveAttribute("href", "/privacy/previous");
  await expect(page.getByRole("link", { name: "Refunds", exact: true })).toHaveCount(0);
  await page.goto("/privacy/previous");
  await expect(page.getByText(/United States time zone, website analytics and Meta advertising measurement start on when you visit/)).toBeVisible();
  await expect(page.getByText(/stay off until you allow the corresponding category/)).toHaveCount(0);
});

// Privacy 2026-11-23.1 (owner, 2026-11-23: "yes to the privacy wording"): the Location row names the city, state and
// country a company sees. Since 2026-11-23.2 the 2026-11-23.1 text was the previous version; since 2026-11-25.2 the
// 2026-11-23.2 text was; since 2026-11-29.1 the 2026-11-25.2 text was; since 2026-12-01.1 the 2026-11-29.1 text was; since
// 2026-12-09.1 the 2026-12-01.1 text was, and since 2026-12-15.1 the 2026-12-09.1 text is, and says the same.
test("privacy page says a company sees the city, state and country, as the previous version does", async ({ page }) => {
  await page.goto("/privacy");
  const article = page.locator("article");
  await expect(article).toContainText(CURRENT_PRIVACY.effective);
  await expect(article).toContainText("A deployment company sees the city, state and country of the job, not the address you typed.");
  await expect(article).not.toContainText("A deployment company sees the country of the job, not the address you typed.");
  await page.getByRole("link", { name: "previous version", exact: true }).click();
  await expect(page).toHaveURL(/\/privacy\/previous$/);
  await expect(article).toContainText("Previous version, effective December 28, 2026");
  await expect(article).toContainText("A deployment company sees the city, state and country of the job, not the address you typed.");
});

// Terms and Privacy 2026-11-23.2 (owner, 2026-11-23: "yes, update both"): a company applies, and a site sees its name
// and website with each answer and accepts the companies it wants to meet; an answer given before November 23, 2026
// stays under an alias. Since 2026-11-25.2 (owner, 2026-11-25: "approve terms") the sentence says "after you applied" and
// keeps a stored "Tested it: can do" in a short clause. Since 2026-11-29.1 it also names the introduction a deployment offer
// makes, and the previous Terms and Privacy Policy (2026-11-25.2) keep the 2026-11-25.2 sentence. Since 2026-12-01.1 it
// says "agree to meet" for an introduction (owner, 2026-12-01), and the previous Terms and Privacy Policy (2026-11-29.1)
// keep the 2026-11-29.1 sentence. Since Terms 2026-12-01.2 the previous Terms are 2026-12-01.1, which say it as the current
// Terms do. Since 2026-12-09.1 the previous Privacy Policy is 2026-12-01.1 and the previous Terms 2026-12-08.1, which say it
// as the current pages do. Since 2026-12-15.1 the previous pages are both 2026-12-09.1, which say it as the current pages do.
// Since Terms 2026-12-16.1 the previous Terms are 2026-12-15.1, which say it as the current Terms do.
// None of the four keeps the alias sentence of 2026-11-21.1.
test("the Terms and Privacy Policy say a site sees a company's name and website and accepts it; the previous versions say the same of the alias", async ({ page }) => {
  const APPLICATION_THEN = "A site sees your company's name and website with each answer you give and the reason you give, with your contact details taken out. It gets your contact details only through an introduction: when it accepts your application, after you applied (or answered Tested it: can do, an answer we no longer offer), or when it asks for your deployment offer and you confirm, or you chose to be introduced as soon as a site asks. Answers you gave before November 23, 2026 stay under an alias.";
  const APPLICATION = "A site sees your company's name and website with each answer you give and the reason you give, with your contact details taken out. It gets your contact details only once you both agree to meet: when it accepts your application, after you applied (or answered Tested it: can do, an answer we no longer offer), or when it asks for your deployment offer and you confirm, or you chose to agree to meet as soon as a site asks. Answers you gave before November 23, 2026 stay under an alias.";
  const ALIAS = "A site sees your answer and the reason you give, under an alias, with your company's name and contact details taken out.";
  const article = page.locator("article");
  await page.goto("/privacy");
  await expect(article).toContainText(APPLICATION);
  await expect(article).toContainText("When you and a site agree to meet, we give you the site's email, the place it gave us and any name it gave us.");
  await expect(article).not.toContainText(ALIAS);
  await page.goto("/privacy/previous");
  await expect(article).toContainText(APPLICATION);
  await expect(article).toContainText("When you and a site agree to meet, we give you the site's email, the place it gave us and any name it gave us.");
  await expect(article).not.toContainText(APPLICATION_THEN);
  await expect(article).not.toContainText(ALIAS);
  await page.goto("/terms");
  await expect(article).toContainText(CURRENT.effective);
  await expect(article).toContainText(APPLICATION);
  await expect(article).toContainText("An approved deployment company can answer Apply, Not a fit or Need more details. The site sees each answer.");
  await expect(article).not.toContainText(/Interested|Introduce us/);
  await page.goto("/terms/previous");
  await expect(article).toContainText("Previous version, effective December 23, 2026");
  await expect(article).toContainText(APPLICATION);
  await expect(article).not.toContainText(ALIAS);
});

// Terms 2026-11-23.3 (owner, 2026-11-23: "yes build it this way"): a company may give an estimate with its answer. The
// Terms say, for sites and for companies, that it is an estimate before a site visit and not a quote, and the Privacy
// Policy does not change. Since 2026-11-29.1 the previous Terms were 2026-11-25.2, since 2026-12-01.1 they were
// 2026-11-29.1, since Terms 2026-12-01.2 they were 2026-12-01.1, since Terms 2026-12-08.1 they were 2026-12-01.2, since
// 2026-12-09.1 they were 2026-12-08.1, and since 2026-12-15.1 they are 2026-12-09.1; each says the same of the estimate, the
// Terms of 2026-12-15.1 under the name Fullshift and those of 2026-12-09.1 under the name Blueprint. Since Terms 2026-12-16.1
// the previous Terms are 2026-12-15.1, which say it under the name Fullshift as the current Terms do.
test("the Terms and the previous Terms say a company's estimate is its own, before a site visit and not a quote; the Privacy Policy does not", async ({ page }) => {
  const SITE_THEN = "An estimate a deployment company gives with its answer is its own, given before a site visit. It is not a quote, and Blueprint does not check or guarantee it.";
  const SITE = SITE_THEN.replace("Blueprint", "Fullshift");
  const COMPANY = "If you give an estimate with your answer, the site sees it as an estimate before a site visit, not a quote.";
  const article = page.locator("article");
  await page.goto("/terms");
  await expect(article).toContainText(CURRENT.effective);
  await expect(article).toContainText(SITE);
  await expect(article).toContainText(COMPANY);
  await expect(article).toContainText("This version replaced the previous version (version 2026-12-23.2, effective December 23, 2026).");
  await page.getByRole("link", { name: "previous version", exact: true }).click();
  await expect(page).toHaveURL(/\/terms\/previous$/);
  await expect(article).toContainText("Previous version, effective December 23, 2026");
  await expect(article).toContainText(SITE);
  await expect(article).not.toContainText(SITE_THEN);
  await expect(article).toContainText(COMPANY);
  await page.goto("/privacy");
  await expect(article).toContainText(CURRENT_PRIVACY.effective);
  await expect(article).not.toContainText("not a quote");
});

// Terms 2026-11-23.4 (owner, 2026-11-23): one sentence in section 6, Ownership, right after what Blueprint owns: a model
// in a simulation that comes from a public library stays under that library's license. The Terms before it (2026-11-23.3)
// say nothing of it, and the Privacy Policy does not change. Since 2026-11-29.1 the previous Terms were 2026-11-25.2,
// since 2026-12-01.1 they were 2026-11-29.1, since Terms 2026-12-01.2 they were 2026-12-01.1, since Terms 2026-12-08.1 they
// were 2026-12-01.2, since 2026-12-09.1 they were 2026-12-08.1, and since 2026-12-15.1 they are 2026-12-09.1; each says the same,
// the Terms of 2026-12-15.1 under the name Fullshift and those of 2026-12-09.1 under the name Blueprint. Since Terms
// 2026-12-16.1 the previous Terms are 2026-12-15.1, which say it under the name Fullshift as the current Terms do.
test("the Terms and the previous Terms say a library model in a simulation stays under its own license; the Privacy Policy does not", async ({ page }) => {
  const LIBRARY_THEN = "A model in a simulation that comes from a public library stays under that library's license, named in the simulation's README: Blueprint does not own it, and these Terms do not restrict it.";
  const LIBRARY = LIBRARY_THEN.replace("Blueprint", "Fullshift");
  const OWNS_THEN = `subject to the rights these Terms give you, including a site's right to withdraw its job. ${LIBRARY_THEN} If you send us feedback`;
  const OWNS = OWNS_THEN.replace(LIBRARY_THEN, LIBRARY);
  const article = page.locator("article");
  await page.goto("/terms");
  await expect(article).toContainText(CURRENT.effective);
  await expect(article.locator("section", { has: page.getByRole("heading", { name: "6. Ownership" }) })).toContainText(OWNS);
  await expect(article).toContainText("This version replaced the previous version (version 2026-12-23.2, effective December 23, 2026).");
  await page.getByRole("link", { name: "previous version", exact: true }).click();
  await expect(page).toHaveURL(/\/terms\/previous$/);
  await expect(article).toContainText("Previous version, effective December 23, 2026");
  await expect(article.locator("section", { has: page.getByRole("heading", { name: "6. Ownership" }) })).toContainText(OWNS);
  await page.goto("/privacy");
  await expect(article).toContainText(CURRENT_PRIVACY.effective);
  await expect(article).not.toContainText("public library");
});

// Stress test, 2026-11-24: several versions took effect on November 23, 2026, and /terms read "Effective November 23,
// 2026… replaced the previous version (effective November 23, 2026)". Each legal page and its past-versions list now
// say the version id, in the shared notes under the page's own (pinned) effective date.
test("each legal page and its past versions say their version id, so same-day versions can be told apart", async ({ page }) => {
  const article = page.locator("article");
  await page.goto("/terms");
  await expect(article).toContainText(CURRENT.effective);
  await expect(article).toContainText(CURRENT.version);
  await article.getByText("Past versions", { exact: true }).click();
  await expect(article.locator(".ms-legal-versions li").first()).toHaveText("Version 2026-12-23.2, effective December 23, 2026");
  await expect(article.locator(".ms-legal-versions li").nth(1)).toHaveText("Version 2026-12-16.1, effective December 16, 2026");
  await expect(article.locator(".ms-legal-versions li").nth(2)).toHaveText("Version 2026-12-15.1, effective December 15, 2026");
  await expect(article.locator(".ms-legal-versions li").nth(3)).toHaveText("Version 2026-12-09.1, effective December 9, 2026");
  await expect(article.locator(".ms-legal-versions li").nth(4)).toHaveText("Version 2026-12-08.1, effective December 8, 2026");
  await expect(article.locator(".ms-legal-versions li").nth(5)).toHaveText("Version 2026-12-01.2, effective December 1, 2026");
  await expect(article.locator(".ms-legal-versions li").nth(6)).toHaveText("Version 2026-12-01.1, effective December 1, 2026, replaced the same day");
  await expect(article.locator(".ms-legal-versions li").nth(7)).toHaveText("Version 2026-11-29.1, effective November 29, 2026");
  await expect(article.locator(".ms-legal-versions li").nth(8)).toHaveText("Version 2026-11-25.2, effective November 25, 2026");
  await expect(article.locator(".ms-legal-versions li").nth(9)).toHaveText("Version 2026-11-23.4, effective November 23, 2026");
  await expect(article.locator(".ms-legal-versions li").nth(10)).toHaveText("Version 2026-11-23.3, effective November 23, 2026, replaced the same day");
  await expect(article.locator(".ms-legal-versions li").nth(11)).toHaveText("Version 2026-11-23.2, effective November 23, 2026, replaced the same day");
  await page.goto("/terms/previous");
  await expect(article).toContainText("Previous version, effective December 23, 2026");
  await expect(article).toContainText("Version 2026-12-23.2.");
  await expect(article).toContainText(`when the current Terms (version ${CURRENT.id}) took effect.`);
  await page.goto("/privacy");
  await expect(article).toContainText(CURRENT_PRIVACY.version);
  await expect(article).toContainText("This version replaced the previous version (version 2026-12-28.1, effective December 28, 2026).");
  await page.goto("/privacy/previous");
  await expect(article).toContainText("Version 2026-12-28.1.");
});

// Terms and Privacy 2026-11-25.2 (owner, 2026-11-25: "approve terms"): our first look stays with the site. Neither page
// says a company receives it, and the Terms' job packet still holds it. A company answers Apply, Not a fit or Need more
// details, and a site accepts "a company that applied". Since 2026-11-29.1 the 2026-11-25.2 pages were the previous ones,
// and kept what they said. Since 2026-12-01.1 the previous pages are 2026-11-29.1, which share no first look either; the
// current pages still share no first look and offer no tested answer. Since Terms 2026-12-01.2 the previous Terms are
// 2026-12-01.1, which share none either.
test("the Terms and Privacy Policy share no first look and offer no tested answer, nor do the previous versions", async ({ page }) => {
  const SHARING_THEN = "We share your description of the job, your video without its sound, the simulation we build from it, and what counts as the job done.";
  const article = page.locator("article");
  await page.goto("/terms");
  await expect(article).not.toContainText(SHARING_THEN);
  await expect(article).toContainText("our first look at which kinds of robot most likely fit");
  await expect(article).not.toContainText(/first look at which robots fit|can also answer|Tested it: cannot yet/);
  await expect(article).toContainText("If a company you agreed to meet drops out, you can accept another company that applied.");
  await page.goto("/terms/previous");
  await expect(article).not.toContainText(SHARING_THEN);
  await expect(article).toContainText("our first look at which kinds of robot most likely fit");
  await expect(article).not.toContainText(/first look at which robots fit|can also answer|Tested it: cannot yet/);
  await expect(article).toContainText("If a company you agreed to meet drops out, you can accept another company that applied.");
  await page.goto("/privacy");
  await expect(article).not.toContainText(/first look/i);
  await page.goto("/privacy/previous");
  await expect(article).not.toContainText(/first look/i);
});

// Terms and Privacy 2026-11-29.1 (owner, 2026-11-29: "update the terms and privacy to match what's live"; a draft for the
// owner): a job is posted from its description and a video is optional; the pages say what a job with no video shares
// and when, deployment offers, company pages, and the automated steps on people's words. The previous pages (2026-11-25.2)
// kept what they said. Since 2026-12-01.1 the 2026-11-29.1 pages are the previous ones, and the current pages say the same
// of what is live, in the words of 2026-12-01.1. Since Terms 2026-12-01.2 the previous Terms are 2026-12-01.1, and the
// company section's money line says only that Blueprint does not charge companies today and that no price has been set.
// Since 2026-12-15.1 the current pages call the company Fullshift, and the previous pages (2026-12-09.1) keep the name Blueprint.
test("the Terms and Privacy Policy say what is live, as the previous versions do", async ({ page }) => {
  const SHARING = "Posting a job means that we share it with robot deployment companies we've approved, so they can decide without a visit whether they can do it. We share your description of the job after an automated check that is designed to take names, addresses and contact details out of it, your answers to our questions, the kind of job and the city and state it is in. If you add a video, we share it without its sound. If you tell us what counts as the job done, we share that too.";
  // Since 2027-01-02.1 (owner, 2026-12-24: "Switch simulation off") the current pages share no simulation; the previous ones say what they said.
  const SHARING_WITH_SIMULATION = SHARING.replace("we share it without its sound.", "we share it without its sound, and any simulation we build from it.");
  const NO_SIMULATION = "no longer offers or shows them to sites or deployment companies.";
  const NO_VIDEO = "We share a job with no video only for a site in the United States, once you have agreed to share it and we know the job is yours: you are signed in with a verified email, or you opened the job from the link we emailed you. If your description holds a contact detail or a street address, we hold the job back and ask you to reword it. A job you started without a video under an earlier agreement is shared without a video only after you agree to the current one on the job's page.";
  const SHARING_THEN = "Starting a job means that, once it has its video, we share it with robot deployment companies we've approved";
  const article = page.locator("article");
  await page.goto("/terms");
  await expect(article).toContainText(CURRENT.effective);
  await expect(article).toContainText(SHARING);
  await expect(article).not.toContainText(SHARING_WITH_SIMULATION);
  await expect(article).toContainText(NO_VIDEO);
  await expect(article).toContainText("When the site asks and the company confirms, or the company sends its offer and the site accepts it, the second press means the site and the company have agreed to meet.");
  await expect(article).toContainText("Fullshift does not charge companies today, and no price has been set.");
  await expect(article).toContainText(NO_SIMULATION);
  await expect(article).toContainText("Fullshift charges no fee for and takes no percentage of any pilot or deployment.");
  await expect(article).not.toContainText(SHARING_THEN);
  await expect(article).not.toContainText(/text alert|early trial/i);
  await page.goto("/terms/previous");
  await expect(article).toContainText(SHARING_WITH_SIMULATION);
  await expect(article).toContainText(NO_VIDEO);
  await expect(article).toContainText("When the site asks and the company confirms, or the company sends its offer and the site accepts it, the second press means the site and the company have agreed to meet.");
  await expect(article).not.toContainText(SHARING_THEN);
  await page.goto("/privacy");
  await expect(article).toContainText(CURRENT_PRIVACY.effective);
  await expect(article).toContainText(SHARING);
  await expect(article).not.toContainText(SHARING_WITH_SIMULATION);
  await expect(article).toContainText(NO_VIDEO);
  await expect(article).toContainText("runs a check that is designed to take out the names and contact details our rules did not, for a job with or without a video.");
  await expect(article).not.toContainText(/text alert|early trial/i);
  await page.goto("/privacy/previous");
  await expect(article).toContainText(SHARING);
  await expect(article).not.toContainText(SHARING_WITH_SIMULATION);
  await expect(article).toContainText(NO_VIDEO);
  await expect(article).not.toContainText(SHARING_THEN);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

// Terms and Privacy 2026-12-01.1 (owner, 2026-12-01: "go with recs"): pages say "meet", never "introduction", with the
// same meaning, and the Privacy Policy names reading the public website of the company a site's work email names, kept
// private to Blueprint. The previous pages (2026-11-29.1) keep their words. Since Terms 2026-12-01.2 the previous Terms
// are 2026-12-01.1, which say "meet" too; the previous Privacy Policy was still 2026-11-29.1. Since 2026-12-09.1 the
// previous Privacy Policy is 2026-12-01.1, which says "meet" and names the site's company website too.
test("the Terms and Privacy Policy say meet, never introduction, and the Privacy Policy names reading a site's company website", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const article = page.locator("article");
  await page.goto("/terms");
  await expect(article).toContainText(CURRENT.effective);
  await expect(article).toContainText("We do not share your name, your street address or your contact details with a deployment company unless you agree to meet it.");
  await expect(article).toContainText("If a company you agreed to meet drops out, you can accept another company that applied.");
  await expect(article).toContainText("A booking link you give with your offer reaches a site only once you both agree to meet.");
  await expect(article).not.toContainText(/introduc/i);
  await expect(article).not.toContainText(/work email names/);
  await page.goto("/terms/previous");
  await expect(article).toContainText("unless you agree to meet it.");
  await expect(article).not.toContainText(/introduc/i);
  await page.goto("/privacy");
  await expect(article).toContainText(CURRENT_PRIVACY.effective);
  await expect(article).not.toContainText(/introduc/i);
  await expect(article).toContainText("We keep a record of each time a site and a company agree to meet.");
  await expect(article).toContainText("After agreeing to meet");
  await expect(article).toContainText("What we collect from public sources: when a site gives us a work email, we read the public website at that email's domain and keep a short private note of what it says about the business: its name, industry, what it makes or does, its rough size and the places it names.");
  await expect(article).toContainText("to read the public website of the company a site's work email names, to check that the site is an operating business and to inform our own work, keeping what we note private to Fullshift: we never show it to a deployment company;");
  await expect(article.locator("dd", { hasText: "reading a deployment company's website when it applies" }))
    .toContainText("reading the public website of the company a site's work email names, drafting replies");
  await expect(article).toContainText("and the public website of the company a site’s work email names, for Fullshift’s own notes.");
  await page.goto("/privacy/previous");
  await expect(article).toContainText("Previous version, effective December 28, 2026");
  await expect(article).toContainText("We keep a record of each time a site and a company agree to meet.");
  await expect(article).not.toContainText(/introduc/i);
  await expect(article).toContainText("to read the public website of the company a site's work email names");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

// Terms 2026-12-01.2 (owner, 2026-12-01: "i approve"): the company section's money line says only that Blueprint does not
// charge companies today and that no price has been set; the billable-event sentence was internal. Terms 2026-12-08.1
// and 2026-12-09.1 keep that line, the Terms before 2026-12-01.2 (2026-12-01.1) keep the billable-event sentence, and the
// Privacy Policy does not change it. Since 2026-12-15.1 the current Terms say it of Fullshift, and the 2026-12-09.1 Terms
// say it of Blueprint. Since Terms 2026-12-16.1 the previous Terms are 2026-12-15.1, which say it of Fullshift.
test("the Terms say Fullshift does not charge companies today; the previous Terms keep that line; the Privacy Policy does not change", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const NO_CHARGE_THEN = "Blueprint does not charge companies today, and no price has been set.";
  const NO_CHARGE = NO_CHARGE_THEN.replace("Blueprint", "Fullshift");
  const article = page.locator("article");
  await page.goto("/terms");
  await expect(article).toContainText(CURRENT.effective);
  await expect(article).toContainText(CURRENT.version);
  await expect(article.locator("section", { has: page.getByRole("heading", { name: "4. For deployment companies" }) }).locator("li").last())
    .toHaveText(NO_CHARGE);
  await expect(article).not.toContainText(/billable/i);
  await expect(article).toContainText("Fullshift charges no fee for and takes no percentage of any pilot or deployment.");
  await page.getByRole("link", { name: "previous version", exact: true }).click();
  await expect(page).toHaveURL(/\/terms\/previous$/);
  await expect(article).toContainText("Previous version, effective December 23, 2026");
  await expect(article).toContainText("Version 2026-12-23.2.");
  await expect(article).toContainText(NO_CHARGE);
  await expect(article).not.toContainText(NO_CHARGE_THEN);
  await expect(article).not.toContainText(/billable/i);
  await page.goto("/privacy");
  await expect(article).toContainText(CURRENT_PRIVACY.version);
  await expect(article).toContainText("We keep a record of each time a site and a company agree to meet.");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

// Terms 2026-12-08.1 (owner, 2026-12-08: "yes update the terms too"): the site section says the service is "Free for sites
// and for deployment companies." where it said "Free for sites."; nothing else in the Terms changes. The previous Terms
// (2026-12-01.2) keep "Free for sites." word for word, section 4 keeps its money line, and the Privacy Policy does not
// change. Since 2026-12-09.1 the previous Terms were 2026-12-08.1, since 2026-12-15.1 they were 2026-12-09.1, and since Terms
// 2026-12-16.1 they are 2026-12-15.1, which say it as
// the current Terms do; the 2026-12-01.2 Terms are kept unrouted, and their words are pinned in
// client/tests/legalPages.pinned.test.ts.
test("the Terms say the service is free for sites and for deployment companies; the previous Terms keep their words; the Privacy Policy does not change", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const SITE = page.getByRole("heading", { name: "3. For sites: your authority, your footage and who sees your job" });
  const article = page.locator("article");
  await page.goto("/terms");
  await expect(article).toContainText(CURRENT.effective);
  await expect(article).toContainText(CURRENT.version);
  const items = article.locator("section", { has: SITE }).locator("li");
  await expect(items.filter({ hasText: /^Free for sites and for deployment companies\.$/ })).toHaveCount(1);
  await expect(items.filter({ hasText: /^Free for sites\.$/ })).toHaveCount(0);
  await expect(article.locator("section", { has: page.getByRole("heading", { name: "4. For deployment companies" }) }).locator("li").last())
    .toHaveText("Fullshift does not charge companies today, and no price has been set.");
  await page.getByRole("link", { name: "previous version", exact: true }).click();
  await expect(page).toHaveURL(/\/terms\/previous$/);
  await expect(article).toContainText("Previous version, effective December 23, 2026");
  await expect(article).toContainText("Version 2026-12-23.2.");
  await expect(article.locator("section", { has: SITE }).locator("li").filter({ hasText: /^Free for sites and for deployment companies\.$/ })).toHaveCount(1);
  await expect(article.locator("section", { has: SITE }).locator("li").filter({ hasText: /^Free for sites\.$/ })).toHaveCount(0);
  await page.goto("/privacy");
  await expect(article).toContainText(CURRENT_PRIVACY.effective);
  await expect(article).toContainText(CURRENT_PRIVACY.version);
  await expect(article).not.toContainText("Free for sites");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

// Terms and Privacy 2026-12-09.1 (owner, 2026-12-09: "go ahead and implement it in FULL"; cut before it went live to what
// is built, owner, 2026-12-09: "yes park those and finish the deployment record screens"): a company's page shows its
// record and what it states about itself, and a deployment agreed on Blueprint is followed up on the job's page. The pages
// name no site's record and no AI agent. Since 2026-12-15.1 the 2026-12-09.1 pages are the previous pages, under the name
// Blueprint, and the current pages say the same of Fullshift; the pages before them (Terms 2026-12-08.1, Privacy 2026-12-01.1)
// are kept unrouted and are pinned in client/tests/legalPages.pinned.test.ts. Since Terms 2026-12-16.1 the previous Terms are
// 2026-12-15.1, under the name Fullshift; the previous Privacy Policy is still 2026-12-09.1.
test("the Terms and Privacy Policy follow a deployment and show a company's record, as 2026-12-09.1 did; they name no site's record or AI agent", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const DEPLOYMENT_THEN = "When they agree a deployment on Blueprint, each of them can mark how it is going and report a problem on the job's page";
  const COMPANY_RECORD_THEN = "with your record on Blueprint: the number of jobs on which you agreed to meet a site, the site visits and deployments that followed";
  const DEPLOYMENT = DEPLOYMENT_THEN.replace("Blueprint", "Fullshift");
  const COMPANY_RECORD = COMPANY_RECORD_THEN.replace("Blueprint", "Fullshift");
  const PARKED = /agent key|AI agent|first looks at|suggest(ed)? answers|likely answers|we remind the side|four pages|your record on (?:Blueprint|Fullshift), without/i;
  const article = page.locator("article");
  await page.goto("/terms");
  await expect(article).toContainText(CURRENT.version);
  await expect(article).toContainText(DEPLOYMENT);
  await expect(article).toContainText(COMPANY_RECORD);
  await expect(article).toContainText("If you ask us to, we read your public website to draft your offer for you to check; nothing is published until you publish it.");
  await expect(article).toContainText("Do not attack, probe, overload or reverse engineer the Service, or access it by automated means.");
  await expect(article).not.toContainText(PARKED);
  await expect(article.locator('a[href="/agents"]')).toHaveCount(0);
  await expect(article).not.toContainText(/introduc/i);
  await page.goto("/terms/previous");
  await expect(article).toContainText("Version 2026-12-23.2.");
  await expect(article).toContainText(DEPLOYMENT);
  await expect(article).not.toContainText(DEPLOYMENT_THEN);
  await expect(article).not.toContainText(PARKED);
  await page.goto("/privacy");
  await expect(article).toContainText(CURRENT_PRIVACY.version);
  await expect(article).toContainText(COMPANY_RECORD);
  await expect(article).toContainText("a company's page shows only a count of what sites answered, once three have answered, and a company's answer about a site is shown to nobody.");
  await expect(article).not.toContainText(PARKED);
  await expect(article.locator("dd", { hasText: "reading a deployment company's website when it applies or asks us to draft its offer" }))
    .not.toContainText("offer facts from it back to the site");
  await page.goto("/privacy/previous");
  await expect(article).toContainText("Version 2026-12-28.1.");
  await expect(article).toContainText(COMPANY_RECORD);
  await expect(article).not.toContainText(COMPANY_RECORD_THEN);
  await expect(article).not.toContainText(PARKED);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

// Terms and Privacy 2026-12-15.1 (owner, 2026-12-15: "publish now"): the documents call the company Fullshift, "doing
// The current pages now use fullshift.us and the earlier texts retain their original addresses.
// Since 2026-12-23.2 (owner, 2026-12-23: "Yes, legally renamed", "Yes, with Inc.") the company's registered name
// is Fullshift Robotics, Inc. The previous pages keep Blueprint Robotics, Inc., the name they were agreed under. The wording
// is pinned in client/tests/legalPages.pinned.test.ts.
test("the Terms and Privacy Policy name Fullshift Robotics, Inc., doing business as Fullshift, as the previous versions do", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const article = page.locator("article");
  await page.goto("/terms");
  await expect(article).toContainText(CURRENT.effective);
  await expect(article).toContainText(CURRENT.version);
  await expect(article).toContainText("These Terms are an agreement between you and Fullshift Robotics, Inc., doing business as Fullshift (“Fullshift”, “we”), 6801 Burnet Rd, Austin, TX 78757. They apply to the Fullshift website, at fullshift.us or any address we move it to, the private job links we send and Fullshift accounts (the “Service”).");
  await expect(article).not.toContainText(/blueprint/i);
  await expect(article.locator('a[href*="tryblueprint.io"]')).toHaveCount(0);
  await expect(article).toContainText("Fullshift helps a site find a deployment company for one of its recurring jobs.");
  await expect(article).toContainText("By post: Fullshift Robotics, Inc., 6801 Burnet Rd, Austin, TX 78757.");
  await expect(article).not.toContainText("Blueprint");
  await page.goto("/terms/previous");
  await expect(article).toContainText("Previous version, effective December 23, 2026");
  await expect(article).toContainText("These Terms are an agreement between you and Fullshift Robotics, Inc., doing business as Fullshift (“Fullshift”, “we”), 6801 Burnet Rd, Austin, TX 78757.");
  await expect(article).toContainText("By post: Fullshift Robotics, Inc., 6801 Burnet Rd, Austin, TX 78757.");
  await expect(article).not.toContainText("Blueprint");
  await page.goto("/privacy");
  await expect(article).toContainText(CURRENT_PRIVACY.effective);
  await expect(article).toContainText(CURRENT_PRIVACY.version);
  await expect(article).toContainText("This policy explains how Fullshift Robotics, Inc., doing business as Fullshift (“Fullshift”, “we”), 6801 Burnet Rd, Austin, TX 78757, handles personal information on the Fullshift website, at fullshift.us or any address we move it to, in the private job links we send and in Fullshift accounts. Fullshift is responsible for that information.");
  await expect(article).not.toContainText(/blueprint/i);
  await expect(article.locator('a[href*="tryblueprint.io"]')).toHaveCount(0);
  await expect(article).toContainText("By post: Fullshift Robotics, Inc., 6801 Burnet Rd, Austin, TX 78757.");
  await expect(article).not.toContainText("Blueprint");
  await page.goto("/privacy/previous");
  await expect(article).toContainText("Previous version, effective December 28, 2026");
  await expect(article).toContainText("This policy explains how Fullshift Robotics, Inc., doing business as Fullshift (“Fullshift”, “we”), 6801 Burnet Rd, Austin, TX 78757, handles personal information on the Fullshift website, at tryblueprint.io or any address we move it to, in the private job links we send and in Fullshift accounts. Fullshift is responsible for that information.");
  await expect(article).toContainText("By post: Fullshift Robotics, Inc., 6801 Burnet Rd, Austin, TX 78757.");
  await expect(article).not.toContainText("Blueprint");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

// Terms 2026-12-16.1 (owner, 2026-12-16: "yes approve the terms sentence"): in section 4 one sentence changes, so a company's
// terms published under the current offer statement are seen by anyone who describes a job of a kind it takes, before or
// after they post it. Nothing else in the Terms changes, and the Privacy Policy keeps 2026-12-15.1. Since
// 2026-12-23.2 the previous Terms are 2026-12-16.1, which say the same; the 2026-12-15.1 Terms keep the old sentence, unrouted.
test("the Terms say who sees a company's terms, as the previous Terms do; the Privacy Policy does not", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const OLD = "Your terms are shown only to a site whose job fits your offer.";
  const NEW = "Your terms are shown to a site whose job fits your offer. If you publish under the current offer statement, anyone who describes a job of a kind you take also sees them, before or after they post it.";
  const COMPANY = page.getByRole("heading", { name: "4. For deployment companies" });
  const article = page.locator("article");
  await page.goto("/terms");
  await expect(article).toContainText(CURRENT.effective);
  await expect(article).toContainText(CURRENT.version);
  await expect(article.locator("section", { has: COMPANY })).toContainText(NEW);
  await expect(article).not.toContainText(OLD);
  await page.getByRole("link", { name: "previous version", exact: true }).click();
  await expect(page).toHaveURL(/\/terms\/previous$/);
  await expect(article).toContainText("Previous version, effective December 23, 2026");
  await expect(article).toContainText("Version 2026-12-23.2.");
  await expect(article).toContainText(`when the current Terms (version ${CURRENT.id}) took effect.`);
  await expect(article.locator("section", { has: COMPANY })).toContainText(NEW);
  await expect(article).not.toContainText(OLD);
  await page.goto("/privacy");
  await expect(article).toContainText(CURRENT_PRIVACY.effective);
  await expect(article).toContainText(CURRENT_PRIVACY.version);
  await expect(article).not.toContainText("before or after they post it");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("before January 2, 2027 the site says the updated Terms are coming, and that the Privacy Policy is in force", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-29T12:00:00Z"));
  await page.setViewportSize({ width: 390, height: 844 });
  const article = page.locator("article");
  const banner = page.getByRole("region", { name: "Terms update" });
  const notice = "New Terms take effect January 2, 2027. Until then, the previous version applies.";
  await page.goto("/terms");
  await expect(banner).toContainText(notice);
  await expect(article).toContainText(CURRENT.version);
  await expect(article).toContainText("This version takes effect on January 2, 2027. Until then, the previous version (version 2026-12-23.2, effective December 23, 2026) applies.");
  await expect(article).toContainText("show a notice on the website before a material change takes effect");
  await page.goto("/terms/previous");
  await expect(article).toContainText(`This version applies until January 2, 2027, when the updated Terms (version ${CURRENT.id}) take effect.`);
  await expect(article).toContainText("email account holders before a material change takes effect");
  await page.goto("/privacy");
  await expect(banner).toContainText(notice);
  await expect(article).toContainText(CURRENT_PRIVACY.version);
  await expect(article).toContainText("This version replaced the previous version (version 2026-12-28.1, effective December 28, 2026).");
  await expect(article).toContainText("When we email you a personal link to our website, we keep the address we sent it to");
  await expect(article).not.toContainText("This version takes effect on");
  await page.goto("/privacy/previous");
  await expect(article).toContainText(`This version applied until December 29, 2026, when the current Privacy Policy (version ${CURRENT_PRIVACY.id}) took effect.`);
  await expect(article).toContainText("personal link to our website");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
