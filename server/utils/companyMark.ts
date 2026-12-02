/**
 * A deployment company's own website icon as its mark (owner, 2026-11-28: each offer card "should have at least a
 * thumbnail"; the offer statement says a site sees "your company's name, your website and its icon"). Blueprint's server
 * fetches the icon, cleans it to a small PNG, stores it and serves it from Blueprint. A site's browser never calls a
 * company's server, and the initials stay (`CompanyMark`) whenever anything is missing or fails.
 *
 * - Found: the company's website on its approved record (`robotTeamAccess`, the same website a site is shown), its home
 *   page read through the SSRF guard (`fetchPinnedPublicText`) and still on that website after redirects (the company
 *   check's "still on domain" rule, `sameOrganization`); then `<link rel="apple-touch-icon">` (largest `sizes` first),
 *   then `<link rel="icon">` whose `type` is `image/png` or whose path ends `.png`, resolved against the final page URL
 *   and only on the website's own host (`www.` dropped). No `/favicon.ico` fallback: it is not a PNG.
 * - Cleaned: read through the same guard (`fetchPinnedPublicBytes`), at most 300 KB, the PNG signature, the dimensions
 *   read from the header before decoding (32 to 1024 on a side, sides within a tenth of each other), decoded with CRC
 *   checking, scaled to 96 by 96 by area averaging with premultiplied alpha, and re-encoded as pixels only.
 * - Stored: `companyMarks/{companyId}` `{ schemaVersion: 1, pngBase64, digest, host, fetchedAtIso }`. Admin SDK only:
 *   the rules' catch-all denial covers it. The offer record carries `markFetch` `{ host, owed, attempts, lastReason?,
 *   lastAttemptAtIso?, storedAtIso? }`: the host the icon is owed for, never the website itself.
 * - When: `savePilotOffer` marks the icon owed when it saves a published offer and no copy is stored for the website's
 *   current host (`markFetchOnSave`); the automatic-send worker's sweep (`sweepCompanyMarks`) takes at most five owed
 *   companies a pass. A failure records its reason and time and is tried again no sooner than a day later, three times
 *   at most; after that the initials stay until the offer is next published with a different website host. A failure
 *   never fails the save, the sweep or anything else. A paused offer, a company that may not offer (not approved, older
 *   Terms, the internal test company) and an offer under a statement that does not name the icon: no fetch.
 * - Shown: to a site only for an offer its job's page shows right now that is published, fits, of a company that may
 *   offer, under a statement that names the icon, with a copy for the website's current host (`siteMarkFor`); to the
 *   company itself, its own copy (`companyOwnMark`).
 */
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { logger } from "../logger";
import { pilotOfferStatementNamesIcon } from "../../client/src/lib/pilotOffers";
import type { PilotFitJob } from "../../client/src/lib/pilotOfferFit";
import { sameOrganization, websiteHost } from "./companyCheck";
import { fetchPinnedPublicBytes, fetchPinnedPublicText, PublicFetchError, type PinnedFetchDeps } from "./publicFetchGuard";
import { PNG, pngDigest, pngHeaderSize } from "./taskThumbnail";
import { companyMayOffer, forgetPublishedOffers, offerCompanyShownToSite, PILOT_OFFERS_COLLECTION } from "./pilotOffers";
import { anyOfferPublished, offerChosenForJob, publishedOfferRecords } from "./companyOffers";
import { ROBOT_TEAM_ACCESS_COLLECTION } from "./robotTeamEarlyAccess";

