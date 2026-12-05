/**
 * Friction audit round 2 of 2026-11-30, the company side (auditor `co`, ids C2-): one made-up deployment company walked
 * from first arrival to introductions on the core-journey harness (real handlers on the Firebase emulators, scripted model
 * passes, the job brief's SCRIPTED pass turned on for the postings, an outbox that never reaches a mail provider). Every
 * screen is shot at 390 x 844 and 1280 x 900 and measured (`audit2-co-lib.ts`); every email the company would get is read
 * from the outbox. It measures; it asserts nothing about the product. A failed step is logged and the walk goes on.
 *
 * Run (worktree root, through the slot runner):
 *   /home/user/qa-tools/slot --emu -- 'npx playwright test --config playwright.qa-stress.config.ts --trace off --workers=1 \
 *     --output=/home/user/Blueprint-WebApp/qa-2026-11-30-audit2/co/pw-out e2e/qa-stress/audit2-co-walk.spec.ts'
 */
import { test, expect, type Page } from "@playwright/test";
import { ORIGIN, companyIdOf, csrf, decide, firestoreDoc, jobRecord, outboxTo, publishCompanyClip, startWithVideo, tick,
  openEmailedLink, respond } from "../helpers/journey";
import { EVID, freshContext, jobPageLayout, letters, log, mainText, missing, postAdaptive, proveByEmail, saveRows, shoot, siteStatus,
  sitePress, step, type Site } from "./audit2-co-lib";

test.setTimeout(1_500_000);
test.use({ actionTimeout: 20_000, navigationTimeout: 45_000 });

const stamp = String(Date.now());
const L = letters(stamp).slice(-6);
const co = (word: string, local: string, index: number) => ({
  email: `${local}@${word}-robotics-${L}.example.test`, name: `${word[0].toUpperCase()}${word.slice(1)} Robotics ${L.slice(-4)}`,
  contact: `Rowan ${word[0].toUpperCase()}${word.slice(1)}well`, host: `${word}-robotics-${L}.example.test`, ip: `10.22.250.${index}` });
const C1 = co("larchmont", "ops", 21);
const rowsSeen = (rows: Array<{ kind: string; subject: string; body: string; to?: string }>) => rows.map(row => ({ kind: row.kind,
  subject: row.subject, body: row.body.replace(/(invitation|link)=[A-Za-z0-9._%-]+/g, "$1=<token>")
    .replace(/\/capture-upload\/[A-Za-z0-9._-]+/g, "/capture-upload/<token>") }));
const urlIn = (body: string, pattern: RegExp) => body.split(/\s+/).find(part => pattern.test(part)) ?? null;
const local = (url: string) => url.replace(/^https?:\/\/[^/]+/, ORIGIN);
const J1_TASK = [
  "Stack sealed cartons from our packing line onto pallets.",
  "",
  "Cartons come off a roller conveyor at the end of line 2, about six a minute at peak. Today one person lifts each carton, turns it so the label faces out, and stacks it five layers high on a wooden pallet that sits on the floor beside the conveyor.",
  "",
  "Cartons are 12 to 18 inches on a side and weigh up to 30 lb. Most are brown corrugated boxes with a printed label on one side; a few are shrink-wrapped trays. The pattern changes with the carton size, and we have three sizes today.",
  "",
  "We run two shifts on weekdays, about 16 hours a day. The floor is sealed concrete and there is room for a robot cell about 10 by 10 feet next to the conveyor end. Power and wifi are there.",
  "",
  "Full pallets are wrapped by hand and moved away by forklift; the robot only needs to build the stack and tell someone when a pallet is full.",
  "",
  "Success is a full pallet with every label facing out, the layers square, and no dropped or crushed cartons during a whole shift.",
].join("\n");

async function cardsAt390(page: Page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(500);
  const measured = await page.evaluate(() => [...document.querySelectorAll(".opportunity-card")].map(card => {
    const box = card.getBoundingClientRect();
    const open = card.querySelector(".opportunity-open")?.getBoundingClientRect();
    return { title: (card.querySelector("h2") as HTMLElement | null)?.innerText ?? null,
      validated: (card.querySelector(".job-validated") as HTMLElement | null)?.innerText.replace(/\s+/g, " ") ?? null,
      labels: (card.querySelector(".opportunity-labels") as HTMLElement | null)?.innerText.replace(/\s+/g, " ") ?? null,
      sentenceLines: (() => { const el = card.querySelector(".opportunity-sentence") as HTMLElement | null; if (!el) return null;
        const line = parseFloat(getComputedStyle(el).lineHeight) || 20; return Math.round(el.clientHeight / line); })(),
      top: Math.round(box.top + scrollY), height: Math.round(box.height), viewJobTop: open ? Math.round(open.top + scrollY) : null };
  }));
  await page.setViewportSize({ width: 1280, height: 900 });
  return measured;
}

