import { PILOT_OFFER_JOB_TYPES, US_STATE_CODES } from "./offerKinds";
import { isRobotKind } from "./robotKinds";
import { getCsrfToken } from "./csrf";
import { linkStep } from "./linkActivity";
import type { LinkStep } from "./linkActivityContract";
import { clearPixel, firePixel } from "./metaPixel";
import { measurementConfig } from "./client-env";
import { META_CLICK_HEADER, META_CLICK_ID, META_CLICK_LIFETIME, META_NOTICE, recentMetaClick, MEASUREMENT_ID } from "./metaMeasurement";
import { automatedBrowser, internalBrowser, prerendering } from "./staffQa";
import { assetTag, eligibleReviewAd, placementTag, revisionTag, testCampaign } from "./paidSource";
import { getCampaignTags, landingExample } from "./campaignTags";
import { CLAIM_PARAM, claimKeyShape } from "./claimListing";
import { CHOICES_CHANGED, CHOICES_KEY, currentChoices, measurementOptions } from "./measurementConsent";
import { CLICK_TARGETS, OUTCOMES, PAGE_PATHS, PAGE_SECTIONS, type ClientEventName, type ClientMeasurement, type MeasurePage, type MeasureSource, type OutcomeName, type VisitContext } from "./measurementContract";

declare global {
  interface Window {
    __fullshiftEdit?: string;
    __fullshiftPrivateEdit?: true;
  }
}

