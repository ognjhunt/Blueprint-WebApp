import { expect, test, chromium, type Page } from "@playwright/test";
import { pickSitePlace } from "./helpers/sitePlace";

/** The optional sentence: typing it confirms the brief (owner direction 2026-11-11). */
async function fillJobDescription(page: import("@playwright/test").Page, value: string) {
  if (!await page.locator("#start-task").isVisible()) await page.getByText("Add details", { exact: true }).click(); await page.locator("#start-task").fill(value);
}
const origin = "http://127.0.0.1:28879";
const create = "/api/inbound-request";
const fixtureLink = "/capture-upload/reliability-fixture";
// These transport cases exercise the signed-in site workspace on a second
// isolated frontend. Guest transport and restart recovery use the private link.
const siteOrigin = "http://127.0.0.1:28880";
const siteCreate = "/api/workspace/capture-start";
/** A signed-in site account is not asked for an email. */
async function fillSite(page: Page) {
  await fillJobDescription(page, "Move sealed cartons to the pallet");
  await pickSitePlace(page, "Austin, TX");
}
async function fill(page: Page) {
  await fillJobDescription(page, "Move sealed cartons to the pallet");
  await pickSitePlace(page, "Austin, TX");
  await page.locator("#start-email").fill("operator@example.test");
}
test.beforeEach(async ({ context }) => {
  await context.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin && url.origin !== siteOrigin) return route.abort();
    if (url.pathname === "/api/csrf") return route.fulfill({json: {csrfToken: "fixture"}});
    if (url.pathname === "/api/workspace/setup") return route.fulfill({json: {workspaceType: "site_operator"}});
    if (url.pathname.startsWith("/api/")) return route.fulfill({status: 503, json: {error: "Unstubbed isolated API"}});
    return route.continue();
  });
});
test("UI-RETURN-001 lost create response, reload, recover original identity", async ({ page }) => {
  const bodies: string[] = [];
  await page.route(`**${create}`, route => {
    bodies.push(route.request().postData()!);
    return bodies.length === 1 ? route.abort() : route.fulfill({json: {captureUrl: fixtureLink}});
  });
  await page.goto("/contact/site-operator"); await fill(page);
  await page.getByRole("button", { name: /^(Post my job|Save my job)$/ }).click();
  await expect(page.getByRole("alert")).toContainText("could not reach");
  await page.reload();
  await expect(page.locator("#start-task")).toHaveValue("Move sealed cartons to the pallet");
  await page.getByRole("button", {name: "Recover saved job"}).click();
  await expect(page).toHaveURL(url => url.pathname === fixtureLink);
  expect(bodies).toHaveLength(2); expect(bodies[1]).toBe(bodies[0]);
});
test("UI-RETURN-002 close tab and return preserves draft, without renewing consent", async ({ page, context }) => {
  await page.goto("/contact/site-operator"); await fill(page);
  await page.close(); const returning = await context.newPage(); await returning.goto("/contact/site-operator");
  await expect(returning.locator("#start-task")).toHaveValue("Move sealed cartons to the pallet");
  await expect(returning.locator("#start-rights")).toHaveCount(0);
  // Owner, 2026-11-12: nothing on the form asks the site to clear its browser.
  await expect(returning.getByRole("button", {name: /clear/i})).toHaveCount(0);
});
test("UI-RETURN-003 browser storage restore returns acknowledged same job and renews expired link", async ({ page, browser }) => {
  const bodies: string[] = [];
  await page.route(`**${create}`, route => {bodies.push(route.request().postData()!); return route.fulfill({json: {captureUrl: fixtureLink}});});
  await page.goto("/contact/site-operator"); await fill(page);
  await page.getByRole("button", { name: /^(Post my job|Save my job)$/ }).click();
  await expect(page).toHaveURL(url => url.pathname.startsWith("/capture-upload/"));
  const saved = await page.context().storageState();
  // New context models browser shutdown with persisted origin localStorage.
  const restored = await browser.newContext({storageState: saved});
  await restored.route("**/*", route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === "/api/csrf") return route.fulfill({json: {csrfToken: "restored-fixture"}});
    if (url.pathname === create) { bodies.push(route.request().postData()!); return route.fulfill({json: {captureUrl: "/capture-upload/renewed-fixture"}}); }
    if (url.pathname.startsWith("/api/")) return route.fulfill({status: 503, json: {error: "Unstubbed isolated API"}});
    return route.continue();
  });
  const returning = await restored.newPage(); await returning.goto(`${origin}/contact/site-operator`);
  await returning.getByRole("button", {name: "Return to saved job"}).click();
  await expect(returning).toHaveURL(url => url.pathname === "/capture-upload/renewed-fixture");
  expect(bodies[1]).toBe(bodies[0]); await restored.close();
});
test("UI-RETURN-004 authoring routes cannot inherit a different provider's draft or consent", async ({ page }) => {
  await page.goto("/contact/site-operator"); await fill(page);
  await page.goto("/contact/site-operator?authoring=anthropic-authoring");
  await expect(page.locator("#start-task")).toHaveValue("");
  await expect(page.locator("#start-claude-authoring")).not.toBeChecked();
  await page.goto("/contact/site-operator"); await expect(page.locator("#start-task")).toHaveValue("Move sealed cartons to the pallet");
});
test("UI-INTAKE-001 validation failure body stays visible and fields remain repairable", async ({ page }) => {
  await page.route(`**${create}`, route => route.fulfill({status: 400, json: {message: "Describe one recurring job before saving."}}));
  await page.goto("/contact/site-operator"); await fill(page);
  await page.getByRole("button", { name: /^(Post my job|Save my job)$/ }).click();
  await expect(page.getByRole("alert")).toHaveText("Describe one recurring job before saving.");
  await expect(page.locator("#start-task")).toBeEnabled();
  await fillJobDescription(page, "Corrected task");
});
test("UI-INTAKE-002 double click slow create dispatches one logical submission", async ({ page }) => {
  let count = 0; let finish!: () => void; const wait = new Promise<void>(resolve => {finish = resolve;});
  await page.route(`**${create}`, async route => { count++; await wait; return route.fulfill({json: {captureUrl: fixtureLink}}); });
  await page.goto("/contact/site-operator"); await fill(page);
  await page.getByRole("button", { name: /^(Post my job|Save my job)$/ }).dblclick();
  await expect(page.getByRole("button", {name: "Posting…"})).toBeDisabled();
  finish(); await expect(page).toHaveURL(url => url.pathname.startsWith("/capture-upload/")); expect(count).toBe(1);
});
test("UI-ACCESS-001 denied status cannot masquerade as upload receipt", async ({ page }) => {
  await page.route(`**${create}`, route => route.fulfill({json: {captureUrl: fixtureLink}}));
  await page.route("**/api/site-task-brief/reliability-fixture/status*", route => route.fulfill({json: {captureReceived: true, status: {stage: "footage_received", headline: "Footage hint"}}}));
  await page.route("**/api/self-capture/uploads/reliability-fixture/status", route => route.fulfill({status: 403, json: {state: "ready", captureReceived: true, uploadState: "processing_ready"}}));
  await page.goto("/contact/site-operator"); await fill(page);
  await page.getByRole("button", { name: /^(Post my job|Save my job)$/ }).click();
  // Posted (owner, 2026-11-29): the job page opens; a refused status read never reads as a received video.
  await expect(page).toHaveURL(url => url.pathname === fixtureLink);
  await expect(page.getByText("Video received.", {exact: true})).toHaveCount(0);
  await expect(page.getByRole("heading", {name: "We have your video."})).toHaveCount(0);
});

