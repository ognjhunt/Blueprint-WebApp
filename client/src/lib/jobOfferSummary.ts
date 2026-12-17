import { US_STATE_NAMES, type PilotOfferTerms } from "./pilotOffers";
import type { JobOfferRow } from "./jobOffers";
import type { Criterion } from "./taskUpdates";

type Maximum = NonNullable<Extract<Criterion, { barrier: "price" }>["maximum"]>;

// Use the same upper bound as staff review. A monthly fee, incomplete fleet
// pricing or an incompatible unit cannot establish a price match.
export function publishedRate(terms: PilotOfferTerms): Maximum | null {
  const pays = terms.sitePays;
  if (pays.kind === "per_item") return { unit: "usd_item", value: pays.high };
  const hourly = terms.fleet?.map(r => r.rates?.hour);
  return pays.kind === "by_robot" && hourly?.length && hourly.every(n => n && Number.isFinite(n))
    ? { unit: "usd_robot_hour", value: Math.max(...hourly as number[]) } : null;
}

export function jobOfferSummary(rows: JobOfferRow[], state: string, maximum?: Maximum, target?: number, setupMaximum?: number) {
  const area = US_STATE_NAMES[state];
  const possible = rows.filter(({ offer: { limits: { states } } }) =>
    !area || !Array.isArray(states) || states.includes(state));
  const affordable = possible.filter(({ offer: { terms } }) => {
    if (setupMaximum && "setUp" in terms.sitePays && (terms.sitePays.setUp ?? 0) > setupMaximum) return false;
    const rate = publishedRate(terms);
    return !maximum || rate?.unit !== maximum.unit || rate.value <= maximum.value;
  });
  const covered = affordable.filter(({ offer: { limits: { states } } }) =>
    states === "all_us" || (!!area && Array.isArray(states)));
  const local = covered.length > 0;
  const within = local && area ? covered : affordable;
  const location = area ? " in " + area : "";
  if (!within.length) return {
    rows: within, title: possible.length ? "No offer confirmed within your budget" :
      rows.length && area ? `No offers covering ${area} yet` : "No offers for this work yet",
    detail: `We’ll email you if we find a match${location}. Your request stays private.`,
  };

  const count = within.length;
  const title = covered.length === count
    ? `${count} ${count === 1 ? "provider lists" : "providers list"} service${area ? location : " nationwide"}`
    : `${count} related ${count === 1 ? "offer" : "offers"} on Fullshift`;
  const notes: string[] = [];
  if (covered.length < count) notes.push(area ? `Coverage in ${area} is unknown.` : "Local coverage is unknown.");
  if (maximum) {
    const priced = within.filter(({ offer }) => publishedRate(offer.terms)?.unit === maximum.unit).length;
    notes.push(priced === count ? "Listed rates are within your limit before setup."
      : priced ? `${priced} of ${count} list rates within your limit before setup.` : "The listed terms can’t be compared with your limit yet.");
  }
  if (target) {
    const fast = within.filter(({ offer }) => (offer.terms.itemsPerHour ?? 0) >= target).length;
    notes.push(fast ? `${fast === 1 ? "One provider lists" : fast + " providers list"} a peak speed at or above your target. Sustained output is unknown.`
      : within.every(({ offer }) => offer.terms.itemsPerHour) ? "Listed speeds fall short of your target with one robot."
      : "We can’t confirm your target pace from the listed speeds.");
  }
  return { rows: within, title, detail: notes.join(" ") || "The listed service covers this type of work. Exact fit is still unknown." };
}
