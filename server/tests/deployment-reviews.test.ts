// @vitest-environment node
/**
 * The end questions (spec 2026-12-09, "How it went"): once a deployment agreed under the `.2` statements stops or reaches
 * its agreed end, each side answers once; the site's "would you work with them again" (`again`) never leaves the server,
 * and the company sees the site's success-rule answer only once it is revealed. Each side is emailed "How did the
 * deployment go?" once. The real transactions against the fake Firestore, as `deployment-problems.test.ts` runs them.
 */
import { createHash } from "node:crypto";
import { createServer, type Server } from "node:http";
import express from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState } from "./helpers/fake-firestore";
import { currentTermsAcceptance } from "./helpers/sharedJob";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, FAKE_FIELD_DELETE } = await import("./helpers/fake-firestore");
  // The sweep's backfill is marked complete in `beforeEach`; its collection-group query is never read.
  const collectionGroup = () => ({ orderBy: () => ({ limit: () => ({ get: async () => ({ docs: [] }) }) }) });
  return { default: { firestore: { FieldValue: { serverTimestamp: () => "SERVER_TIMESTAMP", delete: () => FAKE_FIELD_DELETE } } },
    dbAdmin: { ...sharedFakeFirestore, collectionGroup }, authAdmin: null, storageAdmin: null };
});
vi.mock("../middleware/verifyFirebaseToken", () => ({ default: (req: express.Request, res: express.Response, next: () => void) => {
  res.locals.firebaseUser = req.headers.authorization === "Bearer company" ? { uid: "uid-co", email: "company@robo.example", email_verified: true } : undefined;
  next();
} }));
const logged = vi.hoisted(() => ({ info: [] as unknown[], warn: [] as unknown[], error: [] as unknown[] }));
vi.mock("../logger", () => ({ logger: {
  info: vi.fn((...args: unknown[]) => logged.info.push(args)), warn: vi.fn((...args: unknown[]) => logged.warn.push(args)),
  error: vi.fn((...args: unknown[]) => logged.error.push(args)), debug: vi.fn() } }));
vi.mock("../utils/email", () => ({ sendEmail: vi.fn(async () => { throw new Error("No email is sent from tests"); }) }));
vi.mock("../utils/teamJobAccess", () => {
  const teamJobAccess = (record: Record<string, unknown> | null) => ({ listed: Boolean(record) });
  return { teamJobAccess,
    loadCompanyJobAccess: async (_id: string, record: Record<string, unknown> | null) => ({ record, access: teamJobAccess(record) }) };
});
vi.mock("../utils/companyJobTitle", async (importOriginal) => ({
  ...await importOriginal<typeof import("../utils/companyJobTitle")>(), companyJobTitleFor: async () => "Fold towels in the laundry" }));

const ft = await import("../utils/finalTerms");
const rec = await import("../utils/finalTermsRecord");
const lib = await import("../../client/src/lib/finalTerms");
const record = await import("../../client/src/lib/deploymentRecord");
const dr = await import("../utils/deploymentReviews");
const { sweepOutcomeQuestions } = await import("../utils/jobOutcomes");
const { OUTCOME_QUESTIONS_DUE_FIELD } = await import("../utils/dueSweep");

const state = sharedFakeFirestoreState;
const SITE_EMAIL = "site-secret@siteside.example", CO_EMAIL = "company@robo.example";
const CO = createHash("sha256").update(CO_EMAIL).digest("hex"), REQ = "req-1";
const DAY = 86_400_000;
const NOW = new Date("2026-12-10T10:00:00.000Z");
const GOOD = { startDate: "2026-12-14", endDate: "2027-01-10", robots: { count: 2, which: "Arm One" }, work: "Fold laundry",
  successRule: "Ten items a minute", siteProvides: ["power"], sitePays: { kind: "monthly", low: 1000, high: 1500, setUp: 200 }, afterPilot: "undecided" };
/** The agreed end of GOOD: the end of its end date. */
const END = Date.parse("2027-01-10T23:59:59.999Z");
const JOB_KEY = `inboundRequests/${REQ}`, INTRO_KEY = `inboundRequests/${REQ}/introductions/${CO}`;
const SITE_V = record.REVIEW_SITE_STATEMENT_VERSION, CO_V = record.REVIEW_COMPANY_STATEMENT_VERSION;

