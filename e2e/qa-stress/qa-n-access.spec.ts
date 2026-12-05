/**
 * Stress test 2026-12-04, part F: how the pages serve a person who does not use a mouse or sees them differently.
 *
 * N-keys: posting a job with the keyboard alone (Tab, typing, arrows, Enter, Space), the quick questions included, and a
 * company's answer on a job page; whether each step can be reached, and whether the focused control shows it has focus.
 *
 * N-views: the start form, the site's job page, Find jobs and a company's job page at 320 px, phone landscape (844 x 390),
 * 200% zoom (a 640 px CSS viewport at twice the pixels), forced colours and reduced motion: sideways scroll, a control
 * covered by another at its centre, a control with no accessible name, and a screenshot of each.
 *
 * Synthetic only (`*.example.test`). Evidence: QA_SCREENS_DIR (default output/qa-screens).
 */
import { test, expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { FIRESTORE_EMULATOR, ORIGIN, localOnly } from "../helpers/journey";
import { approvedCompany, companyG, postJob, proveFromEmail, type Approved, type Site } from "./qa-g-lib";

const DIR = path.resolve(process.env.QA_SCREENS_DIR || "output/qa-screens");
fs.mkdirSync(DIR, { recursive: true });
const stamp = String(Date.now());
const RUN = `${process.env.QA_THROTTLE === "fast3g" ? "throttled" : "plain"}${process.env.QA_PHONE === "390" ? "-390" : ""}`;
const save = (name: string, data: unknown) => fs.writeFileSync(path.join(DIR, name), JSON.stringify(data, null, 2));

type Control = { key: string; role: string; name: string; x: number; y: number; w: number; h: number; visible: boolean };

/** Every control on the page: buttons, links, fields, choices; with its accessible name as the page gives it. */
async function controls(page: Page): Promise<Control[]> {
  return page.evaluate(() => {
    const out: Array<{ key: string; role: string; name: string; x: number; y: number; w: number; h: number; visible: boolean }> = [];
    const seen = new Map<string, number>();
    const nameOf = (el: Element) => {
      const aria = el.getAttribute("aria-label") || (el.getAttribute("aria-labelledby") ?? "").split(/\s+/).map(id => document.getElementById(id)?.textContent ?? "").join(" ").trim();
      if (aria) return aria;
      const id = el.getAttribute("id");
      const label = id ? document.querySelector(`label[for="${CSS.escape(id)}"]`)?.textContent : null;
      if (label) return label;
      const wrapping = el.closest("label")?.textContent;
      if (wrapping && el.tagName !== "BUTTON" && el.tagName !== "A") return wrapping;
      return (el.textContent || el.getAttribute("title") || el.getAttribute("placeholder") || (el as HTMLInputElement).value || el.querySelector("img[alt]")?.getAttribute("alt") || "").trim();
    };
    const selector = "button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=link], [role=checkbox], [role=radio], [role=combobox], [role=tab], [role=switch], summary";
    for (const el of Array.from(document.querySelectorAll(selector))) {
      const box = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      const visible = box.width > 0 && box.height > 0 && style.visibility !== "hidden" && style.display !== "none" && Number(style.opacity) > 0.05;
      const role = el.getAttribute("role") || (el.tagName === "A" ? "link" : el.tagName === "INPUT" ? `input:${(el as HTMLInputElement).type}` : el.tagName.toLowerCase());
      const name = nameOf(el).replace(/\s+/g, " ").slice(0, 80);
      const base = `${role}|${name}`;
      const n = (seen.get(base) ?? 0) + 1;
      seen.set(base, n);
      out.push({ key: `${base}#${n}`, role, name, x: Math.round(box.x + scrollX), y: Math.round(box.y + scrollY), w: Math.round(box.width), h: Math.round(box.height), visible });
    }
    return out;
  });
}

/** A fresh page loaded and read at 0.1, 1, 3 and 10 s after its load event: what moved, went or came back. */
async function watchPage(context: BrowserContext, label: string, url: string) {
  const page = await context.newPage();
  const snapshots: Array<{ at: number; controls: Control[]; aria: string }> = [];
  const started = Date.now();
  await page.goto(url, { waitUntil: "load" }).catch(() => undefined);
  const loadedAt = Date.now();
  for (const at of [100, 1_000, 3_000, 10_000]) {
    const wait = loadedAt + at - Date.now();
    if (wait > 0) await page.waitForTimeout(wait);
    snapshots.push({ at, controls: (await controls(page).catch(() => [])).filter(control => control.visible),
      aria: await page.locator("body").ariaSnapshot({ timeout: 5_000 }).catch(() => "") });
  }
  const events: string[] = [];
  const everSeen = new Set<string>();
  for (const [index, snapshot] of snapshots.entries()) {
    const before = index ? new Map(snapshots[index - 1].controls.map(control => [control.key, control])) : new Map<string, Control>();
    const now = new Map(snapshot.controls.map(control => [control.key, control]));
    if (index) for (const [key, was] of before) {
      const is = now.get(key);
      if (!is) events.push(`${snapshot.at} ms: gone: ${key}`);
      else if (Math.abs(is.x - was.x) > 8 || Math.abs(is.y - was.y) > 8) events.push(`${snapshot.at} ms: moved ${is.y - was.y} px down, ${is.x - was.x} px right: ${key}`);
    }
    for (const key of now.keys()) {
      if (index && !before.has(key)) events.push(`${snapshot.at} ms: ${everSeen.has(key) ? "came back" : "appeared"}: ${key}`);
      everSeen.add(key);
    }
  }
  await page.screenshot({ path: path.join(DIR, `${RUN}-${label}.png`), fullPage: true }).catch(() => undefined);
  await page.close();
  const moves = events.filter(event => / (moved|gone|came back)/.test(event));
  return { label, loadMs: loadedAt - started, controlsAt10s: snapshots[3].controls.length, moves, appeared: events.filter(event => /appeared/.test(event)),
    ariaChangedAfter3s: snapshots[2].aria !== snapshots[3].aria };
}

async function siteContext(browser: Browser, width = 390, missing: string[] = []) {
  const context = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 } });
  await localOnly(context, missing);
  await context.addInitScript(firestore => { Object.assign(globalThis, { __FIREBASE_DEFAULTS__: { emulatorHosts: { firestore } } }); }, FIRESTORE_EMULATOR);
  return context;
}
async function signedInCompany(browser: Browser, company: Approved, width = 1280, missing: string[] = []) {
  const context = await siteContext(browser, width, missing);
  const page = await context.newPage();
  await page.goto("/sign-in?next=%2Fjobs");
  await page.locator("#email").fill(company.email);
  await page.locator("#password").fill(company.password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/contact\/robot-team|\/jobs/, { timeout: 30_000 }); // the job library (`BROWSE_JOBS_PATH`)
  await page.close();
  return context;
}

