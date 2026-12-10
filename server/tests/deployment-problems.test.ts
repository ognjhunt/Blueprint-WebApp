// @vitest-environment node
/**
 * Problems on an agreed deployment (spec 2026-12-09, "Problems"): either side reports one once terms are agreed, the
 * other side presses "We're on it", either side marks it fixed. A report emails the other side once (no amount, nothing
 * of the site the company does not hold); the two presses after it email nobody. The real transactions against the fake
 * Firestore, as `final-terms.test.ts` runs them.
 */
import { createHash } from "node:crypto";
import { createServer, type Server } from "node:http";
import express from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState } from "./helpers/fake-firestore";
import { currentTermsAcceptance } from "./helpers/sharedJob";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, FAKE_FIELD_DELETE } = await import("./helpers/fake-firestore");
  return { default: { firestore: { FieldValue: { serverTimestamp: () => "SERVER_TIMESTAMP", delete: () => FAKE_FIELD_DELETE } } },
    dbAdmin: sharedFakeFirestore, authAdmin: null, storageAdmin: null };
});
// The company's account: a request with the company's bearer is signed in as its verified address.
vi.mock("../middleware/verifyFirebaseToken", () => ({ default: (req: express.Request, res: express.Response, next: () => void) => {
  res.locals.firebaseUser = req.headers.authorization === "Bearer company" ? { uid: "uid-co", email: "company@robo.example", email_verified: true } : undefined;
  next();
} }));
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock("../utils/email", () => ({ sendEmail: vi.fn(async () => { throw new Error("No email is sent from tests"); }) }));
vi.mock("../utils/teamJobAccess", () => {
  const teamJobAccess = (record: Record<string, unknown> | null) => ({ listed: Boolean(record) });
  return { teamJobAccess,
    loadCompanyJobAccess: async (_id: string, record: Record<string, unknown> | null) => ({ record, access: teamJobAccess(record) }) };
});

const ft = await import("../utils/finalTerms");
const rec = await import("../utils/finalTermsRecord");
const lib = await import("../../client/src/lib/finalTerms");
const dp = await import("../utils/deploymentProblems");

const state = sharedFakeFirestoreState;
const SITE_EMAIL = "site-secret@siteside.example", CO_EMAIL = "company@robo.example";
/** The company's id is its access record's, so the company route resolves it from the signed-in address. */
const CO = createHash("sha256").update(CO_EMAIL).digest("hex"), REQ = "req-1";
const NOW = new Date("2026-12-10T10:00:00.000Z");
const GOOD = { startDate: "2026-12-14", endDate: "2027-01-10", robots: { count: 2, which: "Arm One" }, work: "Fold laundry",
  successRule: "Ten items a minute", siteProvides: ["power"], sitePays: { kind: "monthly", low: 1000, high: 1500, setUp: 200 }, afterPilot: "undecided" };
const JOB_KEY = `inboundRequests/${REQ}`, INTRO_KEY = `inboundRequests/${REQ}/introductions/${CO}`;

