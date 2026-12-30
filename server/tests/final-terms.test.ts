// @vitest-environment node
/**
 * Final terms after a meeting (owner, 2026-12-08): send, send again, withdraw, the site's three presses, the marks, the
 * emails (no figure in any), the deployments history (only what both sides pressed under the listing statements, nothing of
 * the site) and the site count. The real transactions against the fake Firestore.
 */
import { createServer, type Server } from "node:http";
import express from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState } from "./helpers/fake-firestore";
import { withoutLinkTokens } from "./helpers/readableText";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, FAKE_FIELD_DELETE } = await import("./helpers/fake-firestore");
  return { default: { firestore: { FieldValue: { serverTimestamp: () => "SERVER_TIMESTAMP", delete: () => FAKE_FIELD_DELETE } } },
    dbAdmin: sharedFakeFirestore, authAdmin: null, storageAdmin: null };
});
// The company's mark route sits behind the Firebase check; its body is read first, so a pass-through is enough here.
vi.mock("../middleware/verifyFirebaseToken", () => ({ default: (_req: unknown, _res: unknown, next: () => void) => next() }));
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
const outcomes = await import("../utils/jobOutcomes");
const { createJobOutcomeToken } = await import("../utils/jobOutcomeToken");
const { latestOutcome } = outcomes;

const state = sharedFakeFirestoreState;
const CO = "co-1", REQ = "req-1";
const SITE_EMAIL = "site-secret@siteside.example", CO_EMAIL = "company@robo.example";
const NOW = new Date("2026-12-10T10:00:00.000Z");
const GOOD = { startDate: "2026-12-14", endDate: "2027-01-10", robots: { count: 2, which: "Arm One" }, work: "Fold laundry",
  successRule: "Ten items a minute", siteProvides: ["power"], sitePays: { kind: "monthly", low: 1000, high: 1500, setUp: 200 }, afterPilot: "undecided" };
const COMPANY_V = lib.FINAL_TERMS_COMPANY_STATEMENT_VERSION, SITE_V = lib.FINAL_TERMS_SITE_STATEMENT_VERSION;
const JOB_KEY = `inboundRequests/${REQ}`, INTRO_KEY = `inboundRequests/${REQ}/introductions/${CO}`, AGREEMENT_KEY = `deploymentAgreements/${REQ}_${CO}`;

function seed() {
  state.docs.set(JOB_KEY, { requestId: REQ, contact: { email: SITE_EMAIL }, account_owner_uid: "uid-1",
    company_aliases: { [CO]: "A" }, site: { name: "Secret Plant", address: "1 Secret Street" } });
  state.docs.set(INTRO_KEY, { schemaVersion: 1, alias: "Company A", outcomes: [] });
  state.docs.set(`robotTeamAccess/${CO}`, { company: "Robo Co", email: CO_EMAIL });
}
const intro = () => state.docs.get(INTRO_KEY) as Record<string, any>;
const outbox = () => [...state.docs.entries()].filter(([key]) => key.startsWith("captureOutbox/")).map(([key, row]) => ({ id: key, ...(row as any) }));
const send = (terms: unknown = GOOD) => ft.sendFinalTerms({ requestId: REQ, companyId: CO, terms, statementVersion: COMPANY_V }, () => NOW);
const answer = (n: number, body: any) => ft.answerFinalTerms({ requestId: REQ, alias: "Company A", n, answer: body }, () => NOW);
const agree = (n = 1) => answer(n, { kind: "agree", statementVersion: SITE_V });

beforeEach(() => {
  state.docs.clear();
  vi.stubEnv("APP_URL", "https://app.example");
  vi.stubEnv("VITE_PUBLIC_APP_URL", "");
  vi.stubEnv("IS_PULL_REQUEST", "");
});
afterEach(() => vi.unstubAllEnvs());

