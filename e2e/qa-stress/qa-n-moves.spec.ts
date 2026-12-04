/**
 * Stress test 2026-12-04, part A: whether the pages a site and a company see hold still.
 *
 * N-moves: every page a site or a company sees, loaded fresh, its controls read at 0.1, 1, 3 and 10 s after the load
 * (role, accessible name, box) with the accessible tree (`ariaSnapshot`) at each moment. A control in view that moves (its
 * box shifted by more than 8 px), disappears, or reappears with no press in between is recorded; one that only appears
 * late is noted, and so is one that moves while out of view (below the screen as the content above it arrives), which a
 * person does not see move. Run it at the driver's settings and again with QA_THROTTLE=fast3g QA_PHONE=390 (Fast 3G, 4x CPU, 390 px).
 * The keyboard and the other views are in `qa-n-access.spec.ts`.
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
  const snapshots: Array<{ at: number; controls: Control[]; aria: string; view: { top: number; height: number } }> = [];
  const started = Date.now();
  await page.goto(url, { waitUntil: "load" }).catch(() => undefined);
  const loadedAt = Date.now();
  for (const at of [100, 1_000, 3_000, 10_000]) {
    const wait = loadedAt + at - Date.now();
    if (wait > 0) await page.waitForTimeout(wait);
    snapshots.push({ at, controls: (await controls(page).catch(() => [])).filter(control => control.visible),
      aria: await page.locator("body").ariaSnapshot({ timeout: 5_000 }).catch(() => ""),
      view: await page.evaluate(() => ({ top: scrollY, height: innerHeight })).catch(() => ({ top: 0, height: 0 })) });
  }
  const events: string[] = [];
  const everSeen = new Set<string>();
  for (const [index, snapshot] of snapshots.entries()) {
    const before = index ? new Map(snapshots[index - 1].controls.map(control => [control.key, control])) : new Map<string, Control>();
    const now = new Map(snapshot.controls.map(control => [control.key, control]));
    if (index) for (const [key, was] of before) {
      const is = now.get(key);
      if (!is) events.push(`${snapshot.at} ms: gone: ${key}`);
      else if (Math.abs(is.x - was.x) > 8 || Math.abs(is.y - was.y) > 8) {
        // In view at the read before (page coordinates against that read's screen), or out of view, where a person does
        // not see it move (the first runs counted both; the footer below a loading page's line was each time in view).
        const view = snapshots[index - 1].view;
        const seen = was.y < view.top + view.height && was.y + was.h > view.top;
        events.push(`${snapshot.at} ms: ${seen ? "moved" : "out of view, shifted"} ${is.y - was.y} px down, ${is.x - was.x} px right: ${key}`);
      }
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
    outOfView: events.filter(event => /out of view, shifted/.test(event)),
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
  // A signed-in company's list of jobs is the job library (`BROWSE_JOBS_PATH`), where sign-in lands; /jobs is the public page.
  await expect(page).toHaveURL(/\/contact\/robot-team|\/jobs/, { timeout: 30_000 });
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

test("N-moves: no control moves, goes or comes back without a press, on every page a site or company sees", async ({ browser, request }) => {
  test.setTimeout(900_000);
  const listResponse = await request.post(`${ORIGIN}/api/site-task-brief/${site.emailedToken}/your-jobs`);
  expect(listResponse.status()).toBe(202);
  const out: unknown[] = [];
  const sitePages: Array<[string, string]> = [
    ["home", "/"], ["start-form", "/contact/site-operator"], ["site-job", `/capture-upload/${site.emailedToken}`],
    ["site-job-video-step", `/capture-upload/${site.emailedToken}?step=video`], ["site-job-posting-tab", `/capture-upload/${site.token}`],
    ["sign-in", "/sign-in"], ["companies", "/companies"], ["company-apply", "/contact/robot-team"],
    ["expired-link", `/capture-upload/${site.emailedToken!.slice(0, -4)}AAAA`],
  ];
  const context = await siteContext(browser);
  for (const [label, url] of sitePages) out.push(await watchPage(context, label, url));
  await context.close();
  const company = await signedInCompany(browser, A);
  for (const [label, url] of [["find-jobs", "/jobs"], ["job-library", "/contact/robot-team"], ["company-job", `/jobs/${site.requestId}`], ["deployment-offer", "/settings/deployment-offer"],
    ["company-settings", "/settings"]] as Array<[string, string]>) out.push(await watchPage(company, label, url));
  await company.close();
  save(`moves-${RUN}-${stamp}.json`, out);
  const moved = (out as Array<{ label: string; moves: string[] }>).filter(page => page.moves.length);
  console.log(JSON.stringify((out as Array<{ label: string; loadMs: number; moves: string[]; appeared: string[] }>).map(page => ({ label: page.label, loadMs: page.loadMs,
    moves: page.moves.slice(0, 8), appeared: page.appeared.length })), null, 1));
  expect.soft(moved.map(page => `${page.label}: ${page.moves.slice(0, 3).join("; ")}`)).toEqual([]);
});