function seed() {
  state.docs.set(JOB_KEY, { requestId: REQ, contact: { email: SITE_EMAIL }, account_owner_uid: "uid-1",
    company_aliases: { [CO]: "A" }, site: { name: "Secret Plant", address: "1 Secret Street" } });
  state.docs.set(INTRO_KEY, { schemaVersion: 1, alias: "Company A", outcomes: [] });
  state.docs.set(`robotTeamAccess/${CO}`, { company: "Robo Co", email: CO_EMAIL, status: "approved", partnerRole: "deployment",
    termsAcceptance: currentTermsAcceptance(), termsAcceptedByUid: "uid-co" });
}
const intro = () => state.docs.get(INTRO_KEY) as Record<string, any>;
const outbox = () => [...state.docs.entries()].filter(([key]) => key.startsWith("captureOutbox/")).map(([key, row]) => ({ id: key, ...(row as any) }));
const problemMail = () => outbox().filter(row => String(row.kind).startsWith("deployment_problem"));
/** Terms sent and agreed under the first statements: problems need no `.2`. */
async function agreed() {
  seed();
  expect((await ft.sendFinalTerms({ requestId: REQ, companyId: CO, terms: GOOD, statementVersion: lib.FINAL_TERMS_COMPANY_STATEMENT_VERSION }, () => NOW)).ok).toBe(true);
  expect((await ft.answerFinalTerms({ requestId: REQ, alias: "Company A", n: 1,
    answer: { kind: "agree", statementVersion: lib.FINAL_TERMS_SITE_STATEMENT_VERSION } }, () => NOW)).ok).toBe(true);
  for (const row of outbox()) state.docs.delete(row.id);
}
const at = (iso: string) => () => new Date(iso);
const report = (side: "site" | "company", extra: Record<string, unknown> = {}, now = () => NOW) =>
  dp.reportProblem({ requestId: REQ, companyId: CO, side, kind: "stopped", ...extra } as any, now);
const seen = (side: "site" | "company", problemId: string, now = () => NOW) => dp.markProblemSeen({ requestId: REQ, companyId: CO, side, problemId }, now);
const fixed = (side: "site" | "company", problemId: string, now = () => NOW) => dp.markProblemFixed({ requestId: REQ, companyId: CO, side, problemId }, now);
const firstId = async (side: "site" | "company" = "company") => {
  const result = await report(side);
  if (!result.ok) throw new Error(result.reason);
  return result.problems[0].id;
};

beforeEach(() => {
  state.docs.clear();
  vi.stubEnv("APP_URL", "https://app.example");
  vi.stubEnv("VITE_PUBLIC_APP_URL", "");
  vi.stubEnv("IS_PULL_REQUEST", "");
});
afterEach(() => vi.unstubAllEnvs());