describe("sending final terms", () => {
  it("records version 1 as open under the company statement and emails the site with no figure", async () => {
    seed();
    expect(await send()).toEqual({ ok: true, n: 1 });
    expect(rec.storedVersionsOf(intro())).toMatchObject([{ n: 1, status: "open", companyStatementVersion: COMPANY_V }]);
    const mail = outbox();
    expect(mail).toHaveLength(1);
    expect(mail[0]).toMatchObject({ kind: "final_terms_site", to: SITE_EMAIL });
    expect(mail[0].subject).toContain("Robo Co sent final terms");
    expect(withoutLinkTokens(JSON.stringify(mail[0]))).not.toMatch(/1000|1500|\$|price|pilot/i);
  });

  it("needs no visit: only a meeting that was not cancelled", async () => {
    seed();
    expect((await send()).ok).toBe(true);
    state.docs.set(INTRO_KEY, { ...intro(), cancelledAtIso: NOW.toISOString() });
    expect(await send()).toEqual({ ok: false, reason: "not_met" });
    state.docs.delete(INTRO_KEY);
    expect(await send()).toEqual({ ok: false, reason: "not_met" });
  });

  it("refuses invalid terms and an unknown statement version", async () => {
    seed();
    expect(await send({ ...GOOD, endDate: "2026-12-01" })).toEqual({ ok: false, reason: "invalid" });
    expect(await ft.sendFinalTerms({ requestId: REQ, companyId: CO, terms: GOOD, statementVersion: "made-up" })).toEqual({ ok: false, reason: "statement" });
    expect(outbox()).toHaveLength(0);
  });

  it("sending again replaces the open version; an agreed one stays and a new one needs agreeing again", async () => {
    seed();
    await send();
    expect(await send({ ...GOOD, robots: { count: 3, which: "Arm One" } })).toEqual({ ok: true, n: 2 });
    expect(rec.storedVersionsOf(intro()).map(v => v.n)).toEqual([2]);
    expect(outbox()).toHaveLength(2);
    expect((await agree(2)).ok).toBe(true);
    expect(await send()).toEqual({ ok: true, n: 3 });
    expect(rec.storedVersionsOf(intro()).map(v => [v.n, v.status])).toEqual([[2, "agreed"], [3, "open"]]);
  });

  it("sends no email to a suppressed address, and none in a preview", async () => {
    seed();
    state.docs.set(`email_suppressions/${SITE_EMAIL}`, { global_suppressed: true });
    expect((await send()).ok).toBe(true);
    expect(outbox()).toHaveLength(0);
    state.docs.delete(`email_suppressions/${SITE_EMAIL}`);
    vi.stubEnv("IS_PULL_REQUEST", "true");
    await send();
    expect(outbox()).toHaveLength(0);
  });

  it("the company can withdraw open terms, once", async () => {
    seed();
    expect(await ft.withdrawFinalTerms({ requestId: REQ, companyId: CO })).toEqual({ ok: false, reason: "none_open" });
    await send();
    expect(await ft.withdrawFinalTerms({ requestId: REQ, companyId: CO })).toEqual({ ok: true });
    expect(rec.storedVersionsOf(intro())[0].status).toBe("withdrawn");
    expect(await answer(1, { kind: "decline" })).toEqual({ ok: false, reason: "not_open" });
  });
});

describe("If it stops, and the .2 statements", () => {
  const C2 = lib.FINAL_TERMS_COMPANY_STATEMENT_2_VERSION, S2 = lib.FINAL_TERMS_SITE_STATEMENT_2_VERSION;
  const sendUnder = (terms: unknown, statementVersion: string) => ft.sendFinalTerms({ requestId: REQ, companyId: CO, terms, statementVersion }, () => NOW);
  const siteView = () => rec.siteFinalTermsOf(intro(), S2)!.versions;
  const companyView = async () => (await ft.companyFinalTermsFor(REQ, CO)).finalTerms!;

  it("stores If it stops and returns it to both sides; the company is handed the current statement", async () => {
    seed();
    expect(await sendUnder({ ...GOOD, ifItStops: { answer: "same_working_day" } }, C2)).toEqual({ ok: true, n: 1 });
    expect(intro().finalTerms.versions[0].terms.ifItStops).toEqual({ answer: "same_working_day" });
    expect(intro().finalTerms.versions[0].companyStatementVersion).toBe(C2);
    expect(siteView()[0].terms.ifItStops).toEqual({ answer: "same_working_day" });
    const company = await companyView();
    expect(company.versions[0].terms.ifItStops).toEqual({ answer: "same_working_day" });
    expect(company.statementVersionNow).toBe(lib.FINAL_TERMS_COMPANY_STATEMENT_3_VERSION);
    expect(JSON.stringify(outbox())).not.toMatch(/answers the same working day/);
  });

  it("stores terms sent without it without the key", async () => {
    seed();
    await sendUnder(GOOD, C2);
    expect(intro().finalTerms.versions[0].terms).not.toHaveProperty("ifItStops");
    expect(siteView()[0].terms).not.toHaveProperty("ifItStops");
  });

  it("drops an unknown code rather than refusing the terms", async () => {
    seed();
    expect(await sendUnder({ ...GOOD, ifItStops: { answer: "same_working_day", onSite: "tomorrow" } }, C2)).toEqual({ ok: true, n: 1 });
    expect(intro().finalTerms.versions[0].terms.ifItStops).toEqual({ answer: "same_working_day" });
    expect(await sendUnder({ ...GOOD, ifItStops: { pay: "gold" } }, C2)).toEqual({ ok: true, n: 2 });
    expect(intro().finalTerms.versions.at(-1).terms).not.toHaveProperty("ifItStops");
  });

  it("shows it as a row for both readers, and no row without it", () => {
    const terms = lib.sanitizeFinalTerms({ ...GOOD, ifItStops: { answer: "same_working_day" } })!;
    for (const reader of ["site", "company"] as const) {
      expect(lib.finalTermsFacts(terms, "Robo Co", reader)).toContainEqual(expect.objectContaining({ label: "If it stops",
        value: "A person answers the same working day." }));
      expect(lib.finalTermsFacts(lib.sanitizeFinalTerms(GOOD)!, "Robo Co", reader).some(fact => fact.label === "If it stops")).toBe(false);
    }
  });

  it("still accepts a send under .1 from a page loaded earlier, recorded as .1, and a site's agree under .1 or .2", async () => {
    seed();
    expect(await sendUnder(GOOD, lib.FINAL_TERMS_COMPANY_STATEMENT_VERSION)).toEqual({ ok: true, n: 1 });
    expect(rec.storedVersionsOf(intro())[0].companyStatementVersion).toBe("final-terms-company-2026-12-08.1");
    expect(await answer(1, { kind: "agree", statementVersion: S2 })).toEqual({ ok: true, answer: "agreed" });
    expect(state.docs.get(AGREEMENT_KEY)).toMatchObject({ companyStatementVersion: "final-terms-company-2026-12-08.1", siteStatementVersion: S2 });
    expect((await ft.deploymentHistoryOf(CO)).count).toBe(1);
  });
});

