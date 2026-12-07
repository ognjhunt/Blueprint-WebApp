/**
 * Lane B of the pre-outreach test of 2026-12-07 (the sites the owner will reach, on a phone): the shared driver for
 * `qa-k-site-*.spec.ts`. It walks one site, as a person would, from the link or the home page to the follow-up questions,
 * and writes down what each screen said and how long each step took. It asserts what must hold (privacy, the words, a
 * way forward on every screen) and records the rest as notes in `test-results/qa-k/<run>/` for the report.
 *
 * Same harness as the core journey (real handlers, Firebase emulators, a scripted job brief, an outbox that never reaches
 * a mail provider). Synthetic data only: sites `site-k-<kind>-<run>@example.test`, companies at made-up
 * `<word>-robotics-*.example.test` domains, client addresses 10.47.x.y.
 */
import { expect, type APIRequestContext, type Browser, type BrowserContext, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { ORIGIN, deliverOutbox, firestoreDoc, jobRecord, localOnly, outbox, FIRESTORE_EMULATOR, PROJECT, csrf, companyIdOf, type OutboxRow } from "../helpers/journey";
import { pickSitePlace } from "../helpers/sitePlace";
import { collectPageErrors, WEBKIT_CANCELLED } from "../helpers/pageErrors";
import { jobDetailLabels, jobKindLabel } from "../../client/src/lib/jobDetailKinds";
import type { OfferJobType } from "../../client/src/lib/pilotOffers";
import { PRICE_PATTERN } from "../helpers/journey";

export const RUN = (process.env.QA_K_RUN || Date.now().toString(36).slice(-5));
export const OUT = path.resolve(process.env.QA_K_DIR ?? "test-results/qa-k", RUN);
fs.mkdirSync(path.join(OUT, "screens"), { recursive: true });
const NOTES = path.join(OUT, "notes.log");
const FINDINGS = path.join(OUT, "findings.jsonl");

export const flat = (text: string, max = 1800) => text.replace(/\s+/g, " ").trim().slice(0, max);
export function note(line: string) { fs.appendFileSync(NOTES, `${new Date().toISOString()} ${line}\n`); }
/** A check that fails softly: recorded for the report, and the walk goes on. */
export function check(id: string, ok: boolean, detail: unknown) {
  if (ok) return;
  const text = typeof detail === "string" ? detail : JSON.stringify(detail);
  fs.appendFileSync(FINDINGS, `${JSON.stringify({ id, detail: text.slice(0, 1500) })}\n`);
  note(`CHECK FAILED ${id}: ${text.slice(0, 600)}`);
}

let ipNumber = Number(RUN.replace(/\D/g, "").slice(0, 2) || 1) % 200;
let ipBlock = 47;
export const nextIp = () => { ipNumber += 1; return `10.${ipBlock}.${Math.floor(ipNumber / 250)}.${(ipNumber % 250) + 1}`; };
export const letters = (value: string) => value.replace(/\d/g, digit => "abcdefghij"[Number(digit)]);

/* ------------------------------------------------------------------ people */

export type Persona = {
  id: string; who: string; kind: OfferJobType;
  /** What outreach put in the link (`job`, `example`, `ref`), or null for someone who arrives on the plain home page. */
  link: { job: string; example?: string; ref?: string } | null;
  /** The words they type when nothing is in the box. */
  words?: string;
  /** Answers to the four optional questions, in the order of the labels. */
  details: [string, string, string, string];
  /** Which home-page example tile they press (plain home arrival), else they type their own words. */
  tile?: string;
  street: string; place: { label: string; city: string; state: string };
  /** A kind to change to and come back from (the answers must survive). */
  detour: OfferJobType;
};

export const PERSONAS: Persona[] = [
  { id: "hotel-laundry", who: "a hotel's laundry manager", kind: "laundry_folding",
    link: { job: "Fold clean towels and linens from a laundry cart and stack them by size.", example: "fold", ref: "outreach-hotel-1" },
    details: ["Bath towels, hand towels and pillowcases, dry from the dryer.", "From the laundry carts by the dryers to the folding tables.", "About 400 pieces an hour, two shifts a day.", "A three-way fold. Stained pieces go in a separate bin."],
    street: "1417 Quillfeather Row, Austin, TX 78701", place: { label: "1417 Quillfeather Row, Austin, TX 78701", city: "Austin", state: "TX" }, detour: "sorting" },
  { id: "hospital-supplies", who: "a hospital's facilities lead", kind: "transport",
    link: { job: "Carry supply carts from the basement stockroom to the nursing units on floors 2 to 6 and bring the empty carts back.", ref: "outreach-hospital-2" },
    details: ["Closed supply carts, up to 150 lb loaded.", "From the basement stockroom to the nurses' station on each floor.", "Two elevators, automatic doors, busy halls at shift change.", "About 30 trips a day, 6am to 10pm."],
    street: "902 Marrowbone Lane, Columbus, OH 43215", place: { label: "902 Marrowbone Lane, Columbus, OH 43215", city: "Columbus", state: "OH" }, detour: "cleaning" },
  { id: "warehouse-palletize", who: "a warehouse shift lead", kind: "palletizing",
    link: { job: "Take cases off the end of the line and stack them on a pallet.", example: "palletize", ref: "outreach-warehouse-3" },
    details: ["Sealed cartons, 20 to 35 lb, two sizes.", "From the end of the line to a pallet by dock door 4.", "About 12 cases a minute, two shifts.", "Five layers, labels facing out."],
    street: "5521 Tallowmere Drive, Memphis, TN 38118", place: { label: "5521 Tallowmere Drive, Memphis, TN 38118", city: "Memphis", state: "TN" }, detour: "unloading" },
  { id: "office-cleaning", who: "an office building's cleaning manager", kind: "cleaning",
    link: null, words: "Vacuum and mop the lobby and the two hallways every night after the building closes.",
    details: ["Floors and glass doors, light dust and spills.", "A lobby and two hallways, sealed concrete and some carpet.", "Every night after 10pm, about two hours.", "Chairs left out, cords on the floor."],
    street: "233 Brindlewick Street, Denver, CO 80202", place: { label: "233 Brindlewick Street, Denver, CO 80202", city: "Denver", state: "CO" }, detour: "transport" },
  { id: "meal-kitchen", who: "a meal kitchen", kind: "food_portioning",
    link: null, tile: "portion",
    details: ["Diced vegetables, rice and a sauce, one scoop each.", "Six-compartment trays moving on a conveyor.", "About 20 trays a minute, one shift.", "Sticky food, a cold room, a changeover each hour."],
    street: "78 Ostrander Court, Atlanta, GA 30303", place: { label: "78 Ostrander Court, Atlanta, GA 30303", city: "Atlanta", state: "GA" }, detour: "packing_kitting" },
  { id: "ecommerce-packer", who: "an e-commerce packer", kind: "packing_kitting",
    link: { job: "Pick the items for each order from bins and pack them into a box or mailer bag.", example: "pack", ref: "outreach-ecom-6" },
    details: ["Bottles and jars, up to 2 lb, loose in bins.", "From bins on shelves to the outbound conveyor.", "About 200 orders an hour, two shifts.", "Fragile items, a slip in each box."],
    street: "4410 Larkspur Industrial Way, Reno, NV 89502", place: { label: "4410 Larkspur Industrial Way, Reno, NV 89502", city: "Reno", state: "NV" }, detour: "machine_tending" },
];

/* ------------------------------------------------------------------ the browser */

export type Watch = { pageErrors: string[]; consoleErrors: string[]; failedRequests: string[]; serverErrors: string[]; missing: string[] };
export const newWatch = (): Watch => ({ pageErrors: [], consoleErrors: [], failedRequests: [], serverErrors: [], missing: [] });
export function watchPage(page: Page, watch: Watch) {
  collectPageErrors(page, watch.pageErrors);
  page.on("console", message => { if (message.type() === "error" && !/net::ERR_BLOCKED_BY_CLIENT/.test(message.text())) watch.consoleErrors.push(message.text().slice(0, 300)); });
  page.on("requestfailed", request => {
    const url = new URL(request.url());
    const error = request.failure()?.errorText ?? "";
    if (url.origin !== ORIGIN || /ERR_ABORTED/.test(error) || WEBKIT_CANCELLED.test(error)) return;
    watch.failedRequests.push(`${request.method()} ${url.pathname} ${error}`);
  });
  page.on("response", response => {
    const url = new URL(response.url());
    if (url.origin === ORIGIN && response.status() >= 500) watch.serverErrors.push(`${response.status()} ${response.request().method()} ${url.pathname}`);
  });
}

export const SIZES = { phone: { width: 390, height: 844 }, desktop: { width: 1280, height: 900 } } as const;
export async function siteContext(browser: Browser, size: keyof typeof SIZES | { width: number; height: number }, watch: Watch, ip = nextIp()) {
  const viewport = typeof size === "string" ? SIZES[size] : size;
  const context = await browser.newContext({ viewport, deviceScaleFactor: 1, extraHTTPHeaders: { "X-Forwarded-For": ip } });
  context.setDefaultTimeout(30_000);
  await localOnly(context, watch.missing);
  return { context, ip };
}

export async function bodyText(page: Page) { return (await page.locator("body").innerText().catch(() => "")).replace(/[ \t]+/g, " "); }
export async function shot(page: Page, id: string, step: string) {
  const file = path.join(OUT, "screens", `${id}-${step}.png`);
  await page.screenshot({ path: file, fullPage: true }).catch(() => undefined);
  return file;
}
/** Sideways scroll at the page's width, and the tap targets under 44 px that a person presses (buttons, links, chips). */
export async function layout(page: Page, id: string, step: string) {
  const out = await page.evaluate(() => {
    const width = window.innerWidth;
    const scroll = document.scrollingElement?.scrollWidth ?? 0;
    const wide = scroll > width + 1 ? [...document.querySelectorAll<HTMLElement>("body *")].filter(el => {
      const b = el.getBoundingClientRect(); return b.right > width + 1 && b.width > 0 && getComputedStyle(el).position !== "fixed";
    }).slice(0, 4).map(el => `${el.tagName.toLowerCase()}.${String(el.className).slice(0, 40)}`) : [];
    const small = [...document.querySelectorAll<HTMLElement>("button, a.ms-button, [role=button], select, input:not([type=hidden]):not([tabindex='-1']), textarea")]
      .filter(el => el.offsetParent && el.getBoundingClientRect().width > 0 && !el.closest("[data-bot-trap]"))
      .map(el => ({ t: (el.innerText || el.getAttribute("aria-label") || el.id || el.tagName).trim().slice(0, 30), h: Math.round(el.getBoundingClientRect().height), w: Math.round(el.getBoundingClientRect().width) }))
      .filter(b => b.h < 40 || b.w < 40);
    return { width, scroll, wide, small };
  });
  if (out.scroll > out.width + 1) check(`${id}:${step}:sideways-scroll`, false, out);
  if (out.small.length) note(`SMALL TARGETS ${id}:${step}: ${JSON.stringify(out.small)}`);
  return out;
}

export type Timer = { steps: Array<{ step: string; ms: number }>; mark: (step: string) => void };
export function timer(id: string): Timer {
  let last = Date.now();
  const steps: Array<{ step: string; ms: number }> = [];
  return { steps, mark(step) { const now = Date.now(); steps.push({ step, ms: now - last }); note(`TIME ${id} ${step}: ${now - last} ms`); last = now; } };
}

/** Words no page or email may say (the house rules). */
export const BANNED: ReadonlyArray<[string, RegExp]> = [
  ["pilot", /\bpilots?\b/i], ["price", PRICE_PATTERN],
  ["promise", /\b(?:will|shall) (?:respond|reply|answer|contact you|get back|be in touch|hear)|you(?:'|’)ll hear|you will hear/i],
];
export function banned(text: string, own: readonly string[] = []) {
  let words = text.replace(/https?:\/\/\S+/g, " ").replace(/\b(?:does|do)\s+not\s+(?:check\s+or\s+)?guarantee\b/gi, " ");
  for (const word of own) if (word.trim()) words = words.split(word).join(" ");
  return BANNED.filter(([, pattern]) => pattern.test(words)).map(([name]) => name);
}

/* ------------------------------------------------------------------ the harness */

export async function briefOn(request: APIRequestContext, delayMs = 0) {
  expect((await request.post(`${ORIGIN}/api/reliability/job-brief?on=1&delayMs=${delayMs}`)).ok()).toBe(true);
}
export async function briefOff(request: APIRequestContext) { await request.post(`${ORIGIN}/api/reliability/job-brief?on=0`); }

export const tokenOf = (url: unknown) => typeof url === "string" ? url.split("/capture-upload/")[1]?.split(/[?#\s]/)[0] ?? null : null;
export const requestIdOfToken = (token: string) => JSON.parse(Buffer.from(token.split(".")[0], "base64url").toString("utf8")).requestId as string;

export async function untilRows(request: APIRequestContext, requestId: string, holds: (rows: OutboxRow[]) => boolean, tries = 60) {
  let rows = await outbox(request, requestId);
  for (let i = 0; i < tries && !holds(rows); i++) { await new Promise(r => setTimeout(r, 300)); rows = await outbox(request, requestId); }
  return rows;
}
export async function untilListed(request: APIRequestContext, requestId: string, tries = 80) {
  for (let i = 0; i < tries; i++) { const r = await jobRecord(request, requestId); if (r.access.listed) return r; await new Promise(res => setTimeout(res, 250)); }
  return jobRecord(request, requestId);
}
export { ORIGIN, deliverOutbox, firestoreDoc, jobRecord, outbox, csrf, companyIdOf, FIRESTORE_EMULATOR, PROJECT, pickSitePlace, jobDetailLabels, jobKindLabel };
export type { OutboxRow, Page, Browser, BrowserContext, APIRequestContext };