// The form takes no video since 2026-11-29 (it is added on the job page): a signed-in site posts, lands on its job page,
// and returns to the same job from the form, at both widths.
for (const width of [1440, 390]) {
  test(`saved intake opens the job page and returns to it at ${width}px`, async ({ page }, info) => {
    const bodies: string[] = [];
    await page.route(`**${siteCreate}`, route => { bodies.push(route.request().postData()!); return route.fulfill({json: {captureUrl: fixtureLink}}); });
    await page.setViewportSize({width, height: 1000});
    await page.goto(`${siteOrigin}/contact/site-operator`);
    await expect(page.getByRole("heading", {name: "Post a job", exact: true})).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({path: info.outputPath(`intake-before-post-${width}.png`), fullPage: true});
    await fillSite(page);
    await expect(page.locator("#start-footage")).toHaveCount(0);
    await page.getByRole("button", { name: /^(Post my job|Save my job)$/ }).click();
    await expect(page).toHaveURL(url => url.pathname === fixtureLink && url.searchParams.get("step") === "taps");
    expect(JSON.parse(bodies[0])).toMatchObject({ descriptionOnly: true, consentAttestation: null,
      descriptionAuthority: { granted: true, statementVersion: "2026-12-08.v10" } });
    await page.goto(`${siteOrigin}/contact/site-operator`);
    await expect(page.getByText("Your job is saved. Return to it to see where it stands.", {exact: true})).toBeVisible();
    await page.getByRole("button", {name: "Return to saved job", exact: true}).click();
    await expect(page).toHaveURL(url => url.pathname === fixtureLink);
    expect(bodies).toHaveLength(2); expect(bodies[1]).toBe(bodies[0]);
  });
}

