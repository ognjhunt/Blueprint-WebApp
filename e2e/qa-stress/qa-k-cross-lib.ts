/**
 * Lane E of the pre-outreach test of 2026-12-07 (privacy, money, rights, and what can go wrong for a company):
 * helpers shared by the `qa-k-cross-*` specs. Synthetic data only (`*.example.test`); the harness outbox never reaches a
 * mail provider. Every observation goes to the evidence folder (`QA_EVIDENCE_DIR`, default test-results/qa-k-cross/evidence).
 */
import { expect, type Browser, type Page } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { ORIGIN, jobOf, localOnly } from "../helpers/journey";
import { pickSitePlace } from "../helpers/sitePlace";
import { JOB_DETAIL_KEYS } from "../../client/src/lib/jobExamples";
import { composeJobDescription, type JobDetails } from "../../client/src/lib/jobDetails";
import type { Site } from "./qa-e-helpers";

export const KEVID = process.env.QA_EVIDENCE_DIR || "/home/user/Blueprint-WebApp/test-results/qa-k-cross/evidence";
fs.mkdirSync(KEVID, { recursive: true });

/** One line per observation, for the report. */
export function note(file: string, entry: Record<string, unknown>) {
  fs.appendFileSync(path.join(KEVID, `${file}.jsonl`), `${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`);
}
export function save(file: string, value: unknown) {
  fs.writeFileSync(path.join(KEVID, file), typeof value === "string" ? value : JSON.stringify(value, null, 2));
}

/** What a site's own text could carry that a company must not see (before the second press). */
export function siteMarkers(stamp: string) {
  return {
    email: `dana.reyes-${stamp}@harborview-linen.example.test`,
    emailLocal: `dana.reyes-${stamp}`,
    domain: "harborview-linen.example.test",
    phone: ["512-555-0147", "5125550147", "(512) 555-0147", "512.555.0147"],
    street: ["742 evergreen"],
    business: ["harborview linen"],
    person: ["dana reyes"],
  };
}
export type Markers = ReturnType<typeof siteMarkers>;
/** The marker classes found in a text (lower-cased, whole text; JSON escapes do not hide these plain strings). */
export function leaksOf(text: string, markers: Markers, extra: Record<string, string[]> = {}) {
  const low = text.toLowerCase();
  const hit: string[] = [];
  const classes: Record<string, string[]> = { email: [markers.email, markers.emailLocal], domain: [markers.domain], phone: markers.phone,
    street: markers.street, business: markers.business, person: markers.person, ...extra };
  for (const [name, needles] of Object.entries(classes)) if (needles.some(needle => needle && low.includes(needle.toLowerCase()))) hit.push(name);
  return hit;
}

/** A PDF's text: the file as latin1, plus every Flate stream inflated (the page's words may be compressed). */
export function pdfText(bytes: Buffer): string {
  const raw = bytes.toString("latin1");
  const out: string[] = [raw];
  const pattern = /stream\r?\n/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(raw))) {
    const start = match.index + match[0].length;
    const end = raw.indexOf("endstream", start);
    if (end < 0) break;
    try { out.push(zlib.inflateSync(bytes.subarray(start, end)).toString("latin1")); } catch { /* not Flate */ }
    pattern.lastIndex = end;
  }
  return out.join("\n");
}

/** Every key path of a record whose name or string value looks like an agreement, a version or a source tag. */
export function agreementFields(value: unknown, prefix = "", out: Array<[string, unknown]> = []): Array<[string, unknown]> {
  if (value && typeof value === "object") {
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      const here = prefix ? `${prefix}.${key}` : key;
      if (/version|consent|authority|agree|terms|privacy|attest|arrival|rights|accepted/i.test(key) && (item === null || typeof item !== "object")) out.push([here, item]);
      else agreementFields(item, here, out);
    }
  }
  return out;
}