export const COMPANY_MARKS_COLLECTION = "companyMarks";
export const COMPANY_MARK_SCHEMA_VERSION = 1;
export const MARK_FETCH_FIELD = "markFetch";
/** The stored mark's side, in pixels. */
export const COMPANY_MARK_SIZE = 96;
export const COMPANY_ICON_MAX_BYTES = 300 * 1024;
export const COMPANY_ICON_MAX_SIDE = 1024;
export const COMPANY_ICON_MIN_SIDE = 32;
export const COMPANY_MARK_RETRY_MS = 24 * 60 * 60 * 1000;
export const COMPANY_MARK_MAX_ATTEMPTS = 3;
export const COMPANY_MARK_SWEEP_PER_PASS = 5;
/** The most owed offers one pass looks at to find its five: those it cannot fetch for are put off a day, not counted. */
export const COMPANY_MARK_SWEEP_EXAMINED_PER_PASS = 25;
/** The headers every stored mark is served with, to a site and to the company itself. */
export const COMPANY_MARK_HEADERS: Readonly<Record<string, string>> = { "Content-Type": "image/png",
  "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff", "Content-Disposition": "inline" };

const PAGE_MAX_BYTES = 1024 * 1024;
const FETCH_TIMEOUT_MS = 10_000;
const MAX_REDIRECTS = 3;
/** The most owed offer records one pass reads: far above the companies waiting for an icon. */
const OFFER_READ_LIMIT = 2000;
const COMPANY_ID = /^[a-f0-9]{64}$/;
const DIGEST = /^[a-f0-9]{64}$/;
type Data = Record<string, any>;
type Tx = FirebaseFirestore.Transaction;

const isPullRequestPreview = () => process.env.IS_PULL_REQUEST?.trim().toLowerCase() === "true";

/* ------------------------------------------------------------------ finding the icon */

