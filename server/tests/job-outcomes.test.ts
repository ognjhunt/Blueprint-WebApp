// @vitest-environment node
/**
 * Outcome questions after an introduction (PACKAGE_E E8): when they are owed, that each is queued
 * once, what the two emails say (and do not say), the signed links, and the confirm route. The real
 * outbox enqueue against the fake Firestore; listing (`teamJobAccess`) is stubbed per job, withdrawal
 * is the real rule.
 */
import { createHash } from "node:crypto";
import { createServer, type Server } from "node:http";
import express from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState } from "./helpers/fake-firestore";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, sharedFakeFirestoreState: state, FAKE_FIELD_DELETE } = await import("./helpers/fake-firestore");
  // The fake has no collection-group read; this one lists every `.../introductions/{id}` in key order (its full path, as
  // Firestore orders a collection group by `__name__`), billed as Firestore bills a query.
  const collectionGroup = (name: string) => {
    const query = (limitCount: number, after: string | null): any => ({
      orderBy: () => query(limitCount, after),
      limit: (count: number) => query(count, after),
      startAfter: (cursor: string | { ref: { path: string } }) => query(limitCount, typeof cursor === "string" ? cursor : cursor.ref.path),
      get: async () => {
        const keys = [...state.docs.keys()].filter(key => {
          const parts = key.split("/");
          return parts.length % 2 === 0 && parts[parts.length - 2] === name;
        }).sort().filter(key => after === null || key > after).slice(0, limitCount);
        const docs = keys.map(key => ({ id: key.split("/").pop(), ref: { path: key },
          data: () => JSON.parse(JSON.stringify(state.docs.get(key))) }));
        state.reads = (state.reads ?? 0) + Math.max(1, docs.length);
        return { docs, empty: docs.length === 0, size: docs.length };
      },
    });
    return query(Number.MAX_SAFE_INTEGER, null);
  };
  return { default: { firestore: { FieldValue: { serverTimestamp: () => "SERVER_TIMESTAMP", delete: () => FAKE_FIELD_DELETE } } },
    dbAdmin: { ...sharedFakeFirestore, collectionGroup } };
});
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
// A key service that does not answer: off unless a test turns it on (review of #1500).
const keyService = vi.hoisted(() => ({ down: false }));
vi.mock("../utils/field-encryption", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../utils/field-encryption")>();
  return { ...actual, decryptFieldValue: async (value: Parameters<typeof actual.decryptFieldValue>[0]) => {
    if (keyService.down) throw new Error("key service unavailable");
    return actual.decryptFieldValue(value);
  } };
});
vi.mock("../utils/email", () => ({ sendEmail: vi.fn(async () => { throw new Error("No email is sent from tests"); }) }));
vi.mock("../utils/teamJobAccess", () => {
  const teamJobAccess = (record: Record<string, unknown> | null) => ({ listed: Boolean(record) && record!.testListed !== false });
  return { teamJobAccess,
    loadCompanyJobAccess: async (_requestId: string, record: Record<string, unknown> | null) => ({ record, access: teamJobAccess(record) }) };
});

const { sweepOutcomeQuestions, latestOutcome, recordOutcomeAnswer, buildOutcomeQuestionEmail, introductionPath } = await import("../utils/jobOutcomes");
const { dueOutcomeQuestionDay, nextOutcomeQuestionDueAtMs, outcomeQuestionIsCurrent, outcomeQuestionKey, outcomeQuestionsDueOnIntroduction,
  outcomesOf, parseOutcomeQuestionKey } = await import("../utils/jobOutcomeGate");
const { createJobOutcomeToken, verifyJobOutcomeToken } = await import("../utils/jobOutcomeToken");
const { createCaptureUploadToken } = await import("../utils/captureUploadToken");
const { createRequestReviewToken, createSiteClaimToken } = await import("../utils/request-review-auth");
const outcomesRouter = (await import("../routes/job-outcomes")).default;

const DAY = 24 * 60 * 60 * 1000;
const START = Date.parse("2026-08-01T12:00:00.000Z");
const at = (days: number, extraMs = 0) => new Date(START + days * DAY + extraMs);

/** Distinctive strings in every field of both sides: only the names may reach the other side. */
const PLANT = {
  siteName: "Acme Plant Siteside", siteEmail: "site-secret-mail@siteside.example", sitePhone: "+1-555-0100-SITEPHONE",
  company: "Robo Company Ltd", contactName: "Casey Contactperson", companyEmail: "company-secret@robo.example",
  website: "https://robo-secret-website.example",
  address: "42 Secret Street Siteplace", submitter: "Sam Submitterson", jobSentence: "Move the SECRETBOX totes",
};

function seedJob(requestId = "req-1", extra: Record<string, unknown> = {}) {
  sharedFakeFirestoreState.docs.set(`inboundRequests/${requestId}`, { requestId, request: { buyerType: "site_operator" },
    contact: { email: PLANT.siteEmail, name: PLANT.submitter, phone: PLANT.sitePhone }, site: { name: PLANT.siteName, address: PLANT.address },
    site_task_brief: { summary: PLANT.jobSentence }, ...extra });
}
function seedIntro(requestId = "req-1", companyId = "co-1", extra: Record<string, unknown> = {}) {
  sharedFakeFirestoreState.docs.set(`inboundRequests/${requestId}/introductions/${companyId}`, { schemaVersion: 1, alias: "Company A",
    requestedAtIso: new Date(START).toISOString(), by: "site",
    siteShared: { name: PLANT.siteName, email: PLANT.siteEmail, phone: PLANT.sitePhone },
    companyShared: { company: PLANT.company, contactName: PLANT.contactName, email: PLANT.companyEmail, website: PLANT.website },
    outcomes: [], ...extra });
}
const outbox = () => [...sharedFakeFirestoreState.docs.entries()].filter(([key]) => key.startsWith("captureOutbox/"))
  .map(([key, row]) => ({ id: key.slice("captureOutbox/".length), ...(row as Record<string, any>) }));
const intro = (requestId = "req-1", companyId = "co-1") =>
  sharedFakeFirestoreState.docs.get(`inboundRequests/${requestId}/introductions/${companyId}`) as Record<string, any>;

beforeEach(() => {
  sharedFakeFirestoreState.docs.clear();
  vi.stubEnv("APP_URL", "https://app.example");
  vi.stubEnv("VITE_PUBLIC_APP_URL", "");
});
afterEach(() => vi.unstubAllEnvs());

describe("when a question is owed", () => {
  const base = { requestedAtIso: new Date(START).toISOString(), outcomes: [] };
  it("is owed at 14, 45 and 90 days, the latest that has passed", () => {
    expect(dueOutcomeQuestionDay(base, at(13).getTime(), "site")).toBeNull();
    expect(dueOutcomeQuestionDay(base, at(14).getTime() - 1, "site")).toBeNull();
    expect(dueOutcomeQuestionDay(base, at(14).getTime(), "site")).toBe(14);
    expect(dueOutcomeQuestionDay(base, at(15).getTime(), "site")).toBe(14);
    expect(dueOutcomeQuestionDay(base, at(44).getTime(), "site")).toBe(14);
    expect(dueOutcomeQuestionDay(base, at(45).getTime(), "site")).toBe(45);
    expect(dueOutcomeQuestionDay(base, at(90).getTime(), "site")).toBe(90);
    expect(dueOutcomeQuestionDay(base, at(400).getTime(), "site")).toBe(90);
  });
  it("is never owed to a side after its own final answer, or without a start time", () => {
    for (const state of ["installed", "not_going_ahead"]) for (const by of ["site", "company"] as const) {
      const other = by === "site" ? "company" : "site";
      const answered = { ...base, outcomes: [{ by, state, atIso: at(20).toISOString() }] };
      expect(dueOutcomeQuestionDay(answered, at(45).getTime(), by)).toBeNull();
      // Stress test round 2 (2026-11-24): the other side's final answer never ends this side's questions.
      expect(dueOutcomeQuestionDay(answered, at(45).getTime(), other)).toBe(45);
    }
    // An answer that is not final leaves later dates owed (day 45 is skipped by that answer since day 14; day 90 is asked).
    expect(dueOutcomeQuestionDay({ ...base, outcomes: [{ by: "site", state: "quote_given", atIso: at(20).toISOString() }] }, at(90).getTime(), "site")).toBe(90);
    expect(dueOutcomeQuestionDay({ outcomes: [] }, at(45).getTime(), "site")).toBeNull();
    expect(dueOutcomeQuestionDay({ requestedAtIso: "not a date" }, at(45).getTime(), "site")).toBeNull();
    expect(dueOutcomeQuestionDay({ ...base, cancelledAtIso: at(1).toISOString() }, at(45).getTime(), "company")).toBeNull();
  });
});