/** A job whose calendar questions are all behind it: nothing is due (`null`). */
function seed(introExtra: Record<string, unknown> = {}) {
  for (const key of [...state.docs.keys()]) if (key.startsWith("captureOutbox/")) state.docs.delete(key);
  state.docs.set(JOB_KEY, { requestId: REQ, contact: { email: SITE_EMAIL }, account_owner_uid: "uid-1",
    company_aliases: { [CO]: "A" }, site: { name: "Secret Plant", address: "1 Secret Street" }, [OUTCOME_QUESTIONS_DUE_FIELD]: null });
  state.docs.set(INTRO_KEY, { schemaVersion: 1, alias: "Company A", outcomes: [], ...introExtra });
  state.docs.set(`robotTeamAccess/${CO}`, { company: "Robo Co", email: CO_EMAIL, status: "approved", partnerRole: "deployment",
    termsAcceptance: currentTermsAcceptance(), termsAcceptedByUid: "uid-co" });
}
const intro = () => state.docs.get(INTRO_KEY) as Record<string, any>;
const job = () => state.docs.get(JOB_KEY) as Record<string, any>;
const outbox = () => [...state.docs.entries()].filter(([key]) => key.startsWith("captureOutbox/")).map(([key, row]) => ({ id: key, ...(row as any) }));
const reviewMail = () => outbox().filter(row => String(row.kind).startsWith("deployment_review"));
const at = (ms: number) => () => new Date(ms);

/** Terms sent and agreed under the given statements (`.2` by default); the outbox is cleared after. */
async function agreed(versions: "2" | "1" = "2", introExtra: Record<string, unknown> = {}) {
  seed(introExtra);
  const companyV = versions === "2" ? lib.FINAL_TERMS_COMPANY_STATEMENT_2_VERSION : lib.FINAL_TERMS_COMPANY_STATEMENT_VERSION;
  const siteV = versions === "2" ? lib.FINAL_TERMS_SITE_STATEMENT_2_VERSION : lib.FINAL_TERMS_SITE_STATEMENT_VERSION;
  expect((await ft.sendFinalTerms({ requestId: REQ, companyId: CO, terms: GOOD, statementVersion: companyV }, () => NOW)).ok).toBe(true);
  expect((await ft.answerFinalTerms({ requestId: REQ, alias: "Company A", n: 1, answer: { kind: "agree", statementVersion: siteV } }, () => NOW)).ok).toBe(true);
  for (const row of outbox()) state.docs.delete(row.id);
}
const stop = (side: "site" | "company", now = () => new Date("2026-12-20T10:00:00.000Z")) =>
  ft.markDeployment({ requestId: REQ, companyId: CO, side, state: "robot_stopped", ending: "early", stoppedReason: "cost" }, now);
const siteAnswer = (extra: Record<string, unknown> = {}, now = at(END + 1)) => dr.recordReview({ requestId: REQ, companyId: CO, side: "site",
  successRule: "partly", again: "no", statementVersion: SITE_V, ...extra } as any, now);
const companyAnswer = (extra: Record<string, unknown> = {}, now = at(END + 1)) => dr.recordReview({ requestId: REQ, companyId: CO, side: "company",
  again: "yes", statementVersion: CO_V, ...extra } as any, now);
const withdraw = () => state.docs.set(JOB_KEY, { ...job(), capture_withdrawal: { atIso: NOW.toISOString() } });

beforeEach(() => {
  state.docs.clear();
  logged.info.length = 0; logged.warn.length = 0; logged.error.length = 0;
  state.docs.set("automationCursors/job_outcome_questions_due_backfill", { complete_at_iso: NOW.toISOString() });
  vi.stubEnv("APP_URL", "https://app.example");
  vi.stubEnv("VITE_PUBLIC_APP_URL", "");
  vi.stubEnv("IS_PULL_REQUEST", "");
});
afterEach(() => vi.unstubAllEnvs());

