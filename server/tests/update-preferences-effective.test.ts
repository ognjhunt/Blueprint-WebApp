// @vitest-environment node
/**
 * Settings shows the job-email switch as it actually stands (owner, 2026-11-20): on unless turned off in Settings. What
 * Settings shows and what the new-job send decides must agree for every saved source, so saving an unrelated change in
 * Settings never turns job emails off by accident.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("../../client/src/lib/firebaseAdmin", () => ({ default: {}, dbAdmin: null, storageAdmin: null }));

import { companyWantsJobEmails } from "../utils/newJobAlerts";
import { buildUpdatePreferences, effectiveUpdatePreferences, savedUpdatePreferences } from "../utils/updatePreferences";
import type { UpdatePreferences } from "../../client/src/types/updatePreferences";

const saved = (source: UpdatePreferences["source"], newJobAlerts: boolean, version: UpdatePreferences["version"] = "optional-updates-v1") =>
  ({ newsletter: false, newJobAlerts, source,
    updatedAtIso: "2026-11-03T00:00:00.000Z", version }) as UpdatePreferences;

describe("the job-email switch Settings shows", () => {
  it.each([
    ["no saved choice", null, true],
    ["the old bundled box at application, unticked", saved("application", false), true],
    ["the old bundled box at account setup, unticked", saved("signup", false), true],
    ["turned off in Settings", saved("settings", false, "optional-updates-v2"), false],
    ["turned on in Settings", saved("settings", true, "optional-updates-v2"), true],
  ] as const)("%s: Settings shows what the send decides", (_name, preferences, on) => {
    expect(effectiveUpdatePreferences(preferences)?.newJobAlerts ?? true).toBe(on);
    expect(companyWantsJobEmails({ updatePreferences: preferences ?? undefined })).toBe(on);
    expect(companyWantsJobEmails({ preferencesAccountUid: "uid-1" }, preferences ?? undefined)).toBe(on);
  });

  it("keeps every other saved choice as it was", () => {
    const application = { ...saved("application", false), newsletter: true };
    expect(effectiveUpdatePreferences(application)).toEqual({ ...application, newJobAlerts: true });
  });

  it("writes Fullshift choices as v4 and keeps earlier versions", () => {
    expect(buildUpdatePreferences({ newsletter: false, newJobAlerts: true }, "settings").version).toBe("optional-updates-v4");
    expect(buildUpdatePreferences({ newsletter: false, newJobAlerts: true }, "settings", "optional-updates-v3").version).toBe("optional-updates-v3");
    for (const v of ["optional-updates-v2", "optional-updates-v3", "optional-updates-v4"] as const)
      expect(savedUpdatePreferences({ ...saved("settings", true), version: v })?.version).toBe(v);
    expect(savedUpdatePreferences(saved("settings", false, "optional-updates-v1"))).not.toBeNull();
    expect(savedUpdatePreferences({ ...saved("settings", false), version: "optional-updates-v0" })).toBeNull();
    // Targeting fields an older record still holds had no effect: they are dropped when read.
    expect(savedUpdatePreferences({ ...saved("settings", true, "optional-updates-v2"), interests: { regions: ["Texas"] }, requirements: {} }))
      .toEqual(saved("settings", true, "optional-updates-v2"));
  });
});

describe("which new jobs, and how (owner-approved, 2026-11-30; finding C-18)", () => {
  it("keeps the choice saved in Settings, and reads every job, one email each, for anything else", async () => {
    const { companyJobEmailChoice } = await import("../utils/newJobAlerts");
    const choice = buildUpdatePreferences({ newsletter: false, newJobAlerts: true, jobEmailJobs: "fits_offer", jobEmailDigest: true }, "settings");
    expect(savedUpdatePreferences(choice)).toMatchObject({ jobEmailJobs: "fits_offer", jobEmailDigest: true });
    expect(companyJobEmailChoice({ updatePreferences: choice })).toEqual({ jobs: "fits_offer", digest: true });
    expect(companyJobEmailChoice({ preferencesAccountUid: "uid-1" }, choice)).toEqual({ jobs: "fits_offer", digest: true });
    expect(companyJobEmailChoice({ updatePreferences: { ...choice, source: "signup" } })).toEqual({ jobs: "every", digest: false });
    expect(companyJobEmailChoice({})).toEqual({ jobs: "every", digest: false });
    expect(companyJobEmailChoice({ updatePreferences: saved("settings", true, "optional-updates-v3") })).toEqual({ jobs: "every", digest: false });
  });
});