describe("the statement each side is shown and records (a page opened before the release, and terms sent under .1)", () => {
  const C1 = lib.FINAL_TERMS_COMPANY_STATEMENT_VERSION, C2 = lib.FINAL_TERMS_COMPANY_STATEMENT_2_VERSION;
  const S1 = lib.FINAL_TERMS_SITE_STATEMENT_VERSION, S2 = lib.FINAL_TERMS_SITE_STATEMENT_2_VERSION;
  const sendUnder = (statementVersion: string) => ft.sendFinalTerms({ requestId: REQ, companyId: CO, terms: GOOD, statementVersion }, () => NOW);
  const sitePage = async () => {
    const { projectSiteCompanyActivity } = await import("../utils/jobCompanies");
    const activity = projectSiteCompanyActivity({ aliases: { [CO]: "A" }, sends: [],
      responses: [{ id: CO, data: { state: "interested", updatedAtIso: "2026-12-01T10:00:00.000Z", recordedBy: "company", company: "Robo Co" } }],
      introductions: [{ id: CO, data: intro() }] } as never);
    return (activity.entries.find(entry => entry.kind === "answered") as { finalTerms?: { statementVersion: string; statementVersionNow?: string } }).finalTerms!;
  };

  const C3 = lib.FINAL_TERMS_COMPANY_STATEMENT_3_VERSION, S3 = lib.FINAL_TERMS_SITE_STATEMENT_3_VERSION;
  for (const [companyVersion, siteVersion] of [[C1, lib.FINAL_TERMS_SITE_ORIGINAL_FULLSHIFT_VERSION], [C2, S3], [C3, S3]] as const) {
    it(`an open version sent under ${companyVersion} gives the site ${siteVersion} to show, and a press under it is stored as such`, async () => {
      seed();
      await sendUnder(companyVersion);
      const shown = await sitePage();
      // The field the script that is live today echoes stays at .1; the new script reads the new field.
      expect(shown).toMatchObject({ statementVersion: S1, statementVersionNow: siteVersion });
      expect(rec.siteFinalTermsOf(intro())).toMatchObject({ statementVersion: S1, statementVersionNow: siteVersion });
      expect(await answer(1, { kind: "agree", statementVersion: shown.statementVersionNow })).toEqual({ ok: true, answer: "agreed" });
      expect(rec.storedVersionsOf(intro())[0]).toMatchObject({ companyStatementVersion: companyVersion, siteStatementVersion: siteVersion });
      expect(state.docs.get(AGREEMENT_KEY)).toMatchObject({ companyStatementVersion: companyVersion, siteStatementVersion: siteVersion });
    });
  }

  it("keeps the actual .2 statement from a site form opened before the rename", async () => {
    seed();
    await sendUnder(C2);
    expect(await answer(1, { kind: "agree", statementVersion: S2 })).toEqual({ ok: true, answer: "agreed" });
    expect(rec.storedVersionsOf(intro())[0]).toMatchObject({ companyStatementVersion: C2, siteStatementVersion: S2 });
  });

  it("a site press that echoes statementVersion, as a page opened before the release does, is stored under .1", async () => {
    seed();
    await sendUnder(C2);
    const shown = await sitePage();
    expect(await answer(1, { kind: "agree", statementVersion: shown.statementVersion })).toEqual({ ok: true, answer: "agreed" });
    expect(rec.storedVersionsOf(intro())[0]).toMatchObject({ companyStatementVersion: C2, siteStatementVersion: S1 });
  });

  it("the company's payload keeps statementVersion at .1 and names the current .3 in statementVersionNow; each press is stored as sent", async () => {
    seed();
    const company = (await ft.companyFinalTermsFor(REQ, CO)).finalTerms!;
    expect(company).toMatchObject({ statementVersion: C1, statementVersionNow: C3 });
    expect(await sendUnder(company.statementVersion)).toEqual({ ok: true, n: 1 });
    expect(rec.storedVersionsOf(intro())[0].companyStatementVersion).toBe(C1);
    expect(await sendUnder(company.statementVersionNow!)).toEqual({ ok: true, n: 2 });
    expect(rec.storedVersionsOf(intro()).pop()!.companyStatementVersion).toBe(C3);
  });
});