describe("when the questions open", () => {
  it("not before any stopped mark and before the agreed end; open after either side's Stopped", async () => {
    for (const side of ["site", "company"] as const) {
      await agreed();
      expect(dr.reviewOpen(intro(), END - 1)).toBe(false);
      expect((await stop(side)).ok).toBe(true);
      expect(dr.reviewOpen(intro(), Date.parse("2026-12-20T10:00:00.000Z"))).toBe(true);
    }
  });

  it("open the millisecond after the agreed end, and not at it", async () => {
    await agreed();
    expect(dr.reviewOpen(intro(), END)).toBe(false);
    expect(dr.reviewOpen(intro(), END + 1)).toBe(true);
  });

  it("never open on a .1 agreement, after a Stopped mark or the end", async () => {
    await agreed("1");
    await stop("company");
    expect(dr.reviewOpen(intro(), END + 400 * DAY)).toBe(false);
    expect(await siteAnswer()).toEqual({ ok: false, reason: "not_open" });
  });

  it("not on a cancelled meeting", async () => {
    await agreed();
    state.docs.set(INTRO_KEY, { ...intro(), cancelledAtIso: NOW.toISOString() });
    expect(dr.reviewOpen(intro(), END + 1)).toBe(false);
  });
});

describe("recording an answer", () => {
  it("stores the site's answer with its statement version and time", async () => {
    await agreed();
    expect(await siteAnswer()).toEqual({ ok: true });
    expect(intro().deploymentReviews).toEqual({ site: { successRule: "partly", again: "no", atIso: new Date(END + 1).toISOString(), statementVersion: SITE_V } });
  });

  it("keeps the first answer: a second one by the same side is refused as answered", async () => {
    await agreed();
    await siteAnswer();
    const first = structuredClone(intro().deploymentReviews);
    expect(await siteAnswer({ successRule: "yes", again: "yes" }, at(END + DAY))).toEqual({ ok: false, reason: "answered" });
    expect(intro().deploymentReviews).toEqual(first);
    expect(await companyAnswer()).toEqual({ ok: true });
    expect(await companyAnswer({ again: "no" })).toEqual({ ok: false, reason: "answered" });
    expect(intro().deploymentReviews.company.again).toBe("yes");
  });

  it("refuses a company answer that carries a success-rule answer, and a site answer without one, as invalid", async () => {
    await agreed();
    expect(await companyAnswer({ successRule: "yes" })).toEqual({ ok: false, reason: "invalid" });
    expect(await siteAnswer({ successRule: undefined })).toEqual({ ok: false, reason: "invalid" });
    expect(await siteAnswer({ again: "maybe" })).toEqual({ ok: false, reason: "invalid" });
    expect(intro().deploymentReviews).toBeUndefined();
  });

  it("refuses a statement version that is not that side's", async () => {
    await agreed();
    expect(await siteAnswer({ statementVersion: CO_V })).toEqual({ ok: false, reason: "statement" });
    expect(await companyAnswer({ statementVersion: "deployment-review-company-2026-12-08.0" })).toEqual({ ok: false, reason: "statement" });
    expect(intro().deploymentReviews).toBeUndefined();
  });

  it("refuses a company's press under the 2026-12-09.1 words and stores one under the 2026-12-10.1 words with its version", async () => {
    await agreed();
    expect(CO_V).toBe("deployment-review-company-2026-12-10.1");
    expect(await companyAnswer({ statementVersion: "deployment-review-company-2026-12-09.1" })).toEqual({ ok: false, reason: "statement" });
    expect(intro().deploymentReviews).toBeUndefined();
    expect(await companyAnswer({ statementVersion: "deployment-review-company-2026-12-10.1" })).toEqual({ ok: true });
    expect(intro().deploymentReviews).toEqual({ company: { again: "yes", atIso: new Date(END + 1).toISOString(),
      statementVersion: "deployment-review-company-2026-12-10.1" } });
  });

  it("refuses an answer before the questions open", async () => {
    await agreed();
    expect(await siteAnswer({}, at(END))).toEqual({ ok: false, reason: "not_open" });
    expect(await companyAnswer({}, at(END))).toEqual({ ok: false, reason: "not_open" });
  });

  it("after the job is withdrawn: the site's answer is refused, the company's is stored", async () => {
    await agreed();
    withdraw();
    expect(await siteAnswer()).toEqual({ ok: false, reason: "withdrawn" });
    expect(await companyAnswer()).toEqual({ ok: true });
    expect(intro().deploymentReviews).toEqual({ company: { again: "yes", atIso: new Date(END + 1).toISOString(), statementVersion: CO_V } });
  });

  it("logs nothing that carries an answer", async () => {
    await agreed();
    await siteAnswer();
    await companyAnswer();
    expect(JSON.stringify([logged.info, logged.warn, logged.error])).not.toMatch(/again/);
  });
});

