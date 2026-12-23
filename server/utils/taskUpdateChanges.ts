import { privateButton } from "./researchLetters";
import { publishedRate } from "../../client/src/lib/jobOfferSummary";
import { z } from "zod";
import { POSTING_OPEN } from "../../client/src/lib/client-env";
import { COMPANY_SLUG } from "../../client/src/lib/companySlug";
import { createHash } from "node:crypto";
import { pilotOfferStatementShowsBeforePosting, type OfferJobType } from "../../client/src/lib/pilotOffers";
import { offerRateWords } from "../../client/src/lib/companyListRates";
import { WAITLIST_VERSION, type UpdateRequest, type Barrier } from "../../client/src/lib/taskUpdates";
import { offerCompanyShownToSite } from "./pilotOffers";
import { appOrigin } from "./appOrigin";
import { publishedOffersOf } from "./companyOffers";
import { listedBySlug } from "./companyProfiles";

// Evidence is added by source review, never supplied as arbitrary mail text from an HTTP request.
// A pace is measured good output for this task, never the "up to" number in a listing.
export interface ReviewedEvidence {
  kind: OfferJobType;
  barrier: Exclude<Barrier, "price">;
  published: string;
  source: string;
  summary: string;
  step?: string;
  goodUnitsPerHour?: number;
  states?: string[];
}
export const reviewedEvidence: Readonly<Record<string, ReviewedEvidence>> = {};

export const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const recent = (date: string, after: number) => Date.parse(date) > Math.max(after, Date.now() - 180 * 86400000)
  && Date.parse(date) <= Date.now();