let A: Approved;
let site: Site;
test.beforeAll(async ({ request }) => {
  A = await approvedCompany(request, companyG(`screens${RUN.replace(/[^a-z]/g, "")}`, stamp, 70));
  site = await postJob(request, { email: `site-screens-${RUN}-${stamp}@example.test` });
  await proveFromEmail(request, site);
  await request.post(`${ORIGIN}/api/reliability/auto-send`);
});

test("N-keys: a site posts a job, and a company answers one, with the keyboard alone", async ({ browser }) => {
  test.setTimeout(600_000);
  const steps: Array<{ step: string; ok: boolean; focus?: string; ring?: boolean; note?: string }> = [];
  const focused = async (page: Page) => page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return { name: "(body)", ring: false };
    const style = getComputedStyle(el);
    const ring = (style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0) || /\d+px/.test(style.boxShadow) && style.boxShadow !== "none";
    return { name: `${el.tagName.toLowerCase()}${el.getAttribute("type") ? `[${el.getAttribute("type")}]` : ""} "${(el.getAttribute("aria-label") || el.textContent || (el as HTMLInputElement).placeholder || el.id || "").trim().slice(0, 50)}"`, ring };
  });
  /** Tab until the focused element matches, at most 40 presses. */
  const tabTo = async (page: Page, step: string, match: (name: string) => boolean, back = false) => {
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press(back ? "Shift+Tab" : "Tab");
      const now = await focused(page);
      if (match(now.name)) { steps.push({ step, ok: true, focus: now.name, ring: now.ring }); return true; }
    }
    steps.push({ step, ok: false, note: "not reached in 40 Tab presses" });
    return false;
  };
  const context = await siteContext(browser, 1280);
  const page = await context.newPage();
  // The place provider's answer, synthetic (as `e2e/helpers/sitePlace.ts` gives it): one suggestion for what is typed.
  await page.route(url => url.pathname === "/api/location-autocomplete", route => route.fulfill({ json: { suggestions: [
    { label: "Austin, TX, USA", placeId: "synthetic-site-place", mainText: "Austin", secondaryText: "TX, USA" }] } }));
  await page.route(url => url.pathname === "/api/location-autocomplete/country", route => route.fulfill({ json: { countryCode: "US", city: "Austin", state: "TX" } }));
  await page.goto("/contact/site-operator", { waitUntil: "networkidle" });
  await page.waitForTimeout(1_500);
  if (await tabTo(page, "description field", name => /^textarea/.test(name))) await page.keyboard.type("Pick up each sealed carton from the end of the conveyor and place it on the cart.");
  if (await tabTo(page, "place field", name => /input/.test(name) && /place|address|where|location|city/i.test(name))) {
    await page.keyboard.type("Austin");
    await page.waitForTimeout(1_500);
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    steps.push({ step: "place chosen with arrows", ok: !!(await page.locator("input").evaluateAll(inputs => inputs.some(input => /Austin/.test((input as HTMLInputElement).value)))) });
  }
  if (await tabTo(page, "email field", name => /input\[email\]|email/i.test(name))) await page.keyboard.type(`site-keys-${stamp}@example.test`);
  // Any agreement boxes before the press: Space ticks each.
  for (let i = 0; i < 6; i++) {
    const now = await focused(page);
    if (/Post my job|Save my job/.test(now.name)) break;
    await page.keyboard.press("Tab");
    const next = await focused(page);
    if (/input\[checkbox\]/.test(next.name) && !(await page.evaluate(() => (document.activeElement as HTMLInputElement).checked))) {
      await page.keyboard.press("Space");
      steps.push({ step: `ticked ${next.name}`, ok: true, ring: next.ring });
    }
    if (/Post my job|Save my job/.test(next.name)) { steps.push({ step: "the post button", ok: true, focus: next.name, ring: next.ring }); break; }
  }
  const posted = page.waitForResponse(response => response.request().method() === "POST" && new URL(response.url()).pathname === "/api/inbound-request", { timeout: 20_000 }).catch(() => null);
  await page.keyboard.press("Enter");
  const response = await posted;
  steps.push({ step: "posted with Enter", ok: Boolean(response && response.status() < 300), note: response ? String(response.status()) : "no post" });
  await page.waitForTimeout(3_000);
  // The quick questions: each answered with Tab and Space or Enter. A choice saves on its press; a number is typed in its
  // field and saved with Enter (the field is required, so "Save" alone is refused). Each answer must move the questions on.
  // Each read is bounded: once the last question is answered the counter is gone, and an unbounded read waits for ever.
  const questionNow = async () => `${await page.locator("main").getByText(/ of \d+$/).first().innerText({ timeout: 3_000 }).catch(() => "")} ${
    await page.locator("main").getByRole("heading").first().innerText({ timeout: 3_000 }).catch(() => "")}`.trim();
  for (let question = 0; question < 6; question++) {
    const heading = await page.locator("main").getByText(/ of \d+$/).first().innerText({ timeout: 3_000 }).catch(() => "");
    if (!heading) break;
    const before = await questionNow();
    const number = await page.locator('main input[type="number"]').count() > 0;
    const reached = number
      ? await tabTo(page, `question ${heading}: a number`, name => /^input\[number\]/.test(name))
      : await tabTo(page, `question ${heading}: a choice`, name => /^button|input\[radio\]/.test(name) && !/Back|Skip|Save/i.test(name));
    if (!reached) break;
    if (number) await page.keyboard.type("12");
    await page.keyboard.press("Enter");
    await page.waitForTimeout(2_000);
    if (await questionNow() === before) { steps.push({ step: `question ${heading}: answered`, ok: false, note: "the question did not move on" }); break; }
  }
  await page.screenshot({ path: path.join(DIR, `keys-site-${stamp}.png`), fullPage: true }).catch(() => undefined);
  await context.close();
  // A company's answer on the job page.
  const company = await signedInCompany(browser, A);
  const jobPage = await company.newPage();
  await jobPage.goto(`/jobs/${site.requestId}`, { waitUntil: "networkidle" });
  await jobPage.waitForTimeout(2_000);
  if (await tabTo(jobPage, "Apply choice", name => /input\[radio\]/.test(name))) {
    // Arrow keys move within a radio group; the first in the group is reached by Tab.
    for (let i = 0; i < 3; i++) {
      const label = await jobPage.evaluate(() => (document.activeElement as HTMLInputElement)?.labels?.[0]?.textContent ?? "");
      if (/Apply/i.test(label)) break;
      await jobPage.keyboard.press("ArrowDown");
    }
    await jobPage.keyboard.press("Space");
    if (await tabTo(jobPage, "answer note", name => /^textarea/.test(name))) await jobPage.keyboard.type("We can start with one arm at the conveyor.");
    if (await tabTo(jobPage, "send answer", name => /^button/.test(name) && /send|apply|submit/i.test(name))) {
      const answered = jobPage.waitForResponse(r => /\/interest$/.test(new URL(r.url()).pathname), { timeout: 15_000 }).catch(() => null);
      await jobPage.keyboard.press("Enter");
      const got = await answered;
      steps.push({ step: "company answered with Enter", ok: Boolean(got && got.status() === 200), note: got ? String(got.status()) : "no answer sent" });
    }
  }
  await jobPage.screenshot({ path: path.join(DIR, `keys-company-${stamp}.png`), fullPage: true }).catch(() => undefined);
  await company.close();
  save(`keys-${stamp}.json`, steps);
  console.log(JSON.stringify(steps, null, 1));
  const failed = steps.filter(step => !step.ok || step.ring === false);
  expect.soft(failed.map(step => `${step.step}: ${step.ok ? "no focus ring" : step.note ?? "failed"}`)).toEqual([]);
});