describe("what each side's page gets", () => {
  const views = async (nowMs: number) => {
    const companyView = dr.reviewViewFor(intro(), "company", nowMs), siteView = dr.reviewViewFor(intro(), "site", nowMs);
    const companyPage = (await ft.companyFinalTermsFor(REQ, CO, nowMs)).finalTerms!;
    const sitePage = rec.siteFinalTermsOf(intro(), lib.FINAL_TERMS_SITE_STATEMENT_2_VERSION, nowMs)!;
    expect(companyPage.review).toEqual(companyView);
    expect(sitePage.review).toEqual(siteView);
    for (const json of [JSON.stringify(companyView), JSON.stringify(siteView), JSON.stringify(companyPage), JSON.stringify(sitePage)])
      expect(json).not.toContain("again");
    return { companyView, siteView };
  };

  it("never carries the again answer, and shows the site's success-rule answer to the company only once revealed", async () => {
    await agreed();
    const before = await views(END - 1);
    expect(before.companyView).toEqual({ open: false, answered: false });
    expect(before.siteView).toEqual({ open: false, answered: false });
    // The site answered only.
    await siteAnswer();
    const siteOnly = await views(END + 2);
    expect(siteOnly.siteView).toEqual({ open: true, answered: true, answeredAtIso: new Date(END + 1).toISOString(), siteSuccessRule: "partly" });
    expect(siteOnly.companyView).toEqual({ open: true, answered: false });
    // Fourteen days after the site's answer, the company sees it without answering.
    const later = await views(END + 1 + 14 * DAY);
    expect(later.companyView).toEqual({ open: true, answered: false, siteSuccessRule: "partly" });
    expect((await views(END + 14 * DAY)).companyView).not.toHaveProperty("siteSuccessRule");
    // Both answered: revealed at once.
    await companyAnswer({}, at(END + 3));
    const both = await views(END + 3);
    expect(both.companyView).toEqual({ open: true, answered: true, answeredAtIso: new Date(END + 3).toISOString(), siteSuccessRule: "partly" });
    expect(both.siteView).toEqual({ open: true, answered: true, answeredAtIso: new Date(END + 1).toISOString(), siteSuccessRule: "partly" });
  });

  it("carry no review before terms are agreed", async () => {
    seed();
    await ft.sendFinalTerms({ requestId: REQ, companyId: CO, terms: GOOD, statementVersion: lib.FINAL_TERMS_COMPANY_STATEMENT_2_VERSION }, () => NOW);
    expect(rec.siteFinalTermsOf(intro(), lib.FINAL_TERMS_SITE_STATEMENT_2_VERSION, END + 1)).not.toHaveProperty("review");
    expect((await ft.companyFinalTermsFor(REQ, CO, END + 1)).finalTerms).not.toHaveProperty("review");
  });
});