describe("sweepOutcomeQuestions", () => {
  it("sends nothing at day 13, one email per side at day 14, nothing new at 15, then once at 45 and once at 90", async () => {
    seedJob(); seedIntro();
    expect(await sweepOutcomeQuestions({ now: at(13) })).toEqual({ examined: 1, queued: 0 });
    expect(outbox()).toHaveLength(0);
    expect((await sweepOutcomeQuestions({ now: at(14) })).queued).toBe(2);
    expect(outbox().map(row => row.id).sort()).toEqual([
      "job-outcome-question:req-1:co-1:company:d14", "job-outcome-question:req-1:co-1:site:d14"]);
    expect((await sweepOutcomeQuestions({ now: at(15) })).queued).toBe(0);
    expect((await sweepOutcomeQuestions({ now: at(45) })).queued).toBe(2);
    expect((await sweepOutcomeQuestions({ now: at(90) })).queued).toBe(2);
    expect((await sweepOutcomeQuestions({ now: at(120) })).queued).toBe(0);
    expect(outbox()).toHaveLength(6);
    expect(new Set(outbox().map(row => row.kind))).toEqual(new Set(["job_outcome_question"]));
  });

  // A failed write read as "already queued": the due time moved on and the question was never asked.
  it("keeps the job due when a question could not be written, and asks it at the next pass, at day 90 too", async () => {
    seedJob(); seedIntro();
    const { dbAdmin } = await import("../../client/src/lib/firebaseAdmin");
    const store = dbAdmin as unknown as { collection: (name: string) => any };
    const collection = store.collection;
    const failOneCompanyCreate = () => {
      let failures = 1;
      store.collection = (name: string) => {
        const real = collection(name);
        return name !== "captureOutbox" ? real : { ...real, doc: (id: string) => {
          const ref = real.doc(id);
          return !id.includes(":company:") ? ref : Object.assign(Object.create(ref), { create: async (data: unknown) => {
            if (failures-- > 0) throw Object.assign(new Error("UNAVAILABLE"), { code: 14 });
            return ref.create(data);
          } });
        } };
      };
    };
    const due = () => (sharedFakeFirestoreState.docs.get("inboundRequests/req-1") as Record<string, any>).outcome_questions_due_at_ms;
    const companyRows = () => outbox().map(row => row.id).filter(id => id.includes(":company:")).sort();
    try {
      for (const day of [14, 90]) {
        failOneCompanyCreate();
        await sweepOutcomeQuestions({ now: at(day, 60_000) });
        expect(companyRows()).not.toContain(`job-outcome-question:req-1:co-1:company:d${day}`);
        expect(due()).toBeGreaterThan(at(day).getTime());
        expect(due()).toBeLessThanOrEqual(at(day, 60_000 + 15 * 60_000).getTime());
        await sweepOutcomeQuestions({ now: at(day, 20 * 60_000) });
        expect(companyRows()).toContain(`job-outcome-question:req-1:co-1:company:d${day}`);
      }
    } finally { store.collection = collection; }
    // A row that is there already is not a failure: the due time moves on.
    sharedFakeFirestoreState.docs.set("inboundRequests/req-1", { ...(sharedFakeFirestoreState.docs.get("inboundRequests/req-1") as object),
      outcome_questions_due_at_ms: at(90, 30 * 60_000).getTime() });
    expect((await sweepOutcomeQuestions({ now: at(90, 30 * 60_000) })).queued).toBe(0);
    expect(due()).toBeNull();
  });

  it("is idempotent: the same sweep twice queues once", async () => {
    seedJob(); seedIntro();
    await sweepOutcomeQuestions({ now: at(14) });
    const first = JSON.stringify(outbox());
    expect((await sweepOutcomeQuestions({ now: at(14) })).queued).toBe(0);
    expect(JSON.stringify(outbox())).toBe(first);
  });

  it("sends nothing more to a side after its own final answer, and still asks the other side", async () => {
    seedJob(); seedIntro("req-1", "co-1", { outcomes: [{ by: "company", state: "installed", atIso: at(20).toISOString() }] });
    seedJob("req-2"); seedIntro("req-2", "co-1", { outcomes: [{ by: "site", state: "not_going_ahead", atIso: at(20).toISOString() }] });
    expect((await sweepOutcomeQuestions({ now: at(45) })).queued).toBe(2);
    expect(outbox().map(row => row.id).sort()).toEqual([
      "job-outcome-question:req-1:co-1:site:d45", "job-outcome-question:req-2:co-1:company:d45"]);
    seedIntro("req-1", "co-1", { outcomes: [{ by: "company", state: "installed", atIso: at(20).toISOString() },
      { by: "site", state: "not_going_ahead", atIso: at(50).toISOString() }] });
    expect((await sweepOutcomeQuestions({ now: at(90) })).queued).toBe(1);
    expect(outbox().map(row => row.id)).not.toContain("job-outcome-question:req-1:co-1:site:d90");
  });

  it("sends nothing after a withdrawal", async () => {
    seedJob("req-1", { request: { buyerType: "site_operator", consent_attestation: { withdrawn_at_iso: at(5).toISOString() } } }); seedIntro("req-1");
    seedJob("req-2", { capture_withdrawal: { requested_at_iso: at(5).toISOString() } }); seedIntro("req-2");
    expect((await sweepOutcomeQuestions({ now: at(14) })).queued).toBe(0);
    expect(outbox()).toHaveLength(0);
  });

  it("still asks both sides after the site closed its job or the job left the companies' list", async () => {
    seedJob("req-1", { testListed: false }); seedIntro("req-1");
    expect((await sweepOutcomeQuestions({ now: at(14) })).queued).toBe(2);
  });

  it("asks only a side it has an address for, about a counterpart it has a name for", async () => {
    seedJob(); seedIntro("req-1", "co-1", { companyShared: { contactName: PLANT.contactName, email: PLANT.companyEmail } });
    await sweepOutcomeQuestions({ now: at(14) });
    // No company name: the site is not asked "How did it go with ?"; the company is still asked about the site.
    expect(outbox().map(row => row.id)).toEqual(["job-outcome-question:req-1:co-1:company:d14"]);
  });

  it("ignores documents that are not introductions on a job", async () => {
    sharedFakeFirestoreState.docs.set("robotTeams/t1/introductions/x", { requestedAtIso: new Date(START).toISOString() });
    expect((await sweepOutcomeQuestions({ now: at(14) })).queued).toBe(0);
    expect(introductionPath("inboundRequests/r/introductions/c")).toEqual({ requestId: "r", companyId: "c" });
    expect(introductionPath("robotTeams/t1/introductions/x")).toBeNull();
  });
});

// X-3 and S-13 (owner-approved 2026-11-30): one email per round per job to the site, listing every company it was
// introduced to, not one per company; each company still gets its own.
describe("the site's one email per round (X-3)", () => {
  const companyShared = (name: string, tag: string) => ({ company: name, contactName: `Casey ${tag}`, email: `${tag}@co.example`,
    website: `https://${tag}.example` });
  function seedThree() {
    seedJob();
    seedIntro("req-1", "co-1", { companyShared: companyShared("Cedar Robotics", "cedar") });
    seedIntro("req-1", "co-2", { companyShared: companyShared("Alder Robotics", "alder") });
    // Introduced three days later: its own day 14 falls within the week after the round's.
    seedIntro("req-1", "co-3", { companyShared: companyShared("Birch Robotics", "birch"), requestedAtIso: at(3).toISOString() });
  }
  const siteRows = () => outbox().filter(row => row.to === PLANT.siteEmail);

  it("asks the site about every company it met on the job in one email, once per date; each company is asked on its own", async () => {
    seedThree();
    expect((await sweepOutcomeQuestions({ now: at(14) })).queued).toBe(3);
    expect(outbox().filter(row => row.to !== PLANT.siteEmail).map(row => row.id).sort()).toEqual([
      "job-outcome-question:req-1:co-1:company:d14", "job-outcome-question:req-1:co-2:company:d14"]);
    expect(siteRows()).toHaveLength(1);
    const [round] = siteRows();
    expect(round.id).toMatch(/^job-outcome-question:req-1:site-round:[a-f0-9]{32}$/);
    expect(round.subject).toBe("How did it go with the 3 companies you met?");
    const paragraphs = round.body.split("\n\n");
    expect(paragraphs[0]).toBe("Press one answer under each company to tell us what happened with it.");
    // One section per company, by name, each with its eight answers (three added 2026-12-06: robot on site, doing the job, stopped).
    expect(paragraphs.filter((paragraph: string) => !paragraph.includes(":\n")).slice(1)).toEqual(["Alder Robotics", "Birch Robotics", "Cedar Robotics"]);
    expect(paragraphs.filter((paragraph: string) => /^[A-Za-z ]+:\nhttps:\/\/app\.example\/api\/job-outcomes\/\S+$/.test(paragraph))).toHaveLength(24);
    for (const value of [PLANT.contactName, PLANT.companyEmail, PLANT.website, PLANT.siteEmail, PLANT.sitePhone, PLANT.address, PLANT.submitter,
      PLANT.jobSentence, PLANT.siteName, "Casey", "@co.example", "co-1", "Company A"]) expect(`${round.subject}\n${round.body}`).not.toContain(value);
    // Each link answers for its own company.
    const section = (name: string) => round.body.split(`${name}\n\n`)[1].split("\n\n").slice(0, 5);
    const companyOf = (paragraph: string) => verifyJobOutcomeToken(paragraph.split("/api/job-outcomes/")[1], at(14).getTime())?.c;
    expect(section("Birch Robotics").map(companyOf)).toEqual(["co-3", "co-3", "co-3", "co-3", "co-3"]);
    expect(section("Alder Robotics").map(companyOf)).toEqual(["co-2", "co-2", "co-2", "co-2", "co-2"]);
    for (const id of ["co-1", "co-2", "co-3"]) expect(intro("req-1", id).siteOutcomeAsked).toEqual({ d14: round.id });
    expect(await outcomeQuestionIsCurrent({ kind: "job_outcome_question", requestId: "req-1", idempotencyKey: round.id,
      outcomeRound: round.outcomeRound })).toBe(true);
    // The third company's own day 14: it is asked; the site was asked about it already.
    expect((await sweepOutcomeQuestions({ now: at(17) })).queued).toBe(1);
    expect(siteRows()).toHaveLength(1);
    expect((await sweepOutcomeQuestions({ now: at(18) })).queued).toBe(0);
    // Day 45: one email to the site again, about all three.
    expect((await sweepOutcomeQuestions({ now: at(45) })).queued).toBe(3);
    expect(siteRows()).toHaveLength(2);
    expect(siteRows().map(row => row.subject)).toEqual(["How did it go with the 3 companies you met?", "How did it go with the 3 companies you met?"]);
    // Once the site said "Not going ahead" about every one, the round is no longer owed.
    for (const id of ["co-1", "co-2", "co-3"]) seedIntro("req-1", id, { companyShared: companyShared(id, id),
      outcomes: [{ by: "site", state: "not_going_ahead", atIso: at(46).toISOString() }] });
    expect(await outcomeQuestionIsCurrent({ kind: "job_outcome_question", requestId: "req-1", idempotencyKey: round.id,
      outcomeRound: round.outcomeRound })).toBe(false);
  });

  it("keeps one introduction's own email, and asks a job's later introduction in its own round", async () => {
    seedJob(); seedIntro("req-1", "co-1");
    seedIntro("req-1", "co-2", { companyShared: companyShared("Alder Robotics", "alder"), requestedAtIso: at(30).toISOString() });
    expect((await sweepOutcomeQuestions({ now: at(14) })).queued).toBe(2);
    expect(siteRows().map(row => [row.id, row.subject])).toEqual([["job-outcome-question:req-1:co-1:site:d14", `How did it go with ${PLANT.company}?`]]);
    expect((await sweepOutcomeQuestions({ now: at(44) })).queued).toBe(2);
    // co-2's day 14 (day 44) with co-1's day 45 the next day: one email about both.
    expect(siteRows()).toHaveLength(2);
    expect(siteRows()[1].subject).toBe("How did it go with the 2 companies you met?");
    expect((await sweepOutcomeQuestions({ now: at(45) })).queued).toBe(1);
    expect(siteRows()).toHaveLength(2);
  });
});

