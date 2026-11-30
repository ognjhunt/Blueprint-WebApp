// @vitest-environment node
/**
 * The start form's one-line consent (owner, 2026-11-11) is recorded as new statement versions; the server accepts them
 * alongside the versions recorded before, and nothing else.
 */
import { describe, expect, it } from "vitest";

import { hasCurrentDescriptionAuthority } from "../utils/descriptionAuthority";
import { hasCurrentRecordingConsent } from "../utils/recordingConsent";

const grant = (statement_version: string) => ({ granted: true, statement_version, recorded_at_iso: "2026-11-11T10:00:00.000Z" });
const now = Date.parse("2026-11-11T12:00:00.000Z");

describe("the start form's consent versions on the server", () => {
  it("accepts the description authority under v1 and the two one-line versions", () => {
    for (const version of ["2026-10-06.v1", "2026-11-11.v2", "2026-11-11.v3"]) {
      expect(hasCurrentDescriptionAuthority(grant(version), now), version).toBe(true);
    }
    for (const version of ["2026-11-11.v4", "2026-11-02.v2", ""]) {
      expect(hasCurrentDescriptionAuthority(grant(version), now), version).toBe(false);
    }
  });

  // A site outside the United States saves its job under v9 (owner, 2026-11-30; finding A-15): a description authority,
  // never a recording grant. v3 stays accepted for the jobs saved under it.
  it("accepts the description authority under v9, and never as a recording grant", () => {
    const later = Date.parse("2026-11-30T12:00:00.000Z");
    const v9 = { ...grant("2026-11-30.v9"), recorded_at_iso: "2026-11-30T10:00:00.000Z" };
    expect(hasCurrentDescriptionAuthority(v9, later)).toBe(true);
    expect(hasCurrentDescriptionAuthority({ ...grant("2026-11-11.v3") }, later)).toBe(true);
    expect(hasCurrentRecordingConsent(v9, later)).toBe(false);
  });

  it("accepts the recording grant under v1, v2 and the one-line v3", () => {
    for (const version of ["2026-09-18.v1", "2026-11-02.v2", "2026-11-11.v3"]) {
      expect(hasCurrentRecordingConsent(grant(version), now), version).toBe(true);
    }
    for (const version of ["2026-11-11.v2", "2026-10-06.v1", ""]) {
      expect(hasCurrentRecordingConsent(grant(version), now), version).toBe(false);
    }
  });
});
