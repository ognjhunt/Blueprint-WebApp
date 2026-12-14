// @vitest-environment node
/**
 * Owner, 2026-12-02 ("make company approval faster, not looser"): the owner decides a waiting application with one press
 * from the email, and the applicant follows its application through a private link emailed to its own address. Real
 * routes, real decision and real outbox rows on the repo's fake Firestore; nothing is sent.
 *
 * - The owner's link opens a page that shows the application and decides nothing (email scanners follow links); only its
 *   button's POST decides, through the same decision as the approvals page, with the same email. A decided or changed
 *   application is refused. The signed link is the credential, so the plain form post carries no CSRF header.
 * - The applicant's link shows where the application stands in plain words; a declined company sees the note written for
 *   it, if any, and applies again.
 */
import express from "express";
import { createServer, type Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, FAKE_FIELD_DELETE } = await import("./helpers/fake-firestore");
  return { dbAdmin: sharedFakeFirestore, authAdmin: null, storageAdmin: null,
    default: { firestore: { FieldValue: { serverTimestamp: () => "SERVER_TIMESTAMP", delete: () => FAKE_FIELD_DELETE } } } };
});
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock("../utils/email", () => ({ sendEmail: vi.fn(async () => { throw new Error("No email is sent from this test"); }) }));

const links = await import("../utils/companyApplicationLinks");
const early = await import("../utils/robotTeamEarlyAccess");
const { default: router } = await import("../routes/company-application");
const { APPLICATION_STATUS_EMAIL_KIND } = await import("../utils/applicationReceipt");

const EMAIL = "ada@arm.example";
const ID = early.accessRecordId(EMAIL);
const record = () => state.docs.get(`robotTeamAccess/${ID}`) as Record<string, any>;
const outbox = () => [...state.docs.entries()].filter(([key]) => key.startsWith("captureOutbox/"))
  .map(([key, value]) => ({ key, ...(value as { kind: string; to: string; subject: string; body: string }) }));

async function apply(fields: Record<string, unknown> = {}) {
  await early.recordAccessApplication({ name: "Ada Lovelace", email: EMAIL, company: "Arm <b>Co</b>", website: "https://arm.example",
    partnerRole: "deployment", ...fields } as never);
  state.docs.set(`robotTeamAccess/${ID}`, { ...record(), companyCheck: { schemaVersion: "company_check.v1", checkedAtIso: record().appliedAtIso,
    outcome: "needs_owner", reasons: ["domain_mismatch"], emailDomain: "arm.example", website: "https://arm.example" } });
  return links.ownerDecisionUrls(ID, record());
}
const path = (url: string) => new URL(url).pathname;

let server: Server;
let base = "";
beforeEach(async () => {
  state.docs.clear();
  vi.stubEnv("BLUEPRINT_REQUEST_REVIEW_TOKEN_SECRET", "test-company-application-secret");
  const app = express();
  app.use(express.json());
  app.use(express.urlencoded({ extended: false }));
  // As `server/routes.ts` mounts it: no CSRF middleware; the signed link is the credential.
  app.use("/api/company-application", router);
  server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", () => resolve()));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await new Promise<void>(resolve => server.close(() => resolve()));
});