describe("the site's three presses", () => {
  it("agree records the statement version, the introduction progress and the site's outcome answer, once", async () => {
    seed(); await send();
    expect(await agree()).toEqual({ ok: true, answer: "agreed" });
    expect(await agree()).toEqual({ ok: true, answer: "agreed", already: true });
    const [version] = rec.storedVersionsOf(intro());
    expect(version).toMatchObject({ status: "agreed", siteStatementVersion: SITE_V, agreedAtIso: NOW.toISOString() });
    expect(intro().progress.pilotAtIso).toBeTruthy();
    expect(latestOutcome(intro()).site?.state).toBe("pilot_agreed");
    expect(intro().outcomes.filter((o: any) => o.state === "pilot_agreed")).toHaveLength(1);
    const mail = outbox().filter(row => row.kind === "final_terms_company");
    expect(mail).toHaveLength(1);
    expect(mail[0].to).toBe(CO_EMAIL);
    expect(JSON.stringify(mail[0])).not.toMatch(/1000|1500|\$|price|Secret/i);
    expect(state.docs.get(AGREEMENT_KEY)).toMatchObject({ companyId: CO, weeks: 4, robots: 2, test: false,
      posterKeys: ["a:uid-1"], companyStatementVersion: COMPANY_V, siteStatementVersion: SITE_V });
  });

  it("agree needs a statement version in force", async () => {
    seed(); await send();
    expect(await answer(1, { kind: "agree", statementVersion: "x" })).toEqual({ ok: false, reason: "statement" });
    expect(rec.storedVersionsOf(intro())[0].status).toBe("open");
  });

  it("ask for a change keeps the terms open, with the note, and emails the company the note", async () => {
    seed(); await send();
    expect(await answer(1, { kind: "change", note: "Start a week later" })).toEqual({ ok: true, answer: "change" });
    expect(rec.storedVersionsOf(intro())[0]).toMatchObject({ status: "open", changeAsk: { note: "Start a week later" } });
    expect(outbox().find(row => row.kind === "final_terms_company")!.body).toContain("Start a week later");
    expect(await answer(1, { kind: "change", note: "  " })).toEqual({ ok: false, reason: "invalid" });
    expect(await answer(1, { kind: "change", note: "x".repeat(1001) })).toEqual({ ok: false, reason: "invalid" });
  });

  it("not going ahead records the site's outcome answer and writes no agreement", async () => {
    seed(); await send();
    expect(await answer(1, { kind: "decline" })).toMatchObject({ ok: true, answer: "declined" });
    expect(rec.storedVersionsOf(intro())[0].status).toBe("declined");
    expect(latestOutcome(intro()).site?.state).toBe("not_going_ahead");
    expect(state.docs.get(AGREEMENT_KEY)).toBeUndefined();
    expect(outbox().filter(row => row.kind === "final_terms_company")).toHaveLength(1);
  });

  it("refuses an alias that is not on the job and a version that does not exist", async () => {
    seed(); await send();
    expect(await ft.answerFinalTerms({ requestId: REQ, alias: "Company Z", n: 1, answer: { kind: "decline" } })).toEqual({ ok: false, reason: "not_met" });
    expect(await answer(9, { kind: "decline" })).toEqual({ ok: false, reason: "not_open" });
  });
});

describe("marks once running", () => {
  it("are refused before agreement, then recorded as each side's outcome answer in the existing states", async () => {
    seed(); await send();
    expect(await ft.markDeployment({ requestId: REQ, companyId: CO, side: "company", state: "robot_on_site" })).toEqual({ ok: false, reason: "not_agreed" });
    await agree();
    expect(await ft.markDeployment({ requestId: REQ, companyId: CO, side: "company", state: "robot_on_site", date: "2026-12-09" }, () => NOW))
      .toEqual({ ok: true, atIso: "2026-12-09T12:00:00.000Z" });
    expect(await ft.markDeployment({ requestId: REQ, companyId: CO, side: "site", state: "robot_working" }, () => NOW))
      .toEqual({ ok: true, atIso: NOW.toISOString() });
    expect(latestOutcome(intro()).company?.state).toBe("robot_on_site");
    expect(latestOutcome(intro()).site?.state).toBe("robot_working");
    expect(await ft.markDeployment({ requestId: REQ, companyId: CO, side: "site", state: "robot_stopped", date: "2099-01-01" }, () => NOW)).toEqual({ ok: false, reason: "invalid" });
    expect(await ft.markDeployment({ requestId: REQ, companyId: CO, side: "site", state: "quote_given" as any })).toEqual({ ok: false, reason: "invalid" });
  });

  it("are closed to a side that said it is not going ahead", async () => {
    seed(); await send(); await agree();
    const list = [...intro().outcomes, { by: "company", state: "not_going_ahead", atIso: NOW.toISOString(), source: "page" }];
    state.docs.set(INTRO_KEY, { ...intro(), outcomes: list, [outcomes.LATEST_OUTCOME_FIELD]: outcomes.latestBySide(list) });
    expect(await ft.markDeployment({ requestId: REQ, companyId: CO, side: "company", state: "robot_stopped" })).toEqual({ ok: false, reason: "closed" });
  });
});