describe("reporting a problem", () => {
  it("is refused before terms are agreed, and with no meeting", async () => {
    seed();
    expect(await report("company")).toEqual({ ok: false, reason: "not_agreed" });
    expect(await ft.sendFinalTerms({ requestId: REQ, companyId: CO, terms: GOOD, statementVersion: lib.FINAL_TERMS_COMPANY_STATEMENT_VERSION }, () => NOW)).toMatchObject({ ok: true });
    expect(await report("site")).toEqual({ ok: false, reason: "not_agreed" });
    state.docs.set(INTRO_KEY, { ...intro(), cancelledAtIso: NOW.toISOString() });
    expect(await report("company")).toEqual({ ok: false, reason: "not_met" });
    state.docs.delete(INTRO_KEY);
    expect(await report("company")).toEqual({ ok: false, reason: "not_met" });
    expect(intro()).toBeUndefined();
  });

  it("by the company stores the report with a generated id and emails the site once, with no amount and the site's link", async () => {
    await agreed();
    const result = await report("company", { note: "  Arm froze at noon  " });
    expect(result.ok).toBe(true);
    const stored = intro().problems;
    expect(stored).toHaveLength(1);
    expect(stored[0]).toEqual({ id: expect.any(String), by: "company", kind: "stopped", note: "Arm froze at noon", atIso: NOW.toISOString() });
    expect(stored[0].id.length).toBeGreaterThan(0);
    expect(result).toEqual({ ok: true, problems: stored });
    const mail = problemMail();
    expect(mail).toHaveLength(1);
    expect(mail[0]).toMatchObject({ kind: "deployment_problem_site", to: SITE_EMAIL, subject: "A problem was reported on your deployment" });
    expect(mail[0].body).toContain("Robo Co");
    expect(mail[0].body).toContain("The robot stopped");
    expect(mail[0].body).toContain("Arm froze at noon");
    expect(mail[0].body).toContain("https://app.example");
    expect(JSON.stringify(mail[0])).not.toMatch(/1000|1500|\$|price|pilot/i);
  });

  it("by the site emails the company, naming nothing of the site, and leaves an empty note out", async () => {
    await agreed();
    expect((await report("site", { kind: "damage", note: "   " })).ok).toBe(true);
    expect(intro().problems[0]).toEqual({ id: expect.any(String), by: "site", kind: "damage", atIso: NOW.toISOString() });
    const mail = problemMail();
    expect(mail).toHaveLength(1);
    expect(mail[0]).toMatchObject({ kind: "deployment_problem_company", to: CO_EMAIL, subject: "A problem was reported on your deployment" });
    expect(mail[0].body).toContain("The site reported");
    expect(mail[0].body).toContain("It damaged something");
    expect(JSON.stringify(mail[0])).not.toMatch(/Secret|siteside|1000|1500|\$|price|pilot/i);
  });

  it("refuses a note over 300 characters and keeps one of exactly 300", async () => {
    await agreed();
    expect(await report("company", { note: "x".repeat(301) })).toEqual({ ok: false, reason: "invalid" });
    expect(await report("company", { kind: "aliens" })).toEqual({ ok: false, reason: "invalid" });
    expect(intro().problems).toBeUndefined();
    expect(problemMail()).toHaveLength(0);
    expect((await report("company", { note: "y".repeat(300) })).ok).toBe(true);
  });

  it("refuses the 31st report", async () => {
    await agreed();
    for (let i = 0; i < 30; i += 1) expect((await report(i % 2 ? "site" : "company", {}, at(`2026-12-10T10:${String(i).padStart(2, "0")}:00.000Z`))).ok).toBe(true);
    expect(await report("company")).toEqual({ ok: false, reason: "full" });
    expect(intro().problems).toHaveLength(30);
  });

  it("is not refused because a side said it is not going ahead", async () => {
    await agreed();
    state.docs.set(INTRO_KEY, { ...intro(), outcomes: [...intro().outcomes, { by: "company", state: "not_going_ahead", atIso: NOW.toISOString(), source: "page" }] });
    expect((await report("company")).ok).toBe(true);
  });

  it("after the job is withdrawn: the site's report is refused, the company's is stored and emails nobody", async () => {
    await agreed();
    state.docs.set(JOB_KEY, { ...(state.docs.get(JOB_KEY) as object), capture_withdrawal: { atIso: NOW.toISOString() } });
    expect(await report("site")).toEqual({ ok: false, reason: "withdrawn" });
    expect((await report("company")).ok).toBe(true);
    expect(intro().problems).toHaveLength(1);
    expect(problemMail()).toHaveLength(0);
  });

  it("sends no email to a suppressed address, and none in a preview, and still stores the report", async () => {
    await agreed();
    state.docs.set(`email_suppressions/${SITE_EMAIL}`, { global_suppressed: true });
    expect((await report("company")).ok).toBe(true);
    state.docs.delete(`email_suppressions/${SITE_EMAIL}`);
    vi.stubEnv("IS_PULL_REQUEST", "true");
    expect((await report("company", {}, at("2026-12-10T11:00:00.000Z"))).ok).toBe(true);
    expect(intro().problems).toHaveLength(2);
    expect(problemMail()).toHaveLength(0);
  });
});