test("UI-CROSS-TAB-001 concurrent Start with delayed storage events shares exact frozen authority", async ({ context }) => {
  // Missing event delivery is a controlled adversarial ordering, not a mocked browser storage implementation.
  await context.addInitScript(() => window.addEventListener("storage", event => event.stopImmediatePropagation(), true));
  const bodies: string[]=[];
  const createRoutes: import("@playwright/test").Route[]=[];
  await context.route(`**${create}`,async route=>{
    bodies.push(route.request().postData()!);createRoutes.push(route);
    if(createRoutes.length===2) await Promise.all(createRoutes.map(held=>held.fulfill({json:{captureUrl:fixtureLink}})));
  });
  const first=await context.newPage(), second=await context.newPage();
  await Promise.all([first.goto(`${origin}/contact/site-operator`),second.goto(`${origin}/contact/site-operator`)]);
  await fill(first);await fill(second);await fillJobDescription(second, "A different stale-tab task");
  // Hold create replies until both normal UI submissions are in flight. This
  // avoids cached CSRF tokens and racing two physical page clicks.
  await first.getByRole("button",{ name: /^(Post my job|Save my job)$/ }).click();
  await expect(first.getByRole("button",{name:"Posting…"})).toBeVisible();
  await second.getByRole("button",{ name: /^(Post my job|Save my job)$/ }).click();
  await expect(first).toHaveURL(url => url.pathname.startsWith("/capture-upload/"));
  await expect(second).toHaveURL(url => url.pathname.startsWith("/capture-upload/"));
  expect(bodies).toHaveLength(2);expect(bodies[1]).toBe(bodies[0]);
  expect(await first.evaluate(()=>Object.entries(localStorage).find(([key])=>key.startsWith("bp-site-capture:"))?.[1]))
    .toBe(await second.evaluate(()=>Object.entries(localStorage).find(([key])=>key.startsWith("bp-site-capture:"))?.[1]));
});

test("UI-CROSS-TAB-002 stale edits after lost response preserve winner across reload", async ({ context }) => {
  const first=await context.newPage(), second=await context.newPage();
  await second.addInitScript(()=>window.addEventListener("storage",event=>event.stopImmediatePropagation(),true));
  const bodies:string[]=[];
  await context.route(`**${create}`,route=>{bodies.push(route.request().postData()!);return bodies.length===1?route.abort():route.fulfill({json:{captureUrl:fixtureLink}});});
  await Promise.all([first.goto(`${origin}/contact/site-operator`),second.goto(`${origin}/contact/site-operator`)]);
  await fill(first);await fill(second);
  // The kind of job is read about 400 ms after the last key, and that read saves the draft (2026-12-07): it lands in the
  // stale tab before the first tab posts, so the stale edit below is the save that meets the frozen submission.
  await expect(second.locator("#start-details-kind")).toContainText("Palletizing");
  await first.getByRole("button",{ name: /^(Post my job|Save my job)$/ }).click();await expect(first.getByRole("alert")).toBeVisible();
  // Only the text: the stale tab adopts the frozen submission as soon as it saves, and its box is then locked.
  if (!await second.locator("#start-task").isVisible()) await second.getByText("Add details", { exact: true }).click(); await second.locator("#start-task").fill("Stale edits must not replace frozen task");
  await second.reload();await expect(second.locator("#start-task")).toHaveValue("Move sealed cartons to the pallet");
  await second.getByRole("button",{name:"Recover saved job"}).click();
  await expect(second).toHaveURL(url => url.pathname.startsWith("/capture-upload/"));
  expect(bodies).toHaveLength(2);expect(bodies[1]).toBe(bodies[0]);
});