export const SOUGHT_WORDS = "Bring carts of clean linens from the laundry to each hospital floor.";
/** The four labelled details with every kind of detail a site could slip in (the composed description carries them). */
export function sensitiveDetails(stamp: string, mode: "benign" | "all" | "email" | "phone" | "url" | "street" | "names" = "benign"): JobDetails {
  const m = siteMarkers(stamp);
  if (mode === "benign") return { handles: "Linen carts, ask at the front desk.", where: "From the dock up to the third floor.", often: "About 20 trips a day.", unusual: "The elevator needs a badge." };
  const one = (text: string): JobDetails => ({ handles: "Linen carts.", where: "From the dock up to the third floor.", often: "About 20 trips a day.", unusual: text });
  const bits = { email: `Write to ${m.email}.`, phone: "Call 512-555-0147.", url: `See https://${m.domain}/robots.`, street: "The dock is at 742 Evergreen Terrace, Austin.",
    names: "Ask for Dana Reyes at Harborview Linen Services." };
  if (mode !== "all") return one(bits[mode]);
  return one(Object.values(bits).join(" "));
}

export type FormPost = { site: Site; postBody: any; posts: Array<{ url: string; body: string | null }>;
  seen: Array<{ url: string; status: number; text: string }>; missing: string[] };

/**
 * A site posts through the real form (its box, the four labelled details, the place picked), as a person does; every
 * request it sends and every API answer its pages read are kept. `search` is the address's query (source tags).
 */
export async function postViaForm(browser: Browser, input: { n: number; stamp: string; email: string; ip: string; place: string; country?: string;
  words: string; details?: JobDetails; search?: string; viewport?: { width: number; height: number } }): Promise<FormPost> {
  const missing: string[] = [];
  const context = await browser.newContext({ viewport: input.viewport ?? { width: 1440, height: 900 }, extraHTTPHeaders: { "X-Forwarded-For": input.ip } });
  await localOnly(context, missing);
  const page = await context.newPage();
  const posts: FormPost["posts"] = [];
  const seen: FormPost["seen"] = [];
  page.on("request", request => { if (request.method() !== "GET" && request.url().startsWith(`${ORIGIN}/api/`)) posts.push({ url: request.url(), body: request.postData() }); });
  page.on("response", async response => {
    if (!response.url().startsWith(`${ORIGIN}/api/`)) return;
    seen.push({ url: response.url(), status: response.status(), text: await response.text().catch(() => "") });
  });
  await page.goto(`/post${input.search ?? ""}`, { waitUntil: "networkidle" });
  await page.locator("#start-task").fill(input.words);
  for (const key of JOB_DETAIL_KEYS) {
    const text = input.details?.[key];
    if (text) await page.locator(`#start-detail-${key}`).fill(text);
  }
  await page.locator("#start-location").fill(input.place);
  await page.locator("#start-email").fill(input.email);
  await pickSitePlace(page, input.place, input.country ? { country: input.country } : {});
  const answered = page.waitForResponse(response => response.request().method() === "POST"
    && /\/api\/(inbound-request|workspace\/capture-start)$/.test(new URL(response.url()).pathname));
  await page.getByRole("button", { name: input.country && input.country !== "US" ? "Save my job" : "Post my job", exact: true }).click();
  const response = await answered;
  expect(response.status(), await response.text().catch(() => "")).toBeLessThan(300);
  await page.waitForURL(/\/capture-upload\/[^?]+\?step=taps$/, { timeout: 30_000 });
  const jobUrl = page.url().split("?")[0];
  const postBody = JSON.parse(posts.find(item => /\/api\/(inbound-request|workspace\/capture-start)$/.test(new URL(item.url).pathname))!.body ?? "{}");
  const site: Site = { n: input.n, email: input.email, place: input.place, task: input.words, ip: input.ip, context, page, jobUrl, ...jobOf(jobUrl) };
  return { site, postBody, posts, seen, missing };
}

export const composedOf = (words: string, details: JobDetails | undefined, kind: Parameters<typeof composeJobDescription>[2]) => composeJobDescription(words, details, kind);

/** A recursive search of a JSON value for every object that has an `alias` and whose text holds `needle`. */
export function aliasesNear(value: unknown, needle: string, out: string[] = []): string[] {
  if (value && typeof value === "object") {
    const object = value as Record<string, unknown>;
    if (typeof object.alias === "string" && JSON.stringify(object).includes(needle)) out.push(object.alias);
    for (const item of Object.values(object)) aliasesNear(item, needle, out);
  }
  return out;
}

export async function visibleText(page: Page) {
  return page.evaluate(() => document.body.innerText);
}