describe("the page's marks and the emailed answers are one record (X-3)", () => {
  const token = (by: "site" | "company", state: any) => createJobOutcomeToken({ requestId: "req-1", companyId: "co-1", by, state,
    nowMs: at(14).getTime() });

  it("an emailed site visit or deployment agreed marks the site's page; the company's answer does not", async () => {
    seedJob(); seedIntro();
    expect(await recordOutcomeAnswer(token("company", "pilot_agreed"), at(15))).toMatchObject({ recorded: true });
    expect(intro().progress).toBeUndefined();
    expect(await recordOutcomeAnswer(token("site", "site_visit"), at(16))).toMatchObject({ recorded: true });
    expect(intro().progress).toMatchObject({ visitAtIso: at(16).toISOString(), markedBy: "site" });
    expect(await recordOutcomeAnswer(token("site", "pilot_agreed"), at(20))).toMatchObject({ recorded: true });
    expect(intro().progress).toMatchObject({ visitAtIso: at(16).toISOString(), pilotAtIso: at(20).toISOString() });
    // A later "We met" leaves the marks as they are.
    expect(await recordOutcomeAnswer(token("site", "met"), at(22))).toMatchObject({ recorded: true });
    expect(intro().progress).toMatchObject({ visitAtIso: at(16).toISOString(), pilotAtIso: at(20).toISOString() });
  });

  it("a mark on the site's page is its answer, recorded once, and the email's same answer soon after is the same one", async () => {
    const { markIntroductionProgress } = await import("../utils/jobIntroductions");
    seedJob("req-1", { company_aliases: { "co-1": "A" } }); seedIntro();
    expect(await markIntroductionProgress({ requestId: "req-1", alias: "A", step: "visit", done: true }, () => at(16)))
      .toEqual({ ok: true, progress: { visitAtIso: at(16).toISOString() } });
    expect(intro().outcomes.map(({ by, state, atIso }: Record<string, unknown>) => ({ by, state, atIso })))
      .toEqual([{ by: "site", state: "site_visit", atIso: at(16).toISOString() }]);
    expect(intro().latestOutcomeBySide).toEqual({ site: { state: "site_visit", atIso: at(16).toISOString(), reason: null } });
    expect(latestOutcome(intro()).site).toMatchObject({ state: "site_visit" });
    // Pressed again: nothing new. The email's "Site visit booked or done" within the hour: the same answer.
    await markIntroductionProgress({ requestId: "req-1", alias: "A", step: "visit", done: true }, () => at(16.01));
    expect(await recordOutcomeAnswer(token("site", "site_visit"), new Date(at(16).getTime() + 60_000))).toMatchObject({ recorded: false });
    expect(intro().outcomes).toHaveLength(1);
    await markIntroductionProgress({ requestId: "req-1", alias: "A", step: "pilot", done: true }, () => at(30));
    expect(intro().outcomes.map(({ state }: Record<string, unknown>) => state)).toEqual(["site_visit", "pilot_agreed"]);
    // Taken back on the page: what was answered stays on record (the mark itself is the page's, `markIntroductionProgress`).
    expect(await markIntroductionProgress({ requestId: "req-1", alias: "A", step: "pilot", done: false }, () => at(31)))
      .toEqual({ ok: true, progress: { visitAtIso: at(16).toISOString() } });
    expect(intro().outcomes).toHaveLength(2);
    // After the site's own final answer a mark is still kept on its page, and nothing more is recorded as an answer.
    seedIntro("req-1", "co-1", { outcomes: [{ by: "site", state: "not_going_ahead", atIso: at(40).toISOString() }] });
    await markIntroductionProgress({ requestId: "req-1", alias: "A", step: "visit", done: true }, () => at(41));
    expect(intro().progress.visitAtIso).toBe(at(41).toISOString());
    expect(intro().outcomes).toHaveLength(1);
  });
});