test("UI-CROSS-TAB-004 missing browser coordination still shows the form, says so, and never dispatches",async({context,page})=>{
  // Capability fault is simulated; the customer UI executes in actual Chromium.
  await context.addInitScript(()=>Object.defineProperty(navigator,"locks",{value:undefined,configurable:true}));
  let posts=0;await context.route(`**${create}`,route=>{posts++;return route.abort();});
  await page.goto("/contact/site-operator");
  await expect(page.getByRole("status").filter({hasText:"This browser can't save your progress"})).toContainText("email hello@tryblueprint.io");
  await expect(page.getByText(/could not safely check|clear this browser/i)).toHaveCount(0);
  await fill(page);
  await page.getByRole("button",{ name: /^(Post my job|Save my job)$/ }).click();
  await expect(page.getByRole("alert")).toContainText("email hello@tryblueprint.io");
  expect(posts).toBe(0);
});


// The form takes no video since 2026-11-29: a real browser terminated right after posting returns to the same intake.
test("UI-RETURN-005 real browser termination after posting returns to the same intake", async () => {
  const launch = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? {executablePath:process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE} : {};
  const bodies:string[]=[];
  const routed = async (context: import("@playwright/test").BrowserContext, csrf: string) => context.route("**/*", route=>{
    const url=new URL(route.request().url()); if(url.origin!==siteOrigin) return route.abort();
    if(url.pathname==="/api/csrf") return route.fulfill({json:{csrfToken:csrf}});
    if(url.pathname==="/api/workspace/setup") return route.fulfill({json:{workspaceType:"site_operator"}});
    if(url.pathname===siteCreate) {bodies.push(route.request().postData()!);return route.fulfill({json:{captureUrl:fixtureLink}});}
    if(url.pathname.startsWith("/api/")) return route.fulfill({status:503,json:{error:"isolated fixture"}});
    return route.continue();
  });
  const firstBrowser=await chromium.launch(launch); const first=await firstBrowser.newContext(); await routed(first, "fixture");
  try {
    const page=await first.newPage();await page.goto(`${siteOrigin}/contact/site-operator`);await fillSite(page);
    await page.getByRole("button",{ name: /^(Post my job|Save my job)$/ }).click();
    await expect(page).toHaveURL(url => url.pathname === fixtureLink);
    await page.goto(`${siteOrigin}/contact/site-operator`);
    await expect(page.getByRole("button",{name:"Return to saved job"})).toBeVisible();
    const saved=await first.storageState();
    await firstBrowser.close();
    const resumedBrowser=await chromium.launch(launch);const resumed=await resumedBrowser.newContext({storageState:saved});
    await routed(resumed, "resumed-fixture");
    try {
      const returning=await resumed.newPage();await returning.goto(`${siteOrigin}/contact/site-operator`);
      await returning.getByRole("button",{name:"Return to saved job"}).click();
      await expect(returning).toHaveURL(url => url.pathname === fixtureLink);
      expect(bodies).toHaveLength(2);expect(bodies[1]).toBe(bodies[0]);
    } finally {await resumedBrowser.close();}
  } finally {await firstBrowser.close().catch(() => undefined);}
});

