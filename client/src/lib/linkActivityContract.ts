// What a private outreach link records (owner, 2026-12-28: the list per person). Shared by the browser and the server.
import { legalEffectiveAtMs, PERSONAL_LINKS_PRIVACY_VERSION } from "./legalAcceptance";

export const LINK_STEPS = ["opened", "typed", "pressed", "result", "joined"] as const;
export type LinkStep = typeof LINK_STEPS[number];

/** On from the day the Privacy Policy that says so takes effect. It ships in the same release as that policy's page. */
export function linkActivityOn(now = Date.now()) {
  return now >= legalEffectiveAtMs(PERSONAL_LINKS_PRIVACY_VERSION);
}

/** When each step, and the last use, was first or last seen. */
export type LinkTimes = Partial<Record<LinkStep | "lastAt", number>>;

/** One link as staff see it. Each step is the recipient's, at the time it was first seen; `ours` holds our own tests. */
export type LinkRow = { id: string; recipient?: string; label?: string; createdAt: number; cloudOpen?: boolean; ours?: LinkTimes }
  & LinkTimes;