describe("the two emails", () => {
  it("say one sentence, name only the other side, and carry one link per answer; nothing else of either side appears", async () => {
    seedJob(); seedIntro();
    await sweepOutcomeQuestions({ now: at(14) });
    const site = outbox().find(row => row.id.endsWith(":site:d14"))!;
    const company = outbox().find(row => row.id.endsWith(":company:d14"))!;
    expect(site.to).toBe(PLANT.siteEmail);
    expect(company.to).toBe(PLANT.companyEmail);
    expect(site.subject).toBe(`How did it go with ${PLANT.company}?`);
    expect(company.subject).toBe(`How did it go with ${PLANT.siteName}?`);
    const lines = (body: string) => body.split("\n");
    // Two presses (the link, then the button on its page): never "one click" (review S2).
    expect(lines(site.body)[0]).toBe(`Press one to tell us what happened with ${PLANT.company}.`);
    expect(lines(company.body)[0]).toBe(`Press one to tell us what happened with ${PLANT.siteName}.`);
    // Each answer is its own "Label:" paragraph and link, which the HTML part draws as labelled buttons (e-012).
    const answers = (body: string) => body.split("\n\n").slice(1);
    for (const row of [site, company]) {
      expect(lines(row.body)[1]).toBe("");
      // Owner, 2026-11-25: each answer is a step either side can see for itself (`OUTCOME_STATES`); the three after a
      // deployment is agreed were added on 2026-12-06 and meet the same test.
      expect(answers(row.body).map(paragraph => paragraph.split(":\n")[0])).toEqual(["No contact yet", "We met",
        "Site visit booked or done", "Deployment agreed", "Robot on site", "Robot doing the job", "Robot stopped", "Not going ahead"]);
      for (const paragraph of answers(row.body)) expect(paragraph).toMatch(/^[A-Za-z ]+:\nhttps:\/\/app\.example\/api\/job-outcomes\/[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
    }
    const forbiddenInSite = [PLANT.contactName, PLANT.companyEmail, PLANT.website, PLANT.siteEmail, PLANT.sitePhone, PLANT.address,
      PLANT.submitter, PLANT.jobSentence, PLANT.siteName, "co-1", "Company A"];
    const forbiddenInCompany = [PLANT.siteEmail, PLANT.sitePhone, PLANT.address, PLANT.submitter, PLANT.jobSentence, PLANT.contactName,
      PLANT.companyEmail, PLANT.website, PLANT.company, "co-1", "Company A"];
    for (const value of forbiddenInSite) expect(`${site.subject}\n${site.body}`).not.toContain(value);
    for (const value of forbiddenInCompany) expect(`${company.subject}\n${company.body}`).not.toContain(value);
    // The links themselves carry no name or address: only ids, a side and an answer.
    for (const row of [site, company]) for (const paragraph of answers(row.body)) {
      const token = paragraph.split("/api/job-outcomes/")[1];
      const decoded = Buffer.from(token.split(".")[0], "base64url").toString();
      for (const value of Object.values(PLANT)) expect(decoded).not.toContain(value);
    }
  });
});

// Efficiency audit T3 (2026-12-02): a pass reads the jobs whose introductions are owed a question now, not every
// introduction ever.
describe("what a pass reads", () => {
  const BACKFILL = "automationCursors/job_outcome_questions_due_backfill";
  const backfillDone = () => sharedFakeFirestoreState.docs.set(BACKFILL, { complete_at_iso: at(0).toISOString() });
  /** `count` jobs with one introduction each, as the introduction left them: due on its first question day. */
  function seedIntroducedJobs(count: number) {
    for (let index = 0; index < count; index += 1) {
      seedJob(`req-${index}`, { outcome_questions_due_at_ms: at(14).getTime() });
      seedIntro(`req-${index}`, "co-1");
    }
  }
  const readsOfOnePass = async (now: Date) => {
    sharedFakeFirestoreState.reads = 0;
    const summary = await sweepOutcomeQuestions({ now });
    return { reads: sharedFakeFirestoreState.reads, summary };
  };

  it("costs the same few reads with 10 or 5,000 introductions when none is owed a question", async () => {
    backfillDone(); seedIntroducedJobs(10);
    const small = await readsOfOnePass(at(5));
    sharedFakeFirestoreState.docs.clear();
    backfillDone(); seedIntroducedJobs(5_000);
    const large = await readsOfOnePass(at(5));
    // The backfill's marker and one empty query of due jobs.
    expect(small).toEqual({ reads: 2, summary: { examined: 0, queued: 0 } });
    expect(large).toEqual(small);
  });

  it("still asks a job that is due among 5,000 that are not, and then reads it again only on its next question day", async () => {
    backfillDone(); seedIntroducedJobs(5_000);
    // Introduced ten days before the rest: its day 14 is day 4.
    seedJob("req-due", { outcome_questions_due_at_ms: at(4).getTime() });
    seedIntro("req-due", "co-1", { requestedAtIso: at(-10).toISOString() });
    const { reads, summary } = await readsOfOnePass(at(5));
    expect(summary).toEqual({ examined: 1, queued: 2 });
    expect(outbox().map(row => row.id).sort()).toEqual(["job-outcome-question:req-due:co-1:company:d14",
      "job-outcome-question:req-due:co-1:site:d14"]);
    expect(reads).toBeLessThan(40);
    expect(sharedFakeFirestoreState.docs.get("inboundRequests/req-due")).toMatchObject({ outcome_questions_due_at_ms: at(35).getTime() });
  });

  it("gives a job introduced before the due time existed one, asks it on time, and stops when nothing more is owed", async () => {
    seedJob(); seedIntro();
    seedJob("req-2", { capture_withdrawal: { requested_at_iso: at(5).toISOString() } }); seedIntro("req-2");
    expect(await sweepOutcomeQuestions({ now: at(1) })).toMatchObject({ queued: 0 });
    expect(sharedFakeFirestoreState.docs.get("inboundRequests/req-1")).toMatchObject({ outcome_questions_due_at_ms: at(14).getTime() });
    // A withdrawn job is owed nothing: it is not read again.
    expect(sharedFakeFirestoreState.docs.get("inboundRequests/req-2")).toMatchObject({ outcome_questions_due_at_ms: null });
    // A day on, a second scan finds every record stamped: the backfill is done and a pass reads only what is due.
    await sweepOutcomeQuestions({ now: at(2) });
    expect(sharedFakeFirestoreState.docs.get(BACKFILL)).toHaveProperty("complete_at_iso");
    expect((await readsOfOnePass(at(3))).reads).toBe(2);
    expect((await sweepOutcomeQuestions({ now: at(14) })).queued).toBe(2);
    expect((await sweepOutcomeQuestions({ now: at(45) })).queued).toBe(2);
    expect((await sweepOutcomeQuestions({ now: at(90) })).queued).toBe(2);
    expect(sharedFakeFirestoreState.docs.get("inboundRequests/req-1")).toMatchObject({ outcome_questions_due_at_ms: null });
    expect(outbox()).toHaveLength(6);
  });

  // Review of #1500 (2026-12-02): an address that could not be decrypted read as no recipient, so the pass queued
  // nothing, set the job's next look to day 45, and the day-14 question was never asked.
  it("looks again shortly, and skips no round, when an address cannot be decrypted", async () => {
    backfillDone();
    seedJob("req-1", { outcome_questions_due_at_ms: at(14).getTime() }); seedIntro("req-1", "co-1");
    keyService.down = true;
    try {
      expect(await sweepOutcomeQuestions({ now: at(14) })).toMatchObject({ queued: 0 });
    } finally { keyService.down = false; }
    expect(outbox()).toHaveLength(0);
    // Not day 45: the job is looked at again in 15 minutes.
    expect(sharedFakeFirestoreState.docs.get("inboundRequests/req-1")).toMatchObject({ outcome_questions_due_at_ms: at(14, 15 * 60_000).getTime() });
    expect(await sweepOutcomeQuestions({ now: at(14, 15 * 60_000) })).toMatchObject({ queued: 2 });
    expect(outbox().map(row => row.id).sort()).toEqual(["job-outcome-question:req-1:co-1:company:d14",
      "job-outcome-question:req-1:co-1:site:d14"]);
    expect(sharedFakeFirestoreState.docs.get("inboundRequests/req-1")).toMatchObject({ outcome_questions_due_at_ms: at(45).getTime() });
  });

  it("is due on an introduction's first question day, or sooner for an earlier one, and at once on a job never given a time", () => {
    const made = START;
    expect(outcomeQuestionsDueOnIntroduction(undefined, made)).toBe(made);
    expect(outcomeQuestionsDueOnIntroduction(null, made)).toBe(at(14).getTime());
    expect(outcomeQuestionsDueOnIntroduction(at(3).getTime(), made)).toBe(at(3).getTime());
    expect(outcomeQuestionsDueOnIntroduction(at(30).getTime(), made)).toBe(at(14).getTime());
    const base = { requestedAtIso: new Date(START).toISOString(), outcomes: [] };
    expect(nextOutcomeQuestionDueAtMs([base], at(14).getTime())).toBe(at(45).getTime());
    expect(nextOutcomeQuestionDueAtMs([base], at(90).getTime())).toBeNull();
    // One side's final answer leaves the other side's dates; both ended, or a cancelled introduction, leaves none.
    expect(nextOutcomeQuestionDueAtMs([{ ...base, outcomes: [{ by: "site", state: "not_going_ahead", atIso: at(20).toISOString() }] }],
      at(20).getTime())).toBe(at(45).getTime());
    expect(nextOutcomeQuestionDueAtMs([{ ...base, cancelledAtIso: at(1).toISOString() }], at(1).getTime())).toBeNull();
  });
});

describe("a job from the public start form", () => {
  // Its typed address is stored as the site's name (e-015): the company is asked about "the site at" it.
  it("asks the company about the site at its address, which the introduction already gave it", async () => {
    seedJob(); seedIntro("req-1", "co-1", { siteShared: { name: PLANT.address, email: PLANT.siteEmail, location: PLANT.address } });
    await sweepOutcomeQuestions({ now: at(14) });
    const company = outbox().find(row => row.id.endsWith(":company:d14"))!;
    expect(company.subject).toBe(`How did it go with the site at ${PLANT.address}?`);
    expect(company.body.split("\n")[0]).toBe(`Press one to tell us what happened with the site at ${PLANT.address}.`);
    expect(outbox().find(row => row.id.endsWith(":site:d14"))!.subject).toBe(`How did it go with ${PLANT.company}?`);
  });
});

describe("signed links", () => {
  const params = { requestId: "req-1", companyId: "co-1", by: "site" as const, state: "quote_given" as const };
  it("verify for their own purpose, and expire after 30 days", () => {
    const token = createJobOutcomeToken({ ...params, nowMs: START });
    expect(verifyJobOutcomeToken(token, START + 29 * DAY)).toMatchObject({ kind: "job_outcome", r: "req-1", c: "co-1", by: "site", state: "quote_given" });
    expect(verifyJobOutcomeToken(token, START + 30 * DAY)).toBeNull();
  });
  it("refuse a tampered payload or signature", () => {
    const token = createJobOutcomeToken(params);
    const [payload, signature] = token.split(".");
    const swapped = Buffer.from(Buffer.from(payload, "base64url").toString().replace('"site"', '"company"')).toString("base64url");
    expect(verifyJobOutcomeToken(`${swapped}.${signature}`)).toBeNull();
    const state = Buffer.from(Buffer.from(payload, "base64url").toString().replace("quote_given", "installed")).toString("base64url");
    expect(verifyJobOutcomeToken(`${state}.${signature}`)).toBeNull();
    // Always a different signature: replacing the end with "AA" was no change at all when it already ended so (about one
    // run in 4,096 failed, stress test 2026-11-27).
    expect(verifyJobOutcomeToken(`${payload}.${signature.slice(0, -1)}${signature.endsWith("A") ? "B" : "A"}`)).toBeNull();
    expect(verifyJobOutcomeToken(`${payload}.`)).toBeNull();
    expect(verifyJobOutcomeToken("")).toBeNull();
  });
  it("refuse a link signed with the same secret for another purpose", () => {
    for (const other of [createCaptureUploadToken({ requestId: "req-1", captureId: "walkthrough-req-1", sceneId: "site-req-1" }),
      createRequestReviewToken("req-1"), createSiteClaimToken("req-1")]) expect(verifyJobOutcomeToken(other)).toBeNull();
  });
});

describe("recording an answer", () => {
  it("appends { by, state, atIso }; a later answer from the same side appends; the latest per side is current", async () => {
    seedJob(); seedIntro();
    // Each email's links are issued at its own time; a later question's link is a different link.
    const token = (by: "site" | "company", state: any, issuedDay = 14) =>
      createJobOutcomeToken({ requestId: "req-1", companyId: "co-1", by, state, nowMs: at(issuedDay).getTime() });
    expect(await recordOutcomeAnswer(token("site", "still_talking"), at(14))).toEqual({ ok: true, state: "still_talking", recorded: true });
    expect(await recordOutcomeAnswer(token("company", "quote_given"), at(15))).toMatchObject({ recorded: true });
    // A second click on the same link soon after is one answer.
    expect(await recordOutcomeAnswer(token("site", "still_talking"), new Date(at(14).getTime() + 60_000))).toMatchObject({ recorded: false });
    expect(await recordOutcomeAnswer(token("site", "still_talking", 45), at(45))).toMatchObject({ recorded: true });
    expect(await recordOutcomeAnswer(token("site", "going_ahead", 45), at(46))).toMatchObject({ recorded: true });
    expect(intro().outcomes.map(({ link: _link, ...row }: Record<string, unknown>) => row)).toEqual([
      { by: "site", state: "still_talking", atIso: at(14).toISOString() },
      { by: "company", state: "quote_given", atIso: at(15).toISOString() },
      { by: "site", state: "still_talking", atIso: at(45).toISOString() },
      { by: "site", state: "going_ahead", atIso: at(46).toISOString() }]);
    expect(latestOutcome(intro())).toEqual({
      site: { by: "site", state: "going_ahead", atIso: at(46).toISOString() },
      company: { by: "company", state: "quote_given", atIso: at(15).toISOString() },
      latest: { by: "site", state: "going_ahead", atIso: at(46).toISOString() } });
    expect(latestOutcome(null)).toEqual({ site: null, company: null, latest: null });
  });

  // Review S3 (planner: a final answer is final) and the review's probe P5, as asserting tests.
  it("records nothing more from a side after its own final answer, and says only that side's answer", async () => {
    seedJob(); seedIntro();
    const token = (by: "site" | "company", state: any) => createJobOutcomeToken({ requestId: "req-1", companyId: "co-1", by, state, nowMs: at(14).getTime() });
    expect(await recordOutcomeAnswer(token("company", "installed"), at(15))).toMatchObject({ ok: true, recorded: true });
    // An older link of the same side, still within its 30 days: nothing recorded, and its own answer said.
    expect(await recordOutcomeAnswer(token("company", "going_ahead"), at(21))).toMatchObject({ recorded: false, finalAlready: "installed" });
    expect(intro().outcomes).toHaveLength(1);
    expect(latestOutcome(intro()).latest).toMatchObject({ state: "installed" });
  });

  // Stress test round 2 (2026-11-24): the company's "Not going ahead" on day 14 refused the site's "Installed".
  it("records each side's answer whatever the other side said, and never tells one side the other's", async () => {
    seedJob(); seedIntro();
    const token = (by: "site" | "company", state: any) => createJobOutcomeToken({ requestId: "req-1", companyId: "co-1", by, state, nowMs: at(14).getTime() });
    expect(await recordOutcomeAnswer(token("company", "not_going_ahead"), at(15))).toEqual({ ok: true, state: "not_going_ahead", recorded: true });
    expect(await recordOutcomeAnswer(token("site", "installed"), at(16))).toEqual({ ok: true, state: "installed", recorded: true });
    expect(await recordOutcomeAnswer(token("site", "still_talking"), at(20)))
      .toEqual({ ok: true, state: "still_talking", recorded: false, finalAlready: "installed" });
    expect(intro().outcomes.map((row: { by: string; state: string }) => `${row.by}:${row.state}`))
      .toEqual(["company:not_going_ahead", "site:installed"]);
    expect(latestOutcome(intro())).toMatchObject({ site: { state: "installed" }, company: { state: "not_going_ahead" } });
  });

  it("records the same link once, however long apart it is used again", async () => {
    seedJob(); seedIntro();
    const link = createJobOutcomeToken({ requestId: "req-1", companyId: "co-1", by: "site", state: "still_talking", nowMs: at(14).getTime() });
    expect(await recordOutcomeAnswer(link, at(15))).toMatchObject({ recorded: true });
    expect(await recordOutcomeAnswer(link, at(21))).toMatchObject({ recorded: false });
    expect(intro().outcomes).toHaveLength(1);
  });

  it("refuses after a withdrawal, for a missing introduction, and for a bad link", async () => {
    seedJob("req-1", { request: { buyerType: "site_operator", consent_attestation: { withdrawn_at_iso: at(5).toISOString() } } }); seedIntro();
    expect(await recordOutcomeAnswer(createJobOutcomeToken({ requestId: "req-1", companyId: "co-1", by: "site", state: "installed" })))
      .toEqual({ ok: false, reason: "closed" });
    expect(await recordOutcomeAnswer(createJobOutcomeToken({ requestId: "req-1", companyId: "co-9", by: "site", state: "installed" })))
      .toEqual({ ok: false, reason: "not_found" });
    expect(await recordOutcomeAnswer("nope.nope")).toEqual({ ok: false, reason: "invalid_link" });
    expect(intro().outcomes).toEqual([]);
  });
});

describe("the answers offered since 2026-11-25, and their recording", () => {
  const token = (by: "site" | "company", state: any, issuedDay = 14) =>
    createJobOutcomeToken({ requestId: "req-1", companyId: "co-1", by, state, nowMs: at(issuedDay).getTime() });

  it("records a reason with Not going ahead only, from the closed list, and the latest answer of each side", async () => {
    seedJob(); seedIntro();
    expect(await recordOutcomeAnswer(token("company", "met"), at(14), { reason: "cost" }))
      .toEqual({ ok: true, state: "met", recorded: true });
    expect(await recordOutcomeAnswer(token("site", "not_going_ahead"), at(15), { reason: "timing" }))
      .toEqual({ ok: true, state: "not_going_ahead", recorded: true, notGoingAheadReason: "timing" });
    expect(intro().outcomes.map(({ link: _link, ...row }: Record<string, unknown>) => row)).toEqual([
      { by: "company", state: "met", atIso: at(14).toISOString() },
      { by: "site", state: "not_going_ahead", atIso: at(15).toISOString(), reason: "timing" }]);
    expect(intro().latestOutcomeBySide).toEqual({ company: { state: "met", atIso: at(14).toISOString(), reason: null },
      site: { state: "not_going_ahead", atIso: at(15).toISOString(), reason: "timing" } });
    // "Not going ahead" is final for the side that said it; the other side's later answers still go in.
    expect(await recordOutcomeAnswer(token("site", "met", 45), at(45))).toMatchObject({ recorded: false, finalAlready: "not_going_ahead" });
    expect(await recordOutcomeAnswer(token("company", "site_visit", 45), at(45))).toMatchObject({ recorded: true });
    expect(await recordOutcomeAnswer(token("company", "pilot_agreed", 90), at(90))).toMatchObject({ recorded: true });
    expect(intro().latestOutcomeBySide.company).toEqual({ state: "pilot_agreed", atIso: at(90).toISOString(), reason: null });
    expect(latestOutcome(intro())).toMatchObject({ site: { state: "not_going_ahead", reason: "timing" }, company: { state: "pilot_agreed" } });
  });

  it("records no reason it does not offer, and still records an answer from a link sent before the list changed", async () => {
    seedJob(); seedIntro();
    expect(await recordOutcomeAnswer(token("company", "not_going_ahead"), at(14), { reason: "<script>" }))
      .toEqual({ ok: true, state: "not_going_ahead", recorded: true });
    expect(intro().outcomes[0].reason).toBeUndefined();
    expect(await recordOutcomeAnswer(token("site", "quote_given"), at(15))).toMatchObject({ recorded: true });
    expect(intro().latestOutcomeBySide.site).toEqual({ state: "quote_given", atIso: at(15).toISOString(), reason: null });
    // Questions end on a side's own "Not going ahead" (or the earlier "Installed"), never on "Deployment agreed" (day 45 is
    // skipped by that answer since day 14; day 90 is still asked).
    expect(dueOutcomeQuestionDay({ requestedAtIso: new Date(START).toISOString(),
      outcomes: [{ by: "site", state: "pilot_agreed", atIso: at(20).toISOString() }] }, at(90).getTime(), "site")).toBe(90);
  });

  it("touches no billable event: an answer is never one", async () => {
    seedJob(); seedIntro();
    const event = { kind: "introduction", requestId: "req-1", companyId: "co-1", atIso: new Date(START).toISOString(), priceUsd: null,
      status: "recorded_no_price", madeAtIso: new Date(START).toISOString() };
    sharedFakeFirestoreState.docs.set("billableEvents/introduction-req-1-co-1", event);
    const before = [...sharedFakeFirestoreState.docs.keys()].filter(key => key.startsWith("billableEvents/"));
    for (const state of ["no_contact_yet", "met", "site_visit", "pilot_agreed"] as const)
      await recordOutcomeAnswer(token("company", state, 14), at(14 + ["no_contact_yet", "met", "site_visit", "pilot_agreed"].indexOf(state)));
    await recordOutcomeAnswer(token("site", "not_going_ahead"), at(20), { reason: "cost" });
    await sweepOutcomeQuestions({ now: at(45) });
    expect([...sharedFakeFirestoreState.docs.keys()].filter(key => key.startsWith("billableEvents/"))).toEqual(before);
    expect(sharedFakeFirestoreState.docs.get("billableEvents/introduction-req-1-co-1")).toEqual(event);
    expect(JSON.stringify(intro())).not.toMatch(/price|billable|charge/i);
  });
});

/** Final terms agreed on the introduction, under the given statement versions (`finalTermsRecord.ts`). */
function agreedTerms(companyStatementVersion: string, siteStatementVersion: string) {
  return { finalTerms: { versions: [{ n: 1, status: "agreed", sentAtIso: at(10).toISOString(), agreedAtIso: at(11).toISOString(),
    companyStatementVersion, siteStatementVersion,
    terms: { startDate: "2026-08-20", endDate: "2026-09-20", robots: { count: 1, which: "Arm One" }, work: "Fold laundry",
      successRule: "Ten items a minute", siteProvides: [], sitePays: { kind: "nothing" }, afterPilot: "undecided" } }] } };
}
const TERMS_2 = () => agreedTerms("final-terms-company-2026-12-09.2", "final-terms-site-2026-12-09.2");
const TERMS_1 = () => agreedTerms("final-terms-company-2026-12-08.1", "final-terms-site-2026-12-08.1");

describe("how a stopped deployment ended, answered by email", () => {
  const stopped = (by: "site" | "company", issuedDay = 14) =>
    createJobOutcomeToken({ requestId: "req-1", companyId: "co-1", by, state: "robot_stopped", nowMs: at(issuedDay).getTime() });
  const strip = ({ link: _link, ...row }: Record<string, unknown>) => row;

  it("records the ending and the reason the confirm page's button names, on an introduction with .2 terms", async () => {
    seedJob(); seedIntro("req-1", "co-1", TERMS_2());
    expect(await recordOutcomeAnswer(stopped("site"), at(14), { ending: "early", stoppedReason: "cost" }))
      .toMatchObject({ ok: true, state: "robot_stopped", recorded: true });
    expect(await recordOutcomeAnswer(stopped("company"), at(15), { ending: "agreed_length", stoppedReason: "cost" }))
      .toMatchObject({ recorded: true });
    expect(intro().outcomes.map(strip)).toEqual([
      { by: "site", state: "robot_stopped", atIso: at(14).toISOString(), ending: "early", stoppedReason: "cost" },
      { by: "company", state: "robot_stopped", atIso: at(15).toISOString(), ending: "agreed_length" }]);
    expect(intro().latestOutcomeBySide.site).toEqual({ state: "robot_stopped", atIso: at(14).toISOString(), reason: null,
      ending: "early", stoppedReason: "cost" });
  });

  it("records the answer without an ending when the button names none, or names one not on the list", async () => {
    seedJob(); seedIntro("req-1", "co-1", TERMS_2());
    expect(await recordOutcomeAnswer(stopped("site"), at(14))).toMatchObject({ recorded: true });
    expect(await recordOutcomeAnswer(stopped("company"), at(15), { ending: "sideways", stoppedReason: "cost" })).toMatchObject({ recorded: true });
    expect(intro().outcomes.map(strip)).toEqual([
      { by: "site", state: "robot_stopped", atIso: at(14).toISOString() },
      { by: "company", state: "robot_stopped", atIso: at(15).toISOString() }]);
    expect(intro().latestOutcomeBySide.site).toEqual({ state: "robot_stopped", atIso: at(14).toISOString(), reason: null });
  });

  it("records as today, with neither field, on an introduction with no agreed terms or with .1 terms", async () => {
    for (const extra of [{}, TERMS_1()]) {
      sharedFakeFirestoreState.docs.clear();
      seedJob(); seedIntro("req-1", "co-1", extra);
      expect(await recordOutcomeAnswer(stopped("site"), at(14), { ending: "early", stoppedReason: "cost" })).toMatchObject({ recorded: true });
      expect(intro().outcomes.map(strip)).toEqual([{ by: "site", state: "robot_stopped", atIso: at(14).toISOString() }]);
    }
  });

  it("keeps a stored Not going ahead record's reason, and an ending only on a stopped record", async () => {
    const outcomes = [
      { by: "site", state: "not_going_ahead", atIso: at(14).toISOString(), reason: "timing" },
      { by: "company", state: "robot_working", atIso: at(15).toISOString(), ending: "early", stoppedReason: "cost" },
      { by: "company", state: "robot_stopped", atIso: at(16).toISOString(), ending: "agreed_length", stoppedReason: "cost", reason: "cost" }];
    expect(outcomesOf({ outcomes })).toEqual([
      { by: "site", state: "not_going_ahead", atIso: at(14).toISOString(), reason: "timing" },
      { by: "company", state: "robot_working", atIso: at(15).toISOString() },
      { by: "company", state: "robot_stopped", atIso: at(16).toISOString(), ending: "agreed_length" }]);
    expect(latestOutcome({ outcomes }).site).toEqual({ by: "site", state: "not_going_ahead", atIso: at(14).toISOString(), reason: "timing" });
  });
});

describe("the internal test company's introduction on an internal test job (owner, 2026-11-25)", () => {
  const INBOX = "internal-test-inbox@example.com";
  const TEST_COMPANY = createHash("sha256").update(INBOX).digest("hex");
  const testCompanyRecord = { email: INBOX, status: "approved", partnerRole: "deployment", company: "Fullshift internal test company",
    internal_test_company: { created_at_iso: "2026-11-25T00:00:00.000Z", created_by: "pipeline_sync_signature" } };
  const testJob = { internal_test: { label: "rigid pick", footage_id: "f1", created_by: "pipeline_sync_signature",
    created_at_iso: "2026-11-25T00:00:00.000Z" } };
  const testSides = { siteShared: { name: "Fullshift internal test site", email: INBOX },
    companyShared: { company: "Fullshift internal test company", contactName: "Fullshift internal test company", email: INBOX } };
  beforeEach(() => {
    vi.stubEnv("BLUEPRINT_INTERNAL_TEST_COMPANY_EMAIL", INBOX);
    sharedFakeFirestoreState.docs.set(`robotTeamAccess/${TEST_COMPANY}`, testCompanyRecord);
  });

  it("asks both sides at the internal test inbox, and nothing about any other company on a test job", async () => {
    seedJob("req-t", testJob); seedIntro("req-t", TEST_COMPANY, testSides);
    // A real company forged onto the test job is never asked about; a side whose address is not the inbox is not asked.
    seedIntro("req-t", "co-real");
    seedJob("req-u", testJob); seedIntro("req-u", TEST_COMPANY, { ...testSides, siteShared: { name: "Fullshift internal test site",
      email: PLANT.siteEmail } });
    expect((await sweepOutcomeQuestions({ now: at(14) })).queued).toBe(3);
    expect(outbox().map(row => [row.id, row.to]).sort()).toEqual([
      [`job-outcome-question:req-t:${TEST_COMPANY}:company:d14`, INBOX], [`job-outcome-question:req-t:${TEST_COMPANY}:site:d14`, INBOX],
      [`job-outcome-question:req-u:${TEST_COMPANY}:company:d14`, INBOX]].sort());
    const entry = (companyId: string, side: "site" | "company") => ({ kind: "job_outcome_question", requestId: "req-t",
      idempotencyKey: outcomeQuestionKey("req-t", companyId, side, 14) });
    expect(await outcomeQuestionIsCurrent(entry(TEST_COMPANY, "site"))).toBe(true);
    expect(await outcomeQuestionIsCurrent(entry(TEST_COMPANY, "company"))).toBe(true);
    expect(await outcomeQuestionIsCurrent(entry("co-real", "site"))).toBe(false);
    // Without the setting nothing is the test company, and nothing is asked.
    vi.stubEnv("BLUEPRINT_INTERNAL_TEST_COMPANY_EMAIL", "");
    expect(await outcomeQuestionIsCurrent(entry(TEST_COMPANY, "site"))).toBe(false);
  });

  it("asks a date's question at once through the signed door's helper, once, and only for the pair", async () => {
    const { queueInternalTestOutcomeQuestions } = await import("../utils/jobOutcomes");
    seedJob("req-t", testJob);
    expect(await queueInternalTestOutcomeQuestions("req-t", 14, at(1))).toEqual({ ok: false, reason: "not_introduced" });
    seedIntro("req-t", TEST_COMPANY, testSides);
    const asked = await queueInternalTestOutcomeQuestions("req-t", 14, at(1));
    expect(asked).toMatchObject({ ok: true, queued: [`job-outcome-question:req-t:${TEST_COMPANY}:site:d14`,
      `job-outcome-question:req-t:${TEST_COMPANY}:company:d14`] });
    if (!asked.ok) throw new Error("not asked");
    expect(asked.answers.company!.map(link => link.label)).toEqual(["No contact yet", "We met", "Site visit booked or done",
      "Deployment agreed", "Robot on site", "Robot doing the job", "Robot stopped", "Not going ahead"]);
    // The links are the email's own: one press records that side's answer.
    const companyRow = outbox().find(row => row.id.endsWith(":company:d14"))!;
    for (const link of asked.answers.company!) expect(companyRow.body).toContain(link.url);
    const notGoingAhead = asked.answers.company!.find(link => link.state === "not_going_ahead")!.url.split("/api/job-outcomes/")[1];
    expect(await recordOutcomeAnswer(notGoingAhead, at(2), { reason: "not_a_fit" })).toMatchObject({ recorded: true });
    expect(intro("req-t", TEST_COMPANY).latestOutcomeBySide).toEqual({ company: { state: "not_going_ahead", atIso: at(2).toISOString(),
      reason: "not_a_fit" } });
    // Asked once per side and date; the side that said "Not going ahead" is asked nothing more.
    expect(await queueInternalTestOutcomeQuestions("req-t", 14, at(3))).toMatchObject({ ok: true, queued: [] });
    expect(await queueInternalTestOutcomeQuestions("req-t", 45, at(3))).toMatchObject({ ok: true,
      queued: [`job-outcome-question:req-t:${TEST_COMPANY}:site:d45`] });
    // Never a real job.
    seedJob("req-1"); seedIntro("req-1", TEST_COMPANY, testSides);
    expect(await queueInternalTestOutcomeQuestions("req-1", 14)).toEqual({ ok: false, reason: "not_a_test_job" });
  });
});

describe("the outbox's check before it sends", () => {
  it("passes other kinds, and an outcome question only while it is still owed", async () => {
    expect(await outcomeQuestionIsCurrent({ kind: "job_sent", requestId: "req-1" })).toBe(true);
    seedJob(); seedIntro();
    const key = outcomeQuestionKey("req-1", "co-1", "site", 14);
    expect(parseOutcomeQuestionKey("req-1", key)).toEqual({ companyId: "co-1", side: "site", day: 14 });
    const entry = { kind: "job_outcome_question", requestId: "req-1", idempotencyKey: key };
    expect(await outcomeQuestionIsCurrent(entry)).toBe(true);
    expect(await outcomeQuestionIsCurrent({ ...entry, idempotencyKey: "job-outcome-question:req-2:co-1:site:d14" })).toBe(false);
    // The company's final answer leaves the site's question owed; the site's own ends it.
    seedIntro("req-1", "co-1", { outcomes: [{ by: "company", state: "not_going_ahead", atIso: at(16).toISOString() }] });
    expect(await outcomeQuestionIsCurrent(entry)).toBe(true);
    expect(await outcomeQuestionIsCurrent({ ...entry, idempotencyKey: outcomeQuestionKey("req-1", "co-1", "company", 14) })).toBe(false);
    seedIntro("req-1", "co-1", { outcomes: [{ by: "site", state: "installed", atIso: at(16).toISOString() }] });
    expect(await outcomeQuestionIsCurrent(entry)).toBe(false);
    seedIntro();
    seedJob("req-1", { testListed: false });
    expect(await outcomeQuestionIsCurrent(entry)).toBe(true);
    seedJob("req-1", { capture_withdrawal: { requested_at_iso: at(5).toISOString() } });
    expect(await outcomeQuestionIsCurrent(entry)).toBe(false);
    seedJob("req-1", { request: { buyerType: "site_operator", consent_attestation: { withdrawn_at_iso: at(5).toISOString() } } });
    expect(await outcomeQuestionIsCurrent(entry)).toBe(false);
  });
});

// Fewer calendar questions (design "Emails", 2026-12-09): a 14, 45 or 90-day question is not sent to a side once final
// terms are agreed on the introduction, or when that side recorded anything since the previous question's date (for day
// 14, since they agreed to meet). The 180-day question, built and never switched on, is removed.
describe("fewer calendar questions", () => {
  const startIso = new Date(START).toISOString();
  const withOutcomes = (...outcomes: Array<{ by: "site" | "company"; state: string; day: number }>) =>
    ({ requestedAtIso: startIso, outcomes: outcomes.map(({ by, state, day }) => ({ by, state, atIso: at(day).toISOString() })) });

  it("asks neither side on days 14, 45 and 90 once final terms are agreed, under any statement version", () => {
    for (const terms of [TERMS_1(), TERMS_2()]) for (const day of [14, 45, 90, 400]) for (const side of ["site", "company"] as const)
      expect(dueOutcomeQuestionDay({ requestedAtIso: startIso, outcomes: [], ...terms }, at(day).getTime(), side)).toBeNull();
    // Terms sent and not yet agreed do not stop a question.
    const sent = TERMS_2(); sent.finalTerms.versions[0].status = "sent";
    expect(dueOutcomeQuestionDay({ requestedAtIso: startIso, outcomes: [], ...sent }, at(45).getTime(), "site")).toBe(45);
  });

  it("skips a side's question when it recorded something since the previous question's date, and asks the other side", () => {
    // A site that pressed a mark on day 20 is not asked on day 45, and is asked on day 90 having recorded nothing since 45.
    const marked = withOutcomes({ by: "site", state: "site_visit", day: 20 });
    expect(dueOutcomeQuestionDay(marked, at(45).getTime(), "site")).toBeNull();
    expect(dueOutcomeQuestionDay(marked, at(89).getTime(), "site")).toBeNull();
    expect(dueOutcomeQuestionDay(marked, at(90).getTime(), "site")).toBe(90);
    expect(dueOutcomeQuestionDay(marked, at(45).getTime(), "company")).toBe(45);
    // A company that answered an emailed question on day 10 is not asked on day 14; the site, which recorded nothing, is.
    const answered = withOutcomes({ by: "company", state: "met", day: 10 });
    expect(dueOutcomeQuestionDay(answered, at(14).getTime(), "company")).toBeNull();
    expect(dueOutcomeQuestionDay(answered, at(14).getTime(), "site")).toBe(14);
    // Day 10 is before day 14, the date day 45 counts from: asked at 45.
    expect(dueOutcomeQuestionDay(answered, at(45).getTime(), "company")).toBe(45);
    // On the previous date counts; just before it does not.
    expect(dueOutcomeQuestionDay(withOutcomes({ by: "site", state: "met", day: 45 }), at(90).getTime(), "site")).toBeNull();
    expect(dueOutcomeQuestionDay({ requestedAtIso: startIso, outcomes: [{ by: "site", state: "met", atIso: new Date(at(45).getTime() - 1).toISOString() }] },
      at(90).getTime(), "site")).toBe(90);
    // A record at the moment they agreed to meet counts for day 14.
    expect(dueOutcomeQuestionDay(withOutcomes({ by: "site", state: "no_contact_yet", day: 0 }), at(14).getTime(), "site")).toBeNull();
  });

  it("never asks after day 90", () => {
    const base = { requestedAtIso: startIso, outcomes: [] };
    for (const day of [90, 180, 400]) expect(dueOutcomeQuestionDay(base, at(day).getTime(), "site")).toBe(90);
    expect(nextOutcomeQuestionDueAtMs([base], at(90).getTime())).toBeNull();
    expect(nextOutcomeQuestionDueAtMs([withOutcomes({ by: "company", state: "robot_on_site", day: 100 })], at(91).getTime())).toBeNull();
    // A switch that once turned on a later question does nothing.
    vi.stubEnv("BLUEPRINT_OUTCOME_QUESTION_DAY_180", "on");
    expect(dueOutcomeQuestionDay(withOutcomes({ by: "company", state: "robot_on_site", day: 100 }), at(180).getTime(), "site")).toBe(90);
    expect(nextOutcomeQuestionDueAtMs([withOutcomes({ by: "company", state: "met", day: 100 })], at(91).getTime())).toBeNull();
  });

  it("reads a stored 180-day key as nothing, without throwing", async () => {
    expect(parseOutcomeQuestionKey("req-1", "job-outcome-question:req-1:co-1:site:d180")).toBeNull();
    seedJob(); seedIntro("req-1", "co-1", { outcomes: [{ by: "company", state: "robot_on_site", atIso: at(100).toISOString() }] });
    expect(await outcomeQuestionIsCurrent({ kind: "job_outcome_question", requestId: "req-1",
      idempotencyKey: "job-outcome-question:req-1:co-1:site:d180" })).toBe(false);
  });

  it("plans no pass for an introduction whose every remaining question is skipped by agreed terms", () => {
    // `.1` terms: no end questions, so nothing is left to plan (`.2` terms plan their agreed end, below).
    const agreed = { requestedAtIso: startIso, outcomes: [], ...TERMS_1() };
    expect(nextOutcomeQuestionDueAtMs([agreed], at(1).getTime())).toBeNull();
    expect(nextOutcomeQuestionDueAtMs([agreed, { requestedAtIso: startIso, outcomes: [] }], at(15).getTime())).toBe(at(45).getTime());
    // A day a side's record already skips is not planned for that side; the other side's still is.
    expect(nextOutcomeQuestionDueAtMs([withOutcomes({ by: "site", state: "met", day: 20 }, { by: "company", state: "met", day: 21 })],
      at(21).getTime())).toBe(at(90).getTime());
    expect(nextOutcomeQuestionDueAtMs([withOutcomes({ by: "site", state: "met", day: 20 })], at(21).getTime())).toBe(at(45).getTime());
  });

  it("plans the agreed end of .2 terms while a side has neither answered nor been asked the end questions", () => {
    // TERMS_2 ends on 2026-09-20; the end questions are planned for the end of that day.
    const END = Date.parse("2026-09-20T23:59:59.999Z");
    const agreed = { requestedAtIso: startIso, outcomes: [], ...TERMS_2() };
    expect(nextOutcomeQuestionDueAtMs([agreed], at(1).getTime())).toBe(END);
    expect(nextOutcomeQuestionDueAtMs([agreed, { requestedAtIso: startIso, outcomes: [] }], at(15).getTime())).toBe(at(45).getTime());
    expect(nextOutcomeQuestionDueAtMs([agreed], at(46).getTime())).toBe(END);
    // Once past, or once both sides were asked or answered, or the meeting was cancelled, it is not planned.
    expect(nextOutcomeQuestionDueAtMs([agreed], END)).toBeNull();
    expect(nextOutcomeQuestionDueAtMs([{ ...agreed, reviewAskedAtIso: { site: at(30).toISOString() } }], at(1).getTime())).toBe(END);
    expect(nextOutcomeQuestionDueAtMs([{ ...agreed, reviewAskedAtIso: { site: at(30).toISOString() }, deploymentReviews: { company:
      { again: "yes", atIso: at(31).toISOString(), statementVersion: "deployment-review-company-2026-12-09.1" } } }], at(1).getTime())).toBeNull();
    expect(nextOutcomeQuestionDueAtMs([{ ...agreed, cancelledAtIso: at(12).toISOString() }], at(1).getTime())).toBeNull();
  });

  it("the sweep skips a side that recorded something, never sends it late, and the outbox drops a question answered after it was queued", async () => {
    seedJob(); seedIntro();
    seedJob("req-2"); seedIntro("req-2", "co-1", TERMS_2());
    await sweepOutcomeQuestions({ now: at(14) });
    // The site marks its page on day 20.
    seedIntro("req-1", "co-1", { outcomes: [{ by: "site", state: "met", atIso: at(20).toISOString() }] });
    for (const day of [45, 46, 90, 120]) await sweepOutcomeQuestions({ now: at(day) });
    // req-2's `.2` terms ended on day 50: its end questions (`deploymentReviews.ts`) are not calendar questions.
    expect(outbox().filter(row => row.kind === "job_outcome_question").map(row => row.id).sort()).toEqual([
      "job-outcome-question:req-1:co-1:company:d14", "job-outcome-question:req-1:co-1:company:d45",
      "job-outcome-question:req-1:co-1:company:d90", "job-outcome-question:req-1:co-1:site:d14",
      "job-outcome-question:req-1:co-1:site:d90"]);
    const site90 = { kind: "job_outcome_question", requestId: "req-1", idempotencyKey: outcomeQuestionKey("req-1", "co-1", "site", 90) };
    expect(await outcomeQuestionIsCurrent(site90)).toBe(true);
    seedIntro("req-1", "co-1", { outcomes: [{ by: "site", state: "met", atIso: at(20).toISOString() },
      { by: "site", state: "met", atIso: at(90).toISOString() }] });
    expect(await outcomeQuestionIsCurrent(site90)).toBe(false);
    // Terms agreed after a question was queued stop it at the outbox too.
    seedIntro("req-1", "co-1", { outcomes: [{ by: "site", state: "met", atIso: at(20).toISOString() }] });
    expect(await outcomeQuestionIsCurrent(site90)).toBe(true);
    seedIntro("req-1", "co-1", { outcomes: [{ by: "site", state: "met", atIso: at(20).toISOString() }], ...TERMS_2() });
    expect(await outcomeQuestionIsCurrent(site90)).toBe(false);
  });
});

describe("the answers after a deployment is agreed", () => {
  it("records the new answers from either side, none of them final", async () => {
    seedJob(); seedIntro();
    for (const [state, day] of [["robot_on_site", 100], ["robot_working", 101], ["robot_stopped", 102], ["robot_working", 103]] as const) {
      const token = createJobOutcomeToken({ requestId: "req-1", companyId: "co-1", by: "site", state, nowMs: at(day).getTime() });
      expect(await recordOutcomeAnswer(token, at(day))).toMatchObject({ ok: true, state, recorded: true });
    }
    expect(intro().outcomes.map((record: { state: string }) => record.state)).toEqual(["robot_on_site", "robot_working", "robot_stopped", "robot_working"]);
    expect(intro().latestOutcomeBySide.site.state).toBe("robot_working");
  });
});

// G-11 (owner, 2026-11-30): a site that withdraws its job after an introduction ends its own questions, as before; the
// company's questions already queued still go (it holds the site's details already), and its answer is recorded.
describe("outcome questions after the site withdraws its job (G-11)", () => {
  const withdrawals = [{ capture_withdrawal: { requested_at_iso: at(20).toISOString() } },
    { request: { buyerType: "site_operator", consent_attestation: { withdrawn_at_iso: at(20).toISOString() } } }];
  const entry = (side: "site" | "company") => ({ kind: "job_outcome_question", requestId: "req-1",
    idempotencyKey: outcomeQuestionKey("req-1", "co-1", side, 14) });

  it("still sends the company's question already queued, and not the site's", async () => {
    sharedFakeFirestoreState.docs.set("robotTeamAccess/co-1", { status: "approved", partnerRole: "deployment" });
    seedIntro();
    for (const withdrawal of withdrawals) {
      seedJob("req-1", withdrawal);
      expect(await outcomeQuestionIsCurrent(entry("site"))).toBe(false);
      expect(await outcomeQuestionIsCurrent(entry("company"))).toBe(true);
    }
    // Still not to a company that is no longer approved, nor once it gave its own final answer.
    sharedFakeFirestoreState.docs.set("robotTeamAccess/co-1", { status: "declined", partnerRole: "deployment" });
    expect(await outcomeQuestionIsCurrent(entry("company"))).toBe(false);
    sharedFakeFirestoreState.docs.set("robotTeamAccess/co-1", { status: "approved", partnerRole: "deployment" });
    seedIntro("req-1", "co-1", { outcomes: [{ by: "company", state: "not_going_ahead", atIso: at(21).toISOString() }] });
    expect(await outcomeQuestionIsCurrent(entry("company"))).toBe(false);
  });

  it("records the company's answer, still refuses the site's once it withdrew its permission, and queues no new question", async () => {
    sharedFakeFirestoreState.docs.set("robotTeamAccess/co-1", { status: "approved", partnerRole: "deployment" });
    for (const withdrawal of withdrawals) {
      seedJob("req-1", withdrawal); seedIntro();
      expect(await recordOutcomeAnswer(createJobOutcomeToken({ requestId: "req-1", companyId: "co-1", by: "company", state: "met",
        nowMs: at(14).getTime() }), at(21))).toEqual({ ok: true, state: "met", recorded: true });
      expect(intro().outcomes.map((row: Record<string, unknown>) => row.by)).toEqual(["company"]);
      expect((await sweepOutcomeQuestions({ now: at(45) })).queued).toBe(0);
    }
    // The site's own answer, as before: refused once it withdrew its permission.
    expect(await recordOutcomeAnswer(createJobOutcomeToken({ requestId: "req-1", companyId: "co-1", by: "site", state: "met",
      nowMs: at(14).getTime() }), at(21))).toEqual({ ok: false, reason: "closed" });
  });
});

describe("GET and POST /api/job-outcomes/:token", () => {
  let server: Server;
  let baseUrl: string;
  beforeEach(async () => {
    const app = express();
    app.use(express.urlencoded({ extended: false }));
    app.use("/api/job-outcomes", outcomesRouter);
    server = createServer(app);
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", () => resolve()));
    const address = server.address();
    baseUrl = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
  });
  afterEach(async () => { await new Promise<void>(resolve => server.close(() => resolve())); });

  it("a GET shows a confirm page and records nothing; the POST records and redirects to the thank-you page", async () => {
    seedJob(); seedIntro();
    const token = createJobOutcomeToken({ requestId: "req-1", companyId: "co-1", by: "company", state: "going_ahead" });
    const get = await fetch(`${baseUrl}/api/job-outcomes/${token}`);
    expect(get.status).toBe(200);
    const html = await get.text();
    expect(html).toContain("Going ahead");
    expect(html).toContain(`<form method="post" action="/api/job-outcomes/${token}">`);
    for (const value of Object.values(PLANT)) expect(html).not.toContain(value);
    expect(intro().outcomes).toEqual([]);
    await fetch(`${baseUrl}/api/job-outcomes/${token}`, { method: "HEAD" });
    expect(intro().outcomes).toEqual([]);

    const post = await fetch(`${baseUrl}/api/job-outcomes/${token}`, { method: "POST", redirect: "manual",
      headers: { "content-type": "application/x-www-form-urlencoded" }, body: "" });
    expect(post.status).toBe(303);
    expect(post.headers.get("location")).toBe("/job-outcome/thanks?answer=going_ahead");
    expect(intro().outcomes).toMatchObject([{ by: "company", state: "going_ahead" }]);
  });

  it("refuses a tampered, expired or other-purpose link on both methods and records nothing", async () => {
    seedJob(); seedIntro();
    const good = createJobOutcomeToken({ requestId: "req-1", companyId: "co-1", by: "site", state: "installed" });
    const expired = createJobOutcomeToken({ requestId: "req-1", companyId: "co-1", by: "site", state: "installed", nowMs: Date.now() - 31 * DAY });
    const [payload, signature] = good.split(".");
    const tampered = `${Buffer.from(Buffer.from(payload, "base64url").toString().replace("co-1", "co-2")).toString("base64url")}.${signature}`;
    const other = createCaptureUploadToken({ requestId: "req-1", captureId: "walkthrough-req-1", sceneId: "site-req-1" });
    for (const token of [expired, tampered, other, "<script>alert(1)</script>"]) {
      const get = await fetch(`${baseUrl}/api/job-outcomes/${encodeURIComponent(token)}`);
      expect(get.status).toBe(404);
      expect(await get.text()).not.toContain("<script>alert");
      const post = await fetch(`${baseUrl}/api/job-outcomes/${encodeURIComponent(token)}`, { method: "POST", redirect: "manual" });
      expect(post.status).toBe(404);
    }
    expect(intro().outcomes).toEqual([]);
  });

  it("asks for one reason on a Not going ahead link, each one press, and records the reason pressed", async () => {
    seedJob(); seedIntro();
    const token = createJobOutcomeToken({ requestId: "req-1", companyId: "co-1", by: "site", state: "not_going_ahead" });
    const html = await (await fetch(`${baseUrl}/api/job-outcomes/${token}`)).text();
    expect(html).toContain("What is the main reason? Press one.");
    for (const [reason, label] of [["cost", "Cost"], ["not_a_fit", "Not a fit for the job"], ["timing", "Timing"],
      ["chose_another", "Chose another option"], ["other", "Another reason"]])
      expect(html).toContain(`<form method="post" action="/api/job-outcomes/${token}?reason=${reason}" style="margin:0 0 8px"><button type="submit">${label}</button></form>`);
    expect(html).toContain(`<form method="post" action="/api/job-outcomes/${token}" style="margin:0 0 8px"><button type="submit">Rather not say</button></form>`);
    expect(html).not.toContain("Record this answer");
    expect(intro().outcomes).toEqual([]);
    const post = await fetch(`${baseUrl}/api/job-outcomes/${token}?reason=chose_another`, { method: "POST", redirect: "manual" });
    expect(post.status).toBe(303);
    expect(post.headers.get("location")).toBe("/job-outcome/thanks?answer=not_going_ahead&reason=chose_another");
    expect(intro().outcomes).toMatchObject([{ by: "site", state: "not_going_ahead", reason: "chose_another" }]);
    // "Rather not say", or a value it does not offer, records the answer without a reason.
    const company = createJobOutcomeToken({ requestId: "req-1", companyId: "co-1", by: "company", state: "not_going_ahead" });
    const bogus = await fetch(`${baseUrl}/api/job-outcomes/${company}?reason=price_too_high`, { method: "POST", redirect: "manual" });
    expect(bogus.headers.get("location")).toBe("/job-outcome/thanks?answer=not_going_ahead");
    expect(intro().outcomes[1]).toMatchObject({ by: "company", state: "not_going_ahead" });
    expect(intro().outcomes[1].reason).toBeUndefined();
  });

  it("asks how a stopped deployment ended on an introduction with .2 terms, then why it stopped early, and records the press", async () => {
    seedJob(); seedIntro("req-1", "co-1", TERMS_2());
    const token = createJobOutcomeToken({ requestId: "req-1", companyId: "co-1", by: "site", state: "robot_stopped" });
    const html = await (await fetch(`${baseUrl}/api/job-outcomes/${token}`)).text();
    expect(html).toContain("Robot stopped");
    expect(html).toContain("<p>How did it end?</p>");
    expect(html).toContain(`<form method="post" action="/api/job-outcomes/${token}?ending=agreed_length" style="margin:0 0 8px"><button type="submit">It ran its agreed length</button></form>`);
    expect(html).toContain(`<form method="get" action="/api/job-outcomes/${token}" style="margin:0 0 8px"><input type="hidden" name="ending" value="early"><button type="submit">It stopped early</button></form>`);
    expect(html).not.toContain("Record this answer");
    expect(html).not.toContain("Why? Press one.");
    // "It stopped early" opens the reasons; a GET records nothing.
    const early = await (await fetch(`${baseUrl}/api/job-outcomes/${token}?ending=early`)).text();
    expect(early).toContain("<p>Why? Press one.</p>");
    for (const [reason, label] of [["not_good_enough", "The robot could not do the job well enough"], ["broke_down", "It broke down too often"],
      ["site_conditions", "The site could not give the robot what it needed"], ["needs_changed", "The job or the site's needs changed"],
      ["cost", "Cost"], ["safety", "A safety concern"], ["other", "Something else"]])
      expect(early).toContain(`<form method="post" action="/api/job-outcomes/${token}?ending=early&amp;stoppedReason=${reason}" style="margin:0 0 8px"><button type="submit">${label}</button></form>`);
    expect(early).toContain(`<form method="post" action="/api/job-outcomes/${token}?ending=early" style="margin:0 0 8px"><button type="submit">Rather not say</button></form>`);
    expect(intro().outcomes).toEqual([]);
    const post = await fetch(`${baseUrl}/api/job-outcomes/${token}?ending=early&stoppedReason=broke_down`, { method: "POST", redirect: "manual" });
    expect(post.status).toBe(303);
    expect(post.headers.get("location")).toBe("/job-outcome/thanks?answer=robot_stopped");
    expect(intro().outcomes).toMatchObject([{ by: "site", state: "robot_stopped", ending: "early", stoppedReason: "broke_down" }]);
    // "Rather not say" records the ending alone.
    const company = createJobOutcomeToken({ requestId: "req-1", companyId: "co-1", by: "company", state: "robot_stopped" });
    await fetch(`${baseUrl}/api/job-outcomes/${company}?ending=early`, { method: "POST", redirect: "manual" });
    expect(intro().outcomes[1]).toMatchObject({ by: "company", state: "robot_stopped", ending: "early" });
    expect(intro().outcomes[1].stoppedReason).toBeUndefined();
  });

  it("keeps the one-button page for Robot stopped without .2 terms, and records it as today", async () => {
    for (const extra of [{}, TERMS_1()]) {
      sharedFakeFirestoreState.docs.clear();
      seedJob(); seedIntro("req-1", "co-1", extra);
      const token = createJobOutcomeToken({ requestId: "req-1", companyId: "co-1", by: "site", state: "robot_stopped" });
      for (const query of ["", "?ending=early"]) {
        const html = await (await fetch(`${baseUrl}/api/job-outcomes/${token}${query}`)).text();
        expect(html).toContain(`<form method="post" action="/api/job-outcomes/${token}"><button type="submit">Record this answer</button></form>`);
        expect(html).not.toContain("How did it end?");
      }
      await fetch(`${baseUrl}/api/job-outcomes/${token}?ending=early&stoppedReason=cost`, { method: "POST", redirect: "manual" });
      expect(intro().outcomes).toHaveLength(1);
      expect(intro().outcomes[0]).not.toHaveProperty("ending");
    }
  });

  it("builds the same email text the sweep queues", () => {
    const email = buildOutcomeQuestionEmail({ requestId: "r", companyId: "c", side: "site", otherSideName: "Robo" });
    expect(email.subject).toBe("How did it go with Robo?");
    expect(email.body.split("\n\n")).toHaveLength(9);
  });
});