test("a deployment company's journey, round 2, measured", async ({ browser, request }) => {
  // ---------------------------------------------------------------- 1. Arrival (signed out)
  const visitor = await freshContext(browser, "10.22.1.1");
  const vpage = await visitor.newPage();
  for (const [index, pathname] of ["/", "/jobs", "/companies", "/contact/robot-team", "/sign-in"].entries()) {
    await step(`arrival ${pathname}`, async () => {
      const response = await vpage.goto(pathname, { waitUntil: "load" });
      await vpage.waitForTimeout(1_800);
      log("arrival", { pathname, status: response?.status(), landed: vpage.url().replace(ORIGIN, ""), text: (await mainText(vpage)).slice(0, 3_000) });
      await shoot(vpage, `a${String(index + 1).padStart(2, "0")}-${pathname === "/" ? "home" : pathname.slice(1).replace(/\//g, "_")}`);
    });
  }
  await step("arrival: How it works (the home page's section) and the home's ways to companies", async () => {
    await vpage.setViewportSize({ width: 390, height: 844 });
    await vpage.goto("/#how-it-works", { waitUntil: "load" });
    await vpage.waitForTimeout(1_500);
    const section = await vpage.evaluate(() => { const el = document.getElementById("how-it-works");
      return el ? { top: Math.round(el.getBoundingClientRect().top + scrollY), text: (el as HTMLElement).innerText.replace(/\s+/g, " ").slice(0, 2_500) } : null; });
    const links = await vpage.locator("a").evaluateAll(as => as.map(a => ({ text: (a as HTMLElement).innerText.trim().slice(0, 60),
      href: a.getAttribute("href"), top: Math.round(a.getBoundingClientRect().top + scrollY) })).filter(link => /jobs|compan|robot|deploy/i.test(`${link.href} ${link.text}`)));
    log("arrival", { pathname: "/#how-it-works", section, companyLinks: links });
    await vpage.screenshot({ path: `${EVID}/screens/a06-how-it-works-390.png` });
    await vpage.setViewportSize({ width: 1280, height: 900 });
    await vpage.goto("/#how-it-works", { waitUntil: "load" });
    await vpage.waitForTimeout(1_500);
    await vpage.screenshot({ path: `${EVID}/screens/a06-how-it-works-1280.png` });
  });

  // ---------------------------------------------------------------- 2. Applying (the form on /jobs)
  await step("apply: Apply to see jobs (the first press) and an empty Apply", async () => {
    await vpage.goto("/jobs", { waitUntil: "networkidle" });
    await vpage.setViewportSize({ width: 390, height: 844 });
    await vpage.getByRole("link", { name: "Apply to see jobs" }).first().click();
    await vpage.waitForTimeout(800);
    log("apply", { case: "after Apply to see jobs", scrollY: await vpage.evaluate(() => scrollY), hash: await vpage.evaluate(() => location.hash) });
    await vpage.screenshot({ path: `${EVID}/screens/b00-after-apply-press-390.png` });
    await vpage.setViewportSize({ width: 1280, height: 900 });
    const form = vpage.getByRole("form", { name: "Deployment company application" });
    await form.getByRole("button", { name: /^Apply/ }).click();
    await vpage.waitForTimeout(500);
    log("apply", { case: "empty press", invalid: await form.locator("input:invalid").evaluateAll(inputs => inputs.map(input =>
      ({ name: (input as HTMLInputElement).name, message: (input as HTMLInputElement).validationMessage }))) });
    await shoot(vpage, "b01-apply-empty");
  });
  await step("apply: an address not at the website's domain, typed and left (no Apply)", async () => {
    const form = vpage.getByRole("form", { name: "Deployment company application" });
    await form.getByLabel("Your name").fill(C1.contact);
    await form.getByLabel("Work email").fill(`ops@elsewhere-${L}.example.test`);
    await form.getByLabel("Company", { exact: true }).fill(C1.name);
    await form.getByLabel("Company website").fill(C1.host);
    await form.getByLabel("Your name").focus();
    await vpage.waitForTimeout(500);
    log("apply", { case: "mismatched domain, blurred", formText: (await form.innerText()).replace(/\s+/g, " ").slice(0, 1_200) });
    await shoot(vpage, "b02-apply-domain-mismatch-typed");
  });
  await step("apply: a website typed without https://, sent", async () => {
    const form = vpage.getByRole("form", { name: "Deployment company application" });
    await form.getByLabel("Work email").fill(C1.email);
    await vpage.context().setExtraHTTPHeaders({ "X-Forwarded-For": C1.ip });
    const sent = vpage.waitForResponse(response => response.url().endsWith("/api/robot-team-access/apply"));
    await form.getByRole("button", { name: /^Apply/ }).click();
    const response = await sent;
    log("apply", { case: "sent", status: response.status(), body: await response.text() });
    await vpage.getByRole("heading", { name: "Your application is saved." }).waitFor({ timeout: 30_000 });
    await shoot(vpage, "b03-apply-saved");
    await expect.poll(async () => (await firestoreDoc(request, `robotTeamAccess/${companyIdOf(C1.email)}`))?.companyCheck, { timeout: 30_000 }).toBeTruthy();
    const record = await firestoreDoc(request, `robotTeamAccess/${companyIdOf(C1.email)}`);
    log("apply", { case: "rule", website: record?.website, status: record?.status, companyCheck: record?.companyCheck, createdAtIso: record?.createdAtIso });
    log("apply", { case: "receipt email", rows: rowsSeen(await outboxTo(request, C1.email)) });
  });
  await step("apply: Find jobs signed in? no: /contact/robot-team while waiting (signed out)", async () => {
    await vpage.goto("/contact/robot-team", { waitUntil: "networkidle" });
    await shoot(vpage, "b04-find-jobs-while-waiting-signed-out");
  });
  await visitor.close();

  await step("approval: decided by the owner (harness admin)", async () => {
    await decide(request, C1.email, "approved");
    const rows = await outboxTo(request, C1.email);
    saveRows("c1-after-approval", rowsSeen(rows));
    log("approval", { kinds: rows.map(row => row.kind) });
  });
  await step("apply: the same, now approved, email applies again", async () => {
    const again = await request.post(`${ORIGIN}/api/robot-team-access/apply`, { headers: { ...await csrf(request), "X-Forwarded-For": C1.ip },
      data: { name: C1.contact, email: C1.email, company: C1.name, website: C1.host } });
    log("apply", { case: "approved email applies again", status: again.status(), body: await again.text(),
      emailsAfter: (await outboxTo(request, C1.email)).map(row => row.kind) });
  });

  // ---------------------------------------------------------------- 3. The account (the invitation)
  const c1 = await freshContext(browser, C1.ip);
  const cpage = await c1.newPage();
  await step("account: the invitation", async () => {
    const body = (await outboxTo(request, C1.email)).find(row => row.kind === "robot_team_access_approved")!.body;
    await cpage.goto(local(urlIn(body, /\/signup\/business\?invitation=/)!));
    await cpage.getByRole("heading", { name: "Create your account" }).waitFor({ timeout: 30_000 });
    await shoot(cpage, "c01-create-account");
    await cpage.getByRole("button", { name: /^Create account/ }).click();
    await cpage.waitForTimeout(500);
    log("account", { case: "no tick", alert: await cpage.getByRole("alert").innerText().catch(() => null) });
    await shoot(cpage, "c02-create-account-no-tick");
    await cpage.getByRole("checkbox").check();
    const started = Date.now();
    await cpage.getByRole("button", { name: /^Create account/ }).click();
    await cpage.waitForURL(/\/contact\/robot-team|\/app|\/jobs/, { timeout: 30_000 });
    await cpage.waitForTimeout(2_500);
    log("account", { case: "created", ms: Date.now() - started, landed: cpage.url().replace(ORIGIN, ""), text: (await mainText(cpage)).slice(0, 1_500) });
    await shoot(cpage, "c03-landing-after-account");
    log("account", { case: "emails after account", kinds: (await outboxTo(request, C1.email)).map(row => row.kind) });
  });
  for (const [name, pathname] of [["c04-app-no-offer", "/app"], ["c05-settings", "/settings"]] as const) {
    await step(`account: ${pathname}`, async () => {
      await cpage.goto(pathname, { waitUntil: "load" });
      await cpage.waitForTimeout(2_500);
      log("account", { pathname, landed: cpage.url().replace(ORIGIN, ""), text: (await mainText(cpage)).slice(0, 2_500) });
      await shoot(cpage, name);
    });
  }

  // ---------------------------------------------------------------- 4. Sites post (the job brief's scripted pass on)
  const brief = await request.post(`${ORIGIN}/api/reliability/job-brief?on=1&delayMs=0`);
  log("run", { case: "job brief on", status: brief.status(), body: await brief.text() });
  const sites: Record<string, Site & { taps?: string[] }> = {};
  try {
    await step("sites: J1 a long description, every question answered (Columbus, OH)", async () => {
      sites.J1 = await postAdaptive(browser, { n: 1, stamp, task: J1_TASK, city: "Columbus", st: "OH", answer: true });
      log("sites", { key: "J1", taps: sites.J1.taps, chars: J1_TASK.length });
      await proveByEmail(request, sites.J1);
    });
    await step("sites: J2 a short description, questions skipped (Austin, TX)", async () => {
      sites.J2 = await postAdaptive(browser, { n: 2, stamp, task: "Move each case of bottled water from the dock to the shelf.", city: "Austin", st: "TX", answer: false });
      log("sites", { key: "J2", taps: sites.J2.taps });
      await proveByEmail(request, sites.J2);
    });
    await step("sites: J3 with a video (Denver, CO)", async () => {
      const ip = `10.22.13.${(Number(stamp.slice(-2)) % 200) + 20}`;
      const context = await freshContext(browser, ip);
      const page = await context.newPage();
      const email = `site-co2-3-${stamp}@example.test`;
      const started = await startWithVideo(page, email, "Denver, CO", undefined, ip);
      const jobUrl = new URL((await started.link.getAttribute("href"))!, ORIGIN).href;
      expect((await tick(request, started.requestId)).finished).toBe(true);
      await publishCompanyClip(request, started.requestId);
      await openEmailedLink(context, request, started.requestId);
      await expect.poll(async () => (await jobRecord(request, started.requestId)).access.listed, { timeout: 30_000 }).toBe(true);
      await request.post(`${ORIGIN}/api/reliability/auto-send`);
      sites.J3 = { n: 3, email, place: "Denver, CO", task: "carton", ip, context, page, jobUrl, token: started.token, requestId: started.requestId };
    });
    await step("emails: what the company got for the first three jobs", async () => {
      const rows = await outboxTo(request, C1.email);
      saveRows("c1-after-three-jobs", rowsSeen(rows));
      log("emails", { case: "after three jobs", kinds: rows.map(row => row.kind), subjects: rows.map(row => row.subject) });
    });

    // ---------------------------------------------------------------- 5. Finding jobs (no offer yet)
    await step("find jobs: the list, before any offer", async () => {
      await cpage.goto("/contact/robot-team", { waitUntil: "load" });
      await cpage.getByRole("link", { name: /View job/ }).first().waitFor({ timeout: 30_000 });
      log("find", { case: "list, no offer", text: (await mainText(cpage)).slice(0, 4_000), cards: await cardsAt390(cpage) });
      await shoot(cpage, "d01-find-jobs-no-offer");
    });
    for (const key of ["J1", "J2", "J3"] as const) {
      await step(`job page ${key}`, async () => {
        await cpage.goto(`/jobs/${sites[key].requestId}`, { waitUntil: "load" });
        await cpage.getByRole("heading", { name: "Your response" }).waitFor({ timeout: 30_000 });
        await cpage.waitForTimeout(800);
        await cpage.setViewportSize({ width: 390, height: 844 });
        await cpage.waitForTimeout(500);
        const at390 = await jobPageLayout(cpage);
        await cpage.setViewportSize({ width: 1280, height: 900 });
        await cpage.waitForTimeout(500);
        log("job", { key, text: (await mainText(cpage)).slice(0, 6_000), at390, at1280: await jobPageLayout(cpage) });
        await shoot(cpage, `e0${key.slice(1)}-job-${key === "J1" ? "long-answered" : key === "J2" ? "short-skipped" : "video"}`);
        if (key === "J1") {
          const more = cpage.getByRole("button", { name: "Show the whole description" });
          if (await more.isVisible().catch(() => false)) {
            await more.click();
            await cpage.waitForTimeout(400);
            await shoot(cpage, "e01b-job-long-unfolded");
          } else log("job", { key, note: "no Show the whole description button" });
          await cpage.locator(".company-job-visit summary").click().catch(() => undefined);
          await cpage.waitForTimeout(300);
          log("job", { key, visitOpen: await cpage.locator(".company-job-visit").innerText().catch(() => null) });
        }
      });
    }
    await step("job page J1: withheld (no city, no contact)", async () => {
      await cpage.goto(`/jobs/${sites.J1.requestId}`, { waitUntil: "load" });
      await cpage.getByRole("heading", { name: "Your response" }).waitFor({ timeout: 30_000 });
      const text = await mainText(cpage);
      log("job", { key: "J1 withheld", siteEmailShown: text.includes(sites.J1.email), columbusShown: /Columbus/.test(text), ohioShown: /Ohio|\bOH\b/.test(text) });
    });

    // ---------------------------------------------------------------- 6. The deployment offer (from the home)
    await step("offer: from /app, publish the first offer (Palletizing)", async () => {
      await cpage.goto("/app", { waitUntil: "load" });
      await cpage.waitForTimeout(2_000);
      // The home's one primary press with no offer is "Publish your offer" (C2-4, owner-approved 2026-11-30; `Overview.tsx`
      // PUBLISH_OFFER_LABEL); the row's "Publish one" is hidden while it shows.
      await cpage.getByRole("link", { name: /^Publish your offer$|Publish your deployment offer|Publish one/ }).first().click();
      await cpage.waitForURL(/\/settings\/deployment-offer/, { timeout: 20_000 });
      await cpage.waitForTimeout(2_000);
      log("offer", { case: "form", text: (await mainText(cpage)).slice(0, 5_000) });
      await shoot(cpage, "h01-offer-form");
      const publish = cpage.locator("form button.ws-primary").first();
      await publish.click();
      await cpage.waitForTimeout(800);
      log("offer", { case: "bare publish", status: await cpage.getByRole("status").allInnerTexts().catch(() => []) });
      await cpage.locator("summary", { hasText: "More about your offer" }).click();
      await cpage.waitForTimeout(400);
      await shoot(cpage, "h02-offer-more-open");
      await cpage.locator("summary", { hasText: "More about your offer" }).click();
      await cpage.locator("fieldset").filter({ hasText: "Jobs you take" }).getByLabel("Palletizing").check();
      const publishing = cpage.waitForResponse(response => response.url().includes("/api/site-worlds/pilot-offer") && response.request().method() === "PUT", { timeout: 15_000 });
      await publish.click();
      const response = await publishing.catch(() => null);
      await cpage.waitForTimeout(1_500);
      log("offer", { case: "publish 1", status: response?.status(), body: response ? (await response.text()).slice(0, 800) : null,
        statusLines: await cpage.getByRole("status").allInnerTexts().catch(() => []) });
      await shoot(cpage, "h03-offer-published");
      await request.post(`${ORIGIN}/api/reliability/offer-notices`);
    });
    await step("offer: a second offer, first with the same kind, then Pick and place", async () => {
      const add = cpage.getByRole("link", { name: "Add another offer" });
      if (await add.isVisible().catch(() => false)) await add.click(); else await cpage.goto("/settings/deployment-offer?offer=2");
      await cpage.waitForTimeout(2_000);
      await shoot(cpage, "h04-offer-2-new");
      const kinds = cpage.locator("fieldset").filter({ hasText: "Jobs you take" });
      await kinds.getByLabel("Palletizing").check();
      const publish = cpage.locator("form button.ws-primary").first();
      const first = cpage.waitForResponse(response => response.url().includes("/api/site-worlds/pilot-offer") && response.request().method() === "PUT", { timeout: 15_000 });
      await publish.click();
      const refused = await first.catch(() => null);
      await cpage.waitForTimeout(1_000);
      log("offer", { case: "offer 2 same kind", status: refused?.status(), body: refused ? (await refused.text()).slice(0, 600) : null,
        statusLines: await cpage.getByRole("status").allInnerTexts().catch(() => []) });
      await shoot(cpage, "h05-offer-2-same-kind");
      await kinds.getByLabel("Palletizing").uncheck();
      await kinds.getByLabel("Pick and place").check();
      const second = cpage.waitForResponse(response => response.url().includes("/api/site-worlds/pilot-offer") && response.request().method() === "PUT", { timeout: 15_000 });
      await publish.click();
      const saved = await second.catch(() => null);
      await cpage.waitForTimeout(1_500);
      log("offer", { case: "offer 2 pick and place", status: saved?.status(), statusLines: await cpage.getByRole("status").allInnerTexts().catch(() => []) });
      await shoot(cpage, "h06-offer-2-published");
      await request.post(`${ORIGIN}/api/reliability/offer-notices`);
    });
    await step("offer: the home and Find jobs once offers are published", async () => {
      await cpage.goto("/app", { waitUntil: "load" });
      await cpage.waitForTimeout(3_000);
      log("offer", { case: "/app with offers", text: (await mainText(cpage)).slice(0, 2_000) });
      await shoot(cpage, "h07-app-with-offers");
      const fits = cpage.getByRole("link", { name: /live jobs? fits? your deployment offer/ });
      if (await fits.isVisible().catch(() => false)) { await fits.click(); await cpage.waitForTimeout(2_500); }
      else await cpage.goto("/contact/robot-team", { waitUntil: "load" });
      await cpage.getByRole("link", { name: /View job/ }).first().waitFor({ timeout: 30_000 }).catch(() => undefined);
      log("find", { case: "list with offers", landed: cpage.url().replace(ORIGIN, ""), text: (await mainText(cpage)).slice(0, 3_000), cards: await cardsAt390(cpage) });
      await shoot(cpage, "h08-find-jobs-fits");
    });

    // ---------------------------------------------------------------- 7. Job emails: only jobs that fit, a daily digest
    await step("settings: only jobs that fit, and the daily digest", async () => {
      await cpage.goto("/settings", { waitUntil: "load" });
      await cpage.waitForTimeout(2_500);
      await cpage.getByLabel("Only jobs that fit my deployment offer").check();
      await cpage.getByLabel("Daily digest instead of one email per job").check();
      await shoot(cpage, "i01-settings-email-choices");
      const saved = cpage.waitForResponse(response => response.url().endsWith("/update-preferences"), { timeout: 15_000 });
      await cpage.getByRole("button", { name: "Save email choices" }).click();
      const response = await saved.catch(() => null);
      await cpage.waitForTimeout(1_200);
      log("settings", { case: "saved", status: response?.status(), feedback: await cpage.locator("[role=status], [role=alert]").allInnerTexts().catch(() => []) });
      await shoot(cpage, "i02-settings-email-saved");
    });

    // ---------------------------------------------------------------- 8. Acting on jobs
    await step("act: Ask for a video (J2)", async () => {
      await cpage.goto(`/jobs/${sites.J2.requestId}`, { waitUntil: "load" });
      const ask = cpage.getByRole("button", { name: "Ask for a video" });
      await ask.waitFor({ timeout: 30_000 });
      await ask.click();
      await cpage.waitForTimeout(1_500);
      log("act", { case: "asked for a video", section: await cpage.locator("section[aria-label='The video']").innerText().catch(() => null) });
      await shoot(cpage, "f01-ask-video-after");
    });
    await step("act: Need more details (J2)", async () => {
      const sent = await respond(cpage, sites.J2.requestId, { state: "Need more details", note: "How heavy is a full case, and how high is the top shelf?" });
      log("act", { case: "need more details", status: sent.response?.status(), told: await sent.status.innerText().catch(() => null) });
      await shoot(cpage, "f02-need-details-sent");
    });
    await step("act: the Apply form (J1), prefilled from the offer?", async () => {
      await cpage.goto(`/jobs/${sites.J1.requestId}`, { waitUntil: "load" });
      const form = cpage.getByRole("form", { name: "Your response" });
      await form.waitFor({ timeout: 30_000 });
      await form.getByLabel("Apply", { exact: true }).check();
      await cpage.waitForTimeout(400);
      const fields = await form.locator("input:not([type=hidden]), select, textarea").evaluateAll(list => list.filter(el => (el as HTMLElement).offsetParent)
        .map(el => ({ tag: el.tagName, type: (el as HTMLInputElement).type, value: (el as HTMLInputElement).type === "radio" ? (el as HTMLInputElement).checked : (el as HTMLInputElement).value,
          label: (el.closest("label")?.innerText ?? el.getAttribute("aria-label") ?? "").replace(/\s+/g, " ").slice(0, 80), required: (el as HTMLInputElement).required })));
      log("act", { case: "apply form fields", fields, formText: (await form.innerText()).replace(/\s+/g, " ").slice(0, 2_000) });
      await shoot(cpage, "f03-apply-form");
      const sent = await respond(cpage, sites.J1.requestId, { state: "Apply", note: "One arm on a fixed base with a vacuum gripper; first stage four weeks." });
      log("act", { case: "apply", status: sent.response?.status(), told: await sent.status.innerText().catch(() => null) });
      await shoot(cpage, "f04-apply-sent");
    });
    await step("act: Ask for a simulation, then Send my offer (J3)", async () => {
      await cpage.goto(`/jobs/${sites.J3.requestId}`, { waitUntil: "load" });
      await cpage.getByRole("heading", { name: "Your response" }).waitFor({ timeout: 30_000 });
      const ask = cpage.getByRole("button", { name: "Ask for a simulation" });
      if (await ask.isVisible().catch(() => false)) { await ask.click(); await cpage.waitForTimeout(2_000); }
      log("act", { case: "asked for a simulation", text: (await mainText(cpage)).slice(0, 2_000) });
      await shoot(cpage, "f05-simulation-asked");
      const send = cpage.getByRole("button", { name: "Send my offer" });
      if (await send.isVisible().catch(() => false)) {
        await send.click();
        await cpage.waitForTimeout(2_000);
        log("act", { case: "sent my offer", banner: await cpage.locator(".company-pilot-request").innerText().catch(() => null) });
      } else log("act", { case: "no Send my offer on J3", text: (await mainText(cpage)).slice(0, 1_500) });
      await shoot(cpage, "f06-offer-sent");
    });

    // ---------------------------------------------------------------- 9. Introductions
    await step("intro: the site accepts C1's application on J1 (one press)", async () => {
      const site = sites.J1;
      await site.page.goto(site.jobUrl);
      // C1 applied with its deployment offer, so its card's one press is "Accept this offer", in place of Accept (F3,
      // `SiteAnswer.tsx`); the walk looked for Accept alone and the step failed in runs person-chromium and webkit2
      // (stress test 2026-12-04, run co-walk-debug).
      const accept = site.page.getByRole("button", { name: /^Accept( this offer)?$/ }).first();
      // No press: what the site's page shows instead, and what the server tells it.
      await accept.waitFor({ timeout: 30_000 }).catch(async error => {
        log("intro", { case: "J1 no Accept", url: site.page.url().replace(/\/capture-upload\/[^?#]+/, "/capture-upload/<token>"),
          text: (await mainText(site.page)).slice(0, 4_000), companyStatus: JSON.stringify((await siteStatus(site))?.companyStatus ?? null).slice(0, 6_000) });
        await shoot(site.page, "g00-site-no-accept");
        throw error;
      });
      const pressed = (await accept.innerText()).trim();
      await accept.click();
      await site.page.waitForTimeout(2_000);
      await request.post(`${ORIGIN}/api/reliability/deliver-outbox`);
      log("intro", { case: "J1 accepted", pressed, record: await jobRecord(request, site.requestId) });
      await cpage.goto(`/jobs/${site.requestId}`, { waitUntil: "load" });
      await cpage.getByRole("heading", { name: "Your response" }).waitFor({ timeout: 30_000 }).catch(() => undefined);
      await cpage.waitForTimeout(800);
      await cpage.setViewportSize({ width: 390, height: 844 });
      const at390 = await jobPageLayout(cpage);
      await cpage.setViewportSize({ width: 1280, height: 900 });
      log("intro", { case: "C1's J1 page after the introduction", at390, response: await cpage.locator("#your-response, section[aria-labelledby*=response]").first().innerText().catch(() => null),
        text: (await mainText(cpage)).slice(0, 4_000) });
      await shoot(cpage, "g01-job-introduced-by-apply");
    });
    await step("intro: the site accepts C1's sent offer on J3", async () => {
      const offers = (await siteStatus(sites.J3)).companyStatus?.pilotOffers;
      const offerRef = offers?.offers?.find((offer: any) => offer.company?.name === C1.name)?.offerRef;
      const pressed = offerRef ? await sitePress(sites.J3, offerRef) : null;
      await request.post(`${ORIGIN}/api/reliability/deliver-outbox`);
      log("intro", { case: "J3 sent offer accepted", offerShown: Boolean(offerRef), pressed, record: await jobRecord(request, sites.J3.requestId) });
      await cpage.goto(`/jobs/${sites.J3.requestId}`, { waitUntil: "load" });
      await cpage.waitForTimeout(2_500);
      log("intro", { case: "C1's J3 page after", banner: await cpage.locator(".company-pilot-request").innerText().catch(() => null),
        response: (await mainText(cpage)).slice(0, 3_000) });
      await shoot(cpage, "g02-job-introduced-by-sent-offer");
    });
    await step("intro: Find jobs tags after answering and introductions", async () => {
      await cpage.goto("/contact/robot-team", { waitUntil: "load" });
      await cpage.getByRole("link", { name: /View job/ }).first().waitFor({ timeout: 30_000 });
      log("find", { case: "list after answers", cards: await cardsAt390(cpage) });
      await shoot(cpage, "g03-find-jobs-tags");
    });

    // ---------------------------------------------------------------- 10. New jobs under "only jobs that fit" + digest; a site asks
    await step("sites: J4 fits (palletizing, Tulsa) and J5 does not (cleaning, Boise)", async () => {
      sites.J4 = await postAdaptive(browser, { n: 4, stamp, task: "Stack cases of canned soup onto pallets at the end of the line.", city: "Tulsa", st: "OK", answer: true });
      await proveByEmail(request, sites.J4);
      sites.J5 = await postAdaptive(browser, { n: 5, stamp, task: "Wipe each table in the break room after lunch.", city: "Boise", st: "ID", answer: false });
      await proveByEmail(request, sites.J5);
      await request.post(`${ORIGIN}/api/reliability/offer-notices`);
      const rows = await outboxTo(request, C1.email);
      const day = new Date().toISOString().slice(0, 10);
      log("emails", { case: "after J4, J5 with fits-only + digest", kinds: rows.map(row => row.kind), subjects: rows.map(row => row.subject),
        digest: await firestoreDoc(request, `companyJobDigests/${companyIdOf(C1.email)}:${day}`) });
    });
    await step("offer: J4's site asks for C1's offer; the email; Confirm", async () => {
      const offers = (await siteStatus(sites.J4)).companyStatus?.pilotOffers;
      log("offer", { case: "J4 offers the site sees", count: offers?.offers?.length ?? 0 });
      const offerRef = offers?.offers?.find((offer: any) => offer.company?.name === C1.name)?.offerRef;
      const pressed = offerRef ? await sitePress(sites.J4, offerRef) : null;
      log("offer", { case: "site requests", pressed });
      const rows = await outboxTo(request, C1.email);
      const requestRow = [...rows].reverse().find(row => row.kind === "pilot_requested_company" || /asked for your/i.test(row.subject));
      log("offer", { case: "request email", row: requestRow ? rowsSeen([requestRow])[0] : null });
      const link = requestRow ? urlIn(requestRow.body, /\/jobs\//) : null;
      // Opened on another device, signed out: the link signs in on the way.
      const phone = await freshContext(browser, C1.ip, { width: 390, height: 844 });
      const ppage = await phone.newPage();
      await ppage.goto(link ? local(link) : `/jobs/${sites.J4.requestId}`, { waitUntil: "load" });
      await ppage.waitForTimeout(2_000);
      await shoot(ppage, "h09-request-link-signed-out");
      const signIn = ppage.getByRole("button", { name: "Sign in", exact: true });
      if (await signIn.isVisible().catch(() => false)) { await signIn.click(); await ppage.waitForTimeout(3_500); }
      await ppage.setViewportSize({ width: 390, height: 844 });
      log("offer", { case: "J4 page with request", landed: ppage.url().replace(ORIGIN, ""), scrollY: await ppage.evaluate(() => scrollY),
        at390: await jobPageLayout(ppage), banner: await ppage.locator(".company-pilot-request").innerText().catch(() => null) });
      await ppage.screenshot({ path: `${EVID}/screens/h10-request-landed-viewport-390.png` });
      await shoot(ppage, "h10-site-asked-confirm");
      await ppage.getByRole("button", { name: "Confirm", exact: true }).click();
      await ppage.waitForTimeout(2_500);
      await shoot(ppage, "h11-confirmed");
      await request.post(`${ORIGIN}/api/reliability/deliver-outbox`);
      log("offer", { case: "J4 after confirm", record: await jobRecord(request, sites.J4.requestId), banner: await ppage.locator(".company-pilot-request").innerText().catch(() => null) });
      // The same request link a second time (the desktop, the next day).
      if (link) {
        const desk = await freshContext(browser, C1.ip);
        const dpage = await desk.newPage();
        await dpage.goto(local(link), { waitUntil: "load" });
        await dpage.waitForTimeout(1_500);
        await dpage.getByRole("button", { name: "Sign in", exact: true }).click().catch(() => undefined);
        await dpage.waitForTimeout(2_500);
        log("return", { case: "request link second use", text: (await mainText(dpage)).slice(0, 1_200) });
        await shoot(dpage, "j01-link-second-use");
        const again = dpage.getByRole("button", { name: /new sign-in link|Email me/i }).first();
        if (await again.isVisible().catch(() => false)) {
          await again.click();
          await dpage.waitForTimeout(1_500);
          log("return", { case: "asked a new link", status: await dpage.getByRole("status").allInnerTexts().catch(() => []),
            emails: (await outboxTo(request, C1.email)).filter(row => row.kind === "robot_team_sign_in_link").map(row => rowsSeen([row])[0]) });
          await shoot(dpage, "j02-new-link-asked");
        }
        await desk.close();
      }
      await phone.close();
    });
    await step("return: a signed-out visit to a job (the gate)", async () => {
      const context = await freshContext(browser, C1.ip);
      const page = await context.newPage();
      await page.goto(`/jobs/${sites.J5.requestId}`, { waitUntil: "load" });
      await page.waitForTimeout(2_000);
      log("return", { case: "signed-out gate", text: (await mainText(page)).slice(0, 2_000) });
      await shoot(page, "j03-gate-signed-out");
      await context.close();
    });
    await step("emails: everything the company got, in order", async () => {
      const rows = await outboxTo(request, C1.email);
      saveRows("c1-all", rowsSeen(rows));
      log("emails", { case: "all C1", count: rows.length, kinds: rows.map(row => row.kind), subjects: rows.map(row => row.subject) });
    });
    await step("home: /app after introductions", async () => {
      await cpage.goto("/app", { waitUntil: "load" });
      await cpage.waitForTimeout(3_000);
      log("account", { case: "/app at the end", text: (await mainText(cpage)).slice(0, 2_000) });
      await shoot(cpage, "k01-app-at-the-end");
    });
  } finally {
    await request.post(`${ORIGIN}/api/reliability/job-brief?on=0`);
    log("run", { missingRoutes: [...new Set(missing)] });
  }
});