describe("the links", () => {
  it("are signed, single-purpose, bound to the application as it stood, and expire", () => {
    const revision = links.applicationRevision({ appliedAtIso: "a", updatedAtIso: "b", email: EMAIL, website: null });
    const now = 1_800_000_000;
    const token = links.createOwnerDecisionToken({ recordId: ID, decision: "approved", revision }, now);
    expect(links.verifyOwnerDecisionToken(token, now)).toEqual({ recordId: ID, decision: "approved", revision });
    expect(links.verifyOwnerDecisionToken(token, now + links.OWNER_DECISION_LINK_TTL_SECONDS)).toBeNull();
    expect(links.OWNER_DECISION_LINK_TTL_SECONDS).toBe(14 * 24 * 3600);
    // A changed byte, or the other kind of link, is refused.
    const [payload, signature] = token.split(".");
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(payload, "base64url").toString()), d: "declined" })).toString("base64url");
    expect(links.verifyOwnerDecisionToken(`${forged}.${signature}`, now)).toBeNull();
    const status = links.createApplicationStatusToken(ID, now);
    expect(links.verifyApplicationStatusToken(status, now)).toEqual({ recordId: ID });
    expect(links.verifyApplicationStatusToken(status, now + links.APPLICATION_STATUS_LINK_TTL_SECONDS)).toBeNull();
    expect(links.APPLICATION_STATUS_LINK_TTL_SECONDS).toBe(30 * 24 * 3600);
    expect(links.verifyOwnerDecisionToken(status, now)).toBeNull();
    expect(links.verifyApplicationStatusToken(token, now)).toBeNull();
    // Any change to the application's date, its last change, its email or its website is a new revision.
    for (const change of [{ appliedAtIso: "x" }, { updatedAtIso: "x" }, { email: "x@arm.example" }, { website: "https://x.example" }])
      expect(links.applicationRevision({ appliedAtIso: "a", updatedAtIso: "b", email: EMAIL, website: null, ...change })).not.toBe(revision);
    // The token carries no address.
    expect(Buffer.from(payload, "base64url").toString()).not.toContain("arm.example");
  });
});

describe("the owner's one press from email", () => {
  it("shows the application and decides nothing when the link is opened", async () => {
    const { approve } = await apply();
    for (const method of ["GET", "HEAD"]) expect((await fetch(`${base}${path(approve)}`, { method })).status).toBe(200);
    const page = await (await fetch(`${base}${path(approve)}`)).text();
    expect(page).toContain("Approve this deployment company?");
    // Company, website, email domain and the check's reasons; the company's own words escaped.
    expect(page).toContain("Arm &lt;b&gt;Co&lt;/b&gt;");
    expect(page).not.toContain("<b>Co</b>");
    expect(page).toContain("https://arm.example");
    expect(page).toContain("<dd>arm.example</dd>");
    expect(page).toContain("The email is not at the website&#39;s domain");
    expect(page).toContain(`<form method="post" action="/api/company-application/decide/${path(approve).split("/").pop()}">`);
    expect(record()).toMatchObject({ status: "applied", decidedBy: null });
    expect(outbox()).toEqual([]);
  });

  it("approves on the button, through the same decision and email as the approvals page, recorded as the emailed link's", async () => {
    const { approve, decline } = await apply();
    const pressed = await fetch(`${base}${path(approve)}`, { method: "POST" });
    expect(pressed.status).toBe(200);
    expect(await pressed.text()).toContain("Approved.");
    expect(record()).toMatchObject({ status: "approved", decidedBy: early.OWNER_EMAIL_LINK_DECIDED_BY, decisionNote: null });
    const rows = outbox();
    expect(rows.map(row => row.kind)).toEqual(["robot_team_access_approved"]);
    expect(rows[0]).toMatchObject({ to: EMAIL, subject: "Your company is approved to see jobs on Blueprint" });
    expect(rows[0].body).toMatch(/\/signup\/business\?invitation=/);
    // Pressed again, or the other link: refused in plain words, and nothing more is sent.
    for (const url of [approve, decline]) {
      const again = await fetch(`${base}${path(url)}`, { method: "POST" });
      expect(again.status).toBe(409);
      expect(await again.text()).toContain("This application is no longer waiting.");
    }
    expect(outbox()).toHaveLength(1);
  });

  it("declines on the button with the note for the company, and the decline email says it can request access again", async () => {
    const { decline } = await apply();
    const page = await (await fetch(`${base}${path(decline)}`)).text();
    expect(page).toContain("Decline this deployment company?");
    expect(page).toContain('<textarea id="note" name="note"');
    const pressed = await fetch(`${base}${path(decline)}`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ note: "Your website does not mention robots yet." }).toString() });
    expect(pressed.status).toBe(200);
    expect(record()).toMatchObject({ status: "declined", decidedBy: early.OWNER_EMAIL_LINK_DECIDED_BY,
      decisionNote: "Your website does not mention robots yet.", noteForCompany: true });
    const [row] = outbox();
    expect(row.kind).toBe("robot_team_access_declined");
    expect(row.body).toContain("We are not able to approve your company at this time.");
    expect(row.body).toContain("You can request access again at any time.");
    expect(row.body).not.toContain("does not mention robots");
    const token = /\/partners\/application\/(\S+)/.exec(row.body)?.[1] ?? "";
    const status = await (await fetch(`${base}/api/company-application/status/${token}`)).json();
    expect(status).toMatchObject({ state: "declined", note: "Your website does not mention robots yet.",
      application: { name: "Ada Lovelace", email: EMAIL, company: "Arm <b>Co</b>", website: "https://arm.example" } });
  });

  it("refuses a link once the application changed after the email, and a link that does not verify", async () => {
    const { approve } = await apply();
    await new Promise(resolve => setTimeout(resolve, 2));
    await apply({ website: "https://arm-robotics.example" });
    for (const method of ["GET", "POST"]) {
      const response = await fetch(`${base}${path(approve)}`, { method });
      expect(response.status).toBe(409);
      expect(await response.text()).toContain("This application changed after this email was sent.");
    }
    expect(record()).toMatchObject({ status: "applied" });
    for (const bad of ["nope", `${path(approve).split("/").pop()}x`]) {
      const response = await fetch(`${base}/api/company-application/decide/${bad}`, { method: "POST" });
      expect(response.status).toBe(404);
      expect(await response.text()).toContain("This link no longer works.");
    }
    expect(outbox()).toEqual([]);
  });
});

