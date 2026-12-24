// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

vi.mock("../../client/src/lib/firebaseAdmin", () => ({ default: {}, dbAdmin: null }));

import { BILLABLE_EVENTS_CSV_HEADER, billableEventsCsv, loadJobTotals } from "../utils/ownerTotals";
import { countStandingBillableEvents, tallyStandingBillableEvents } from "../utils/billableEvents";
import { UPDATE_VERSION, WAITLIST_VERSION } from "../../client/src/lib/taskUpdates";
import { currentTermsAcceptance } from "./helpers/sharedJob";

type Row = Record<string, any>;
/** A tiny store keyed by full document path ("a/b/c/d"). Counts how each record was read. */
function fakeStore(docs: Record<string, Row>) {
  const reads = { counts: 0, docs: 0 };
  const read = (row: Row, path: string) => path.split(".").reduce<any>((v, k) => (v == null ? undefined : v[k]), row);
  const refOf = (path: string): any => {
    const parts = path.split("/");
    const parentPath = parts.slice(0, -1).join("/");
    return { id: parts.at(-1), path, parent: { id: parts.at(-2), parent: parts.length > 2 ? refOf(parts.slice(0, -2).join("/")) : null, path: parentPath },
      get: async () => snap(path),
      // A record's own rows are the group's rows under its path, so a group that cannot be read cannot be read here either.
      collection: (name: string) => { store.collectionGroup(name);
        return query(p => p.startsWith(`${path}/${name}/`) && p.split("/").length === parts.length + 2, []); } };
  };
  const snap = (path: string) => ({ id: path.split("/").at(-1), ref: refOf(path), exists: path in docs, data: () => docs[path] });
  const query = (match: (path: string) => boolean, filters: Array<(row: Row) => boolean>): any => ({
    where: (field: string, op: string, value: any) => query(match, [...filters,
      row => op === ">" ? read(row, field) > value : op === ">=" ? read(row, field) >= value : read(row, field) === value]),
    select: () => query(match, filters),
    get: async () => {
      const found = Object.keys(docs).filter(p => match(p) && filters.every(f => f(docs[p]))).map(snap);
      reads.docs += found.length;
      return { docs: found };
    },
    count: () => ({ get: async () => { reads.counts += 1;
      return { data: () => ({ count: Object.keys(docs).filter(p => match(p) && filters.every(f => f(docs[p]))).length }) }; } }),
  });
  const store: any = {
    collection: (name: string) => ({ doc: (id: string) => refOf(`${name}/${id}`),
      ...query(p => p.split("/").length === 2 && p.startsWith(`${name}/`), []) }),
    collectionGroup: (name: string) => query(p => { const s = p.split("/"); return s.length >= 2 && s.at(-2) === name; }, []),
    getAll: async (...args: any[]) => args.filter(a => a && a.path).map(ref => snap(ref.path)),
  };
  return { store, reads };
}

const NOW = new Date("2026-11-22T12:00:00.000Z");
const site = (createdAt: string, extra: Row = {}) => ({ createdAt, request: { buyerType: "site_operator", siteName: "Never read" }, ...extra });