// A held real WebLock makes the start-a-new-job/leave boundary deterministic without
// replacing IndexedDB or intercepting any persistence calls.
async function holdRecoveryLock(context: import("@playwright/test").BrowserContext,
  ready: (holder: Page) => Promise<void> = holder => expect(holder.locator("#start-task")).toBeEnabled()) {
  const holder=await context.newPage();await holder.goto("/contact/site-operator");
  await ready(holder);
  await holder.evaluate(()=>{
    (window as any).reliabilityHeld=false;
    void navigator.locks.request("bp-site-capture:v1:anonymous:default",async()=>{
      (window as any).reliabilityHeld=true;
      await new Promise<void>(resolve=>{(window as any).reliabilityRelease=resolve;});
    });
  });
  await expect.poll(()=>holder.evaluate(()=>(window as any).reliabilityHeld)).toBe(true);
  return {release:()=>holder.evaluate(()=>(window as any).reliabilityRelease()),holder};
}
async function recoveryMirrors(page:Page) {
  return page.evaluate(async()=>{
    const key="bp-site-capture:v1:anonymous:default", local=JSON.parse(localStorage.getItem(key)!);
    const durable=await new Promise<any>((resolve,reject)=>{
      const request=indexedDB.open("blueprint-site-capture-recovery-v1",1);
      request.onerror=()=>reject(request.error);
      request.onupgradeneeded=()=>{request.transaction!.abort();reject(new Error("Expected existing recovery database"));};
      request.onsuccess=()=>{const db=request.result,tx=db.transaction("recovery","readonly"),read=tx.objectStore("recovery").get(key);
        read.onsuccess=()=>resolve(read.result);read.onerror=()=>reject(read.error);tx.oncomplete=()=>db.close();tx.onabort=()=>{db.close();reject(tx.error);};};
    });
    return {local,durable};
  });
}
/** A job this browser saved, then a return to the form, which offers the saved job and "Start a new job". */
async function saveJob(page:Page) {
  await page.route(`**${create}`,route=>route.fulfill({json:{captureUrl:fixtureLink}}));
  await page.goto("/contact/site-operator");await fill(page);
  await page.getByRole("button",{ name: /^(Post my job|Save my job)$/ }).click();
  await expect(page).toHaveURL(url => url.pathname.startsWith("/capture-upload/"));
  await page.goto("/contact/site-operator");
  await expect(page.getByRole("button",{name:"Return to saved job"})).toBeVisible();
}
const savedJobShown=(holder:Page)=>expect(holder.getByRole("button",{name:"Return to saved job"})).toBeVisible();
const mirrorsAgree=async(page:Page)=>{const {local,durable}=await recoveryMirrors(page);return !durable.retired&&JSON.stringify(durable.value)===JSON.stringify(local);};
// Owner, 2026-11-12: no "clear this browser's draft". A saved job offers "Start a new job", which replaces only this
// device's copy, and shows the fresh form only once both stores hold it.
test("UI-NEW-JOB-001 Start a new job commits both stores before the fresh form shows",async({page,context})=>{
  await saveJob(page);
  const lock=await holdRecoveryLock(context,savedJobShown),original=await recoveryMirrors(page);
  expect(original.local.pending.acknowledged).toBe(true);
  await page.getByRole("button",{name:"Start a new job ›"}).click();
  await expect(page.getByRole("button",{name:"Starting a new job…",exact:true})).toBeDisabled();
  await expect(page.getByRole("button",{name:"Return to saved job"})).toBeDisabled();
  expect(await recoveryMirrors(page)).toEqual(original);
  await lock.release();
  await expect(page.getByRole("button",{name:"Return to saved job"})).toHaveCount(0);
  await expect(page.locator("#start-task")).toBeEnabled();await expect(page.locator("#start-task")).toHaveValue("");
  await expect.poll(()=>mirrorsAgree(page)).toBe(true);
  const fresh=await recoveryMirrors(page);
  expect(fresh.local.requestId).not.toBe(original.local.requestId);expect(fresh.local.pending).toBeNull();
  // The email stays (owner, 2026-12-07): the browser keeps the last job's email and prefills it; the task and place start empty.
  for(const field of ["task","location"])expect(fresh.local.draft[field]).toBe("");
  expect(original.local.draft.email).toBe("operator@example.test");expect(fresh.local.draft.email).toBe(original.local.draft.email);
  await expect(page.locator("#start-email")).toHaveValue(original.local.draft.email);
  await page.reload();await expect(page.locator("#start-task")).toHaveValue("");
  await expect(page.locator("#start-email")).toHaveValue(original.local.draft.email);
  await expect(page.getByRole("button",{name:"Return to saved job"})).toHaveCount(0);
  await expect.poll(()=>mirrorsAgree(page)).toBe(true);
  expect((await recoveryMirrors(page)).local.requestId).toBe(fresh.local.requestId);
  // The other tab follows the fresh draft rather than reviving the saved job.
  await expect(lock.holder.getByRole("button",{name:"Return to saved job"})).toHaveCount(0);
});
test("UI-NEW-JOB-002 reload before Start a new job commits keeps the saved job",async({page,context})=>{
  await saveJob(page);
  const lock=await holdRecoveryLock(context,savedJobShown),original=await recoveryMirrors(page);
  await page.getByRole("button",{name:"Start a new job ›"}).click();
  await expect(page.getByRole("button",{name:"Starting a new job…",exact:true})).toBeDisabled();
  const loaded=page.waitForEvent("domcontentloaded"),navigation=page.reload();
  await loaded;await lock.release();await navigation;
  await expect(page.getByRole("button",{name:"Return to saved job"})).toBeVisible();
  const returned=await recoveryMirrors(page);
  expect(returned.local.requestId).toBe(original.local.requestId);expect(returned.local.pending).toEqual(original.local.pending);
  expect(returned.durable.retired).toBe(false);expect(returned.durable.value).toEqual(returned.local);
});
