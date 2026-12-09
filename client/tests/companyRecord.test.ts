import { describe, expect, it } from "vitest";
import {
  COMPANY_RECORD_HEADING, COMPANY_RECORD_NOTE, DEPLOYMENT_STATUS_LABELS, sanitizeCompanyProfile, sanitizeCompanyRecord,
} from "@/lib/companyProfiles";
import { sanitizeDeploymentHistory } from "@/lib/finalTerms";

const ZEROS = { meetings: 0, visits: 0, deployments: 0, reachedWorking: 0, workingPast90: 0, finishedAsAgreed: 0, stoppedEarly: 0 };

describe("a company's record, as a page reads it", () => {
  it("pins the words", () => {
    expect(COMPANY_RECORD_HEADING).toBe("Track record on Blueprint");
    expect(COMPANY_RECORD_NOTE).toBe("Blueprint's record of what both sides pressed. Blueprint has not checked how any deployment went.");
    expect(DEPLOYMENT_STATUS_LABELS).toEqual({ agreed: "Agreed", robots_on_site: "Robots on site", doing_the_job: "Doing the job",
      finished_as_agreed: "Finished as agreed", stopped_early: "Stopped early", stopped: "Stopped" });
  });

  it("reads garbage as zeros and no counts", () => {
    for (const value of [undefined, null, "x", 4, [], { meetings: "3", successRuleMet: "4 of 5" }]) expect(sanitizeCompanyRecord(value)).toEqual(ZEROS);
  });

  it("keeps a full record", () => {
    const full = { meetings: 9, visits: 6, deployments: 5, reachedWorking: 4, workingPast90: 2, finishedAsAgreed: 1, stoppedEarly: 1,
      typicalDaysToWorking: 20, successRuleMet: { n: 2, m: 3 }, wouldWorkAgain: { n: 3, m: 3 } };
    expect(sanitizeCompanyRecord({ ...full, again: "yes", siteName: "Acme" })).toEqual(full);
  });

  it("drops a count of fewer than three answers, a count that does not add up and any number that is not a whole one", () => {
    expect(sanitizeCompanyRecord({ ...ZEROS, successRuleMet: { n: 1, m: 2 }, wouldWorkAgain: { n: 4, m: 3 } })).toEqual(ZEROS);
    expect(sanitizeCompanyRecord({ ...ZEROS, successRuleMet: { n: 1.5, m: 3 }, wouldWorkAgain: { n: -1, m: 3 } })).toEqual(ZEROS);
    expect(sanitizeCompanyRecord({ ...ZEROS, meetings: 2.5, visits: -1, deployments: Number.NaN, typicalDaysToWorking: 3.2 })).toEqual(ZEROS);
    expect(sanitizeCompanyRecord({ ...ZEROS, typicalDaysToWorking: -4 })).toEqual(ZEROS);
    expect(sanitizeCompanyRecord({ ...ZEROS, typicalDaysToWorking: 0 })).toEqual({ ...ZEROS, typicalDaysToWorking: 0 });
  });

  it("a profile carries a record only where the server counted one: listed, with a record object", () => {
    expect(sanitizeCompanyProfile({ name: "N", listed: true, record: { ...ZEROS, deployments: 2 } })?.record).toEqual({ ...ZEROS, deployments: 2 });
    expect(sanitizeCompanyProfile({ name: "N", listed: true, record: { meetings: 1.5 } })?.record).toEqual(ZEROS);
    // An older server, a record that is not an object, and an unlisted header: no record.
    for (const profile of [{ name: "N", listed: true }, { name: "N", listed: true, record: "x" }, { name: "N", listed: true, record: [] },
      { name: "N", listed: true, record: null }, { name: "N", listed: false, record: ZEROS }])
      expect(sanitizeCompanyProfile(profile)).not.toHaveProperty("record");
  });
});

describe("a deployment's status and recorded lines, as a page reads them", () => {
  const item = { kind: "palletizing", weeks: 6, robots: 2, agreedMonth: "2026-12" };

  it("keeps a known status and the recorded lines", () => {
    expect(sanitizeDeploymentHistory({ count: 1, items: [{ ...item, status: "stopped_early",
      recorded: ["The site recorded: Cost.", 7, "The company recorded: A safety concern."] }] })?.items[0])
      .toEqual({ ...item, status: "stopped_early", recorded: ["The site recorded: Cost.", "The company recorded: A safety concern."] });
  });

  it("keeps at most two recorded lines, each cut to 120 characters", () => {
    const long = `The site recorded: ${"x".repeat(200)}`;
    expect(sanitizeDeploymentHistory({ count: 1, items: [{ ...item, status: "stopped",
      recorded: ["The site recorded: Cost.", long, "A third line."] }] })?.items[0].recorded)
      .toEqual(["The site recorded: Cost.", long.slice(0, 120)]);
  });

  it("reads today's payload, with no status, from its latest mark", () => {
    const mark = (state: string) => ({ by: "site", state, atIso: "2026-12-20T00:00:00.000Z" });
    const statusOf = (extra: Record<string, unknown>) => sanitizeDeploymentHistory({ count: 1, items: [{ ...item, ...extra }] })!.items[0];
    expect(statusOf({})).toMatchObject({ status: "agreed", recorded: [] });
    expect(statusOf({ latestMark: mark("robot_on_site") }).status).toBe("robots_on_site");
    expect(statusOf({ latestMark: mark("robot_working") }).status).toBe("doing_the_job");
    expect(statusOf({ latestMark: mark("robot_stopped") }).status).toBe("stopped");
    expect(statusOf({ status: "won", latestMark: mark("robot_working") }).status).toBe("doing_the_job");
  });
});