describe("the owner's totals", () => {
  it("counts site jobs only, with a video, shown, answered, introductions asked and made, outcome answers and billable events", async () => {
    const { store, reads } = fakeStore({
      "inboundRequests/a": site("2026-11-20T00:00:00.000Z"),
      "inboundRequests/b": site("2026-10-01T00:00:00.000Z"),
      "inboundRequests/t": site("2026-11-21T00:00:00.000Z", { internal_test: { label: "test" } }),
      "inboundRequests/e": site("2026-11-21T00:00:00.000Z", { workspace_evaluation: { opportunityId: "a" } }),
      "inboundRequests/r": { createdAt: "2026-11-21T00:00:00.000Z", request: { buyerType: "robot_team" } },
      "captureUploadSessions/walkthrough-a": { browser_stored_upload: { completed_at_iso: "2026-11-20T01:00:00.000Z" } },
      "captureUploadSessions/walkthrough-b": {},
      "captureUploadSessions/walkthrough-t": { browser_stored_upload: { completed_at_iso: "2026-11-21T01:00:00.000Z" } },
      "inboundRequests/a/companySends/system-c1": { companyId: "c1" },
      "inboundRequests/a/companySends/system-c2": { companyId: "c2" },
      "inboundRequests/b/companySends/s1": { companyId: "c1", voidedAtIso: "2026-10-02T00:00:00.000Z" },
      "inboundRequests/t/companySends/s1": { companyId: "c1" },
      "inboundRequests/a/robotTeamInterest/c1": { state: "interested" },
      "inboundRequests/a/introductions/c1": { outcomes: [{ state: "talking" }, { state: "agreed" }] },
      "inboundRequests/a/introductions/c2": { outcomes: [] },
      "captureOutbox/x1": { kind: "introduction_made_company", status: "sent" },
      "captureOutbox/x2": { kind: "introduction_made_company", status: "pending" },
      "captureOutbox/x3": { kind: "introduction_made_site", status: "sent" },
      "billableEvents/introduction-a-c1": { status: "recorded_no_price", madeAtIso: "2026-11-20T00:05:00.000Z" },
      "billableEvents/introduction-a-c2": { status: "void" },
      // Approved but not in yet: no Terms accepted signed in. Not counted: one applied, one technology partner.
      "robotTeamAccess/c3": { status: "approved", partnerRole: "deployment", email: "never-read@example.com" },
      "robotTeamAccess/c4": { status: "applied" },
      "robotTeamAccess/c5": { status: "approved", partnerRole: "technology" },
    });
    expect(await loadJobTotals(NOW, store)).toEqual({ siteJobs: 2, siteJobsThisWeek: 1, withVideo: 1, shownToCompanies: 1,
      answered: 1, introductionsAsked: 2, introductionsMade: 1, outcomeAnswers: 2, billableEvents: 1, billableEventsNotMade: 0,
      approvedNotYetIn: 1,
      // Collected before a job is posted: nothing checked or asked here; two deployment companies on record, one waiting.
      jobChecks: 0, jobChecksThisWeek: 0, jobChecksViaEmail: 0, jobChecksViaEmailThisWeek: 0,
      jobCheckKinds: [], jobCheckStates: [], jobCheckGoals: [],
      updateRequests: 0, updateRequestsThisWeek: 0, waitlistJoins: 0, waitlistJoinsThisWeek: 0,
      companyApplications: 2, companyApplicationsThisWeek: 0, companiesWaiting: 1, companiesThatMaySeeJobs: 0 });
    // Introductions made is a count query; the billable events are read (status and made time only) to tell made from not.
    expect(reads.counts).toBe(1);
  });

  // "Shown to companies" comes from the job's own send marker: the send rows, one for every company of every job, are read
  // only for a job that has no marker (sent by hand, or sent before there was one).
  it("counts the jobs shown to companies without reading every company's send row", async () => {
    const docs: Record<string, Row> = {
      "inboundRequests/marked": site("2026-11-20T00:00:00.000Z", { company_auto_send: { sentAtIso: "2026-11-20T00:00:00.000Z", count: 200 } }),
      "inboundRequests/sending": site("2026-11-21T00:00:00.000Z", { company_auto_send_fanout: { sentAtIso: "2026-11-21T00:00:00.000Z", count: 20 } }),
      "inboundRequests/claimed": site("2026-11-21T00:00:00.000Z", { company_auto_send_fanout: { sentAtIso: "2026-11-21T00:00:00.000Z", count: 0 } }),
      "inboundRequests/byhand": site("2026-10-01T00:00:00.000Z"),
      "inboundRequests/byhand/companySends/s1": { companyId: "c1" },
      "inboundRequests/voided": site("2026-10-01T00:00:00.000Z"),
      "inboundRequests/voided/companySends/s1": { companyId: "c1", voidedAtIso: "2026-10-02T00:00:00.000Z" },
    };
    for (let at = 0; at < 200; at += 1) docs[`inboundRequests/marked/companySends/system-c${at}`] = { companyId: `c${at}` };
    const { store, reads } = fakeStore(docs);
    expect((await loadJobTotals(NOW, store)).shownToCompanies).toBe(3);
    // The five jobs, and the two rows of the two jobs with no marker (and no marked job's rows).
    expect(reads.docs).toBe(5 + 2);
  });

  // What the site collects before anything is posted (owner, 2026-12-20): job checks, requests to be told, and the
  // deployment companies that applied. Counts only: nothing sealed is opened and no name or address is read.
  it("counts job checks, verified requests to be told and company applications, each with its last 7 days", async () => {
    const DAY = 24 * 60 * 60 * 1000, at = NOW.getTime();
    const { store } = fakeStore({
      "inboundRequests/a": site("2026-11-20T00:00:00.000Z"),
      // A check is one attempt, kept for a year. The one from 400 days ago is past that and is not counted.
      "privateJobChecks/k1": { startedAt: at - 2 * DAY, status: "completed", kind: "packing_kitting", state: "TX", goal: "cost", sealedTask: "never opened",
        viaEmail: true, emailRef: "never resolved" },
      "privateJobChecks/k2": { startedAt: at - 30 * DAY, status: "failed" },
      "privateJobChecks/k3": { startedAt: at - 400 * DAY, status: "completed", kind: "sorting", state: "NY", goal: "quality" },
      "privateJobChecks/k4": { startedAt: at - 10 * DAY, status: "completed", kind: "packing_kitting", state: "CA", goal: "output", viaEmail: true },
      "privateJobChecks/k5": { startedAt: at - 1 * DAY, status: "completed", kind: "palletizing", state: "TX", goal: "cost" },
      // A request counts once its email is verified, under the current notice, for a year from then.
      "privateTaskUpdates/u1": { status: "verified", version: UPDATE_VERSION, verifiedAt: at - 3 * DAY, sealed: "never opened" },
      "privateTaskUpdates/u2": { status: "verified", version: UPDATE_VERSION, firstVerifiedAt: at - 60 * DAY, verifiedAt: at - DAY },
      "privateTaskUpdates/qa": { status: "verified", version: UPDATE_VERSION, verifiedAt: at - DAY, qualification: { reason: "test" } },
      "privateTaskUpdates/marked": { status: "verified", version: UPDATE_VERSION, verifiedAt: at - DAY, internalTest: true },
      "privateTaskUpdates/u3": { status: "pending", version: UPDATE_VERSION },
      "privateTaskUpdates/u4": { status: "verified", version: "an-older-notice", verifiedAt: at - 3 * DAY },
      "privateTaskUpdates/u5": { status: "verified", version: UPDATE_VERSION, verifiedAt: at - 400 * DAY },
      "privateTaskUpdates/w1": { status: "waitlisted", version: WAITLIST_VERSION, waitlistedAt: at - DAY, welcomeFailed: true },
      "privateTaskUpdates/w2": { status: "waitlisted", version: WAITLIST_VERSION, waitlistedAt: at - 10 * DAY },
      "privateTaskUpdates/w3": { status: "waitlisted", version: WAITLIST_VERSION, waitlistedAt: at - DAY, internalTest: true },
      "privateTaskUpdates/w4": { status: "waitlisted", version: WAITLIST_VERSION, waitlistedAt: at - DAY, qualification: { reason: "test" } },
      "privateTaskUpdates/w5": { status: "waitlisted", version: WAITLIST_VERSION, waitlistedAt: at - 400 * DAY },
      // Companies that applied: not Fullshift's invitations, technology partners or its internal test company.
      "robotTeamAccess/c1": { status: "applied", source: "application", appliedAtIso: "2026-11-21T00:00:00.000Z", email: "never-read@example.com" },
      "robotTeamAccess/c2": { status: "approved", partnerRole: "deployment", source: "application", appliedAtIso: "2026-10-01T00:00:00.000Z",
        termsAcceptance: currentTermsAcceptance(), termsAcceptedByUid: "uid-c2" },
      "robotTeamAccess/c3": { status: "declined", source: "application", appliedAtIso: "2026-10-02T00:00:00.000Z" },
      "robotTeamAccess/c4": { status: "approved", partnerRole: "deployment", source: "invite", appliedAtIso: "2026-11-21T00:00:00.000Z",
        termsAcceptance: currentTermsAcceptance(), termsAcceptedByUid: "uid-c4" },
      "robotTeamAccess/c5": { status: "applied", partnerRole: "technology", source: "application", appliedAtIso: "2026-11-21T00:00:00.000Z" },
      "robotTeamAccess/c6": { status: "approved", partnerRole: "deployment", source: "application", appliedAtIso: "2026-11-21T00:00:00.000Z",
        termsAcceptance: currentTermsAcceptance(), termsAcceptedByUid: "uid-c6", internal_test_company: { label: "test" } },
    });
    expect(await loadJobTotals(NOW, store)).toMatchObject({
      jobChecks: 4, jobChecksThisWeek: 2,
      // Of those, the checks that came through one of our outreach links: whether outreach is producing checks.
      jobChecksViaEmail: 2, jobChecksViaEmailThisWeek: 1,
      // Which jobs are being checked: by kind of job, by state and by what the site wants, most first. A check with none
      // read (here the failed one) is counted under null, never dropped.
      jobCheckKinds: [{ key: "packing_kitting", count: 2, week: 1 }, { key: "palletizing", count: 1, week: 1 }, { key: null, count: 1, week: 0 }],
      jobCheckStates: [{ key: "TX", count: 2, week: 2 }, { key: "CA", count: 1, week: 0 }, { key: null, count: 1, week: 0 }],
      jobCheckGoals: [{ key: "cost", count: 2, week: 2 }, { key: "output", count: 1, week: 0 }, { key: null, count: 1, week: 0 }],
      updateRequests: 2, updateRequestsThisWeek: 1, waitlistJoins: 2, waitlistJoinsThisWeek: 1,
      // c1, c2 and c3 applied; c4 was invited, c5 is a technology partner, c6 is the test company.
      companyApplications: 3, companyApplicationsThisWeek: 1, companiesWaiting: 1,
      // c2 applied and is in; c4 was invited and is in. Both can see jobs. The test company never counts.
      companiesThatMaySeeJobs: 2 });
  });

  it("leaves each collected number null when its own records cannot be read", async () => {
    const { store } = fakeStore({ "inboundRequests/a": site("2026-11-20T00:00:00.000Z") });
    const collection = store.collection;
    store.collection = (name: string) => ["privateJobChecks", "privateTaskUpdates", "robotTeamAccess"].includes(name)
      ? { where: () => { throw new Error("unavailable"); }, get: async () => { throw new Error("unavailable"); } } : collection(name);
    expect(await loadJobTotals(NOW, store)).toMatchObject({ siteJobs: 1, jobChecks: null, jobChecksThisWeek: null, jobChecksViaEmail: null,
      jobChecksViaEmailThisWeek: null, jobCheckKinds: null,
      jobCheckStates: null, jobCheckGoals: null, updateRequests: null,
      updateRequestsThisWeek: null, waitlistJoins: null, waitlistJoinsThisWeek: null, companyApplications: null, companyApplicationsThisWeek: null, companiesWaiting: null,
      companiesThatMaySeeJobs: null, approvedNotYetIn: null });
  });

  it("leaves a number it cannot read as null, never the line", async () => {
    const { store } = fakeStore({ "inboundRequests/a": site("2026-11-20T00:00:00.000Z") });
    store.collectionGroup = () => { throw new Error("index missing"); };
    const totals = await loadJobTotals(NOW, store);
    expect(totals).toMatchObject({ siteJobs: 1, shownToCompanies: null, answered: null, introductionsAsked: null, outcomeAnswers: null,
      introductionsMade: 0, billableEvents: 0, billableEventsNotMade: 0 });
  });

  // Owner, 2026-11-23: a billable event counts only once its introduction is made (the company's email was sent).
  it("counts one made event as billable, lists one recorded but not made apart, and counts no void one", async () => {
    const { store } = fakeStore({
      "inboundRequests/a": site("2026-11-20T00:00:00.000Z"),
      "inboundRequests/a/introductions/c1": { outcomes: [] },
      "inboundRequests/a/introductions/c2": { outcomes: [] },
      "inboundRequests/a/introductions/c3": { outcomes: [] },
      "captureOutbox/x1": { kind: "introduction_made_company", status: "sent" },
      "captureOutbox/x2": { kind: "introduction_made_company", status: "unknown" },
      "billableEvents/introduction-a-c1": { status: "recorded_no_price", madeAtIso: "2026-11-20T00:05:00.000Z" },
      "billableEvents/introduction-a-c2": { status: "recorded_no_price" },
      "billableEvents/introduction-a-c3": { status: "void", madeAtIso: "2026-11-20T00:06:00.000Z" },
    });
    expect(await loadJobTotals(NOW, store)).toMatchObject({ introductionsAsked: 3, introductionsMade: 1,
      billableEvents: 1, billableEventsNotMade: 1 });
  });

  it("leaves both billable numbers null when the events cannot be read", async () => {
    const { store } = fakeStore({ "inboundRequests/a": site("2026-11-20T00:00:00.000Z") });
    const collection = store.collection;
    store.collection = (name: string) => name === "billableEvents" ? { select: () => { throw new Error("unavailable"); } } : collection(name);
    expect(await loadJobTotals(NOW, store)).toMatchObject({ billableEvents: null, billableEventsNotMade: null });
  });
});