const ENTITIES: Record<string, string> = { amp: "&", quot: "\"", apos: "'", "#39": "'", "#47": "/", "#x2f": "/", lt: "<", gt: ">" };
const decoded = (value: string) => value.replace(/&(#?\w+);/g, (match, name: string) => ENTITIES[name.toLowerCase()] ?? match);

/** A tag's attributes, names lower case, values with the few entities a URL holds decoded. */
function attributesOf(tag: string): Record<string, string> {
  const attributes: Record<string, string> = {};
  const body = tag.replace(/^<link\b/i, "").replace(/\/?>$/, "");
  for (const match of body.matchAll(/([^\s=/>"']+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) {
    const name = match[1].toLowerCase();
    if (!(name in attributes)) attributes[name] = decoded(match[2] ?? match[3] ?? match[4] ?? "").trim();
  }
  return attributes;
}

/** The largest side a `sizes` value names ("180x180", "16x16 32x32"); 0 for "any" or none. */
function largestSize(sizes: string | undefined): number {
  return Math.max(0, ...String(sizes ?? "").toLowerCase().split(/\s+/)
    .map(size => /^(\d{1,5})x(\d{1,5})$/.exec(size)).filter((size): size is RegExpExecArray => Boolean(size))
    .map(size => Math.max(Number(size[1]), Number(size[2]))));
}

const NOT_PNG_PATH = /\.(?:svg|svgz|ico|jpe?g|webp|gif|avif|bmp|tiff?)$/i;
const hostOf = (url: URL) => url.hostname.toLowerCase().replace(/\.$/, "").replace(/^www\./, "");

/**
 * The PNG icon a home page names: its largest `apple-touch-icon`, else its largest `rel="icon"` that is a PNG by type or
 * path; resolved against the final page URL, https only, and only on the website's own host (`www.` dropped). Null
 * when the page names none. SVG, ICO, JPEG, WebP, GIF and data URIs are never chosen.
 */
export function findCompanyIconHref(html: string, pageUrl: string, ownHost: string): string | null {
  const touch: Array<{ href: string; size: number }> = [];
  const icons: Array<{ href: string; size: number }> = [];
  for (const [tag] of String(html).matchAll(/<link\b[^>]*>/gi)) {
    const attributes = attributesOf(tag);
    const rel = (attributes.rel ?? "").toLowerCase().split(/\s+/).filter(Boolean);
    const type = (attributes.type ?? "").toLowerCase();
    if (!attributes.href) continue;
    let url: URL;
    try { url = new URL(attributes.href, pageUrl); } catch { continue; }
    if (url.protocol !== "https:" || url.username || url.password || hostOf(url) !== ownHost) continue;
    if (NOT_PNG_PATH.test(url.pathname) || (type && type !== "image/png")) continue;
    url.hash = "";
    const entry = { href: url.href, size: largestSize(attributes.sizes) };
    if (rel.includes("apple-touch-icon") || rel.includes("apple-touch-icon-precomposed")) touch.push(entry);
    else if (rel.includes("icon") && (type === "image/png" || /\.png$/i.test(url.pathname))) icons.push(entry);
  }
  const largest = (list: typeof touch) => [...list].sort((a, b) => b.size - a.size)[0]?.href ?? null;
  return largest(touch) ?? largest(icons);
}

/* ------------------------------------------------------------------ cleaning it */

/** RGBA pixels scaled to `size` by `size` by area averaging, with alpha premultiplied so edges do not darken. */
export function scaleRgbaByArea(source: Buffer, width: number, height: number, size: number): Buffer {
  const out = Buffer.alloc(size * size * 4);
  const stepX = width / size, stepY = height / size;
  for (let oy = 0; oy < size; oy += 1) {
    const y0 = oy * stepY, y1 = (oy + 1) * stepY;
    for (let ox = 0; ox < size; ox += 1) {
      const x0 = ox * stepX, x1 = (ox + 1) * stepX;
      let weight = 0, alpha = 0, red = 0, green = 0, blue = 0;
      for (let y = Math.floor(y0); y < Math.min(Math.ceil(y1), height); y += 1) {
        const wy = Math.min(y + 1, y1) - Math.max(y, y0);
        if (wy <= 0) continue;
        for (let x = Math.floor(x0); x < Math.min(Math.ceil(x1), width); x += 1) {
          const wx = Math.min(x + 1, x1) - Math.max(x, x0);
          if (wx <= 0) continue;
          const w = wx * wy, index = (y * width + x) * 4, a = source[index + 3] * w;
          weight += w; alpha += a;
          red += source[index] * a; green += source[index + 1] * a; blue += source[index + 2] * a;
        }
      }
      const at = (oy * size + ox) * 4;
      out[at + 3] = weight ? Math.round(alpha / weight) : 0;
      if (alpha > 0) { out[at] = Math.round(red / alpha); out[at + 1] = Math.round(green / alpha); out[at + 2] = Math.round(blue / alpha); }
    }
  }
  return out;
}

export type CompanyIconClean = { ok: true; png: Buffer; digest: string } | { ok: false; reason: string };

/** A downloaded icon as a 96 by 96 PNG of pixels only, or why not. Nothing but a PNG is accepted. */
export function cleanCompanyIcon(bytes: Buffer): CompanyIconClean {
  if (bytes.length > COMPANY_ICON_MAX_BYTES) return { ok: false, reason: "icon_too_large" };
  const size = pngHeaderSize(bytes);
  if (!size) return { ok: false, reason: "not_png" };
  const { width, height } = size;
  if (width > COMPANY_ICON_MAX_SIDE || height > COMPANY_ICON_MAX_SIDE) return { ok: false, reason: "icon_too_big" };
  if (width < COMPANY_ICON_MIN_SIDE || height < COMPANY_ICON_MIN_SIDE) return { ok: false, reason: "icon_too_small" };
  if (Math.abs(width - height) * 10 > Math.max(width, height)) return { ok: false, reason: "icon_not_square" };
  let image: { width: number; height: number; data: Buffer };
  try { image = PNG.sync.read(bytes, { checkCRC: true }); } catch { return { ok: false, reason: "png_unreadable" }; }
  if (image.width !== width || image.height !== height || image.data.length !== width * height * 4) return { ok: false, reason: "png_unreadable" };
  const png = PNG.sync.write({ width: COMPANY_MARK_SIZE, height: COMPANY_MARK_SIZE,
    data: scaleRgbaByArea(image.data, width, height, COMPANY_MARK_SIZE) });
  return { ok: true, png, digest: pngDigest(png) };
}

/* ------------------------------------------------------------------ fetching it */

export interface CompanyMarkFetchDeps {
  /** The website's home page as HTML, through the SSRF guard; the final URL after redirects. */
  fetchPage: (url: string) => Promise<{ status: number; finalUrl: string; html: string }>;
  /** The icon's bytes, through the same guard; `truncated` when it is over the byte limit. */
  fetchIcon: (url: string) => Promise<{ status: number; finalUrl: string; body: Buffer; truncated: boolean }>;
}

/** The guard's pinned reads with the company check's limits. `pinned` replaces DNS and the socket (tests only). */
export function companyMarkFetchDeps(pinned?: PinnedFetchDeps): CompanyMarkFetchDeps {
  const deps = pinned ? { deps: pinned } : {};
  return {
    async fetchPage(url) {
      const page = await fetchPinnedPublicText(url, { maxBytes: PAGE_MAX_BYTES, timeoutMs: FETCH_TIMEOUT_MS, maxRedirects: MAX_REDIRECTS,
        contentTypes: /^(?:text\/html|application\/xhtml\+xml)(?:;|$)/, ...deps });
      return { status: page.status, finalUrl: page.finalUrl, html: page.text };
    },
    async fetchIcon(url) {
      const icon = await fetchPinnedPublicBytes(url, { maxBytes: COMPANY_ICON_MAX_BYTES, timeoutMs: FETCH_TIMEOUT_MS,
        maxRedirects: MAX_REDIRECTS, accept: "image/png", contentTypes: /^image\/png(?:;|$)/, ...deps });
      return { status: icon.status, finalUrl: icon.finalUrl, body: icon.body, truncated: icon.truncated };
    },
  };
}

const failureCode = (error: unknown, fallback: string) => error instanceof PublicFetchError ? error.code : fallback;
const ok2xx = (status: number) => status >= 200 && status < 300;

/** The website's home page, then its PNG icon, cleaned; or the reason code why not. Never throws. */
export async function fetchCompanyMark(website: string, deps: CompanyMarkFetchDeps = companyMarkFetchDeps()):
  Promise<CompanyIconClean & { host?: string }> {
  const ownHost = websiteHost(website);
  let home: string;
  try {
    const url = new URL(website);
    url.protocol = "https:"; url.pathname = "/"; url.search = ""; url.hash = "";
    home = url.href;
  } catch { return { ok: false, reason: "website_invalid" }; }
  if (!ownHost) return { ok: false, reason: "website_invalid" };
  let page: Awaited<ReturnType<CompanyMarkFetchDeps["fetchPage"]>>;
  try { page = await deps.fetchPage(home); } catch (error) { return { ok: false, reason: failureCode(error, "page_unreadable") }; }
  const pageHost = websiteHost(page.finalUrl);
  if (!pageHost || !sameOrganization(pageHost, ownHost)) return { ok: false, reason: "page_off_site" };
  if (!ok2xx(page.status)) return { ok: false, reason: "page_unreadable" };
  const href = findCompanyIconHref(page.html, page.finalUrl, ownHost);
  if (!href) return { ok: false, reason: "no_png_icon" };
  let icon: Awaited<ReturnType<CompanyMarkFetchDeps["fetchIcon"]>>;
  try { icon = await deps.fetchIcon(href); } catch (error) { return { ok: false, reason: failureCode(error, "icon_unreadable") }; }
  if (websiteHost(icon.finalUrl) !== ownHost) return { ok: false, reason: "icon_off_site" };
  if (!ok2xx(icon.status)) return { ok: false, reason: "icon_unreadable" };
  if (icon.truncated) return { ok: false, reason: "icon_too_large" };
  return { ...cleanCompanyIcon(icon.body), host: ownHost };
}

/* ------------------------------------------------------------------ when */

/** The website host a company's mark is for: its website as a site is shown it, `www.` dropped; null without one. */
export function companyMarkHost(company: Data | undefined): string | null {
  const website = offerCompanyShownToSite(company)?.website;
  return website ? websiteHost(website) : null;
}

/** The stored copy, checked against its own digest, or null. */
export async function readCompanyMark(companyId: string, tx?: Tx): Promise<{ bytes: Buffer; digest: string; host: string } | null> {
  if (!db || !COMPANY_ID.test(companyId)) return null;
  const ref = db.collection(COMPANY_MARKS_COLLECTION).doc(companyId);
  return companyMarkOf((await (tx ? tx.get(ref) : ref.get())).data());
}

function companyMarkOf(stored: Data | undefined): { bytes: Buffer; digest: string; host: string } | null {
  if (!stored || stored.schemaVersion !== COMPANY_MARK_SCHEMA_VERSION || typeof stored.pngBase64 !== "string"
    || typeof stored.digest !== "string" || !DIGEST.test(stored.digest) || typeof stored.host !== "string" || !stored.host) return null;
  const bytes = Buffer.from(stored.pngBase64, "base64");
  return pngDigest(bytes) === stored.digest ? { bytes, digest: stored.digest, host: stored.host } : null;
}

/**
 * The offer record's `markFetch` after a save (`savePilotOffer`, inside its transaction): owed for the website's current
 * host when no copy is stored for it; kept as it was for the same host (its attempts too, so three failures stay three);
 * fresh for a new host. A paused offer, or one under a statement that does not name the icon, keeps what it had and is
 * owed nothing new. Null: no field.
 */
export function markFetchOnSave(input: { published: boolean; statementVersion: unknown; prior: Data | undefined;
  host: string | null; storedHost: string | null; atIso: string }): Data | null {
  const prior = input.prior && typeof input.prior === "object" && typeof input.prior.host === "string" ? input.prior : null;
  if (!input.published || !pilotOfferStatementNamesIcon(input.statementVersion)) return prior;
  if (!input.host) return null;
  if (input.storedHost === input.host) return prior?.host === input.host ? { ...prior, owed: false } : null;
  if (prior?.host === input.host) {
    const attempts = Number.isInteger(prior.attempts) ? prior.attempts : 0;
    return { ...prior, attempts, owed: attempts < COMPANY_MARK_MAX_ATTEMPTS };
  }
  return { host: input.host, owed: true, attempts: 0, owedAtIso: input.atIso };
}

/** `markFetchOnSave` for `savePilotOffer`'s transaction, with the reads it needs. Never throws: keeps the prior on error. */
export async function markFetchForSave(tx: Tx, input: { companyId: string; company: Data | undefined; prior: Data | undefined;
  published: boolean; statementVersion: unknown; atIso: string }): Promise<Data | null> {
  const prior = input.prior?.[MARK_FETCH_FIELD];
  try {
    const host = companyMarkHost(input.company);
    const stored = input.published && host ? await readCompanyMark(input.companyId, tx) : null;
    return markFetchOnSave({ published: input.published, statementVersion: input.statementVersion, prior, host,
      storedHost: stored?.host ?? null, atIso: input.atIso });
  } catch (error) {
    logger.warn({ error }, "Whether a company's icon is owed could not be read; the offer is saved without it");
    return prior && typeof prior === "object" ? prior : null;
  }
}

/** Whether a published offer's icon is owed now: under a statement that names it, fewer than three tries, a day apart. */
export function markFetchDue(offer: Data | undefined, nowMs: number): boolean {
  const fetch = offer?.[MARK_FETCH_FIELD];
  if (!offer || !anyOfferPublished(offer) || !pilotOfferStatementNamesIcon(offer.statementVersion)) return false;
  if (!fetch || fetch.owed !== true || typeof fetch.host !== "string" || !fetch.host) return false;
  const attempts = Number.isInteger(fetch.attempts) ? fetch.attempts : 0;
  if (attempts >= COMPANY_MARK_MAX_ATTEMPTS) return false;
  const last = Date.parse(String(fetch.lastAttemptAtIso ?? ""));
  return !Number.isFinite(last) || nowMs - last >= COMPANY_MARK_RETRY_MS;
}

export type CompanyMarkAttempt = { fetched: false; reason: string } | { fetched: true; stored: boolean; reason?: string };

/**
 * One company's owed icon: fetched, cleaned and stored, and the flag cleared; or the failure's reason and time recorded.
 * Nothing is fetched unless the offer is owed now (`markFetchDue`), the company may offer and its website's host is the
 * one the icon is owed for. Never throws.
 */
export async function fetchAndStoreCompanyMark(companyId: string, options: { now?: () => Date; deps?: CompanyMarkFetchDeps } = {}):
  Promise<CompanyMarkAttempt> {
  if (!db) return { fetched: false, reason: "store_unavailable" };
  const store = db;
  const now = options.now ?? (() => new Date());
  try {
    const offerRef = store.collection(PILOT_OFFERS_COLLECTION).doc(companyId);
    const [offer, company] = await Promise.all([offerRef.get().then(snap => snap.data()),
      store.collection(ROBOT_TEAM_ACCESS_COLLECTION).doc(companyId).get().then(snap => snap.data())]);
    if (!markFetchDue(offer, now().getTime())) return { fetched: false, reason: "not_due" };
    const host = companyMarkHost(company);
    const website = offerCompanyShownToSite(company)?.website;
    const unfetchable = !companyMayOffer(companyId, company) ? "company_may_not_offer"
      : !host || !website || host !== offer![MARK_FETCH_FIELD].host ? "website_changed" : null;
    if (unfetchable || !host || !website) {
      // Nothing is fetched, and no try is used. It is put off a day (`markFetchDue`), so it does not come first in every
      // pass and hold a place another company's icon is waiting for.
      await store.runTransaction(async tx => {
        const fetch = (await tx.get(offerRef)).data()?.[MARK_FETCH_FIELD];
        if (fetch && typeof fetch === "object" && fetch.owed === true && fetch.host === offer![MARK_FETCH_FIELD].host)
          tx.set(offerRef, { [MARK_FETCH_FIELD]: { ...fetch, lastReason: unfetchable ?? "website_changed", lastAttemptAtIso: now().toISOString() } },
            { mergeFields: [MARK_FETCH_FIELD] });
      });
      return { fetched: false, reason: unfetchable ?? "website_changed" };
    }
    const result = await fetchCompanyMark(website, options.deps);
    const atIso = now().toISOString();
    const stored = await store.runTransaction(async tx => {
      const current = (await tx.get(offerRef)).data();
      const fetch = current?.[MARK_FETCH_FIELD];
      // The offer was saved meanwhile for another website: this result is about a website it no longer has.
      if (!fetch || fetch.host !== host || fetch.owed !== true) return false;
      const attempts = (Number.isInteger(fetch.attempts) ? fetch.attempts : 0) + 1;
      if (result.ok) {
        tx.set(store.collection(COMPANY_MARKS_COLLECTION).doc(companyId), { schemaVersion: COMPANY_MARK_SCHEMA_VERSION,
          pngBase64: result.png.toString("base64"), digest: result.digest, host, fetchedAtIso: atIso });
        tx.set(offerRef, { [MARK_FETCH_FIELD]: { host, owed: false, attempts, storedAtIso: atIso } }, { mergeFields: [MARK_FETCH_FIELD] });
      } else {
        tx.set(offerRef, { [MARK_FETCH_FIELD]: { host, owed: attempts < COMPANY_MARK_MAX_ATTEMPTS, attempts, lastReason: result.reason,
          lastAttemptAtIso: atIso } }, { mergeFields: [MARK_FETCH_FIELD] });
      }
      return true;
    });
    // The site's pages read the published offers, which hold the icon's state, again (`forgetPublishedOffers`).
    if (stored) forgetPublishedOffers();
    return result.ok ? { fetched: true, stored } : { fetched: true, stored: false, reason: result.reason };
  } catch (error) {
    logger.warn({ error }, "A company's icon could not be fetched; it keeps its initials and is tried again later");
    return { fetched: false, reason: "failed" };
  }
}

/**
 * One sweep pass (the automatic-send worker, beside `sweepSiteOfferNotices`): at most five owed companies fetched for,
 * those never tried first, then the longest waiting. A company it cannot fetch for (it may not offer, or its website
 * changed) is put off a day and does not count toward the five, so it cannot hold a place for ever. `due` is how many
 * it fetched for. Never throws, and never in a pull request preview (it shares the store).
 */
export async function sweepCompanyMarks(options: { now?: () => Date; deps?: CompanyMarkFetchDeps } = {}):
  Promise<{ due: number; stored: number }> {
  const summary = { due: 0, stored: 0 };
  if (!db || isPullRequestPreview()) return summary;
  try {
    const nowMs = (options.now ?? (() => new Date()))().getTime();
    // Only the records whose icon is owed (one single-field query), not every published offer each minute; `markFetchDue`
    // still asks that one of its offers is published.
    const owed = (await db.collection(PILOT_OFFERS_COLLECTION).where(`${MARK_FETCH_FIELD}.owed`, "==", true).limit(OFFER_READ_LIMIT)
      .get()).docs;
    const due = owed.filter(doc => COMPANY_ID.test(doc.id) && markFetchDue(doc.data(), nowMs))
      .sort((a, b) => String(a.data()[MARK_FETCH_FIELD]?.lastAttemptAtIso ?? "").localeCompare(String(b.data()[MARK_FETCH_FIELD]?.lastAttemptAtIso ?? ""))
        || a.id.localeCompare(b.id))
      .slice(0, COMPANY_MARK_SWEEP_EXAMINED_PER_PASS);
    for (const doc of due) {
      if (summary.due >= COMPANY_MARK_SWEEP_PER_PASS) break;
      const attempt = await fetchAndStoreCompanyMark(doc.id, options);
      if (!attempt.fetched) continue;
      summary.due += 1;
      if (attempt.stored) summary.stored += 1;
    }
  } catch (error) {
    logger.warn({ error }, "The company icon sweep did not finish; it runs again on the next pass");
  }
  return summary;
}

/* ------------------------------------------------------------------ shown */

/**
 * The mark of one offer on a site's job page, or null: the offer published under a statement that names the icon, of a
 * company that may offer, fitting the job now, with a copy stored for the website's current host. Reads only.
 */
export async function siteMarkFor(companyId: string, company: Data | undefined, offerStored: Data | undefined, fitJob: PilotFitJob):
  Promise<{ digest: string } | null> {
  if (!offerStored || !anyOfferPublished(offerStored) || !pilotOfferStatementNamesIcon(offerStored.statementVersion)
    || !companyMayOffer(companyId, company)) return null;
  // One of its offers fits the job now (owner, 2026-11-30: up to three, each matched on its own).
  if (!offerChosenForJob(offerStored, fitJob)) return null;
  const host = companyMarkHost(company);
  const stored = host ? await readCompanyMark(companyId) : null;
  return stored && stored.host === host ? { digest: stored.digest } : null;
}

/** The stored bytes for an offer on a job, when their digest is the one the site's page was given. */
export async function companyMarkBytesForOffer(jobId: string, offerRef: string, digest: string): Promise<Buffer | null> {
  const { companyForOfferRef } = await import("./pilotOffers");
  const companyId = await companyForOfferRef(jobId, offerRef);
  const stored = companyId ? await readCompanyMark(companyId) : null;
  return stored && stored.digest === digest ? stored.bytes : null;
}

/** The company's own copy for its own form, only for its website's current host. */
export async function companyOwnMark(companyId: string, company: Data | undefined): Promise<{ bytes: Buffer; digest: string } | null> {
  const host = companyMarkHost(company);
  const stored = host ? await readCompanyMark(companyId) : null;
  return stored && stored.host === host ? { bytes: stored.bytes, digest: stored.digest } : null;
}