test("N-views: 320 px, landscape, 200% zoom, forced colours, reduced motion", async ({ browser }) => {
  test.setTimeout(900_000);
  const views: Array<{ name: string; viewport: { width: number; height: number }; scale?: number; media?: Parameters<Page["emulateMedia"]>[0]; touch?: boolean }> = [
    { name: "320", viewport: { width: 320, height: 640 }, touch: true },
    { name: "landscape", viewport: { width: 844, height: 390 }, touch: true },
    { name: "zoom200", viewport: { width: 640, height: 450 }, scale: 2 },
    { name: "forced-colours", viewport: { width: 1280, height: 900 }, media: { forcedColors: "active" } },
    { name: "reduced-motion", viewport: { width: 390, height: 844 }, media: { reducedMotion: "reduce" }, touch: true },
  ];
  const pages: Array<[string, string, boolean]> = [["start-form", "/contact/site-operator", false], ["site-job", `/capture-upload/${site.emailedToken}`, false],
    ["find-jobs", "/jobs", true], ["company-job", `/jobs/${site.requestId}`, true]];
  const results: unknown[] = [];
  const problems: string[] = [];
  for (const view of views) {
    const context = await browser.newContext({ viewport: view.viewport, deviceScaleFactor: view.scale ?? 1, hasTouch: view.touch ?? false });
    await localOnly(context, []);
    await context.addInitScript(firestore => { Object.assign(globalThis, { __FIREBASE_DEFAULTS__: { emulatorHosts: { firestore } } }); }, FIRESTORE_EMULATOR);
    let signedIn = false;
    for (const [label, url, company] of pages) {
      const page = await context.newPage();
      if (view.media) await page.emulateMedia(view.media);
      if (company && !signedIn) {
        await page.goto("/sign-in?next=%2Fjobs");
        await page.locator("#email").fill(A.email);
        await page.locator("#password").fill(A.password);
        await page.getByRole("button", { name: "Sign in", exact: true }).click();
        await expect(page).toHaveURL(/\/contact\/robot-team|\/jobs/, { timeout: 30_000 }); // the job library (`BROWSE_JOBS_PATH`)
        signedIn = true;
      }
      await page.goto(url, { waitUntil: "load" });
      await page.waitForTimeout(3_000);
      const seen = await page.evaluate(() => {
        const doc = document.documentElement;
        const sideways = doc.scrollWidth - doc.clientWidth;
        const covered: string[] = [];
        const unnamed: string[] = [];
        for (const el of Array.from(document.querySelectorAll("button, a[href], input:not([type=hidden]), select, textarea, [role=button]"))) {
          const box = el.getBoundingClientRect();
          if (box.width < 1 || box.height < 1 || getComputedStyle(el).visibility === "hidden") continue;
          const name = (el.getAttribute("aria-label") || el.textContent || (el as HTMLInputElement).labels?.[0]?.textContent || el.getAttribute("title") || el.querySelector("img[alt]")?.getAttribute("alt") || "").trim();
          if (!name) unnamed.push(`${el.tagName.toLowerCase()}#${el.id || "?"}.${String(el.className).slice(0, 30)}`);
          const cx = box.left + box.width / 2, cy = box.top + box.height / 2;
          if (cx < 0 || cy < 0 || cx > innerWidth || cy > innerHeight) continue;
          const top = document.elementFromPoint(cx, cy);
          if (top && top !== el && !el.contains(top) && !top.contains(el) && !(el as HTMLInputElement).labels?.[0]?.contains(top))
            covered.push(`${el.tagName.toLowerCase()} "${name.slice(0, 30)}" under ${top.tagName.toLowerCase()}.${String(top.className).slice(0, 30)}`);
        }
        return { sideways, covered, unnamed };
      });
      // Forced colours (Windows' contrast themes) draw every background as the theme's own: a button drawn by its fill
      // alone, with no border, keeps no edge, and a step shown as done or current by its fill or a shadow looks like a step
      // not yet reached. Read which controls are drawn by their fill alone in the page's own colours, then how each
      // control and each step list draws in forced colours.
      let forced: { edgeless: string[]; steps: string[] } | undefined;
      if (view.media?.forcedColors === "active") {
        await page.emulateMedia({ ...view.media, forcedColors: "none" });
        await page.evaluate(() => {
          // Buttons only: forced colours draws a link in the theme's link colour, so a link reads as one without an edge.
          for (const el of Array.from(document.querySelectorAll("button, [role=button], input[type=submit]"))) {
            const style = getComputedStyle(el), box = el.getBoundingClientRect();
            const alpha = Number((style.backgroundColor.match(/rgba?\(([^)]+)\)/)?.[1].split(",")[3] ?? "1").trim());
            const edge = ["Top", "Right", "Bottom", "Left"].some(side => style.getPropertyValue(`border-${side.toLowerCase()}-style`) !== "none"
              && parseFloat(style.getPropertyValue(`border-${side.toLowerCase()}-width`)) > 0);
            if (box.width >= 1 && box.height >= 1 && alpha > 0 && !edge) el.setAttribute("data-qa-filled", "");
          }
        });
        await page.emulateMedia(view.media);
        forced = await page.evaluate(() => {
          const probe = document.body.appendChild(Object.assign(document.createElement("div"), { style: "background: Canvas" }));
          const canvas = getComputedStyle(probe).backgroundColor;
          probe.remove();
          const edgeless = Array.from(document.querySelectorAll("[data-qa-filled]")).filter(el => {
            const style = getComputedStyle(el);
            const edge = ["top", "right", "bottom", "left"].some(side => style.getPropertyValue(`border-${side}-style`) !== "none"
              && parseFloat(style.getPropertyValue(`border-${side}-width`)) > 0) || (style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0);
            return !edge;
          }).map(el => `${el.tagName.toLowerCase()} "${(el.textContent ?? "").trim().slice(0, 30)}"`);
          // A step's look: its marker's fill (none when it is the page's own Canvas or clear), border, outline and shadow.
          const look = (li: Element) => {
            const marker = li.querySelector("[aria-hidden=true]") ?? li;
            const style = getComputedStyle(marker);
            const clear = /rgba\([^)]*,\s*0\)$/.test(style.backgroundColor) || style.backgroundColor === canvas;
            return [clear ? "no fill" : style.backgroundColor, `${style.borderTopWidth} ${style.borderTopStyle} ${style.borderTopColor}`,
              style.outlineStyle === "none" ? "no outline" : `${style.outlineWidth} ${style.outlineStyle}`, style.boxShadow].join(" | ");
          };
          const steps: string[] = [];
          for (const list of Array.from(document.querySelectorAll("ol"))) {
            const items = Array.from(list.children);
            const now = items.findIndex(li => li.getAttribute("aria-current") === "step");
            if (now === -1 || now === items.length - 1) continue;
            const ahead = look(items[now + 1]);
            const name = list.getAttribute("aria-label") ?? list.className;
            if (look(items[now]) === ahead) steps.push(`${name}: the current step looks like the next, not yet reached`);
            if (now > 0 && look(items[0]) === ahead) steps.push(`${name}: a done step looks like a step not yet reached`);
          }
          return { edgeless, steps };
        });
      }
      await page.screenshot({ path: path.join(DIR, `view-${view.name}-${label}.png`), fullPage: true }).catch(() => undefined);
      results.push({ view: view.name, page: label, ...seen, ...(forced ? { forced } : {}) });
      for (const item of forced?.edgeless ?? []) problems.push(`${view.name} ${label}: ${item} has no edge`);
      for (const item of forced?.steps ?? []) problems.push(`${view.name} ${label}: ${item}`);
      if (seen.sideways > 1) problems.push(`${view.name} ${label}: ${seen.sideways} px sideways scroll`);
      for (const item of seen.covered.slice(0, 3)) problems.push(`${view.name} ${label}: covered ${item}`);
      for (const item of seen.unnamed.slice(0, 3)) problems.push(`${view.name} ${label}: no accessible name: ${item}`);
      await page.close();
    }
    await context.close();
  }
  save(`views-${stamp}.json`, { results, problems });
  console.log(JSON.stringify({ problems }, null, 1));
  expect.soft(problems).toEqual([]);
});