describe("How did the deployment go? (the email)", () => {
  it("a company's Stopped mark emails the site once; a second Stopped mark emails nobody", async () => {
    await agreed();
    expect((await stop("company")).ok).toBe(true);
    const mail = reviewMail();
    expect(mail).toHaveLength(1);
    expect(mail[0]).toMatchObject({ kind: "deployment_review_site", to: SITE_EMAIL, subject: "How did the deployment go?" });
    expect(mail[0].body).toContain("Robo Co");
    expect(mail[0].body).toContain("Fold towels in the laundry");
    expect(mail[0].body).toContain("https://app.example");
    expect(JSON.stringify(mail[0])).not.toMatch(/1000|1500|\$|price|pilot|again/i);
    expect(intro().reviewAskedAtIso).toEqual({ site: "2026-12-20T10:00:00.000Z" });
    expect((await stop("company", () => new Date("2026-12-21T10:00:00.000Z"))).ok).toBe(true);
    expect(reviewMail()).toHaveLength(1);
  });

  it("a site's Stopped mark emails the company, naming nothing of the site", async () => {
    await agreed();
    expect((await stop("site")).ok).toBe(true);
    const mail = reviewMail();
    expect(mail).toHaveLength(1);
    expect(mail[0]).toMatchObject({ kind: "deployment_review_company", to: CO_EMAIL, subject: "How did the deployment go?" });
    expect(mail[0].body).toContain("the site");
    expect(mail[0].body).toContain("Fold towels in the laundry");
    expect(JSON.stringify(mail[0])).not.toMatch(/Secret|siteside|1000|1500|\$|price|pilot|again/i);
  });

  it("no email on a .1 agreement's Stopped mark", async () => {
    await agreed("1");
    expect((await stop("company")).ok).toBe(true);
    expect(reviewMail()).toHaveLength(0);
    expect(intro()).not.toHaveProperty("reviewAskedAtIso");
  });

  it("the sweep at the agreed end emails each side not yet asked and not yet answered, once", async () => {
    await agreed();
    expect(job()[OUTCOME_QUESTIONS_DUE_FIELD]).toBe(END);
    // Before the end, the job is not read.
    await sweepOutcomeQuestions({ now: new Date(END - 1) });
    expect(reviewMail()).toHaveLength(0);
    await sweepOutcomeQuestions({ now: new Date(END + 1) });
    expect(reviewMail().map(row => row.kind).sort()).toEqual(["deployment_review_company", "deployment_review_site"]);
    expect(job()[OUTCOME_QUESTIONS_DUE_FIELD]).toBeNull();
    state.docs.set(JOB_KEY, { ...job(), [OUTCOME_QUESTIONS_DUE_FIELD]: END + 2 });
    await sweepOutcomeQuestions({ now: new Date(END + 3) });
    expect(reviewMail()).toHaveLength(2);
  });

  it("the sweep skips a side already asked after a Stopped mark, and a side that already answered", async () => {
    await agreed();
    await stop("company");
    await siteAnswer({}, at(Date.parse("2026-12-21T10:00:00.000Z")));
    for (const row of outbox()) state.docs.delete(row.id);
    await sweepOutcomeQuestions({ now: new Date(END + 1) });
    expect(reviewMail().map(row => row.kind)).toEqual(["deployment_review_company"]);
  });

  it("a withdrawn job queues none, from a Stopped mark or the sweep", async () => {
    await agreed();
    withdraw();
    expect((await stop("company")).ok).toBe(true);
    await sweepOutcomeQuestions({ now: new Date(END + 1) });
    expect(reviewMail()).toHaveLength(0);
    expect(intro()).not.toHaveProperty("reviewAskedAtIso");
  });

  it("sends none to a suppressed address and none in a preview, and records no ask", async () => {
    await agreed();
    state.docs.set(`email_suppressions/${SITE_EMAIL}`, { global_suppressed: true });
    await stop("company");
    expect(reviewMail()).toHaveLength(0);
    vi.stubEnv("IS_PULL_REQUEST", "true");
    await dr.askForReview({ requestId: REQ, companyId: CO, side: "company" }, at(END + 1));
    expect(reviewMail()).toHaveLength(0);
    expect(intro()).not.toHaveProperty("reviewAskedAtIso");
  });
});

