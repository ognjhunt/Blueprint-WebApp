/**
 * The questions that matter (spec 2026-12-09, part J; owner, 2026-12-09: "only the few questions that matter for the offers
 * that fit, with the rest folded away"). Pure: read by the site's job page (`JobQuestions`) and the taps after posting
 * (`QuickTaps`).
 *
 * They are the ones the deployment offers that fit the job could not check: a limit an offer has that the job has not
 * answered (weight, rate, hours, size: the offer's `unknown`), and, on the job page, a thing an offer asks the site to
 * provide that the site has not said it has (floor space, power, Wi-Fi: `siteHasForOffer`). The place, the kind of robot
 * and the kind of job are never asked this way: no tap answers them. At most `max`, the one most offers are waiting on
 * first. With no live offer waiting on anything: the first unanswered fit questions, as before.
 */
import { SPACE_JOB_FACT_KEYS, type JobFactKey } from "./jobFacts";
import { TAPS_MAX, factKnown, fitFactOf, type TapAnswers } from "./adaptiveTaps";
import { siteHasForOffer } from "./siteFactsForOffer";
import type { SitePilotOffer } from "./pilotOffers";

export type MatterOffer = Pick<SitePilotOffer, "unknown" | "offer" | "notAFit" | "request">;

/** What an offer asks the site to provide, by the space question that answers it. */
const SPACE_KEY_OF_ITEM: Readonly<Record<string, JobFactKey>> = { floor_space: "floorSpace", power: "power", wifi: "network" };
/** The space questions an offer's ask can be waiting on, in their order. */
const SPACE_ASKED: readonly JobFactKey[] = SPACE_JOB_FACT_KEYS.filter(key => Object.values(SPACE_KEY_OF_ITEM).includes(key));
/** A request in one of these states no longer stands: its offer waits on nothing. */
const ENDED_REQUEST = new Set(["declined", "ended", "refused"]);

const isLive = (offer: MatterOffer) => !offer.notAFit && !(offer.request && ENDED_REQUEST.has(offer.request.state));

/**
 * The questions the offers that fit are waiting on, most offers first, at most `max`.
 * `fromOffers` is false when no live offer is waiting on anything: the keys are then the first unanswered fit questions, as today.
 */
export function questionsThatMatter(input: {
  offers: readonly MatterOffer[] | null | undefined;
  fitKeys: readonly JobFactKey[];
  answers: TapAnswers;
  max?: number;
  space?: boolean;
}): { keys: JobFactKey[]; fromOffers: boolean } {
  const max = input.max ?? TAPS_MAX;
  const live = (input.offers ?? []).filter(isLive);
  const candidates: Array<{ key: JobFactKey; count: number; order: number }> = [];
  input.fitKeys.forEach((key, order) => {
    if (factKnown(key, input.answers)) return;
    const fact = fitFactOf(key);
    if (!fact) return;
    const count = live.filter(offer => (offer.unknown as readonly string[]).includes(fact)).length;
    candidates.push({ key, count, order });
  });
  if (input.space !== false) {
    SPACE_ASKED.forEach((key, index) => {
      // "Not sure" is an answer: only a question with no answer at all is asked.
      if (input.answers[key] !== undefined) return;
      const count = live.filter(offer => siteHasForOffer(offer.offer?.terms?.siteProvides ?? [], input.answers)
        .some(entry => SPACE_KEY_OF_ITEM[entry.item] === key && entry.has === "not_sure")).length;
      candidates.push({ key, count, order: input.fitKeys.length + index });
    });
  }
  const kept = candidates.filter(item => item.count > 0)
    .sort((a, b) => b.count - a.count || a.order - b.order)
    .slice(0, max).map(item => item.key);
  if (kept.length) return { keys: kept, fromOffers: true };
  return { keys: input.fitKeys.filter(key => !factKnown(key, input.answers)).slice(0, max), fromOffers: false };
}