describe("a no that the same side later went back on", () => {
  const before = "2026-12-09T10:00:00.000Z";
  const saidNo = (by: "site" | "company", atIso: string) => {
    const list = [...(intro().outcomes ?? []), { by, state: "not_going_ahead", atIso }];
    state.docs.set(INTRO_KEY, { ...intro(), outcomes: list, [outcomes.LATEST_OUTCOME_FIELD]: outcomes.latestBySide(list) });
  };
  const onSite = () => ft.markDeployment({ requestId: REQ, companyId: CO, side: "company", state: "robot_on_site" }, () => NOW);

  it("does not close the company's marks once it sends terms the site agrees", async () => {
    seed(); saidNo("company", before); await send(); await agree();
    expect(await onSite()).toEqual({ ok: true, atIso: NOW.toISOString() });
    expect(intro().outcomes.filter((item: any) => item.state === "not_going_ahead")).toHaveLength(1);
  });

  it("is not final for its emailed answer links either", async () => {
    seed(); saidNo("company", before); await send(); await agree();
    const token = createJobOutcomeToken({ requestId: REQ, companyId: CO, by: "company", state: "robot_on_site" });
    const result = await outcomes.recordOutcomeAnswer(token, new Date());
    expect(result).toMatchObject({ ok: true, recorded: true });
    expect(result).not.toHaveProperty("finalAlready");
  });

  it("takes a second no after the agreement, from the same emailed link too, and is then final again", async () => {
    seed();
    const token = createJobOutcomeToken({ requestId: REQ, companyId: CO, by: "company", state: "not_going_ahead" });
    const press = (atIso: string) => outcomes.recordOutcomeAnswer(token, new Date(atIso));
    expect(await press(before)).toMatchObject({ ok: true, recorded: true });
    await send(); await agree();
    expect(await press("2026-12-11T10:00:00.000Z")).toMatchObject({ ok: true, recorded: true });
    expect(await onSite()).toEqual({ ok: false, reason: "closed" });
    expect(await press("2026-12-12T10:00:00.000Z")).toMatchObject({ ok: true, recorded: false, finalAlready: "not_going_ahead" });
  });

  it("still closes them when the no came after the terms were sent", async () => {
    seed(); await send(); await agree(); saidNo("company", "2026-12-11T10:00:00.000Z");
    expect(await onSite()).toEqual({ ok: false, reason: "closed" });
  });
});

describe("how a stopped deployment ended (.2 terms)", () => {
  const C2 = lib.FINAL_TERMS_COMPANY_STATEMENT_2_VERSION, S2 = lib.FINAL_TERMS_SITE_STATEMENT_2_VERSION;
  async function agreeUnder(companyVersion: string, siteVersion: string) {
    seed();
    expect(await ft.sendFinalTerms({ requestId: REQ, companyId: CO, terms: GOOD, statementVersion: companyVersion }, () => NOW)).toEqual({ ok: true, n: 1 });
    expect(await answer(1, { kind: "agree", statementVersion: siteVersion })).toEqual({ ok: true, answer: "agreed" });
  }
  const mark = (input: Record<string, unknown>) => ft.markDeployment({ requestId: REQ, companyId: CO, side: "company",
    state: "robot_stopped", ...input } as any, () => NOW);
  const lastOutcome = () => intro().outcomes.at(-1);
  const companyView = async () => (await ft.companyFinalTermsFor(REQ, CO)).finalTerms!;

  it("stores the ending and the reason on the outcome record, and both sides' views return them", async () => {
    await agreeUnder(C2, S2);
    expect(await mark({ ending: "early", stoppedReason: "broke_down" })).toEqual({ ok: true, atIso: NOW.toISOString() });
    expect(lastOutcome()).toMatchObject({ by: "company", state: "robot_stopped", ending: "early", stoppedReason: "broke_down" });
    expect(latestOutcome(intro()).company).toMatchObject({ state: "robot_stopped", ending: "early", stoppedReason: "broke_down" });
    const company = await companyView();
    expect(company.showsEnding).toBe(true);
    expect(company.marks.at(-1)).toEqual({ by: "company", state: "robot_stopped", atIso: NOW.toISOString(), ending: "early", stoppedReason: "broke_down" });
    expect(rec.siteFinalTermsOf(intro(), S2)!.showsEnding).toBe(true);
    expect(rec.deploymentMarksOf(intro()).at(-1)).toEqual({ by: "company", state: "robot_stopped", atIso: NOW.toISOString(),
      ending: "early", stoppedReason: "broke_down" });
  });

  it("drops a reason sent with It ran its agreed length, and an ending sent with another mark", async () => {
    await agreeUnder(C2, S2);
    expect((await mark({ ending: "agreed_length", stoppedReason: "cost" })).ok).toBe(true);
    expect(lastOutcome()).toMatchObject({ state: "robot_stopped", ending: "agreed_length" });
    expect(lastOutcome()).not.toHaveProperty("stoppedReason");
    expect((await mark({ state: "robot_working", ending: "early", stoppedReason: "cost" })).ok).toBe(true);
    expect(lastOutcome()).toMatchObject({ state: "robot_working" });
    expect(lastOutcome()).not.toHaveProperty("ending");
    expect(lastOutcome()).not.toHaveProperty("stoppedReason");
    expect((await mark({ ending: "sideways" })).ok).toBe(true);
    expect(lastOutcome()).not.toHaveProperty("ending");
  });

  it("records the same press under .1 terms without either field, and the views say no ending is asked", async () => {
    await agreeUnder(lib.FINAL_TERMS_COMPANY_STATEMENT_VERSION, SITE_V);
    expect((await mark({ ending: "early", stoppedReason: "broke_down" })).ok).toBe(true);
    expect(lastOutcome()).toMatchObject({ by: "company", state: "robot_stopped" });
    expect(lastOutcome()).not.toHaveProperty("ending");
    expect(lastOutcome()).not.toHaveProperty("stoppedReason");
    expect((await companyView()).showsEnding).toBe(false);
    expect(rec.siteFinalTermsOf(intro(), SITE_V)!.showsEnding).toBe(false);
    expect(rec.deploymentMarksOf(intro()).at(-1)).toEqual({ by: "company", state: "robot_stopped", atIso: NOW.toISOString() });
  });

  it("asks no ending where only one side pressed under .2", async () => {
    await agreeUnder(C2, SITE_V);
    expect((await mark({ ending: "early" })).ok).toBe(true);
    expect(lastOutcome()).not.toHaveProperty("ending");
    expect((await companyView()).showsEnding).toBe(false);
  });

  describe("the two mark routes", () => {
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
    const post = (path: string, body: unknown) => fetch(`${base}${path}`, { method: "POST", headers: CSRF, body: JSON.stringify(body) });

    it("refuse an ending or a reason that is not on the lists with 400, and record nothing", async () => {
      await agreeUnder(C2, S2);
      const { createCaptureUploadToken } = await import("../utils/captureUploadToken");
      const token = createCaptureUploadToken({ requestId: REQ, captureId: `walkthrough-${REQ}`, sceneId: `site-${REQ}`, scope: "owner" });
      const before = intro().outcomes.length;
      for (const extra of [{ ending: "sideways" }, { ending: "early", stoppedReason: "bad_luck" }]) {
        expect((await post(`/api/site-task-brief/${token}/final-terms/mark`, { alias: "A", state: "robot_stopped", ...extra })).status).toBe(400);
        expect((await post(`/api/site-worlds/jobs/${REQ}/deployment-mark`, { state: "robot_stopped", ...extra })).status).toBe(400);
      }
      expect(intro().outcomes).toHaveLength(before);
    });

    it("carry a known ending and reason from the site's page to the record", async () => {
      await agreeUnder(C2, S2);
      const { createCaptureUploadToken } = await import("../utils/captureUploadToken");
      const token = createCaptureUploadToken({ requestId: REQ, captureId: `walkthrough-${REQ}`, sceneId: `site-${REQ}`, scope: "owner" });
      const response = await post(`/api/site-task-brief/${token}/final-terms/mark`, { alias: "A", state: "robot_stopped", ending: "early", stoppedReason: "cost" });
      expect(response.status).toBe(200);
      expect(lastOutcome()).toMatchObject({ by: "site", state: "robot_stopped", ending: "early", stoppedReason: "cost" });
    });
  });
});

