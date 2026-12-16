import { createHash } from "node:crypto";
import { pilotOfferStatementShowsBeforePosting, type OfferJobType } from "../../client/src/lib/pilotOffers";
import { offerRateWords } from "../../client/src/lib/companyListRates";
import type { UpdateRequest, Barrier } from "../../client/src/lib/taskUpdates";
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
  if (c && c.barrier !== "exploring" && c.barrier !== evidence.barrier) return null;
  if (evidence.states && request.state && !evidence.states.includes(request.state)) return null;
  if (c?.barrier === "coverage" && (!request.state || !evidence.states?.includes(request.state))) return null;
  if (c?.barrier === "step" && (!evidence.step || (c.step && c.step.toLowerCase() !== evidence.step.toLowerCase()))) return null;
  if (c?.barrier === "pace" && !(Number.isFinite(evidence.goodUnitsPerHour)
    && evidence.goodUnitsPerHour! >= (c.minimum?.value ?? Number.MIN_VALUE))) return null;
  return { key: digest([evidence.source, evidence.published]), revision: digest(evidence), text: `${evidence.summary}\n${evidence.source} (${evidence.published})` };
}

export type Change = { offer: string } | { evidence: string };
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
  if (c?.barrier === "coverage" && !request.state) return null;
  if (c && !["price", "coverage", "exploring"].includes(c.barrier)) return null;
  if (c?.barrier === "price") {
    const pays = terms.sitePays;
    const hourly = terms.fleet?.map(r => r.rates?.hour);
    const rate = pays.kind === "per_item" ? { unit: "usd_item", value: pays.high }
      : pays.kind === "by_robot" && hourly?.length && hourly.every(n => n && Number.isFinite(n))
        ? { unit: "usd_robot_hour", value: Math.max(...hourly as number[]) } : null;
    if (!rate || (c.maximum && (rate.unit !== c.maximum.unit || rate.value > c.maximum.value))) return null;
  }
  return {
    key: digest([change.offer, offer.index, offer.data.publishedAtIso]),
    revision: digest(offer.body),
    text: `${offerCompanyShownToSite(listed.company)!.name} published new terms. ${offerRateWords(terms)}.\nCheck minimums, staffing, local availability and output with the company. These terms are not a quote.\nOpen ${appOrigin()}/post and describe your job to compare.`,
  };
}
