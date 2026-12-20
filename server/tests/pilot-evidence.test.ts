// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { FINAL_TERMS_COMPANY_STATEMENT_VERSION, FINAL_TERMS_SITE_STATEMENT_VERSION } from "../../client/src/lib/finalTerms";
import { SHIFT_SHARING_STATEMENT_VERSION } from "../../client/src/lib/deploymentShifts";
import { currentTermsAcceptance } from "./helpers/sharedJob";
import { createFakeFirestore, createFakeFirestoreState } from "./helpers/fake-firestore";
import { loadPilotEvidence, pilotEvidenceOf } from "../utils/pilotEvidence";

vi.mock("../../client/src/lib/firebaseAdmin", () => ({ default: {}, dbAdmin: null, authAdmin: null, storageAdmin: null }));
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

const at = "2026-12-14T00:00:00.000Z";
const now = Date.parse("2027-02-20T08:00:00.000Z");
const request = { buyerType: "site_operator", capture_region: "us",
  description_authority: { granted: true, statement_version: "2026-12-15.v11", recorded_at_iso: at } };
const job = { request, job_numbers: { people: 2 }, job_facts: { hours: "unsure", peopleOnJob: "2_3" } };
const brief = { summary: "We pack 720 orders into cartons each shift. We work 8-hour shifts.", confirmedAtIso: at,
  successCriteria: { successDefinition: "At least 840 accepted orders per shift.", unknown: false } };
const terms = { startDate: "2026-12-14", weeks: 20, robots: { count: 1, which: "Private company arm" },
  work: "Pack orders", successRule: brief.successCriteria.successDefinition, siteProvides: [], sitePays: { kind: "nothing" }, afterPilot: "undecided" };
const version = { n: 1, terms, status: "agreed", sentAtIso: at, agreedAtIso: at,
  companyStatementVersion: FINAL_TERMS_COMPANY_STATEMENT_VERSION, siteStatementVersion: FINAL_TERMS_SITE_STATEMENT_VERSION };
const grants = { site: at, company: at, termsVersion: 1, statementVersion: SHIFT_SHARING_STATEMENT_VERSION };
const first = { date: "2026-12-15", shift: 1, by: "company", termsVersion: 1, revision: 2, atIso: at, status: "confirmed", reviewedAtIso: at,
  stationRevision: 5, facts: { accepted: 865, unit: "order", minutes: 480, paid: "yes", assistanceMinutes: 0, setupMinutes: 460 } };
const introduction = { finalTerms: { versions: [version] }, deploymentShiftPermissions: grants, deploymentShifts: [
  { ...first, revision: 1, status: "reported", reviewedAtIso: undefined }, first,
  { ...first, date: "2027-01-15", revision: 3, facts: { accepted: 820, minutes: 430, unit: "order", paid: "yes", testPassed: 9, testUnits: 10 } },
  { ...first, date: "2027-01-17", revision: 4, status: "reported", reviewedAtIso: undefined },
  { ...first, date: "2027-01-18", revision: 5, status: "disputed" },
] };
const pair = { jobId: "JOB_PRIVATE", companyId: "COMPANY_PRIVATE" };
const company = { status: "approved", partnerRole: "deployment", termsAcceptedByUid: "UID_PRIVATE", termsAcceptance: currentTermsAcceptance() };
const answer = { recordedBy: "company", state: "interested", decisionHistory: [
  { atIso: at, source: "auto", state: "interested" }, { atIso: at, source: "company", state: "interested" },
] };
const inputs = {
  jobs: new Map([[pair.jobId, job]]), briefs: new Map([[pair.jobId, brief]]), companies: new Map([[pair.companyId, company]]),
  answers: [{ ...pair, data: answer }], lessons: [{ ...pair, data: { counted: ["r:rate_mismatch", "r:rate_mismatch", "r:private", "q:foo"] } }],
  introductions: [{ ...pair, data: introduction }],
};

