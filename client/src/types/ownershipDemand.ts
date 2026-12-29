import type { Preferences } from "../lib/deploymentPreferences";

type Answers<K extends "payment" | "nextStep"> = Record<NonNullable<Preferences[K]> | "suggested" | "blank", number>;
export type DemandCounts = {
  requests: number;
  payment: Answers<"payment">;
  nextStep: Answers<"nextStep">;
  management: Record<NonNullable<Preferences["management"]> | "blank", number>;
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
