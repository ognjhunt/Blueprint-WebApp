/**
 * "Draft my offer from our website" (spec 2026-12-09, "AI speed-ups", part C): at a deployment company's own press on the
 * page of an offer it has not saved yet, Blueprint reads the public website on the company's record and returns, for the
 * company to check, what that website states: kinds of job, robots, the heaviest item and where it works.
 *
 * Plain code decides everything but which words to point at: the pages read (`ownSitePages.ts`: the home page and up to two
 * more of the same domain, through the SSRF guard, still the company's own after redirects), the daily caps (money is a
 * hard stop: counted just before the model call, closed when the count cannot be read), and every item kept
 * (`sanitizeOfferDraft`: its quote on the page word for word, the item checked against the quote alone, no money). The
 * model (`tasks/company-offer-draft.ts`) sees only the public pages, their host and the closed lists.
 *
 * It writes nothing but the day's count: no offer, no draft, no record of what the page said. The form is filled on the
 * company's own page, and only its existing publish press saves an offer.
 *
 * The switch: `COMPANY_OFFER_DRAFT_ENABLED`, on unless set to "0", "false", "no" or "off", as the site company research's.
 * With no provider key, or a call that fails, the answer is `no_model` and the page says so; nothing else changes.
 */
import { PILOT_OFFER_JOB_TYPES, PILOT_OFFER_JOB_TYPE_LABELS } from "../../client/src/lib/pilotOffers";
import { ROBOT_KINDS_SHOWN, ROBOT_KIND_LABELS } from "../../client/src/lib/robotKinds";
import { offerDraftIsEmpty, sanitizeOfferDraft, type OfferDraft, type OfferDraftFailure } from "../../client/src/lib/offerDraft";
import type { CompanyOfferDraftInput } from "../agents/tasks/company-offer-draft";
import { websiteHost } from "./companyCheck";
import { readOwnSitePages } from "./ownSitePages";
import { fetchPinnedPublicText } from "./publicFetchGuard";

export const OFFER_DRAFT_FLAG = "COMPANY_OFFER_DRAFT_ENABLED";
/** At most this many drafts a day (UTC) for one company. */
export const OFFER_DRAFT_COMPANY_DAILY_CAP = 2;
/** At most this many drafts a day (UTC) across every company. */
export const OFFER_DRAFT_DAILY_CAP = 30;
const MODEL_DEADLINE_MS = 45_000;
/** The pages read: the home page and up to two more whose address names robots, products, solutions, the platform or the technology. */
export const OFFER_DRAFT_PAGES = { maxPages: 3, pathPattern: /(robot|product|solution|platform|technology)/i, maxChars: 40_000 } as const;
/** The kinds of job "Other hands-on jobs" is never drafted (it has no words of its own), so the model is not offered it. */
const KINDS_OFFERED = PILOT_OFFER_JOB_TYPES.filter(kind => kind !== "other").map(code => ({ code, label: PILOT_OFFER_JOB_TYPE_LABELS[code] }));
const ROBOT_KINDS_OFFERED = ROBOT_KINDS_SHOWN.filter(kind => kind !== "other").map(code => ({ code, label: ROBOT_KIND_LABELS[code] }));

/** On unless `COMPANY_OFFER_DRAFT_ENABLED` is "0", "false", "no" or "off". */
export function offerDraftEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  return !["0", "false", "no", "off"].includes(String(env[OFFER_DRAFT_FLAG] ?? "").trim().toLowerCase());
}

export interface OfferDraftDeps {
  now: () => Date;
  /** Each page through the SSRF guard (`fetchPinnedPublicText`). */
  fetchText: typeof fetchPinnedPublicText;
  /** Whether a model provider is set up for the lane; asked before anything is read or counted. */
  modelConfigured: () => Promise<boolean>;
  /** Take one draft from the company's day and the day's in all; false over either, or when the count cannot be read. */
  takeCaps: (companyId: string, now: Date) => Promise<boolean>;
  /** The model's answer, or null when it gave none in time. */
  askModel: (input: CompanyOfferDraftInput) => Promise<unknown>;
  env?: NodeJS.ProcessEnv;
}