describe("deployment history and the site's count", () => {
  it("lists an agreed deployment with length, robots, month and the latest mark, and nothing of the site", async () => {
    seed(); await send(); await agree();
    await ft.markDeployment({ requestId: REQ, companyId: CO, side: "company", state: "robot_on_site" }, () => NOW);
    const history = await ft.deploymentHistoryOf(CO);
    expect(history.count).toBe(1);
    expect(history.items[0]).toMatchObject({ weeks: 4, robots: 2, agreedMonth: "2026-12" });
    expect(history.items[0].latestMark).toBeTruthy();
    // Its status from the marks (spec 2026-12-09); no recorded line before it stops.
    expect(history.items[0]).toMatchObject({ status: "robots_on_site", recorded: [] });
    expect(JSON.stringify(history)).not.toMatch(/Secret|siteside|uid-1|req-1/);
    expect((await ft.deploymentHistoryOf("co-other")).count).toBe(0);
  });

  it("leaves out an agreement under a statement version that is not a listing version, a test one and a cancelled meeting", async () => {
    seed(); await send(); await agree();
    const stored = state.docs.get(AGREEMENT_KEY) as Record<string, unknown>;
    state.docs.set(AGREEMENT_KEY, { ...stored, test: true });
    expect((await ft.deploymentHistoryOf(CO)).count).toBe(0);
    state.docs.set(AGREEMENT_KEY, stored);
    expect((await ft.deploymentHistoryOf(CO)).count).toBe(1);
    state.docs.set(INTRO_KEY, { ...intro(), cancelledAtIso: NOW.toISOString() });
    expect((await ft.deploymentHistoryOf(CO)).count).toBe(0);
  });

  // The count on a site's cards is kept a few minutes (`agreedCounts`): the site that has just agreed sees it at once.
  it("shows a deployment on the site's card as soon as it is agreed, though the count was read a moment before", async () => {
    seed(); await send();
    expect(await ft.deploymentsAgreedFor(CO)).toBeNull();
    await agree();
    expect(await ft.deploymentsAgreedFor(CO)).toMatchObject({ count: 1 });
  });

  it("counts the same proven poster's deployments without naming the company", async () => {
    seed(); await send(); await agree();
    expect(await ft.siteAgreedCount(state.docs.get(JOB_KEY) as any)).toBe(1);
    expect(await ft.siteAgreedCount({ account_owner_uid: "someone-else" })).toBe(0);
    expect(await ft.siteAgreedCount({})).toBe(0);
  });
});

