import type { Interest, Preferences } from "../lib/deploymentPreferences";

type Answers<K extends "payment" | "nextStep"> = Record<NonNullable<Preferences[K]> | "suggested" | "blank", number>;
export type DemandCounts = {
  requests: number;
  payment: Answers<"payment">;
  nextStep: Answers<"nextStep">;
  management: Record<NonNullable<Preferences["management"]> | "blank", number>;
  hire: Record<Interest | "blank", number>;
  /** The monthly amounts given, added up apart for a yes and a maybe, and how many requests gave one. */
  hireMonthly: Record<"yes" | "maybe", { total: number; requests: number }>;
  /** Asked only of somebody who would buy or finance. */
  outsideWork: Record<Interest | "blank", number>;
  ownerTrials: number;
  managedTrials: number;
};
export type WaitlistDemand = {
  jobs: DemandCounts;
  examples: DemandCounts;
  excluded: number;
  qualified: { facilities: number; managed: number; managedTrials: number };
};
export type Conversion = { eligible: number; reached: number };
export type DemandReport = {
  waitlist: WaitlistDemand | null;
  visits: Record<"homeCheck" | "homeJoin" | "checkJoin" | "formJoin", Conversion> | null;
};
