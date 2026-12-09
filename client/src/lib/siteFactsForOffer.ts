/**
 * The offer line (spec 2026-12-09, "A site's record"): for a company's own offer that fits a job, which of the things the
 * offer asks the site for (`SITE_PROVIDES`) the site says it has, from its answers about the space (`SPACE_JOB_FACT_KEYS`).
 * Read-only, and never part of the fit rule (`pilotOfferFit.ts`).
 */
import { isJobFactCode, type JobFactKey } from "./jobFacts";
import { SITE_PROVIDES_LABELS, type SiteProvides } from "./pilotOffers";

export type SiteHas = "has" | "has_not" | "not_sure";

/** Each thing an offer asks for that an answer covers: the answer behind it, and the codes that mean the site has it. */
const ANSWERED_BY: Readonly<Partial<Record<SiteProvides, { key: JobFactKey; has: readonly string[] }>>> = {
  floor_space: { key: "floorSpace", has: ["parking_space", "two_parking_spaces", "more"] },
  power: { key: "power", has: ["wall_outlet", "higher_voltage"] },
  wifi: { key: "network", has: ["wifi_open", "wifi_it"] },
};

/** For each thing an offer asks the site for that one of the four facts answers, whether the site says it has it. Read-only; never part of the fit rule. */
export function siteHasForOffer(siteProvides: readonly string[], facts: Record<string, unknown>): { item: string; label: string; has: SiteHas }[] {
  return siteProvides.flatMap(item => {
    const answer = Object.hasOwn(ANSWERED_BY, item) ? ANSWERED_BY[item as SiteProvides] : undefined;
    if (!answer) return [];
    const code = facts?.[answer.key];
    const has: SiteHas = !isJobFactCode(answer.key, code) || code === "unsure" ? "not_sure"
      : answer.has.includes(code) ? "has" : "has_not";
    return [{ item, label: SITE_PROVIDES_LABELS[item as SiteProvides], has }];
  });
}