describe("after a stop and a resume, only the current stop is read", () => {
  const AGREEMENT_KEY = `deploymentAgreements/${REQ}_${CO}`;
  const mark = (side: "site" | "company", state: "robot_working" | "robot_stopped", iso: string, extra: Record<string, unknown> = {}) =>
    ft.markDeployment({ requestId: REQ, companyId: CO, side, state, ...extra } as any, () => new Date(iso));
  const status = (nowMs = Date.parse("2026-12-28T12:00:00.000Z")) => ft.deploymentStatusOf(state.docs.get(AGREEMENT_KEY) as Record<string, unknown>,
    rec.deploymentMarksOf(intro()), { endMs: END, nowMs });

  it("(A) the site stops, the company presses Doing the job: the questions close and the status is Doing the job", async () => {
    await agreed();
    expect((await stop("site")).ok).toBe(true);
    expect(dr.reviewOpen(intro(), Date.parse("2026-12-20T10:00:00.000Z"))).toBe(true);
    expect((await mark("company", "robot_working", "2026-12-21T10:00:00.000Z")).ok).toBe(true);
    expect(dr.reviewOpen(intro(), Date.parse("2026-12-21T10:00:00.000Z"))).toBe(false);
    expect(dr.reviewViewFor(intro(), "company", Date.parse("2026-12-21T10:00:00.000Z")).open).toBe(false);
    expect(status()).toEqual({ status: "doing_the_job", recorded: [] });
    expect((await companyAnswer({}, at(Date.parse("2026-12-21T11:00:00.000Z"))))).toEqual({ ok: false, reason: "not_open" });
  });

  it("(B) then the company alone stops with It ran its agreed length: the site's reason from the first stop is not read", async () => {
    await agreed();
    await mark("site", "robot_stopped", "2026-12-20T10:00:00.000Z", { ending: "early", stoppedReason: "broke_down" });
    await mark("company", "robot_working", "2026-12-21T10:00:00.000Z");
    await mark("company", "robot_stopped", "2026-12-28T10:00:00.000Z", { ending: "agreed_length" });
    expect(status()).toEqual({ status: "stopped", recorded: ["The company recorded: It ran its agreed length."] });
  });

  it("(C) stop, ask, resume, stop again: a second ask is queued under a different key and nothing throws", async () => {
    await agreed();
    await mark("company", "robot_stopped", "2026-12-20T10:00:00.000Z", { ending: "early" });
    expect(reviewMail()).toHaveLength(1);
    await mark("company", "robot_working", "2026-12-21T10:00:00.000Z");
    expect(intro().reviewAskedAtIso ?? {}).not.toHaveProperty("site");
    await mark("company", "robot_stopped", "2026-12-28T10:00:00.000Z", { ending: "early" });
    const mail = reviewMail();
    expect(mail.map(row => row.kind)).toEqual(["deployment_review_site", "deployment_review_site"]);
    expect(new Set(mail.map(row => row.id)).size).toBe(2);
    expect(intro().reviewAskedAtIso).toEqual({ site: "2026-12-28T10:00:00.000Z" });
    expect(logged.warn).toEqual([]);
    // The sweep at the agreed end asks the company, which was never asked, and nothing else; nothing throws there either.
    await sweepOutcomeQuestions({ now: new Date(END + 1) });
    expect(reviewMail().map(row => row.kind).sort()).toEqual(["deployment_review_company", "deployment_review_site", "deployment_review_site"]);
    expect(logged.warn).toEqual([]);
  });

  it("a side asked and not answered is asked again at the agreed end after a resume, even when the job's due time had gone", async () => {
    await agreed();
    await mark("company", "robot_stopped", "2026-12-20T10:00:00.000Z", { ending: "early" });
    await dr.askForReview({ requestId: REQ, companyId: CO, side: "company" }, at(Date.parse("2026-12-20T11:00:00.000Z")));
    expect(reviewMail()).toHaveLength(2);
    state.docs.set(JOB_KEY, { ...job(), [OUTCOME_QUESTIONS_DUE_FIELD]: null });
    await mark("site", "robot_working", "2026-12-21T10:00:00.000Z");
    expect(job()[OUTCOME_QUESTIONS_DUE_FIELD]).toBe(END);
    await sweepOutcomeQuestions({ now: new Date(END + 1) });
    expect(reviewMail()).toHaveLength(4);
  });

  it("(D) a side that answered during the first stop keeps its answer and is not asked again", async () => {
    await agreed();
    await mark("company", "robot_stopped", "2026-12-20T10:00:00.000Z", { ending: "early" });
    expect((await siteAnswer({}, at(Date.parse("2026-12-20T12:00:00.000Z")))).ok).toBe(true);
    await mark("company", "robot_working", "2026-12-21T10:00:00.000Z");
    expect(intro().reviewAskedAtIso).toEqual({ site: "2026-12-20T10:00:00.000Z" });
    await mark("company", "robot_stopped", "2026-12-28T10:00:00.000Z", { ending: "early" });
    await sweepOutcomeQuestions({ now: new Date(END + 1) });
    expect(reviewMail().map(row => row.kind).sort()).toEqual(["deployment_review_company", "deployment_review_site"]);
    expect(intro().deploymentReviews.site).toMatchObject({ successRule: "partly", atIso: "2026-12-20T12:00:00.000Z" });
  });

  it("(E) a queued ask is not sent after the side answered, after the questions closed, or after the job is withdrawn", async () => {
    const { PROBLEM_SITE_EMAIL_KIND } = await import("../utils/deploymentProblems");
    const queued = async () => {
      await agreed();
      await mark("company", "robot_stopped", "2026-12-20T10:00:00.000Z", { ending: "early" });
      const [row] = reviewMail();
      expect(await dr.deploymentEmailIsCurrent(row)).toBe(true);
      return row;
    };
    let row = await queued();
    await siteAnswer({}, at(Date.parse("2026-12-20T12:00:00.000Z")));
    expect(await dr.deploymentEmailIsCurrent(row)).toBe(false);
    row = await queued();
    await mark("company", "robot_working", "2026-12-21T10:00:00.000Z");
    expect(await dr.deploymentEmailIsCurrent(row)).toBe(false);
    row = await queued();
    withdraw();
    expect(await dr.deploymentEmailIsCurrent(row)).toBe(false);
    // A problem's email: not after the job is withdrawn; every other kind is left to its own checks.
    await agreed();
    const problem = { kind: PROBLEM_SITE_EMAIL_KIND, requestId: REQ, idempotencyKey: `${PROBLEM_SITE_EMAIL_KIND}:${REQ}:${CO}:p1` };
    expect(await dr.deploymentEmailIsCurrent(problem)).toBe(true);
    withdraw();
    expect(await dr.deploymentEmailIsCurrent(problem)).toBe(false);
    expect(await dr.deploymentEmailIsCurrent({ kind: "final_terms_site", requestId: REQ, idempotencyKey: "x" })).toBe(true);
  });

  it("the outbox runs the check before it sends", async () => {
    const { readFileSync } = await import("node:fs");
    const source = readFileSync(new URL("../utils/captureOutbox.ts", import.meta.url), "utf8");
    expect(source).toMatch(/deploymentEmailIsCurrent\(entry, tx\)/);
    expect(source).toMatch(/\|\| !currentDeploymentEmail/);
  });
});

