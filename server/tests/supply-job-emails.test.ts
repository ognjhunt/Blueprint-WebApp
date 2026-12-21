// @vitest-environment node
/**
 * New-job emails a company can narrow (owner-approved, 2026-11-30; finding C-18): in Settings, "Every new job" (the default)
 * or "Only jobs that fit my deployment offer", and "Daily digest instead of one email per job". OFFLINE: the real automatic
 * send, the digest sweep and the outbox's dispatch gate, against the fake Firestore; no email is delivered.
 *
 * What this pins:
 * - a company that chose every job, or saved nothing, gets one email per job as before;
 * - one that chose only jobs that fit gets the email only when the job fits one of its published offers on paper (the fit
 *   rule of `pilotOfferFit.ts`), its line says so, and a job that does not fit is still sent to it (on Find jobs), unemailed;
 * - with no published offer it gets every job, and its email says why;
 * - one that chose the digest gets no email per job, and once the day is over one email listing the day's jobs, each with
 *   its own one-use sign-in link, the unsubscribe footer, once; at most 25 named, the rest counted, with Find jobs;
 * - the digest's dispatch gate cancels it once a job it names is withdrawn, as the new-job email's gate does;
 * - (2026-12-14) one that chose only jobs that match its job preferences gets the email only when the job matches them,
 *   its line says so, and with none saved it gets every job, and its email says why; the digest follows the same choice.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState as state, sharedFakeFirestore } from "./helpers/fake-firestore";
import { AT, company, putCompanies, putDescribedJob, sha } from "./helpers/supplyHarness";
import { PILOT_OFFER_STATEMENT_2_VERSION } from "../../client/src/lib/pilotOffers";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, FAKE_FIELD_DELETE } = await import("./helpers/fake-firestore");
  return { default: { firestore: { FieldValue: { serverTimestamp: () => "SERVER_TIMESTAMP", delete: () => FAKE_FIELD_DELETE } } },
    dbAdmin: sharedFakeFirestore, authAdmin: null, storageAdmin: null };
});
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock("../utils/field-encryption", async importOriginal => {
  const actual = await importOriginal<typeof import("../utils/field-encryption")>();
  return { ...actual, decryptFieldValue: vi.fn(async (value: unknown) => typeof value === "string" || value == null
    ? String(value ?? "").replace(/^encrypted:/, "") : actual.decryptFieldValue(value as never)) };
});
vi.mock("../utils/email", () => ({ sendEmail: vi.fn(async () => { throw new Error("No email is sent from this test"); }) }));
vi.mock("../utils/siteWalkthrough", async importOriginal => ({ ...await importOriginal<typeof import("../utils/siteWalkthrough")>(),
  savedWalkthrough: vi.fn(async () => ({ received: false, uploadState: "none" })) }));

const { resetFreeTextScreeningForTests, useFreeTextRedactor } = await import("../utils/freeTextScreening");
const { sendJobToApprovedCompanies } = await import("../utils/jobAutoSend");
const { jobAlertIsCurrent } = await import("../utils/newJobAlerts");

const settings = (choice: Record<string, unknown>) => ({ updatePreferences: { newsletter: false, newJobAlerts: true, ...choice,
  source: "settings", updatedAtIso: "2026-11-20T00:00:00.000Z", version: "optional-updates-v3" } });
const EVERY = company("Every");
const FITS = company("Fits", settings({ jobEmailJobs: "fits_offer" }));
const NOFIT = company("Nofit", settings({ jobEmailJobs: "fits_offer" }));
const NOOFFER = company("Nooffer", settings({ jobEmailJobs: "fits_offer" }));
const DIGEST = company("Digest", settings({ jobEmailDigest: true }));

const offer = (kinds: string[], extra: Record<string, unknown> = {}) => ({ schemaVersion: 1, published: true, kinds,
  limits: { maxKg: null, maxSide: null, minHours: null, states: "all_us" },
  terms: { weeks: 4, sitePays: { kind: "nothing" }, siteProvides: [], earliestStart: "within_month", afterPilot: "undecided" },
  statementVersion: PILOT_OFFER_STATEMENT_2_VERSION, ...extra });

const outbox = () => [...state.docs.entries()].filter(([key]) => key.startsWith("captureOutbox/"))
  .map(([key, value]) => ({ key: key.slice("captureOutbox/".length), ...(value as Record<string, any>) }));
const to = (record: { email: string }) => outbox().filter(row => row.to === record.email);
const day = (iso: string) => () => new Date(iso);

beforeEach(async () => {
  resetFreeTextScreeningForTests();
  useFreeTextRedactor(async () => []);
  state.docs.clear();
  vi.stubEnv("TASK_EVALUATION_RESULT_DOWNLOAD_SIGNING_SECRET", "fixture-ticket-secret");
  vi.stubEnv("BLUEPRINT_DESCRIBED_JOB_NAME_CHECK", "off");
  putCompanies(EVERY, FITS, NOFIT, NOOFFER, DIGEST);
  // A palletizing job ("Stack ... onto the pallet") in Texas: FITS takes palletizing, NOFIT cleaning only.
  state.docs.set(`pilotOffers/${sha(FITS.email)}`, offer(["palletizing", "pick_and_place"]));
  state.docs.set(`pilotOffers/${sha(NOFIT.email)}`, offer(["cleaning"]));
  state.docs.set(`pilotOffers/${sha(NOOFFER.email)}`, offer(["palletizing"], { published: false }));
  await putDescribedJob("req-one", { job_facts: { weight: "5_15kg", updatedAtIso: AT } });
});
afterEach(() => vi.unstubAllEnvs());

describe("only jobs that fit my deployment offer", () => {
  it("emails every job by default, only fitting jobs to a company that chose so, and every job with the reason when it has no offer", async () => {
    const sent = await sendJobToApprovedCompanies("req-one", day("2026-11-29T15:00:00.000Z"));
    expect(sent).toMatchObject({ sent: true, count: 5, emailed: 3 });
    // Every company has the job in front of it, emailed or not.
    for (const record of [EVERY, FITS, NOFIT, NOOFFER, DIGEST])
      expect(state.docs.has(`inboundRequests/req-one/companySends/system-${sha(record.email)}`)).toBe(true);
    expect(to(EVERY)).toHaveLength(1);
    expect(to(EVERY)[0].body).toContain("You get an email like this for each new job.");
    expect(to(FITS)).toHaveLength(1);
    expect(to(FITS)[0].body).toContain("You get an email like this for each new job that fits your deployment offer.");
    expect(to(NOFIT)).toEqual([]);
    expect(to(NOOFFER)).toHaveLength(1);
    expect(to(NOOFFER)[0].body).toContain("With no published deployment offer, you get one for each new job.");
    for (const row of outbox().filter(row => row.kind === "robot_team_new_task")) expect(row.body).toMatch(/Unsubscribe from .*: http/);
  });
});

// The "first yes" design, section 4 (2026-12-14): "Only jobs that match my job preferences", read from the company's own
// account record (`users/{uid}`), by the match rule of `jobPreferences.ts`; with none saved, every job and why.
describe("only jobs that match my job preferences", () => {
  const account = (uid: string, jobPreferences: Record<string, unknown> | null, choice: Record<string, unknown> = {}) =>
    state.docs.set(`users/${uid}`, { buyerType: "robot_team", ...settings({ jobEmailJobs: "fits_preferences", ...choice }),
      ...(jobPreferences ? { jobPreferences: { ...jobPreferences, updatedAtIso: AT } } : {}) });
  const MATCH = company("Match", { preferencesAccountUid: "uid-match" });
  const NOMATCH = company("Nomatch", { preferencesAccountUid: "uid-nomatch" });
  const NONE = company("Nonesaved", { preferencesAccountUid: "uid-none" });
  const OFFERED = company("Offered", { preferencesAccountUid: "uid-offered" });
  beforeEach(() => {
    putCompanies(MATCH, NOMATCH, NONE, OFFERED);
    account("uid-match", { kinds: ["palletizing"], states: ["TX"], maxKg: 20 });
    account("uid-nomatch", { kinds: ["cleaning"] });
    account("uid-none", null);
    // A published offer that does not fit is not read under this choice: the preferences decide.
    account("uid-offered", { states: "all_us" });
    state.docs.set(`pilotOffers/${sha(OFFERED.email)}`, offer(["cleaning"]));
  });

  it("emails a job only when it matches, says why, and every job with the reason when none are saved", async () => {
    await sendJobToApprovedCompanies("req-one", day("2026-11-29T15:00:00.000Z"));
    expect(to(MATCH)).toHaveLength(1);
    expect(to(MATCH)[0].body).toContain("You get an email like this for each new job that matches your job preferences. "
      + "Change them in Settings or unsubscribe below.");
    expect(to(NOMATCH)).toEqual([]);
    expect(state.docs.has(`inboundRequests/req-one/companySends/system-${sha(NOMATCH.email)}`)).toBe(true);
    expect(to(NONE)).toHaveLength(1);
    expect(to(NONE)[0].body).toContain("With no job preferences saved, you get one for each new job. "
      + "Add them in Settings, change this there, or unsubscribe below.");
    expect(to(OFFERED)).toHaveLength(1);
    for (const record of [MATCH, NONE, OFFERED]) expect(to(record)[0].body).toMatch(/Unsubscribe from .*: http/);
  });

  it("reads the site's hours a week and timing answers as stored", async () => {
    account("uid-match", { minHoursPerWeek: 30 });
    account("uid-nomatch", { earliestStart: "over_three_months" });
    account("uid-none", { minHoursPerWeek: 5, earliestStart: "over_three_months" });
    await putDescribedJob("req-hours", { job_facts: { hoursPerWeek: "10_to_20", timing: "asap", updatedAtIso: AT } });
    await sendJobToApprovedCompanies("req-hours", day("2026-11-29T15:00:00.000Z"));
    // 10 to 20 hours tops out under 30; a site that wants to start now is out for "over three months".
    expect(to(MATCH)).toEqual([]);
    expect(to(NOMATCH)).toEqual([]);
    expect(to(NONE)).toEqual([]);
    // No answers: nothing is ruled out.
    await putDescribedJob("req-unsaid", { job_facts: { updatedAtIso: AT } });
    await sendJobToApprovedCompanies("req-unsaid", day("2026-11-29T16:00:00.000Z"));
    for (const record of [MATCH, NOMATCH, NONE]) expect(to(record)).toHaveLength(1);
  });

  it("holds only matching jobs for the digest, and its line says so", async () => {
    account("uid-match", { kinds: ["palletizing"] }, { jobEmailDigest: true });
    account("uid-none", null, { jobEmailDigest: true });
    await putDescribedJob("req-clean", { job_facts: { updatedAtIso: AT } }, { sentence: "Mop the floor of the break room every night." });
    await sendJobToApprovedCompanies("req-one", day("2026-11-29T09:00:00.000Z"));
    await sendJobToApprovedCompanies("req-clean", day("2026-11-29T10:00:00.000Z"));
    const { sweepJobDigests } = await import("../utils/jobDigest");
    await sweepJobDigests(day("2026-11-30T00:05:00.000Z"));
    const [matched] = to(MATCH);
    expect(matched.jobAlert.jobIds).toEqual(["req-one"]);
    expect(matched.body).toContain("You get one email a day listing the day's new jobs that match your job preferences.");
    const [none] = to(NONE);
    expect(none.jobAlert.jobIds).toEqual(["req-one", "req-clean"]);
    expect(none.body).toContain("You get one email a day listing the day's new jobs. Change this in Settings");
  });
});

describe("the daily digest instead of one email per job", () => {
  it("holds each job of the day, then sends one email once the day is over, naming each with its own sign-in link, once", async () => {
    await putDescribedJob("req-two", { job_facts: { perHour: "60_300", updatedAtIso: AT } }, { sentence: "Move the totes from receiving to the stockroom." });
    await sendJobToApprovedCompanies("req-one", day("2026-11-29T09:00:00.000Z"));
    await sendJobToApprovedCompanies("req-two", day("2026-11-29T18:00:00.000Z"));
    expect(to(DIGEST)).toEqual([]);
    const { sweepJobDigests } = await import("../utils/jobDigest");
    // Not before the day is over.
    expect(await sweepJobDigests(day("2026-11-29T23:59:00.000Z"))).toEqual({ queued: 0, closed: 0 });
    expect(await sweepJobDigests(day("2026-11-30T00:05:00.000Z"))).toEqual({ queued: 1, closed: 0 });
    expect(await sweepJobDigests(day("2026-11-30T01:05:00.000Z"))).toEqual({ queued: 0, closed: 0 });
    // Every digest due that day is out: until the next day a pass reads only the sweep's note, not every digest collecting.
    state.reads = 0;
    expect(await sweepJobDigests(day("2026-11-30T02:05:00.000Z"))).toEqual({ queued: 0, closed: 0 });
    expect(state.reads).toBe(1);
    const rows = to(DIGEST);
    expect(rows).toHaveLength(1);
    const [row] = rows;
    expect(row.kind).toBe("robot_team_new_task");
    expect(row.subject).toBe("New jobs on Fullshift: 2 on November 29");
    expect(row.body).toContain("Sites posted 2 new jobs on Fullshift on November 29.");
    expect(row.body).toContain("You get one email a day listing the day's new jobs.");
    expect(row.body).toMatch(/Unsubscribe from .*: http/);
    // Each job with its own one-use link to that job, never the site's name or place.
    for (const id of ["req-one", "req-two"]) expect(row.body).toMatch(new RegExp(`/jobs/${id}\\?link=[^\\s#]+#your-response`));
    expect(row.body).not.toMatch(/ZEBRAPLANT|QUOKKA|owner@site-plant|Texas/);
    // Owner, 2026-12-02: each job's first lines as a company reads them on its page, read as the digest goes, never held.
    expect(row.body).toContain("The job, in the site's words: Move the totes from receiving to the stockroom.\nOpen the job:");
    const held = state.docs.get(`companyJobDigests/${sha(DIGEST.email)}:2026-11-29`) as Record<string, any>;
    expect(JSON.stringify(held.jobs)).not.toMatch(/Move the totes|sentence|summary/);
    expect(row.jobAlert).toMatchObject({ companyId: sha(DIGEST.email), jobIds: ["req-one", "req-two"], digest: true });
    // The new-job email's own dispatch gate: it stands while every job it names is listed.
    const gate = () => sharedFakeFirestore.runTransaction(tx => jobAlertIsCurrent(row as never, tx));
    expect(await gate()).toBe(true);
    const job = state.docs.get("inboundRequests/req-two") as Record<string, any>;
    state.docs.set("inboundRequests/req-two", { ...job, capture_withdrawal: { withdrawn_at_iso: "2026-11-30T00:10:00.000Z" } });
    expect(await gate()).toBe(false);
  });

  // The round 2 friction audit (X2-1, 2026-11-30): one job withdrawn after the digest was queued cancelled the whole
  // digest, so the company never heard of the day's other jobs. At dispatch it is now built again from the jobs still
  // listed, as the site's answers email is; with none left, its gate cancels it as before.
  it("goes without a job withdrawn after it was queued, naming the rest; with none left it is cancelled", async () => {
    await putDescribedJob("req-two", { job_facts: { perHour: "60_300", updatedAtIso: AT } }, { sentence: "Move the totes from receiving to the stockroom." });
    await sendJobToApprovedCompanies("req-one", day("2026-11-29T09:00:00.000Z"));
    await sendJobToApprovedCompanies("req-two", day("2026-11-29T18:00:00.000Z"));
    const { sweepJobDigests, jobDigestNow } = await import("../utils/jobDigest");
    await sweepJobDigests(day("2026-11-30T00:05:00.000Z"));
    const [queued] = to(DIGEST);
    expect(queued.jobAlert.jobIds).toEqual(["req-one", "req-two"]);
    expect(await jobDigestNow(queued as never)).toBeNull();
    const withdraw = (id: string) => state.docs.set(`inboundRequests/${id}`,
      { ...(state.docs.get(`inboundRequests/${id}`) as Record<string, any>), capture_withdrawal: { withdrawn_at_iso: "2026-11-30T00:10:00.000Z" } });
    withdraw("req-two");
    const now = await jobDigestNow(queued as never);
    expect(now?.subject).toBe("New jobs on Fullshift: 1 on November 29");
    expect(now?.body).toMatch(/\/jobs\/req-one\?link=/);
    expect(now?.body).not.toContain("req-two");
    expect(now?.extra).toMatchObject({ jobAlert: { jobIds: ["req-one"], digest: true } });
    // Through the outbox's own delivery: the row is rewritten to the day's remaining job and is not cancelled.
    const { deliverOutbox } = await import("../utils/captureOutbox");
    await deliverOutbox({ limit: 10 });
    const [after] = to(DIGEST);
    expect(after.status).not.toBe("cancelled");
    expect(after.jobAlert.jobIds).toEqual(["req-one"]);
    expect(after.body).not.toContain("req-two");
    // With every job withdrawn there is nothing to build: the gate cancels it, as before.
    withdraw("req-one");
    expect(await jobDigestNow(after as never)).toBeNull();
    expect(await sharedFakeFirestore.runTransaction(tx => jobAlertIsCurrent(after as never, tx))).toBe(false);
  });

  it("refused once, then one of its jobs withdrawn: it still goes, with the other job", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      await putDescribedJob("req-two", { job_facts: { perHour: "60_300", updatedAtIso: AT } }, { sentence: "Move the totes from receiving to the stockroom." });
      await sendJobToApprovedCompanies("req-one", day("2026-11-29T09:00:00.000Z"));
      await sendJobToApprovedCompanies("req-two", day("2026-11-29T18:00:00.000Z"));
      const { sweepJobDigests } = await import("../utils/jobDigest");
      const { sendEmail } = await import("../utils/email");
      const { deliverOutbox } = await import("../utils/captureOutbox");
      const t0 = Date.parse("2026-11-30T00:05:00.000Z"); vi.setSystemTime(t0);
      await sweepJobDigests(() => new Date());
      vi.mocked(sendEmail).mockImplementation(async () => ({ sent: false, provider: "resend", messageId: null, outcome: "not_sent",
        failure: "transient", error: new Error("429") }) as never);
      await deliverOutbox({ limit: 10 });
      expect(to(DIGEST)[0]).toMatchObject({ status: "pending", attempts: 1 });
      const job = state.docs.get("inboundRequests/req-two") as Record<string, any>;
      state.docs.set("inboundRequests/req-two", { ...job, capture_withdrawal: { withdrawn_at_iso: "2026-11-30T00:06:00.000Z" } });
      vi.mocked(sendEmail).mockClear();
      vi.mocked(sendEmail).mockImplementation(async () => ({ sent: true, provider: "resend", messageId: "ok" }) as never);
      vi.setSystemTime(t0 + 60 * 60_000);
      await deliverOutbox({ limit: 10 });
      const digests = vi.mocked(sendEmail).mock.calls.map(([message]) => message as any).filter(message => /New jobs on Fullshift/.test(message.subject));
      expect(digests).toHaveLength(1);
      expect(digests[0].text).toContain("req-one");
      expect(digests[0].text).not.toContain("stockroom");
    } finally { vi.useRealTimers(); }
  });
  it("names at most 25 jobs and counts the rest, with Find jobs; a digest of withdrawn jobs is closed with nothing sent", async () => {
    for (let index = 0; index < 27; index += 1) {
      await putDescribedJob(`req-many-${String(index).padStart(2, "0")}`, { job_facts: { updatedAtIso: AT } });
      await sendJobToApprovedCompanies(`req-many-${String(index).padStart(2, "0")}`, day("2026-11-29T12:00:00.000Z"));
    }
    const { sweepJobDigests } = await import("../utils/jobDigest");
    await sweepJobDigests(day("2026-11-30T00:05:00.000Z"));
    const [row] = to(DIGEST);
    expect(row.subject).toBe("New jobs on Fullshift: 27 on November 29");
    expect(row.body.match(/Open the job:/g)).toHaveLength(25);
    expect(row.body).toContain("And 2 more on Find jobs:");
    expect(row.body).toMatch(/sign-in\?next=%2Fcontact%2Frobot-team&link=/);
    // A day whose every job was withdrawn before its digest: closed, nothing sent.
    await sendJobToApprovedCompanies("req-one", day("2026-12-01T12:00:00.000Z"));
    const job = state.docs.get("inboundRequests/req-one") as Record<string, any>;
    state.docs.set("inboundRequests/req-one", { ...job, capture_withdrawal: { withdrawn_at_iso: "2026-12-01T13:00:00.000Z" } });
    expect(await sweepJobDigests(day("2026-12-02T00:05:00.000Z"))).toEqual({ queued: 0, closed: 1 });
    expect(to(DIGEST)).toHaveLength(1);
  });
});