describe("We're on it, and fixed", () => {
  it("the side that did not report sets seenAtIso once; a second press keeps the first time and emails nobody", async () => {
    await agreed();
    const id = await firstId("company");
    const mailBefore = outbox().length;
    expect(await seen("site", id, at("2026-12-10T12:00:00.000Z"))).toMatchObject({ ok: true });
    expect(intro().problems[0].seenAtIso).toBe("2026-12-10T12:00:00.000Z");
    expect(await seen("site", id, at("2026-12-11T12:00:00.000Z"))).toMatchObject({ ok: true });
    expect(intro().problems[0].seenAtIso).toBe("2026-12-10T12:00:00.000Z");
    expect(outbox()).toHaveLength(mailBefore);
  });

  it("is refused to the side that reported", async () => {
    await agreed();
    const id = await firstId("company");
    expect(await seen("company", id)).toEqual({ ok: false, reason: "own_report" });
    expect(intro().problems[0]).not.toHaveProperty("seenAtIso");
  });

  it("either side marks it fixed once; a second fix by the other side changes nothing and emails nobody", async () => {
    await agreed();
    const id = await firstId("company");
    const mailBefore = outbox().length;
    const result = await fixed("company", id, at("2026-12-10T13:00:00.000Z"));
    expect(result.ok && result.problems[0]).toMatchObject({ fixedAtIso: "2026-12-10T13:00:00.000Z", fixedBy: "company" });
    expect(await fixed("site", id, at("2026-12-11T13:00:00.000Z"))).toMatchObject({ ok: true });
    expect(intro().problems[0]).toMatchObject({ fixedAtIso: "2026-12-10T13:00:00.000Z", fixedBy: "company" });
    expect(outbox()).toHaveLength(mailBefore);
  });

  it("answers not_found for an unknown problem", async () => {
    await agreed();
    await firstId("company");
    expect(await seen("site", "nope")).toEqual({ ok: false, reason: "not_found" });
    expect(await fixed("site", "nope")).toEqual({ ok: false, reason: "not_found" });
  });

  it("refuses the site's presses after its job is withdrawn, not the company's", async () => {
    await agreed();
    const id = await firstId("site");
    state.docs.set(JOB_KEY, { ...(state.docs.get(JOB_KEY) as object), capture_withdrawal: { atIso: NOW.toISOString() } });
    expect(await fixed("site", id)).toEqual({ ok: false, reason: "withdrawn" });
    expect(await seen("company", id)).toMatchObject({ ok: true });
    expect(await fixed("company", id)).toMatchObject({ ok: true });
  });
});

describe("both sides' views", () => {
  it("carry problems: [] once terms are agreed on an introduction with no problems field, and none before", async () => {
    seed();
    await ft.sendFinalTerms({ requestId: REQ, companyId: CO, terms: GOOD, statementVersion: lib.FINAL_TERMS_COMPANY_STATEMENT_VERSION }, () => NOW);
    expect(rec.siteFinalTermsOf(intro(), lib.FINAL_TERMS_SITE_STATEMENT_VERSION)).not.toHaveProperty("problems");
    expect((await ft.companyFinalTermsFor(REQ, CO)).finalTerms).not.toHaveProperty("problems");
    await ft.answerFinalTerms({ requestId: REQ, alias: "Company A", n: 1, answer: { kind: "agree", statementVersion: lib.FINAL_TERMS_SITE_STATEMENT_VERSION } }, () => NOW);
    expect(intro()).not.toHaveProperty("problems");
    expect(rec.siteFinalTermsOf(intro(), lib.FINAL_TERMS_SITE_STATEMENT_VERSION)!.problems).toEqual([]);
    expect((await ft.companyFinalTermsFor(REQ, CO)).finalTerms!.problems).toEqual([]);
  });

  it("carry the stored problems, oldest first", async () => {
    await agreed();
    await report("site", { kind: "damage" }, at("2026-12-10T12:00:00.000Z"));
    await report("company", { note: "Arm froze" }, at("2026-12-10T11:00:00.000Z"));
    const site = rec.siteFinalTermsOf(intro(), lib.FINAL_TERMS_SITE_STATEMENT_VERSION)!.problems!;
    expect(site.map(problem => problem.kind)).toEqual(["stopped", "damage"]);
    expect((await ft.companyFinalTermsFor(REQ, CO)).finalTerms!.problems).toEqual(site);
  });
});

