/**
 * The time zone a ZIP code gives in the states that have two, for the site visit. Server only: the ZIP code is read from
 * the job's private address, and only the zone leaves. The USPS's first three digits do not follow zone lines, so an area
 * holding places of both is left out (no zone is stated), but for its main places, named in full. Checked on 2026-12-21
 * against 11,319 ZIP codes of these states and a map of time zones.
 */
import type { VisitZone } from "../../client/src/lib/siteVisit";

const E = "America/New_York", C = "America/Chicago", M = "America/Denver", P = "America/Los_Angeles";

interface StateZones {
  /** The zone of every three-digit area not named below. */
  most: VisitZone;
  /** Areas wholly in the state's other zone. */
  other?: readonly [VisitZone, string];
  /** Areas holding both. */
  both?: string;
  /** Whole ZIP codes said by themselves: inside an area holding both, or the one place of its area across the line (null: maps disagree). */
  places?: Readonly<Record<string, VisitZone | null>>;
}

const SPLIT: Readonly<Record<string, StateZones>> = {
  FL: { most: E, other: [C, "325"], both: "324" },
  ID: { most: M, other: [P, "838"], both: "835", places: { "83501": P } },
  IN: { most: E, other: [C, "463 464 476 477"], both: "465 475 479", places: { "46968": C } },
  KS: { most: C, both: "677 678", places: { "67701": C, "67735": M, "67846": C } },
  KY: { most: E, other: [C, "420 421 422 423 424"], both: "401 426 427" },
  MI: { most: E, both: "498 499", places: { "49801": C, "49855": E, "49858": C, "49931": E, "49938": C } },
  ND: { most: C, both: "585 586", places: { "58501": C, "58503": C, "58504": C, "58601": M, "58838": null } },
  NE: { most: C, other: [M, "693"], both: "690 691 692", places: { "69001": C, "69101": C, "69201": C } },
  NV: { most: P, both: "898", places: { "89801": P, "89883": M } },
  OR: { most: P, both: "979", places: { "97914": M } },
  SD: { most: C, other: [M, "577"], both: "575 576", places: { "57501": C } },
  TN: { most: C, other: [E, "374 376 378 379"], both: "373 377" },
  TX: { most: C, other: [M, "799 885"], both: "798" },
};

/** Whether a state (two-letter code) has two zones. */
export const hasTwoZones = (state: string): boolean => state in SPLIT;

/** The zone of a five-digit ZIP code in a state with two; null where its area holds both. The ZIP must be in the state. */
export function zoneOfZip(state: string, zip: string): VisitZone | null {
  const zones = SPLIT[state];
  if (!zones || !/^\d{5}$/.test(zip)) return null;
  const named = zones.places?.[zip];
  if (named !== undefined) return named;
  const area = zip.slice(0, 3);
  if (zones.both?.split(" ").includes(area)) return null;
  return zones.other?.[1].split(" ").includes(area) ? zones.other[0] : zones.most;
}