describe("the standing billable events", () => {
  it("count only those whose introduction was made; recorded but not made are counted apart; void never", async () => {
    const { store } = fakeStore({
      "billableEvents/made": { status: "recorded_no_price", madeAtIso: "2026-11-20T00:05:00.000Z" },
      "billableEvents/made-retry": { status: "recorded_no_price", attempt: 1, madeAtIso: "2026-11-21T00:05:00.000Z" },
      "billableEvents/not-made": { status: "recorded_no_price" },
      "billableEvents/empty-made": { status: "recorded_no_price", madeAtIso: "" },
      "billableEvents/void": { status: "void" },
      "billableEvents/void-made": { status: "void", madeAtIso: "2026-11-20T00:05:00.000Z" },
    });
    expect(await countStandingBillableEvents(store)).toBe(2);
    expect(await tallyStandingBillableEvents(store)).toEqual({ made: 2, notMade: 2 });
  });
});

describe("the billable events CSV", () => {
  it("lists each event's ids, times and status, oldest first, with no site identity or price", async () => {
    const { store } = fakeStore({
      "billableEvents/introduction-b-c2": { kind: "introduction", requestId: "b", companyId: "c2", atIso: "2026-11-21T00:00:00.000Z",
        priceUsd: null, status: "void", siteName: "Never shown" },
      "billableEvents/introduction-a-c1": { kind: "introduction", requestId: "a", companyId: "c1", atIso: "2026-11-20T00:00:00.000Z",
        madeAtIso: "2026-11-20T00:05:00.000Z", priceUsd: null, status: "recorded_no_price" },
      // Recorded but not made: listed, with no made time, so staff can see it; never counted.
      "billableEvents/=cmd": { requestId: "+x", companyId: "c3", atIso: "2026-11-22T00:00:00.000Z", status: "recorded_no_price" },
    });
    const csv = await billableEventsCsv(store);
    expect(csv.split("\r\n")).toEqual([
      BILLABLE_EVENTS_CSV_HEADER.map(h => `"${h}"`).join(","),
      '"introduction-a-c1","a","c1","2026-11-20T00:00:00.000Z","2026-11-20T00:05:00.000Z","recorded_no_price"',
      '"introduction-b-c2","b","c2","2026-11-21T00:00:00.000Z","","void"',
      `"'=cmd","'+x","c3","2026-11-22T00:00:00.000Z","","recorded_no_price"`,
      "",
    ]);
    expect(csv).not.toMatch(/Never shown|price_usd|\$/);
  });
});