describe("the two problem routes", () => {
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

  it("report from the site, We're on it and fixed from the company, each answering { problems }", async () => {
    await agreed();
    const sitePath = `/api/site-task-brief/${await siteToken()}/final-terms/problem`, companyPath = `/api/site-worlds/jobs/${REQ}/deployment-problem`;
    const reported = await post(sitePath, { alias: "A", action: "report", kind: "safety", note: "Too close to the aisle" });
    expect(reported.status).toBe(200);
    const { problems } = await reported.json();
    expect(problems).toEqual([expect.objectContaining({ by: "site", kind: "safety", note: "Too close to the aisle" })]);
    const onIt = await post(companyPath, { action: "seen", problemId: problems[0].id });
    expect(onIt.status).toBe(200);
    expect((await onIt.json()).problems[0].seenAtIso).toBeTruthy();
    const done = await post(companyPath, { action: "fixed", problemId: problems[0].id });
    expect((await done.json()).problems[0].fixedBy).toBe("company");
    expect((await post(sitePath, { alias: "A", action: "seen", problemId: problems[0].id })).status).toBe(409);
  });

  it("refuse an unknown kind, an unknown field or a missing problem id with 400; a refusal with 409 and its reason", async () => {
    seed();
    const sitePath = `/api/site-task-brief/${await siteToken()}/final-terms/problem`, companyPath = `/api/site-worlds/jobs/${REQ}/deployment-problem`;
    for (const body of [{ action: "report", kind: "aliens" }, { action: "report" }, { action: "seen" }, { action: "report", kind: "stopped", extra: 1 },
      { action: "report", kind: "stopped", note: "z".repeat(301) }]) {
      expect((await post(sitePath, { alias: "A", ...body })).status).toBe(400);
      expect((await post(companyPath, body)).status).toBe(400);
    }
    const site = await post(sitePath, { alias: "A", action: "report", kind: "stopped" });
    expect(site.status).toBe(409);
    expect(await site.json()).toMatchObject({ code: "final_terms_refused", reason: "not_agreed" });
    const company = await post(companyPath, { action: "report", kind: "stopped" });
    expect(company.status).toBe(409);
    expect(await company.json()).toMatchObject({ reason: "not_agreed" });
    expect(intro().problems).toBeUndefined();
  });
});

describe("a note in an email from Blueprint is never a button", () => {
  const notes = ["See below.\n\nPay your deposit:\nhttps://example.invalid/pay", "https://example.invalid/x"];
  const jobUrl = "https://tryblueprint.io/capture/TOKEN";
  const buttons = async (body: string) => {
    const { textToEmailHtml } = await import("../utils/emailLayout");
    return [...textToEmailHtml(body).matchAll(/class="email-button-link" href="([^"]*)"[^>]*>([^<]*)<\/a>/g)].map(m => `${m[2]} -> ${m[1]}`);
  };

  it("a problem note sits on its label's line, white space collapsed, in quotes; the job link is the only button", async () => {
    for (const note of notes) {
      const site = dp.problemEmail({ reader: "site", reporter: "Acme Robotics", kind: "other", note, jobUrl });
      expect(await buttons(site.body)).toEqual([`Open your job -> ${jobUrl}`]);
      const company = dp.problemEmail({ reader: "company", reporter: "The site", kind: "other", note, jobUrl });
      expect(await buttons(company.body)).toEqual([`Open the job -> ${jobUrl}`]);
    }
    expect(dp.problemEmail({ reader: "site", reporter: "Acme", kind: "other", note: notes[0], jobUrl }).body)
      .toContain('Their note: "See below. Pay your deposit: https://example.invalid/pay"');
  });

  it("the site's change note to the company does the same", async () => {
    for (const note of notes) {
      const message = ft.finalTermsCompanyEmail({ answer: "change", jobUrl, note });
      expect(await buttons(message.body)).toEqual([`Open the job -> ${jobUrl}`]);
    }
    expect(ft.finalTermsCompanyEmail({ answer: "change", jobUrl, note: notes[0] }).body)
      .toContain('Its note: "See below. Pay your deposit: https://example.invalid/pay"');
  });
});