describe("staff pilot evidence", () => {
  it("keeps estimates, confirmed results and paid repeats separate, with no text or identifiers", () => {
    const r = pilotEvidenceOf(inputs, now);
    expect(r.operators).toMatchObject({ approved: 1, active: 1 });
    expect(r.jobs).toMatchObject({ eligible: 1, baseline: 1, target: 1, shiftHours: 1, answered: 1, unsure: 1, calculator: 1 });
    expect(r.decisions).toMatchObject({ human: 1, changed: 1, auto: 0, reasons: [{ reason: "rate_mismatch", pairs: 1 }] });
    expect(r.agreements).toMatchObject({ sharing: 1, measurable: 1, workingMark: 0 });
    expect(r.shifts).toMatchObject({ confirmed: 2, paid: 2, disputed: 1, pending: 1, setup: 1, withinEightHours: 1,
      testUnits: 10, testPassed: 9, assistanceMinutes: 0, assistance: 1, stops: 0,
      byUnit: [{ unit: "order", shifts: 2, accepted: 1685, minutes: 910 }] });
    expect(r.tasks).toEqual([{ kind: "packing_kitting", jobs: 1, withRule: 1, withBaseline: 1,
      agreements: 1, confirmed: 2, companiesWithConfirmedShifts: 1, comparable: 2, atOrAboveTarget: 1, paid: 2 }]);
    expect(r.repeat).toEqual([{ days: 30, eligible: 1, observed: 1 }, { days: 60, eligible: 1, observed: 0 }, { days: 90, eligible: 0, observed: 0 }]);
    expect(JSON.stringify(r)).not.toMatch(/PRIVATE|Private company|stationRevision|We pack|termsAcceptance|840|720/);
  });

  it("drops stale counts after a correction and keeps unknown payments outside the paid cohort", () => {
    const edited = { ...introduction, deploymentShifts: [first, { ...first, revision: 6, status: "reported", reviewedAtIso: undefined },
      { ...first, date: "2026-12-16", revision: 7, facts: { minutes: 1, accepted: 0 } }] };
    const r = pilotEvidenceOf({ ...inputs, introductions: [{ ...pair, data: edited }] }, now);
    expect(r.shifts).toMatchObject({ confirmed: 1, paid: 0, unpaid: 0, byUnit: [], pending: 1 });
    expect(r.repeat.every(c => !c.eligible)).toBe(true);
  });

  it.each([{ capture_withdrawal: {} }, { capture_rights: { future_processing_allowed: false } }, { internal_test: {} },
    { operator_listing_hold: { held: true } }, { workspace_evaluation: true }, { request: { ...request, description_authority: null } },
    { pipeline: { rights_review_status: "blocked" } }, { request: { ...request, pilotOpportunity: { requested: true, visibility: "private" } } }])(
    "drops a job and its related data when outside scope %j", extra => {
      const r = pilotEvidenceOf({ ...inputs, jobs: new Map([[pair.jobId, { ...job, ...extra }]]) }, now);
      expect([r.jobs.eligible, r.tasks.length, r.agreements.count, r.decisions.responses, r.decisions.reasons.length, r.shifts.confirmed]).toEqual([0,0,0,0,0,0]);
    });

  it("omits internal companies, expired and unapproved shifts and non-agreed criteria", () => {
    const internal = pilotEvidenceOf({ ...inputs, companies: new Map([[pair.companyId, { ...company, internal_test_company: true }]]) }, now);
    expect([internal.decisions.responses, internal.agreements.count, internal.operators.active]).toEqual([0,0,0]);
    for (const change of [{ cancelledAtIso: at }, { deploymentShiftPermissions: { ...grants, site: null } },
      { deploymentShiftPermissions: { ...grants, termsVersion: 2 } }, { deploymentShiftsExpireAtIso: at }]) {
      expect(pilotEvidenceOf({ ...inputs, introductions: [{ ...pair, data: { ...introduction, ...change } }] }, now).shifts.confirmed).toBe(0);
    }
    const draft = pilotEvidenceOf({ ...inputs, briefs: new Map([[pair.jobId, { ...brief, confirmedAtIso: null }]]) }, now);
    expect(draft.jobs.target).toBe(0);
    expect(draft.tasks[0].withRule).toBe(0);
  });

  it("derives time to mark fixed without assuming downtime or exposing notes", () => {
    const problem = { id: "PRIVATE", by: "site", kind: "damage", note: "PRIVATE", atIso: at };
    const problems = [problem, ...[20, 40].map(minutes => ({ ...problem, id: String(minutes), kind: "stopped", fixedBy: "company",
      fixedAtIso: new Date(Date.parse(at) + minutes * 60_000).toISOString() }))];
    const result = pilotEvidenceOf({ ...inputs, introductions: [{ ...pair, data: { ...introduction, problems } }] }, now);
    expect(result.issues).toEqual({ reported: 3, unresolved: 1, safetyOrDamage: 1, fixed: 2, medianMinutesToFix: 30 });
    expect(result.shifts.stops).toBe(0);
    expect(JSON.stringify(result)).not.toContain("PRIVATE");
  });

  it("keeps rejects by unit and distinguishes a measured zero from an unknown", () => {
    const deploymentShifts = [
      { ...first, facts: { ...first.facts, rejects: 0, prepMinutes: 0 } },
      { ...first, shift: 2, facts: { ...first.facts, unit: "box", rejects: 7 } },
      { ...first, shift: 3, facts: { ...first.facts, unit: "tray" } },
    ];
    const result = pilotEvidenceOf({ ...inputs, introductions: [{ ...pair, data: { ...introduction, deploymentShifts } }] }, now);
    expect(result.tasks[0]).toMatchObject({ confirmed: 3, comparable: 1, atOrAboveTarget: 1 });
    expect(result.shifts).toMatchObject({ prepMinutes: 0, withPrep: 1, byUnit: [
      { unit: "tray", rejects: 0, withRejects: 0 }, { unit: "box", rejects: 7, withRejects: 1 }, { unit: "order", rejects: 0, withRejects: 1 },
    ] });
  });

  it("loads the same facts through the production field masks, ignoring unrelated paths", async () => {
    const state = createFakeFirestoreState();
    const store = createFakeFirestore(state);
    const path = "inboundRequests/" + pair.jobId;
    state.docs.set(path, job);
    state.docs.set("siteTaskBriefs/" + pair.jobId, brief);
    state.docs.set("robotTeamAccess/" + pair.companyId, company);
    state.docs.set(path + "/robotTeamInterest/" + pair.companyId, answer);
    state.docs.set(path + "/jobBriefLessonRuns/" + pair.companyId, inputs.lessons[0].data);
    state.docs.set(path + "/introductions/" + pair.companyId, introduction);
    state.docs.set("wrong/" + pair.jobId + "/introductions/" + pair.companyId, introduction);
    state.docs.set(path + "/nested/also/introductions/" + pair.companyId, introduction);
    // The shared fake does not apply masks. Project them here so a missing gate field is caught.
    function masked(doc: any, fields: string[]) {
      const result: Record<string, any> = {};
      for (const name of fields) {
        const parts = name.split(".");
        const value = parts.reduce((r, key) => r?.[key], doc.data());
        if (value === undefined) continue;
        const last = parts.pop()!;
        parts.reduce((r, key) => r[key] ??= {}, result)[last] = value;
      }
      return { ...doc, data: () => result };
    }
    function query(q: any): any {
      return {
        doc: (id: string) => q.doc(id),
        where: (...args: unknown[]) => query(q.where(...args)),
        select: (...fields: string[]) => ({ limit: (n: number) => ({ get: async () => {
          const page = await q.limit(n).get();
          return { ...page, docs: page.docs.map((doc: any) => masked(doc, fields)) };
        } }) }),
      };
    }
    const db = {
      collection: (name: string) => query(store.collection(name)),
      collectionGroup: (name: string) => query(store.collectionGroup(name)),
      getAll: async (...refs: any[]) => {
        const { fieldMask } = refs.pop();
        return (await store.getAll(...refs)).map(doc => masked(doc, fieldMask));
      },
    };
    expect(await loadPilotEvidence(db as any, now)).toEqual(pilotEvidenceOf(inputs, now));
  });

  it("refuses truncated reads rather than reporting a partial total", async () => {
    const query = { where: () => query, select: () => query, limit: () => query, get: async () => ({ size: 2501 }) };
    await expect(loadPilotEvidence({ collection: () => query } as any, now)).rejects.toThrow("limit");
  });
});