describe("Finished as agreed only once the agreed end has passed", () => {
  const C2 = lib.FINAL_TERMS_COMPANY_STATEMENT_2_VERSION, S2 = lib.FINAL_TERMS_SITE_STATEMENT_2_VERSION;
  // Twelve weeks from today: the agreed end is the end of 2027-03-04 (UTC).
  const TWELVE_WEEKS = { ...GOOD, startDate: "2026-12-10", endDate: undefined, weeks: 12 };
  const END = Date.parse("2027-03-04T23:59:59.999Z");
  async function agreedToday() {
    seed();
    expect(await ft.sendFinalTerms({ requestId: REQ, companyId: CO, terms: TWELVE_WEEKS, statementVersion: C2 }, () => NOW)).toEqual({ ok: true, n: 1 });
    expect(await answer(1, { kind: "agree", statementVersion: S2 })).toEqual({ ok: true, answer: "agreed" });
  }
  const ranItsLength = (side: "site" | "company") =>
    ft.markDeployment({ requestId: REQ, companyId: CO, side, state: "robot_stopped", ending: "agreed_length" }, () => NOW);
  const read = async (nowMs: number) => {
    const { history, counts } = await ft.companyDeploymentsOf(CO, nowMs);
    return { status: history.items[0].status, recorded: history.items[0].recorded, finishedAsAgreed: counts.finishedAsAgreed };
  };

  it("one side's It ran its agreed length the day it was agreed reads Stopped with that side's line, and is not counted", async () => {
    await agreedToday();
    expect((await ranItsLength("company")).ok).toBe(true);
    expect(await read(NOW.getTime())).toEqual({ status: "stopped", recorded: ["The company recorded: It ran its agreed length."], finishedAsAgreed: 0 });
    expect(await read(END)).toMatchObject({ status: "stopped", finishedAsAgreed: 0 });
  });

  it("the same after the agreed end reads Finished as agreed", async () => {
    await agreedToday();
    await ranItsLength("company");
    expect(await read(END + 1)).toEqual({ status: "finished_as_agreed", recorded: [], finishedAsAgreed: 1 });
  });

  it("both sides before the end read Stopped with both lines", async () => {
    await agreedToday();
    await ranItsLength("site");
    await ranItsLength("company");
    expect(await read(NOW.getTime())).toEqual({ status: "stopped", recorded: ["The site recorded: It ran its agreed length.",
      "The company recorded: It ran its agreed length."], finishedAsAgreed: 0 });
  });
});

describe("the record helpers", () => {
  it("read no versions from nothing and mark only the deployment states, in order", () => {
    expect(rec.storedVersionsOf(null)).toEqual([]);
    expect(rec.storedVersionsOf({})).toEqual([]);
    expect(rec.deploymentMarksOf({ outcomes: [
      { by: "site", state: "quote_given", atIso: "2026-12-01T00:00:00.000Z" },
      { by: "company", state: "robot_on_site", atIso: "2026-12-02T00:00:00.000Z" },
      { by: "site", state: "robot_stopped", atIso: "2026-12-03T00:00:00.000Z" }] }).map(m => m.state)).toEqual(["robot_on_site", "robot_stopped"]);
    expect(rec.agreementListable({ test: true })).toBe(false);
  });

  it("markTime never accepts a later day", () => {
    expect(ft.markTime(undefined, NOW)).toBe(NOW.toISOString());
    expect(ft.markTime("2026-12-10", NOW)).toBe(NOW.toISOString());
    expect(ft.markTime("2026-12-11", NOW)).toBe(NOW.toISOString());
    expect(ft.markTime("2026-12-12", NOW)).toBeNull();
    expect(ft.markTime("junk", NOW)).toBeNull();
  });
});

describe("a later answer is dated when it was given", () => {
  const at = (iso: string) => () => new Date(iso);
  const sendAt = (iso: string, work: string) => ft.sendFinalTerms({ requestId: REQ, companyId: CO, terms: { ...GOOD, work }, statementVersion: COMPANY_V }, at(iso));
  const answerAt = (iso: string, n: number, body: any) => ft.answerFinalTerms({ requestId: REQ, alias: "Company A", n, answer: body }, at(iso));
  const agreeAt = (iso: string, n: number) => answerAt(iso, n, { kind: "agree", statementVersion: SITE_V });
  const siteMarks = (iso: string) => ft.markDeployment({ requestId: REQ, companyId: CO, side: "site", state: "robot_working" }, at(iso));
  const pilot = async () => {
    const { markIntroductionProgress } = await import("../utils/jobIntroductions");
    return markIntroductionProgress({ requestId: REQ, alias: "Company A", step: "pilot", done: true }, at("2026-12-10T09:00:00.000Z"));
  };

  it("an agreement after a decline is dated by its press, and the progress mark keeps its first date", async () => {
    seed(); await pilot(); await sendAt("2026-12-10T10:00:00.000Z", "a");
    await answerAt("2026-12-11T10:00:00.000Z", 1, { kind: "decline" });
    await sendAt("2026-12-12T10:00:00.000Z", "b");
    expect((await agreeAt("2026-12-16T10:00:00.000Z", 2)).ok).toBe(true);
    expect(latestOutcome(intro()).site).toMatchObject({ state: "pilot_agreed", atIso: "2026-12-16T10:00:00.000Z" });
    expect(intro().outcomes.at(-1)).toMatchObject({ by: "site", state: "pilot_agreed", atIso: "2026-12-16T10:00:00.000Z" });
    expect(intro().progress.pilotAtIso).toBe("2026-12-10T09:00:00.000Z");
    expect((await siteMarks("2026-12-20T10:00:00.000Z")).ok).toBe(true);
  });

  it("reads a record already stored with the first agreement's date on the later one", async () => {
    seed(); await pilot(); await sendAt("2026-12-10T10:00:00.000Z", "a");
    await answerAt("2026-12-11T10:00:00.000Z", 1, { kind: "decline" });
    await sendAt("2026-12-12T10:00:00.000Z", "b");
    await agreeAt("2026-12-16T10:00:00.000Z", 2);
    const stored = intro().outcomes.map((o: any, i: number, all: any[]) => i === all.length - 1 ? { ...o, atIso: "2026-12-10T09:00:00.000Z" } : o);
    state.docs.set(INTRO_KEY, { ...intro(), outcomes: stored });
    expect(latestOutcome(intro()).site).toMatchObject({ state: "pilot_agreed", atIso: "2026-12-16T10:00:00.000Z" });
    expect((await siteMarks("2026-12-20T10:00:00.000Z")).ok).toBe(true);
  });
});