describe("the sweep reads the job again at the agreed end", () => {
  it("agreeing .2 terms on day 100 after the meeting sets the job's due time to the agreed end", async () => {
    seed({ requestedAtIso: new Date(NOW.getTime() - 100 * DAY).toISOString() });
    await ft.sendFinalTerms({ requestId: REQ, companyId: CO, terms: GOOD, statementVersion: lib.FINAL_TERMS_COMPANY_STATEMENT_2_VERSION }, () => NOW);
    expect((await ft.answerFinalTerms({ requestId: REQ, alias: "Company A", n: 1,
      answer: { kind: "agree", statementVersion: lib.FINAL_TERMS_SITE_STATEMENT_2_VERSION } }, () => NOW)).ok).toBe(true);
    expect(job()[OUTCOME_QUESTIONS_DUE_FIELD]).toBe(END);
  });

  it("keeps an earlier due time, and writes none for .1 terms", async () => {
    seed();
    state.docs.set(JOB_KEY, { ...job(), [OUTCOME_QUESTIONS_DUE_FIELD]: END - DAY });
    await ft.sendFinalTerms({ requestId: REQ, companyId: CO, terms: GOOD, statementVersion: lib.FINAL_TERMS_COMPANY_STATEMENT_2_VERSION }, () => NOW);
    await ft.answerFinalTerms({ requestId: REQ, alias: "Company A", n: 1, answer: { kind: "agree", statementVersion: lib.FINAL_TERMS_SITE_STATEMENT_2_VERSION } }, () => NOW);
    expect(job()[OUTCOME_QUESTIONS_DUE_FIELD]).toBe(END - DAY);
    seed();
    await ft.sendFinalTerms({ requestId: REQ, companyId: CO, terms: GOOD, statementVersion: lib.FINAL_TERMS_COMPANY_STATEMENT_VERSION }, () => NOW);
    await ft.answerFinalTerms({ requestId: REQ, alias: "Company A", n: 1, answer: { kind: "agree", statementVersion: lib.FINAL_TERMS_SITE_STATEMENT_VERSION } }, () => NOW);
    expect(job()[OUTCOME_QUESTIONS_DUE_FIELD]).toBeNull();
  });
});