/** Both caps together, all or nothing, closed when the store cannot be read. */
async function takeOfferDraftCaps(companyId: string, now: Date): Promise<boolean> {
  const { consumeDailyCaps } = await import("./durableDailyCaps");
  const decision = await consumeDailyCaps({ scope: "offer_draft", failClosed: true, caps: [
    { name: "offer_draft", limit: OFFER_DRAFT_DAILY_CAP },
    { name: "offer_draft_company", limit: OFFER_DRAFT_COMPANY_DAILY_CAP, subject: companyId },
  ] }, { now: () => now });
  return decision.allowed;
}

const defaultDeps: OfferDraftDeps = {
  now: () => new Date(),
  fetchText: fetchPinnedPublicText,
  async modelConfigured() {
    const { getStructuredProviderOrder } = await import("../agents/provider-config");
    return getStructuredProviderOrder("company_offer_draft").length > 0;
  },
  takeCaps: takeOfferDraftCaps,
  async askModel(input) {
    const { getStructuredProviderOrder } = await import("../agents/provider-config");
    if (!getStructuredProviderOrder("company_offer_draft").length) return null;
    const { runAgentTask } = await import("../agents/runtime");
    const run = runAgentTask<CompanyOfferDraftInput, unknown>({ kind: "company_offer_draft", input }, { dispatchQueuedOnFinish: false });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), MODEL_DEADLINE_MS); });
    const result = await Promise.race([run, deadline]).finally(() => clearTimeout(timer));
    return result && result.status === "completed" && result.output ? result.output : null;
  },
};

/**
 * The company's offer drafted from the website on its own record, checked word for word, or why not. Writes nothing but
 * the day's count.
 */
export async function draftOfferFromWebsite(company: { companyId: string; website: unknown }, deps: Partial<OfferDraftDeps> = {}):
  Promise<{ ok: true; draft: OfferDraft } | { ok: false; reason: OfferDraftFailure }> {
  const use: OfferDraftDeps = { ...defaultDeps, ...deps };
  if (typeof company.website !== "string" || !websiteHost(company.website.trim())) return { ok: false, reason: "no_website" };
  // Switched off, or no provider: nothing is read and nothing counted.
  if (!offerDraftEnabled(use.env ?? process.env)) return { ok: false, reason: "no_model" };
  if (!await use.modelConfigured().catch(() => false)) return { ok: false, reason: "no_model" };
  const read = await readOwnSitePages(company.website, OFFER_DRAFT_PAGES, { fetchText: use.fetchText });
  if (!read.ok) return { ok: false, reason: read.reason };
  const pageText = read.pages.map(page => page.text).filter(Boolean).join("\n\n");
  if (!pageText.trim()) return { ok: false, reason: "nothing_found" };
  // The day's count, just before the model call (money), closed when it cannot be read.
  const now = use.now();
  if (!await use.takeCaps(company.companyId, now).catch(() => false)) return { ok: false, reason: "cap" };
  let answer: unknown;
  try {
    answer = await use.askModel({ websiteHost: websiteHost(read.pages[0].url) ?? "", pageText, kinds: KINDS_OFFERED,
      robotKinds: ROBOT_KINDS_OFFERED });
  } catch { return { ok: false, reason: "no_model" }; }
  if (answer === null || answer === undefined) return { ok: false, reason: "no_model" };
  const draft = sanitizeOfferDraft(answer, pageText);
  return offerDraftIsEmpty(draft) ? { ok: false, reason: "nothing_found" } : { ok: true, draft };
}

/** The draft as the route sends it, built field by field from the `OfferDraft` type: nothing else can ride along. */
export function offerDraftResponse(draft: OfferDraft): OfferDraft {
  return {
    kinds: draft.kinds.map(item => ({ kind: String(item.kind), quote: String(item.quote) })),
    robots: draft.robots.map(robot => ({ name: String(robot.name), ...(robot.kind ? { kind: String(robot.kind) } : {}),
      ...(robot.maker ? { maker: String(robot.maker) } : {}), quote: String(robot.quote) })),
    ...(draft.maxKg ? { maxKg: { value: Number(draft.maxKg.value), quote: String(draft.maxKg.quote) } } : {}),
    ...(draft.states ? { states: { all: draft.states.all === true, codes: draft.states.codes.map(String), quote: String(draft.states.quote) } } : {}),
  };
}