describe("saying no to changed terms keeps the version agreed", () => {
  const changed = async () => {
    seed(); await send(); await agree(); await send({ ...GOOD, work: "Fold more" });
    state.docs.forEach((_row, key) => { if (key.startsWith("captureOutbox/")) state.docs.delete(key); });
    expect(await answer(2, { kind: "decline", reason: "timing" })).toMatchObject({ ok: true, answer: "declined" });
  };
  const bothMark = async () => {
    for (const side of ["site", "company"] as const)
      expect((await ft.markDeployment({ requestId: REQ, companyId: CO, side, state: "robot_working" }, () => NOW)).ok).toBe(true);
  };

  it("declines the version only, so both sides go on marking, and says so to the company", async () => {
    await changed();
    expect(rec.storedVersionsOf(intro()).map(v => v.status)).toEqual(["agreed", "declined"]);
    expect(latestOutcome(intro()).site?.state).toBe("pilot_agreed");
    await bothMark();
    const mail = outbox().find(row => row.kind === "final_terms_company")!;
    expect(mail.subject).toBe("The site kept the terms you agreed");
    expect(mail.body).not.toMatch(/not going ahead/i);
  });

  it("reads an earlier record, which stored the no as not going ahead, the same way", async () => {
    await changed();
    const declinedAtIso = rec.storedVersionsOf(intro())[1].declinedAtIso!;
    state.docs.set(INTRO_KEY, { ...intro(), outcomes: [...intro().outcomes, { by: "site", state: "not_going_ahead", atIso: declinedAtIso, source: "page" }] });
    expect(latestOutcome(intro()).site?.state).toBe("pilot_agreed");
    await bothMark();
  });

  it("still ends the site's marks when the site itself said not going ahead", async () => {
    await changed();
    state.docs.set(INTRO_KEY, { ...intro(), outcomes: [...intro().outcomes, { by: "site", state: "not_going_ahead", atIso: "2026-12-11T10:00:00.000Z", link: "x" }] });
    expect(await ft.markDeployment({ requestId: REQ, companyId: CO, side: "site", state: "robot_working" }, () => NOW)).toEqual({ ok: false, reason: "closed" });
  });
});

describe("two marks of one day keep the order they were recorded in", () => {
  const press = (input: Record<string, unknown>, iso: string) => ft.markDeployment({ requestId: REQ, companyId: CO, side: "company", ...input } as any,
    () => new Date(iso));

  it("a stop dated that day, pressed the next day, stands after that day's earlier mark", async () => {
    seed(); await send(); await agree();
    await press({ state: "robot_working" }, "2026-12-21T15:00:00.000Z");
    expect(await press({ state: "robot_stopped", date: "2026-12-21" }, "2026-12-22T09:00:00.000Z"))
      .toEqual({ ok: true, atIso: "2026-12-21T15:00:00.001Z" });
    expect(rec.currentStopOf(rec.deploymentMarksOf(intro()))).toHaveLength(1);
    expect(await press({ state: "robot_working", date: "2026-12-21" }, "2026-12-22T09:01:00.000Z"))
      .toEqual({ ok: true, atIso: "2026-12-21T15:00:00.002Z" });
    expect(rec.currentStopOf(rec.deploymentMarksOf(intro()))).toHaveLength(0);
  });

  it("a mark dated before the day of a later mark still sorts before it", async () => {
    seed(); await send(); await agree();
    await press({ state: "robot_working" }, "2026-12-21T15:00:00.000Z");
    expect(await press({ state: "robot_on_site", date: "2026-12-20" }, "2026-12-22T09:00:00.000Z"))
      .toEqual({ ok: true, atIso: "2026-12-20T12:00:00.000Z" });
    expect(rec.deploymentMarksOf(intro()).map(mark => mark.state)).toEqual(["robot_on_site", "robot_working"]);
  });
});