const VISITOR = "fullshift.measurement.visitor.v1";
const SESSION = "fullshift.measurement.session.v1";
const VISITOR_LIFE = 180 * 86400000;
const SESSION_IDLE = 30 * 60000;
const ACTIVE_IDLE = 30000;
const uuid = /^[a-f\d]{8}-[a-f\d]{4}-4[a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i;
const campaignKeys = new Set(["ref", "utm_source", "utm_medium", "utm_campaign", "utm_id", "utm_content", "utm_term", "fbclid", "ad_id", "adset_id", "campaign_id"]);

// The inline bootstrap strips invitation fragments before React loads. Keep the
// whole document private even after the form consumes the one-time token.
const privateEntry = typeof window !== "undefined" && Boolean(
  window.__jobEmailLink || (window as Window & { __fullshiftReview?: string }).__fullshiftReview,
);

// After the shared test marker ends, a previously opened test tab must not
// start sending customer events on its next heartbeat. Reload to exit isolation.
let staffDocument = false;

/** Exact public pages only. An invitation token, private hash or unexpected query fails closed. */
export function measurementPage(): MeasurePage | undefined {
  if (typeof window === "undefined" || prerendering() || privateEntry || window.__fullshiftPrivateEdit) return;
  if (installed && internalBrowser()) staffDocument = true;
  else if (staffDocument) return;
  const page = (Object.keys(PAGE_PATHS) as MeasurePage[]).find(k => PAGE_PATHS[k] === location.pathname);
  if (!page) return;
  // The raw fragment, compared whole: anything holding a token fails closed.
  const section = location.hash.slice(1);
  if (section && section !== "main-content" && !PAGE_SECTIONS[page].includes(section)) return;
  const params = new URLSearchParams(location.search);
  for (const [key, value] of params) {
    if (params.getAll(key).length !== 1) return;
    if (page === "home" && key === "fs_example" && value !== "generic" && landingExample(location.search) === value) continue;
    if (key === "utm_placement" || key === "fs_asset" || key === "fs_rev") {
      const tags = getCampaignTags(location.search);
      const field = { utm_placement: "placement", fs_asset: "asset", fs_rev: "revision" } as const;
      if (tags.ad && tags[field[key]]) continue;
      // A new Meta placement name must not erase the known ad. Drop the
      // unrecognized slug here. Only allowlisted values can enter tags.
      if (tags.ad && key === "utm_placement" && /^[a-z0-9_-]{1,64}$/i.test(value)) continue;
      return;
    }
    // Marks the site's own links put there: old sign-up addresses still do, and bookmarks and open tabs hold the rest.
    if (page === "post" && key === "source" && ["beta", "sign-in", "public-route-redirect", "signup-route"].includes(value)) continue;
    // "Request access" for a listed company carries its public listing key to the application on Find jobs.
    if (page === "jobs" && key === CLAIM_PARAM && claimKeyShape(value)) continue;
    // Only validate directory facets. They never enter event tags.
    if (page === "companies" && (
      (key === "kind" && (PILOT_OFFER_JOB_TYPES as readonly string[]).includes(value)) ||
      (key === "robot" && isRobotKind(value)) ||
      (key === "state" && US_STATE_CODES.includes(value)))) continue;
    if (!campaignKeys.has(key) || !/^[a-zA-Z0-9_.-]{1,512}$/.test(value)) return;
  }
  return page;
}

function removeIdentifiers() {
  try { localStorage.removeItem(VISITOR); sessionStorage.removeItem(SESSION); } catch { /* blocked storage */ }
}

function safeTags(input: MeasureSource): MeasureSource {
  const tags: MeasureSource = {};
  for (const key of ["source", "medium", "campaign", "ad", "ref", "adset"] as const) {
    const value = input?.[key];
    if (typeof value === "string" && /^[a-z0-9_-]{1,64}$/.test(value)) tags[key] = value;
  }
  if (tags.ad && placementTag(input.placement)) tags.placement = placementTag(input.placement);
  if (tags.ad && input.revision && revisionTag.test(input.revision)) tags.revision = input.revision;
  if (tags.ad && input.asset && assetTag.test(input.asset)) tags.asset = input.asset;
  return tags;
}

// A newly tagged paid arrival starts a visit even in an already open tab.
// A normal handoff or a refresh keeps the visit. Never rewrite old checks.
function changedArrival(tags: MeasureSource, prior?: MeasureSource) {
  if (testCampaign(tags) && !testCampaign(prior)) return true;
  if (!tags.ad) return false;
  return tags.ad !== prior?.ad || tags.source !== prior.source || tags.campaign !== prior.campaign ||
    !!(tags.adset && tags.adset !== prior.adset) || tags.placement !== prior.placement ||
    tags.asset !== prior.asset || tags.revision !== prior.revision;
}

function context(page: MeasurePage): VisitContext | undefined {
  const { analytics, marketing: optedIn, replay } = currentChoices();
  const incoming = getCampaignTags();
  const staff = internalBrowser();
  const automated = automatedBrowser();
  const marketing = optedIn && !staff && !automated && !testCampaign(incoming);
  if (!analytics && !marketing) return;
  const result: VisitContext = { analytics, marketing, replay, page, ...(automated ? { automated: true as const } : {}) };
  if (!analytics) return result;
  try {
    const now = Date.now();
    let session = JSON.parse(sessionStorage.getItem(SESSION) || "null");
    const test = staff || testCampaign(incoming) || (!incoming.ad && testCampaign(session?.tags) &&
      session.last <= now && now - session.last < SESSION_IDLE);
    if (test) result.marketing = false;
    const old = test ? null : JSON.parse(localStorage.getItem(VISITOR) || "null");
    const known = !!old && uuid.test(old.id) && old.until > now && old.until <= now + VISITOR_LIFE;
    const visitor = known ? old.id as string : test && session?.test && uuid.test(session.visitor)
      ? session.visitor as string : crypto.randomUUID();
    if (!known && !test) localStorage.setItem(VISITOR, JSON.stringify({ id: visitor, until: now + VISITOR_LIFE }));
    if (!session || !!session.test !== test || changedArrival(incoming, session.tags) || !uuid.test(session.id) || session.visitor !== visitor || typeof session.last !== "number" ||
        session.last > now || now - session.last >= SESSION_IDLE) {
      session = { id: crypto.randomUUID(), visitor, returning: known, test, tags: safeTags(incoming) };
    }
    session.last = now;
    sessionStorage.setItem(SESSION, JSON.stringify(session));
    return {
      ...result, visitor, session: session.id, returning: session.returning === true,
      tags: safeTags(session.tags), device: innerWidth < 768 ? "mobile" : innerWidth < 1024 ? "tablet" : "desktop",
    };
  } catch {
    return marketing ? { ...result, analytics: false, replay: false } : undefined;
  }
}

// Read the existing first-touch session without creating or extending it.
export function reviewAd() {
  try {
    if (!currentChoices().analytics || !measurementPage()) return;
    const session = JSON.parse(sessionStorage.getItem(SESSION) || "null");
    const visitor = JSON.parse(localStorage.getItem(VISITOR) || "null");
    const now = Date.now();
    const validVisitor = internalBrowser() ? session?.test && uuid.test(session.visitor)
      : visitor?.until > now && session?.visitor === visitor.id;
    if (validVisitor && session && !changedArrival(getCampaignTags(), session.tags) && uuid.test(session.id) &&
        session.last <= now && session.last > now - SESSION_IDLE) return eligibleReviewAd(session.tags);
  } catch { /* Private browsing or unavailable storage leaves the choice off. */ }
}

// A real document navigation supplies the click time. A refresh, history traversal or
// internally constructed URL cannot give an old identifier a fresh lifetime.
let metaClickHeader: string | undefined;

export function measurementHeaders(outcome?: "check" | "conversion"): Record<string, string> {
  try {
    const page = measurementPage();
    const visit = page && context(page);
    if (!visit) return {};
    const checkAdNotice = outcome === "check" && visit.analytics ? currentChoices().checkAdNotice : undefined;
    return {
      "X-Fullshift-Visit": JSON.stringify({ ...visit, checkAdNotice }),
      ...(outcome && visit.marketing && currentChoices().explicitMarketing && metaClickHeader && recentMetaClick(metaClickHeader)
        ? { [META_CLICK_HEADER]: metaClickHeader } : {}),
    };
  } catch { return {}; }
}

export function measureResponse(response: { headers: { get(name: string): string | null } }) {
  try {
    const page = measurementPage();
    if (!page || !currentChoices().marketing || internalBrowser() || automatedBrowser() || testCampaign(getCampaignTags())) return;
    const { name, id } = JSON.parse(response.headers.get("X-Fullshift-Conversion") || "null");
    if (OUTCOMES.includes(name) && typeof id === "string" && MEASUREMENT_ID.test(id))
      firePixel(name as OutcomeName, id, page);
  } catch { /* No confirmed event on this response. */ }
}

type Details = Pick<ClientMeasurement, "activeMs" | "depth" | "target" | "x" | "y">;

// One request carries many events, so one record is stored for them. Active time, scroll and plain clicks wait for the
// next flush. A page view and every step a form reports go at once and take whatever is waiting with them.
const WAITS = new Set<ClientEventName>(["active_time", "scroll", "click"]);
const BATCH = 20, MAX_ACTIVE_MS = 60000, BEAT = 15000, BEATS_PER_FLUSH = 4;
// `at` is on the page's own clock, which a change of the device's time cannot move.
type Queued = ClientMeasurement & { at: number; staff: boolean };
let queue: Queued[] = [];
// The page is closed, or kept only for the back button.
let closed = false;
// Events share a request only if everything about the visit but the page is the same.
const visitKey = (e: Queued) => JSON.stringify([e.marketing, e.replay, e.visitor, e.session, e.returning, e.device, e.tags, e.staff]);

function enqueue(event: ClientMeasurement) {
  const item = { ...event, at: performance.now(), staff: internalBrowser() };
  // One summed time and one deepest scroll for each page.
  const same = (item.name === "active_time" || item.name === "scroll") &&
    queue.find(e => e.name === item.name && e.page === item.page && visitKey(e) === visitKey(item));
  if (!same) queue.push(item);
  else if (item.name === "active_time") { same.activeMs! += item.activeMs!; same.at = item.at; }
  else if (item.depth! > same.depth!) { same.depth = item.depth; same.at = item.at; }
}

/** Active time above a request's limit goes in the next one: at once when the page is being left. */
function send(leaving = false) {
  let later: Queued[] = [];
  do {
    while (queue.length) {
      const key = visitKey(queue[0]);
      const batch = queue.filter(e => visitKey(e) === key).slice(0, BATCH);
      queue = queue.filter(e => !batch.includes(e));
      for (const e of batch) if (e.activeMs! > MAX_ACTIVE_MS) {
        later.push({ ...e, id: crypto.randomUUID(), activeMs: e.activeMs! - MAX_ACTIVE_MS });
        e.activeMs = MAX_ACTIVE_MS;
      }
      void transmit(batch).catch(() => {});
    }
    if (leaving) { queue = later; later = []; }
  } while (queue.length);
  queue = later;
}

async function transmit(batch: Queued[]) {
  const [first] = batch;
  const { id: _id, name: _name, activeMs: _ms, depth: _depth, target: _target, x: _x, y: _y, at: _at, staff, ...visit } = first;
  // A retry repeats this id, so the server stores the flush once.
  const flush = crypto.randomUUID();
  let refresh = false;
  for (let attempt = 0; attempt < 2; attempt++) {
    const token = await getCsrfToken({ refresh });
    const choices = currentChoices();
    // Asked again as the queue leaves: a no, a privacy signal or a staff sign-in since then drops it.
    if (staff !== internalBrowser() || (staffDocument && !staff)) return;
    if (window.__fullshiftPrivateEdit || !choices.analytics || (visit.replay && !choices.replay)) return;
    const now = performance.now();
    const response = await fetch("/api/measurement", {
      method: "POST", credentials: "same-origin", referrerPolicy: "no-referrer", keepalive: true,
      headers: { "Content-Type": "application/json", "X-CSRF-Token": token },
      body: JSON.stringify({ ...visit, marketing: visit.marketing && choices.marketing, id: flush,
        events: batch.map(({ id, name, page, activeMs, depth, target, x, y, at }) => ({ id, name,
          ageMs: Math.max(0, Math.round(now - at)), ...(page !== visit.page ? { page } : {}), activeMs, depth, target, x, y })) }),
    }).catch(() => undefined);
    // A closing page is told its last request failed, though it arrives. Repeating it would double every visit's last flush.
    if (response ? response.status !== 403 && response.status < 500 : closed) return;
    refresh = response?.status === 403;
  }
}

function record(name: ClientEventName, page: MeasurePage, details: Details = {}) {
  const visit = context(page);
  if (!visit) return;
  const id = crypto.randomUUID();
  if (name === "page_view" && visit.marketing) firePixel(name, id, page);
  if (!visit.analytics) return;
  enqueue({ ...visit, ...details, name, id });
  if (!WAITS.has(name) || queue.length >= BATCH) send();
}

// The form's own steps, also kept for a private outreach link, whose page is never measured (`linkActivity.ts`).
const LINK_STEP: Partial<Record<ClientEventName, LinkStep>> = { job_typing: "typed", check_clicked: "pressed", result_visible: "result" };

export function measure(name: ClientEventName) {
  const step = LINK_STEP[name];
  if (step) linkStep(step);
  try {
    const page = measurementPage();
    if (page) record(name, page);
  } catch { /* Optional measurement cannot interrupt a form. */ }
}

function clickTarget(el: Element): ClientMeasurement["target"] {
  const marked = el.closest("[data-measure-target]")?.getAttribute("data-measure-target");
  const explicit = CLICK_TARGETS.find(target => target === marked);
  if (explicit) return explicit;
  if (el.closest("nav,header,footer")) return "navigation";
  const href = el.closest("a")?.getAttribute("href")?.split(/[?#]/)[0];
  if (href === "/jobs") return "jobs";
  if (href === "/companies") return "company";
  if (href === "/post") return "post_job";
  return el.closest("a") ? "link" : "button";
}

const bucket = (point: number, extent: number) => Math.max(0, Math.min(19, Math.floor(20 * point / Math.max(1, extent))));

/** Installed once from the browser entry point, never during prerendering. */
let installed = false;

export function installVisitMetrics(): (() => void) | undefined {
  // A page the browser prepares ahead of a click is not a visit until somebody opens it.
  if (prerendering()) {
    let stop: (() => void) | undefined;
    const start = () => { stop = installVisitMetrics(); };
    document.addEventListener("prerenderingchange", start, { once: true });
    return () => { document.removeEventListener("prerenderingchange", start); stop?.(); };
  }
  const options = measurementOptions();
  if ((!options.analytics && !options.marketing) || installed || typeof globalThis.crypto?.randomUUID !== "function") return;
  let page: MeasurePage | undefined;
  let analytics = false, marketing = false, initialized = false;
  let latestActivity = Date.now(), measuredAt = latestActivity, deepest = 0;
  let lastViewedSession: string | undefined;
  let pixelViewed = false;
  let arrival: MeasureSource | undefined, staff = false;
  let mayCaptureLanding = measurementConfig().metaClickMatching;
  let clickExpiry: number | undefined;
  let beats = 0;
  function clearClick() {
    window.clearTimeout(clickExpiry);
    mayCaptureLanding = false;
    metaClickHeader = undefined;
  }
  function syncClick(page: MeasurePage | undefined, choices: ReturnType<typeof currentChoices>, internal: boolean) {
    if (!page || internal || (!choices.marketing && choices.decided) || (metaClickHeader && !choices.explicitMarketing)) {
      clearClick();
      return;
    }
    if (!mayCaptureLanding || !choices.explicitMarketing) return;
    mayCaptureLanding = false;
    const entry = performance.getEntriesByType?.("navigation")[0] as PerformanceNavigationTiming | undefined;
    const at = Math.floor(performance.timeOrigin);
    if (entry?.type !== "navigate" || entry.name !== location.href || !Number.isSafeInteger(at) ||
        at > Date.now() || Date.now() - at >= META_CLICK_LIFETIME) return;
    const ids = new URLSearchParams(location.search).getAll("fbclid");
    if (ids.length === 1 && META_CLICK_ID.test(ids[0])) {
      metaClickHeader = META_NOTICE + " fb.1." + at + "." + ids[0];
      clickExpiry = window.setTimeout(clearClick, at + META_CLICK_LIFETIME - Date.now());
    }
  }
  function addTime() {
    const now = Date.now();
    const activeMs = Math.min(ACTIVE_IDLE, Math.max(0, Math.min(now, latestActivity + ACTIVE_IDLE) - measuredAt));
    // Beats come every 15 seconds, so after half an hour without one the device slept and that visit is over. Its last
    // seconds would be filed as a new visit that nobody made.
    const slept = now - measuredAt >= SESSION_IDLE;
    measuredAt = now;
    if (analytics && page && activeMs > 0 && !slept) record("active_time", page, { activeMs });
  }
  function sync() {
    const next = measurementPage(), choices = currentChoices();
    // Not yet known is not a no: send nothing and forget nothing. The answer announces itself and runs this again.
    if (choices.pending) return;
    // A withdrawal empties what was waiting, unsent.
    if (!choices.analytics) queue = [];
    else if (!choices.replay) queue = queue.filter(e => !e.replay);
    if (!choices.analytics && (!initialized || analytics)) removeIdentifiers();
    initialized = true;
    const incoming = next ? getCampaignTags() : {};
    const nextStaff = internalBrowser();
    const newArrival = changedArrival(incoming, arrival) || staff !== nextStaff;
    if (arrival && newArrival) clearClick();
    syncClick(next, choices, nextStaff || automatedBrowser() || testCampaign(incoming));
    if (marketing && (!choices.marketing || (page && !next) || nextStaff || testCampaign(incoming))) clearPixel();
    if (!newArrival && next === page && analytics === choices.analytics && marketing === choices.marketing) return;
    // Do not assign the previous page's active time to the next paid arrival.
    if (choices.analytics && page && page !== next && !document.hidden && !newArrival) addTime();
    const changedPage = next !== page || newArrival;
    if (changedPage) pixelViewed = false;
    staff = nextStaff;
    if (newArrival || !arrival) arrival = incoming;
    const newAnalytics = choices.analytics && (!analytics || changedPage);
    const newMarketing = choices.marketing && (!marketing || changedPage);
    page = next;
    analytics = choices.analytics;
    marketing = choices.marketing;
    measuredAt = latestActivity = Date.now();
    deepest = 0;
    const visit = page && (newAnalytics || newMarketing) ? context(page) : undefined;
    if (page && visit) {
      const id = crypto.randomUUID();
      if (visit.marketing && newMarketing && !pixelViewed) {
        pixelViewed = true;
        firePixel("page_view", id, page);
      }
      if (visit.analytics && newAnalytics) {
        lastViewedSession = visit.session;
        enqueue({ ...visit, id, name: "page_view" });
      }
    }
    // A page change or a new arrival is a flush: one request holds the last page's queue and the new view.
    send();
  }
  function resume(now: number) {
    if (page && analytics && now - latestActivity >= SESSION_IDLE) {
      const visit = context(page);
      if (visit?.analytics && visit.session !== lastViewedSession) {
        lastViewedSession = visit.session;
        deepest = 0;
        const id = crypto.randomUUID();
        enqueue({ ...visit, id, name: "page_view" });
        send();
        // Resuming an idle tab creates a first-party session, not another ad page load.
      }
    }
    measuredAt = latestActivity = now;
  }
  function activity() {
    sync();
    if (!page || !analytics || document.hidden) return;
    const now = Date.now();
    if (now - latestActivity > ACTIVE_IDLE) { addTime(); resume(now); }
    else latestActivity = now;
  }
  function visibility() {
    sync();
    // A page is reported hidden just after it closes. That millisecond of time would be a request of its own.
    if (document.hidden) { if (!closed) addTime(); send(true); }
    else { closed = false; resume(Date.now()); }
  }
  function clicked(event: MouseEvent) {
    activity();
    if (!page || !analytics || !(event.target instanceof Element) ||
        event.target.closest("[data-measure-ignore],input,textarea,select,[contenteditable],label")) return;
    const control = event.target.closest("button,a[href],[role=button],summary");
    if (!control) return;
    const details: Details = { target: clickTarget(control) };
    if (event.detail > 0 && currentChoices().replay) {
      const root = document.documentElement;
      details.x = bucket(event.pageX, Math.max(innerWidth, root.scrollWidth));
      details.y = bucket(event.pageY, Math.max(innerHeight, root.scrollHeight));
    }
    record("click", page, details);
  }
  function scrolled() {
    activity();
    if (!page || !analytics) return;
    const range = document.documentElement.scrollHeight - innerHeight;
    if (range <= 0) return;
    const depth = Math.min(100, 25 * Math.floor(4 * (window.scrollY + 1) / range));
    if (depth > deepest) { deepest = depth; record("scroll", page, { depth }); }
  }
  function stored(event: StorageEvent) { if (!event.key || event.key === CHOICES_KEY) sync(); }
  function tick() {
    sync();
    if (!document.hidden) addTime();
    // The first beat is 15 seconds after the page opens, then every fourth one is a minute on.
    if (beats++ % BEATS_PER_FLUSH === 0) send();
  }
  function leave() {
    clearClick();
    if (!document.hidden) addTime();
    closed = true;
    send(true);
  }
  installed = true;
  sync();
  window.addEventListener(CHOICES_CHANGED, sync);
  window.addEventListener("storage", stored);
  window.addEventListener("pagehide", leave);
  window.addEventListener("pageshow", visibility);
  // Wouter emits pushState/replaceState alongside the native history events.
  const historyEvents = ["hashchange", "popstate", "pushState", "replaceState"];
  for (const name of historyEvents) window.addEventListener(name, sync);
  document.addEventListener("visibilitychange", visibility);
  document.addEventListener("pointerdown", activity, { passive: true });
  document.addEventListener("keydown", activity);
  document.addEventListener("click", clicked, true);
  window.addEventListener("scroll", scrolled, { passive: true });
  const interval = window.setInterval(tick, BEAT);
  return () => {
    installed = false;
    staffDocument = false;
    queue = [];
    closed = false;
    clearClick();
    clearInterval(interval);
    window.removeEventListener(CHOICES_CHANGED, sync);
    window.removeEventListener("storage", stored);
    window.removeEventListener("pagehide", leave);
    window.removeEventListener("pageshow", visibility);
    for (const name of historyEvents) window.removeEventListener(name, sync);
    document.removeEventListener("visibilitychange", visibility);
    document.removeEventListener("pointerdown", activity);
    document.removeEventListener("keydown", activity);
    document.removeEventListener("click", clicked, true);
    window.removeEventListener("scroll", scrolled);
  };
}