export function evidenceChange(request: UpdateRequest, after: number, evidence: ReviewedEvidence) {
  if (!evidence || evidence.kind !== request.kind || !recent(evidence.published, after)
    || !/^https:\/\/[^?#\s]+$/.test(evidence.source) || !evidence.summary.trim()) return null;
  const c = request.criterion;
  if (c?.barrier === "price") return null; // Only a verified offer can satisfy a price cap.
  if (c && c.barrier !== "exploring" && c.barrier !== evidence.barrier) return null;
  if (evidence.states && request.state && !evidence.states.includes(request.state)) return null;
  if (c?.barrier === "coverage" && (!request.state || !evidence.states?.includes(request.state))) return null;
  if (c?.barrier === "step" && (!evidence.step || (c.step && c.step.toLowerCase() !== evidence.step.toLowerCase()))) return null;
  if (c?.barrier === "pace" && !(Number.isFinite(evidence.goodUnitsPerHour)
    && evidence.goodUnitsPerHour! >= (c.minimum?.value ?? Number.MIN_VALUE))) return null;
  return { key: digest([evidence.source, evidence.published]), revision: digest(evidence), text: `${evidence.summary}\n${evidence.source} (${evidence.published})` };
}

// A reviewer checks the actual configuration against the public listing. A peak alone
// is never measured output. A source is for staff review only, never a link in mail.
export const reviewPlaceholder = "[Private review link]";
const source = z.string().max(400).url().refine(value => {
  try {
    const u = new URL(value);
    return u.protocol === "https:" && !u.search && !u.hash && !u.username && !u.password;
  } catch { return false; }
});

// Staff can document a new, comparable result alongside an eligible offer without a
// catalog release. Only fixed sentences and validated numbers reach the recipient.
const metric = z.number().finite().min(0).max(100_000);
const support = z.object({
  source, published: z.string().date(),
  finding: z.discriminatedUnion("barrier", [
    z.object({ barrier: z.literal("minimum"), before: metric, now: metric }).strict(),
    z.object({ barrier: z.literal("reliability"), before: metric.max(100), now: metric.max(100) }).strict(),
    z.object({ barrier: z.literal("step"), step: z.string().trim().min(1).max(100) }).strict(),
    z.object({ barrier: z.enum(["timing", "other"]) }).strict(),
  ]),
}).strict();

export const changeSchema = z.union([
  z.object({
    offer: z.string().regex(COMPANY_SLUG),
    plain: z.literal(true).optional(),
    support: support.optional(),
    proof: z.object({
      source,
      goodUnitsPerHour: z.number().positive().finite().max(1_000_000),
    }).strict().optional(),
  }).strict(),
  z.object({ evidence: z.string().regex(/^[a-z0-9-]{1,64}$/) }).strict(),
]);
export type Change = z.infer<typeof changeSchema>;
export async function readChange(tx: FirebaseFirestore.Transaction, request: UpdateRequest, after: number, change: Change) {
  if ("evidence" in change) return evidenceChange(request, after, reviewedEvidence[change.evidence]);
  // Bypass the one-minute public cache. Read listing, approval and the same first eligible offer together with consent.
  const listed = await listedBySlug(change.offer, tx);
  if (!listed) return null;
  const offer = publishedOffersOf(listed.offer).find(o =>
    pilotOfferStatementShowsBeforePosting(o.data.statementVersion) && o.body.kinds.includes(request.kind));
  if (!offer || !recent(offer.data.publishedAtIso, after)) return null;
  const { terms, limits } = offer.body;
  const { states } = limits;
  if (request.state && states !== "all_us" && !(Array.isArray(states) && states.includes(request.state))) return null;
  const c = request.criterion;
  // Match against the private request, but email only public terms to a waitlist address.
  const publicOnly = request.consent === WAITLIST_VERSION;
  if (c?.barrier === "coverage" && !request.state) return null;
  const profile = offerCompanyShownToSite(listed.company)!;
  let reason = "";
  if (change.support) {
    const { source, published, finding } = change.support;
    if (finding.barrier !== c?.barrier || !recent(published, after) || !profile.website) return null;
    const host = (link: string) => new URL(link).hostname.replace(/^www\./, "");
    if (host(profile.website) !== host(source)) return null;
    if (finding.barrier === "minimum") {
      if (finding.now >= finding.before) return null;
      reason = `The company lowered its monthly minimum from ${finding.before} to ${finding.now} hours.\n`;
    } else if (finding.barrier === "reliability") {
      if (finding.now <= finding.before) return null;
      reason = `The company reports uptime improved from ${finding.before}% to ${finding.now}% on similar work.\n`;
    } else if (finding.barrier === "step") {
      if (c.barrier !== "step" || (c.step && finding.step.toLowerCase() !== c.step.toLowerCase())) return null;
      reason = "The company published a demonstration of the step you asked about.\n";
    } else {
      reason = finding.barrier === "timing" ? "The company published new availability. Confirm dates for your site.\n" :
        "The company published new information about similar work.\n";
    }
  } else if (c && !["price", "coverage", "exploring", "pace"].includes(c.barrier)) return null;
  if (c?.barrier === "pace" || (c?.barrier === "price" && c.minimum)) {
    const good = change.proof?.goodUnitsPerHour;
    if (!good || good < (c.minimum?.value ?? 0) || (terms.itemsPerHour && good > terms.itemsPerHour)) return null;
    reason = (!publicOnly && c.minimum ? `You asked for at least ${c.minimum.value} good units an hour. ` : "") +
      `The company reports ${good} good units an hour on similar work.\n`;
  } else if (change.proof) return null;
  if (c?.barrier === "price") {
    const setup = "setUp" in terms.sitePays ? terms.sitePays.setUp : undefined;
    if (c.setupMaximum && setup !== undefined && setup > c.setupMaximum) return null;
    const rate = publishedRate(terms);
    if (!rate || (c.maximum && (rate.unit !== c.maximum.unit || rate.value > c.maximum.value))) return null;
  }
  const company = profile.name;
  const summary = offerRateWords(terms) + ".";
  const next = publicOnly && !change.plain
    ? "\nReview the offer and ask to meet the team here.\n" + privateButton + "\n\nThis private link works once for 24 hours. Don’t forward it."
    : change.plain
    ? `Still interested? ${POSTING_OPEN ? `Describe your job at ${appOrigin()}/post and choose “Ask to meet”.` : "Email hello@tryblueprint.io."}`
    : `Fullshift checked this offer against your request. The company hasn’t seen your job. Review the offer:\n${reviewPlaceholder}\nAnyone with this link can see your task for seven days. Keep it private.`;
  return {
    company, summary: change.proof ? `The company reports ${change.proof.goodUnitsPerHour} good units an hour on similar work. ${summary}` : reason + summary,
    key: digest([change.offer, offer.index, offer.data.publishedAtIso]),
    revision: digest(change.support ? [offer.body, change.support] : [offer.body, change.proof]),
    text: `${company} published new terms${!publicOnly && request.state ? " covering " + request.state : ""}.\n${reason}${summary}\nCheck minimums, staffing, local availability and output with the company. These terms are not a quote.\n\nReview the company at ${appOrigin()}/companies/${change.offer}\n${next} We haven’t shared your request.`,
  };
}
