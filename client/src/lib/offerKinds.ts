/**
 * The kinds of job an offer takes and the US states, apart from the offer's terms (`pilotOffers.ts`, which passes them
 * on): the visit counter needs these two lists on every page, and the terms code is no part of a page's first script.
 */

/**
 * Kinds of job AI robots are put to work on for pay (owner, 2026-12-06; `docs/reference/ai-robot-deployment-companies.md`)
 * that the video reading has no kind of its own for. The job's brief reads them from a described job's description
 * (`descriptionKind` in `client/src/lib/jobBrief.ts`); an offer can name them.
 */
export const DESCRIPTION_OFFER_JOB_TYPES = ["laundry_folding", "sorting", "packing_kitting", "food_portioning"] as const;
export type DescriptionOfferJobType = (typeof DESCRIPTION_OFFER_JOB_TYPES)[number];
export const isDescriptionOfferJobType = (value: unknown): value is DescriptionOfferJobType =>
  (DESCRIPTION_OFFER_JOB_TYPES as readonly unknown[]).includes(value);

/**
 * The kinds of job an offer takes: the video reading's kinds, with unloading and cleaning named on their own, and the
 * four read from a description (`DESCRIPTION_OFFER_JOB_TYPES`). "Other" stays last.
 */
export const PILOT_OFFER_JOB_TYPES = ["pick_and_place", "palletizing", "machine_tending", "transport", "unloading", "cleaning",
  ...DESCRIPTION_OFFER_JOB_TYPES, "other"] as const;
export type OfferJobType = (typeof PILOT_OFFER_JOB_TYPES)[number];
export const PILOT_OFFER_JOB_TYPE_LABELS: Readonly<Record<OfferJobType, string>> = {
  pick_and_place: "Pick and place", palletizing: "Palletizing", machine_tending: "Machine tending",
  transport: "Moving things between places", unloading: "Unloading", cleaning: "Cleaning",
  laundry_folding: "Folding laundry and linens", sorting: "Sorting", packing_kitting: "Packing and kitting",
  food_portioning: "Food portioning", other: "Other hands-on jobs",
};

/** US states and DC, by their two-letter code (the same list as `server/utils/typedPlaceState.ts`). */
export const US_STATE_NAMES: Readonly<Record<string, string>> = {
  AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut",
  DE: "Delaware", DC: "District of Columbia", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois",
  IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland",
  MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana",
  NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico", NY: "New York",
  NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania",
  RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah",
  VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming",
};
export const US_STATE_CODES = Object.keys(US_STATE_NAMES);
/** A state's name ("Texas") or code ("TX") as its code; null for anything else. */
export function usStateCodeOf(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (/^[A-Za-z]{2}$/.test(trimmed) && US_STATE_NAMES[trimmed.toUpperCase()]) return trimmed.toUpperCase();
  const lower = trimmed.toLowerCase();
  return US_STATE_CODES.find(code => US_STATE_NAMES[code].toLowerCase() === lower) ?? null;
}