describe("the applicant's own page", () => {
  const view = async (token: string) => {
    const response = await fetch(`${base}/api/company-application/status/${token}`);
    return { status: response.status, body: await response.json(), cache: response.headers.get("cache-control") };
  };

  it("says checking, then waiting since the day it applied, then approved with a fresh set-up link", async () => {
    await early.recordAccessApplication({ name: "Ada Lovelace", email: EMAIL, company: "Arm Co", website: "https://arm.example",
      partnerRole: "deployment" });
    const token = links.createApplicationStatusToken(ID);
    expect(await view(token)).toMatchObject({ status: 200, cache: "no-store", body: { state: "checking", company: "Arm Co" } });
    state.docs.set(`robotTeamAccess/${ID}`, { ...record(), companyCheck: { outcome: "needs_owner", reasons: ["webmail"] } });
    expect((await view(token)).body).toEqual({ state: "waiting", company: "Arm Co", appliedAtIso: record().appliedAtIso });
    await early.decideAccessApplication({ id: ID, status: "approved", note: "internal", decidedBy: "owner" });
    const approved = (await view(token)).body;
    expect(approved).toMatchObject({ state: "approved", company: "Arm Co", decidedAtIso: record().decidedAtIso });
    expect(approved.setUpUrl).toMatch(/^https:\/\/tryblueprint\.io\/signup\/business\?invitation=/);
    expect(JSON.stringify(approved)).not.toContain("internal");
  });

  it("keeps an internal decline note internal, and refuses a link that does not verify", async () => {
    await early.recordAccessApplication({ name: "Ada Lovelace", email: EMAIL, company: "Arm Co", website: "https://arm.example",
      partnerRole: "deployment" });
    await early.decideAccessApplication({ id: ID, status: "declined", note: "INTERNAL", decidedBy: "owner" });
    expect((await view(links.createApplicationStatusToken(ID))).body).toMatchObject({ state: "declined", note: null });
    expect((await view("nope")).status).toBe(404);
    expect((await view(links.createOwnerDecisionToken({ recordId: ID, decision: "approved", revision: "0".repeat(32) }))).status).toBe(404);
  });
});

describe("the receipt", () => {
  it("is its own kind of email, with the private link and nothing of a decision", async () => {
    const { applicationStatusEmail } = await import("../utils/applicationReceipt");
    const email = applicationStatusEmail({ name: "Ada Lovelace" }, "https://tryblueprint.io/partners/application/t.s", "applied");
    expect(APPLICATION_STATUS_EMAIL_KIND).toBe("robot_team_application_status");
    expect(email.subject).toBe("Your request for access to jobs on Blueprint");
    expect(email.body).toContain("Hi Ada,");
    expect(email.body).toContain("See where it stands:\nhttps://tryblueprint.io/partners/application/t.s");
    expect(email.body).not.toMatch(/approved|declined|pilot|\$\d/i);
  });
});