describe("the two review routes", () => {
  let server: Server;
  let base = "";
  beforeEach(async () => {
    const [{ default: briefRouter }, { default: worldsRouter }] = await Promise.all([import("../routes/site-task-brief"), import("../routes/site-worlds")]);
    const app = express();
    app.use(express.json());
    app.use("/api/site-task-brief", briefRouter);
    app.use("/api/site-worlds", worldsRouter);
    server = createServer(app);
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", () => resolve()));
    const address = server.address();
    base = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
  });
  afterEach(async () => { await new Promise<void>(resolve => server.close(() => resolve())); });
  const CSRF = { "content-type": "application/json", cookie: "csrf_token=p-test", "x-csrf-token": "p-test" };
  const post = (path: string, body: unknown) => fetch(`${base}${path}`, { method: "POST",
    headers: path.startsWith("/api/site-worlds") ? { ...CSRF, authorization: "Bearer company" } : CSRF, body: JSON.stringify(body) });
  const siteToken = async () => {
    const { createCaptureUploadToken } = await import("../utils/captureUploadToken");
    return createCaptureUploadToken({ requestId: REQ, captureId: `walkthrough-${REQ}`, sceneId: `site-${REQ}`, scope: "owner" });
  };
  const paths = async () => ({ site: `/api/site-task-brief/${await siteToken()}/final-terms/review`, company: `/api/site-worlds/jobs/${REQ}/deployment-review` });

  it("record each side's answer and answer { review } without the again answer", async () => {
    await agreed();
    await stop("company", () => new Date());
    const { site, company } = await paths();
    const fromSite = await post(site, { alias: "A", successRule: "yes", again: "no", statementVersion: SITE_V });
    expect(fromSite.status).toBe(200);
    const siteText = await fromSite.text();
    expect(JSON.parse(siteText)).toEqual({ review: { open: true, answered: true, answeredAtIso: expect.any(String), siteSuccessRule: "yes" } });
    expect(siteText).not.toContain("again");
    const fromCompany = await post(company, { again: "yes", statementVersion: CO_V });
    expect(fromCompany.status).toBe(200);
    const companyText = await fromCompany.text();
    expect(JSON.parse(companyText)).toEqual({ review: { open: true, answered: true, answeredAtIso: expect.any(String), siteSuccessRule: "yes" } });
    expect(companyText).not.toContain("again");
    expect(intro().deploymentReviews.site.again).toBe("no");
  });

  it("refuse an unknown field or a missing answer with 400, and a refusal with 409, its code and reason", async () => {
    await agreed();
    const { site, company } = await paths();
    for (const body of [{ again: "yes", statementVersion: SITE_V }, { alias: "A", successRule: "yes", again: "yes", statementVersion: SITE_V, extra: 1 },
      { alias: "A", successRule: "sure", again: "yes", statementVersion: SITE_V }])
      expect((await post(site, body)).status).toBe(400);
    for (const body of [{ again: "yes", statementVersion: CO_V, successRule: "yes" }, { statementVersion: CO_V }, { again: "maybe", statementVersion: CO_V }])
      expect((await post(company, body)).status).toBe(400);
    const notOpen = await post(site, { alias: "A", successRule: "yes", again: "yes", statementVersion: SITE_V });
    expect(notOpen.status).toBe(409);
    expect(await notOpen.json()).toMatchObject({ code: "deployment_review_refused", reason: "not_open" });
    const wrong = await post(company, { again: "yes", statementVersion: SITE_V });
    expect(wrong.status).toBe(409);
    expect(await wrong.json()).toMatchObject({ code: "deployment_review_refused", reason: "statement" });
    // A page loaded before 2026-12-10.1 sends the 2026-12-09.1 id and is told to reload, as for any changed wording.
    const stale = await post(company, { again: "yes", statementVersion: "deployment-review-company-2026-12-09.1" });
    expect(stale.status).toBe(409);
    expect(await stale.json()).toMatchObject({ code: "deployment_review_refused", reason: "statement",
      error: "The wording on this page has changed. Reload the page, read it, then press again." });
    expect(intro().deploymentReviews).toBeUndefined();
  });
});
