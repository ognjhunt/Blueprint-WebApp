// @vitest-environment node
/**
 * Optional text alerts (owner, 2026-11-28), OFFLINE: the real site and company routes, the real producers (a company's
 * Apply, the offer-fits notice, a site's request for an offer), the real text outbox and its checks, against the fake
 * Firestore. No text and no email is sent: `sendSms` and `sendEmail` are stubs.
 *
 * What this pins:
 * - dark by default: with the switch off, or Twilio unset, every new route is 404, the status read carries nothing, no
 *   row is queued and nothing is sent;
 * - the code flow (right, five wrong, expired, the caps), the stored shape (no plain number anywhere in the store), turn
 *   off clears it, a film-only or withdrawn link is refused;
 * - one text per event, only for an application or an offer that fits or a site's request; none for a question or a
 *   "not a fit", none when the mirrored email would be cancelled, none to an unverified or stopped number; quiet hours
 *   hold and release; 21610 stops; a refused send retries a bounded number of times and never doubles;
 * - the way back in by phone answers the same for a known and an unknown number, within its limits, and texts only a
 *   verified number on a job not withdrawn;
 * - no phone number in the company's job page, the introduction and its emails, the brief, the task context, any email
 *   row, or any logger call.
 */
import express from "express";
import { createHash } from "node:crypto";
import { createServer, type Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestore, sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
import { siteCookies } from "./helpers/siteProof";
import { currentTermsAcceptance, passedPrivacyScreen, sharedCompanyClip, sharedJobListing, sharedRecordingGrant } from "./helpers/sharedJob";
import { INTRODUCTION_REQUEST_STATEMENT_VERSION } from "../../client/src/lib/siteIntroductions";
import { COMPANY_RESPONSE_STATEMENT_VERSION } from "../../client/src/lib/companyResponses";
import { PILOT_OFFER_STATEMENT_VERSION } from "../../client/src/lib/pilotOffers";
import { COMPANY_TEXT_ALERTS_STATEMENT_VERSION, FIND_BY_PHONE_ANSWER, SITE_TEXT_ALERTS_STATEMENT_VERSION, usMobileNumber }
  from "../../client/src/lib/textAlerts";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, FAKE_FIELD_DELETE } = await import("./helpers/fake-firestore");
  return { default: { firestore: { FieldValue: { serverTimestamp: () => "SERVER_TIMESTAMP", delete: () => FAKE_FIELD_DELETE } } },
    dbAdmin: sharedFakeFirestore, authAdmin: null, storageAdmin: null };
});
const logs = vi.hoisted(() => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() }));
vi.mock("../logger", () => ({ logger: logs }));
vi.mock("../utils/field-encryption", async importOriginal => {
  const actual = await importOriginal<typeof import("../utils/field-encryption")>();
  return { ...actual, decryptFieldValue: vi.fn(async (value: unknown) => typeof value === "string" || value == null
    ? String(value ?? "").replace(/^encrypted:/, "") : actual.decryptFieldValue(value as never)) };
});
const seams = vi.hoisted(() => ({ tokens: new Map<string, { uid: string; email: string }>(),
  sms: [] as Array<{ to: string; body: string }>,
  answer: null as null | ((message: { to: string; body: string }) => Record<string, unknown>) }));
vi.mock("../utils/sms", async importOriginal => {
  const actual = await importOriginal<typeof import("../utils/sms")>();
  return { ...actual, sendSms: vi.fn(async (message: { to: string; body: string }) => {
    seams.sms.push(message);
    if (seams.answer) return seams.answer(message);
    return { sent: true, provider: "twilio", messageId: `SM${seams.sms.length}` };
  }) };
});
vi.mock("../utils/robotTeamLibraryAccess", async () => {
  const { sharedFakeFirestore } = await import("./helpers/fake-firestore");
  const { accessRecordId } = await import("../utils/robotTeamEarlyAccess");
  const viewerFor = async (req: express.Request) => {
    const account = seams.tokens.get(String(req.headers.authorization ?? "").replace(/^Bearer /, ""));
    if (!account) return { access: { status: "none", signedIn: false, emailVerified: false, allowed: false, staff: false }, viewer: null };
    const companyId = accessRecordId(account.email);
    const record = (await sharedFakeFirestore.collection("robotTeamAccess").doc(companyId).get()).data();
    const { companyMaySeeJobs } = await import("../utils/companyTerms");
    return { access: { status: record?.status ?? "none", signedIn: true, emailVerified: true,
      allowed: companyMaySeeJobs(record), staff: false }, viewer: { uid: account.uid, email: account.email, companyId, staff: false } };
  };
  return { companyViewerForRequest: viewerFor, libraryAccessForRequest: async (req: express.Request) => (await viewerFor(req)).access };
});
vi.mock("../middleware/verifyFirebaseToken", () => ({ default: (req: express.Request, res: express.Response, next: () => void) => {
  const account = seams.tokens.get(String(req.headers.authorization ?? "").replace(/^Bearer /, ""));
  res.locals.firebaseUser = account ? { uid: account.uid, email: account.email, email_verified: true } : undefined;
  next();
} }));
vi.mock("../utils/email", () => ({ sendEmail: vi.fn(async () => { throw new Error("No email is sent from this test"); }) }));
vi.mock("../utils/siteWalkthrough", async importOriginal => ({ ...await importOriginal<typeof import("../utils/siteWalkthrough")>(),
  savedWalkthrough: vi.fn(async () => ({ upload: { captureReceived: true, uploadState: "processing_ready" }, received: true,
    uploadState: "processing_ready" })) }));

const { default: briefRouter } = await import("../routes/site-task-brief");
const { default: worldsRouter } = await import("../routes/site-worlds");
const { createCaptureUploadToken } = await import("../utils/captureUploadToken");
const textAlerts = await import("../utils/textAlerts");
const textOutbox = await import("../utils/textOutbox");
const { queueSiteOfferNotice } = await import("../utils/siteOfferNotice");
const { __resetDurableDailyCapsForTests } = await import("../utils/durableDailyCaps");
const { priceFindings } = await import("../../scripts/qa/price-statements");

const ID = "req-texts";
const CAPTURE = `walkthrough-${ID}`;
const SITE_PHONE = "(512) 555-0134";
const SITE_E164 = "+15125550134";
const COMPANY_PHONE = "+1 737 555 0177";
const COMPANY_E164 = "+17375550177";
const sha = (email: string) => createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
const SITE = { email: "owner@site-texts.example" };

function company(tag: string, extra: Record<string, unknown> = {}) {
  return { partnerRole: "deployment", termsAcceptance: currentTermsAcceptance(), termsAcceptedByUid: `uid-contact@${tag.toLowerCase()}.example`,
    name: `Person ${tag}`, email: `contact@${tag.toLowerCase()}.example`, company: `${tag} Robotics`, website: `https://${tag.toLowerCase()}.example`,
    status: "approved", newJobAlertsOptIn: false, appliedAtIso: "2026-11-01T00:00:00.000Z", updatedAtIso: "2026-11-01T00:00:00.000Z",
    decidedAtIso: "2026-11-02T00:00:00.000Z", decidedBy: "ops", decisionNote: null, ...extra };
}
const NORTH = company("North");
const OFFER = {
  published: true, kinds: ["palletizing", "pick_and_place"],
  limits: { maxKg: 25, maxSide: null, minHours: null, states: ["TX"] },
  terms: { weeks: 6, sitePays: { kind: "once", low: 5000, high: 8000 }, siteProvides: ["floor_space", "power"],
    earliestStart: "within_month", afterPilot: "per_task" },
  statementVersion: PILOT_OFFER_STATEMENT_VERSION,
};

let server: Server;
let base = "";
function signIn(record: { email: string }) {
  const token = `token-${record.email}`;
  seams.tokens.set(token, { uid: `uid-${record.email}`, email: record.email });
  return { Authorization: `Bearer ${token}` };
}
const CSRF = { "content-type": "application/json", cookie: "csrf_token=t-test", "x-csrf-token": "t-test" };
/** The site's own browser, which opened a link we emailed for the job (`siteProof.ts`): its presses carry the proof. */
const siteBrowser = async () => ({ cookie: await siteCookies(CSRF.cookie, ID, SITE.email) });
async function call(method: string, url: string, body?: unknown, headers: Record<string, string> = {}) {
  const response = await fetch(`${base}${url}`, { method, headers: { ...CSRF, ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const raw = await response.text();
  let parsed: Record<string, any> = {};
  try { parsed = JSON.parse(raw); } catch { /* not JSON */ }
  return { status: response.status, raw, body: parsed };
}
const token = (scope: "owner" | "film" = "owner") => createCaptureUploadToken({ requestId: ID, captureId: CAPTURE, sceneId: `site-${ID}`, scope });
const siteTexts = (path = "", method = "POST", body?: unknown, scope: "owner" | "film" = "owner") =>
  call(method, `/api/site-task-brief/${token(scope)}/text-alerts${path}`, body);
const docsUnder = (prefix: string) => [...state.docs.entries()].filter(([key]) => key.startsWith(prefix))
  .map(([key, value]) => ({ key, ...(value as Record<string, any>) }));
const jobDoc = () => state.docs.get(`inboundRequests/${ID}`) as Record<string, any>;
const textRows = () => docsUnder("textOutbox/");
const lastCode = () => /code: (\d{6})/.exec(seams.sms.at(-1)?.body ?? "")?.[1] ?? "";
// An Apply through the form says how the company would handle the job (design 2026-12-14, "A proposed approach").
const answer = (state: string, inputs = state === "interested" ? "Two picking arms on a cart; we would check the shelf heights." : "", record = NORTH) => call("POST", `/api/site-worlds/tasks/${ID}/interest`,
  { state, inputs, statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION, ...(state === "interested"
    ? { details: { startWindow: "within_month", chargeModel: "per_task" } } : {}) }, signIn(record));

/** A time from now at the given hour of the day in Central time (always within the next day). */
function atCentralHour(hour: number): number {
  const step = 60 * 60 * 1000;
  let at = Math.ceil(Date.now() / step) * step + 5 * 60 * 1000;
  const hourIn = (ms: number) => Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", hour: "2-digit", hourCycle: "h23" })
    .format(new Date(ms))) % 24;
  while (hourIn(at) !== hour) at += step;
  return at;
}
const deliver = (atMs = atCentralHour(12)) => textOutbox.deliverTextOutbox({ now: () => atMs });

function enableTexts() {
  vi.stubEnv("BLUEPRINT_TEXT_ALERTS", "on");
  vi.stubEnv("TWILIO_ACCOUNT_SID", "ACtest");
  vi.stubEnv("TWILIO_AUTH_TOKEN", "test-token");
  vi.stubEnv("TWILIO_PHONE_NUMBER", "+15550000000");
}
/** Texts on for the site, through the real routes. */
async function siteTextsOn(phone = SITE_PHONE) {
  const started = await siteTexts("", "POST", { phone, statementVersion: SITE_TEXT_ALERTS_STATEMENT_VERSION });
  expect(started.status, started.raw).toBe(200);
  const confirmed = await siteTexts("/confirm", "POST", { code: lastCode() });
  expect(confirmed.status, confirmed.raw).toBe(200);
  seams.sms.length = 0;
}

beforeEach(async () => {
  state.docs.clear();
  seams.tokens.clear();
  seams.sms.length = 0;
  seams.answer = null;
  __resetDurableDailyCapsForTests();
  for (const fn of Object.values(logs)) fn.mockClear();
  vi.stubEnv("FIELD_ENCRYPTION_MASTER_KEY", Buffer.alloc(32, 7).toString("base64"));
  vi.stubEnv("FIELD_ENCRYPTION_KMS_KEY_NAME", "");
  vi.stubEnv("BLUEPRINT_TEXT_ALERTS", "");
  vi.stubEnv("TWILIO_ACCOUNT_SID", "");
  vi.stubEnv("TWILIO_AUTH_TOKEN", "");
  vi.stubEnv("TWILIO_PHONE_NUMBER", "");
  state.docs.set(`captureUploadSessions/${CAPTURE}`, { company_clip: sharedCompanyClip(CAPTURE) });
  state.docs.set(`siteTaskBriefs/${ID}`, { requestId: ID, summary: "Stack cartons onto the pallet", confirmedAtIso: null,
    successCriteria: { successDefinition: "Every carton is on the pallet, square." } });
  state.docs.set(`inboundRequests/${ID}`, {
    requestId: ID,
    contact: { email: `encrypted:${SITE.email}` },
    request: { buyerType: "site_operator", capture_mode: "self_capture", siteLocation: "encrypted:Austin",
      siteLocationMetadata: { country: "encrypted:US", state: "encrypted:Texas", city: "encrypted:Austin" },
      consent_attestation: { ...sharedRecordingGrant(), statement_version: "2026-11-23.v6" } },
    public_task_listing: sharedJobListing("Stack cartons onto the pallet"),
    capture_privacy_screen: passedPrivacyScreen(ID),
    job_facts: { weight: "5_15kg", hours: "two_shifts", updatedAtIso: "2026-11-28T00:00:00.000Z" },
  });
  state.docs.set(`robotTeamAccess/${sha(NORTH.email)}`, NORTH);
  const app = express();
  app.use(express.json());
  app.use("/api/site-task-brief", briefRouter);
  app.use("/api/site-worlds", worldsRouter);
  server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", () => resolve()));
  const address = server.address();
  base = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await new Promise<void>((resolve, reject) => server.close(error => (error ? reject(error) : resolve())));
});

/* ------------------------------------------------------------------ dark by default */

describe("off by default", () => {
  async function everyRouteIs404() {
    const statuses = [
      (await call("POST", "/api/site-task-brief/find-by-phone", { phone: SITE_PHONE })).status,
      (await siteTexts("", "POST", { phone: SITE_PHONE, statementVersion: SITE_TEXT_ALERTS_STATEMENT_VERSION })).status,
      (await siteTexts("/confirm", "POST", { code: "123456" })).status,
      (await siteTexts("", "DELETE")).status,
      (await call("GET", "/api/site-worlds/text-alerts", undefined, signIn(NORTH))).status,
      (await call("POST", "/api/site-worlds/text-alerts", { phone: COMPANY_PHONE, statementVersion: COMPANY_TEXT_ALERTS_STATEMENT_VERSION }, signIn(NORTH))).status,
      (await call("POST", "/api/site-worlds/text-alerts/confirm", { code: "123456" }, signIn(NORTH))).status,
      (await call("DELETE", "/api/site-worlds/text-alerts", undefined, signIn(NORTH))).status,
    ];
    expect(statuses).toEqual(Array(statuses.length).fill(404));
  }

  it("answers 404 on every new route, shows nothing and sends nothing, with the switch off or Twilio unset", async () => {
    // A number stored while the feature was on stays unused once it is off.
    enableTexts();
    await siteTextsOn();
    for (const off of [() => vi.stubEnv("BLUEPRINT_TEXT_ALERTS", "off"), () => { vi.stubEnv("BLUEPRINT_TEXT_ALERTS", "on");
      vi.stubEnv("TWILIO_AUTH_TOKEN", ""); }, () => vi.stubEnv("BLUEPRINT_TEXT_ALERTS", "")]) {
      off();
      expect(textAlerts.textAlertsEnabled()).toBe(false);
      await everyRouteIs404();
      const status = await call("GET", `/api/site-task-brief/${token()}/status`);
      expect(status.status).toBe(200);
      expect(status.body).not.toHaveProperty("textAlerts");
      expect(status.raw).not.toMatch(/textAlerts|text_alerts/);
      expect((await answer("interested")).status).toBe(200);
      expect(await deliver()).toEqual({ examined: 0, sent: 0, held: 0, cancelled: 0, failed: 0 });
      expect(textRows()).toEqual([]);
      expect(seams.sms).toEqual([]);
      enableTexts();
      state.docs.delete(`inboundRequests/${ID}/robotTeamInterest/${sha(NORTH.email)}`);
      for (const row of docsUnder("captureOutbox/")) state.docs.delete(row.key);
    }
  });

  it("is off unless the switch says exactly on", () => {
    enableTexts();
    for (const value of ["1", "true", "yes", "ON "]) {
      vi.stubEnv("BLUEPRINT_TEXT_ALERTS", value);
      expect(textAlerts.textAlertsEnabled(), value).toBe(value.trim().toLowerCase() === "on");
    }
  });
});

/* ------------------------------------------------------------------ A: the site turns texts on */

describe("a site turns texts on", () => {
  beforeEach(() => enableTexts());

  it("texts one code, confirms it, shows only the last two digits, and stores no plain number anywhere", async () => {
    expect((await call("GET", `/api/site-task-brief/${token()}/status`)).body.textAlerts).toEqual({ available: true, state: "off" });
    const started = await siteTexts("", "POST", { phone: SITE_PHONE, statementVersion: SITE_TEXT_ALERTS_STATEMENT_VERSION });
    expect(started.body).toEqual({ ok: true, textAlerts: { available: true, state: "code_sent", ending: "34" } });
    expect(seams.sms).toHaveLength(1);
    expect(seams.sms[0].to).toBe(SITE_E164);
    expect(seams.sms[0].body).toMatch(/^Blueprint code: \d{6}\. It works for 10 minutes\. Reply STOP to stop\.$/);
    const confirmed = await siteTexts("/confirm", "POST", { code: lastCode() });
    expect(confirmed.body).toEqual({ ok: true, textAlerts: { available: true, state: "on", ending: "34" } });
    expect((await call("GET", `/api/site-task-brief/${token()}/status`)).body.textAlerts).toEqual({ available: true, state: "on", ending: "34" });
    const stored = jobDoc().text_alerts;
    expect(stored).toMatchObject({ schemaVersion: 1, state: "on", ending: "34", statementVersion: SITE_TEXT_ALERTS_STATEMENT_VERSION,
      acceptedAtIso: expect.any(String), verifiedAtIso: expect.any(String), phoneHash: expect.stringMatching(/^[0-9a-f]{64}$/),
      phone: expect.objectContaining({ bindingVersion: "blueprint-bound-field.v1" }),
      lastConsent: { statementVersion: SITE_TEXT_ALERTS_STATEMENT_VERSION, acceptedAtIso: expect.any(String), verifiedAtIso: expect.any(String) } });
    expect(stored).not.toHaveProperty("code");
    const everything = JSON.stringify([...state.docs.entries()]);
    for (const shown of [SITE_E164, "5125550134", "555-0134", "5550134"]) expect(everything).not.toContain(shown);
  });

  it("refuses a wrong code, ends the code after five wrong tries, and refuses an expired one", async () => {
    await siteTexts("", "POST", { phone: SITE_PHONE, statementVersion: SITE_TEXT_ALERTS_STATEMENT_VERSION });
    const right = lastCode();
    const wrong = right === "000000" ? "111111" : "000000";
    for (let i = 0; i < 4; i += 1) expect((await siteTexts("/confirm", "POST", { code: wrong })).status).toBe(400);
    expect((await siteTexts("/confirm", "POST", { code: wrong })).status).toBe(410);
    expect((await siteTexts("/confirm", "POST", { code: right })).status).toBe(410);
    expect(jobDoc().text_alerts.state).not.toBe("on");
    expect((await call("GET", `/api/site-task-brief/${token()}/status`)).body.textAlerts).toEqual({ available: true, state: "off" });
    // Expired: a code asked for eleven minutes before it is typed.
    await textAlerts.startTextAlerts({ scope: "site", id: ID, phone: SITE_PHONE, statementVersion: SITE_TEXT_ALERTS_STATEMENT_VERSION },
      () => new Date(Date.now() - 11 * 60 * 1000));
    expect((await siteTexts("/confirm", "POST", { code: lastCode() })).status).toBe(410);
    expect(jobDoc().text_alerts.state).toBe("code_sent");
  });

  it("allows at most three codes an hour for a job, and the same for a number across jobs", async () => {
    const start = () => siteTexts("", "POST", { phone: SITE_PHONE, statementVersion: SITE_TEXT_ALERTS_STATEMENT_VERSION });
    for (let i = 0; i < 3; i += 1) expect((await start()).status).toBe(200);
    const fourth = await start();
    expect(fourth.status).toBe(429);
    expect(seams.sms).toHaveLength(3);
    // Another job, the same number: the number's own hourly cap holds.
    state.docs.set("inboundRequests/req-other", { ...jobDoc(), requestId: "req-other", text_alerts: undefined });
    const other = await textAlerts.startTextAlerts({ scope: "site", id: "req-other", phone: SITE_PHONE,
      statementVersion: SITE_TEXT_ALERTS_STATEMENT_VERSION });
    expect(other).toEqual({ ok: false, reason: "too_many_codes" });
    expect(seams.sms).toHaveLength(3);
  });

  it("refuses a number that is not a US mobile, an old statement, a film-only link and a withdrawn job", async () => {
    for (const phone of ["+44 20 7946 0958", "12345", "(900) 555-0134", "(800) 555-0134", "(512) 155-0134"])
      expect((await siteTexts("", "POST", { phone, statementVersion: SITE_TEXT_ALERTS_STATEMENT_VERSION })).status, phone).toBe(400);
    expect((await siteTexts("", "POST", { phone: SITE_PHONE, statementVersion: "site-text-alerts-2026-11-01.1" })).status).toBe(409);
    expect((await siteTexts("", "POST", { phone: SITE_PHONE, statementVersion: SITE_TEXT_ALERTS_STATEMENT_VERSION }, "film")).status).toBe(403);
    state.docs.set(`inboundRequests/${ID}`, { ...jobDoc(), request: { ...jobDoc().request,
      consent_attestation: { ...jobDoc().request.consent_attestation, withdrawn_at_iso: "2026-11-28T01:00:00.000Z" } } });
    expect((await siteTexts("", "POST", { phone: SITE_PHONE, statementVersion: SITE_TEXT_ALERTS_STATEMENT_VERSION })).status).toBe(409);
    expect(seams.sms).toEqual([]);
    expect(jobDoc()).not.toHaveProperty("text_alerts");
    expect((await call("GET", `/api/site-task-brief/${token()}/status`)).body).not.toHaveProperty("textAlerts");
  });

  it("turns off and clears the number, its digits and its hash, keeping the consent record", async () => {
    await siteTextsOn();
    const off = await siteTexts("", "DELETE");
    expect(off.body).toEqual({ ok: true, textAlerts: { available: true, state: "off" } });
    const stored = jobDoc().text_alerts;
    for (const key of ["phone", "ending", "phoneHash", "code", "verifiedAtIso"]) expect(stored).not.toHaveProperty(key);
    expect(stored).toMatchObject({ state: "off", offAtIso: expect.any(String), lastConsent: { statementVersion: SITE_TEXT_ALERTS_STATEMENT_VERSION } });
  });

  it("rejects a number Twilio refuses and keeps nothing of it", async () => {
    seams.answer = () => ({ sent: false, provider: "twilio", messageId: null, reason: "send_failed", httpStatus: 400, errorCode: 21614 });
    const started = await siteTexts("", "POST", { phone: SITE_PHONE, statementVersion: SITE_TEXT_ALERTS_STATEMENT_VERSION });
    expect(started.status).toBe(400);
    for (const key of ["phone", "ending", "phoneHash", "code"]) expect(jobDoc().text_alerts).not.toHaveProperty(key);
  });
});

/* ------------------------------------------------------------------ B: the two texts a site gets */

describe("the site's texts", () => {
  beforeEach(() => enableTexts());

  it("texts once for an application, with the job's private link and no company's name or figure", async () => {
    await siteTextsOn();
    expect((await answer("interested")).status).toBe(200);
    const [row] = textRows();
    expect(row).toMatchObject({ kind: "site_company_applied", requestId: ID, recipient: "site", status: "pending",
      mirrors: { kind: "company_answered", key: `${ID}:company_answered:A-interested` } });
    expect(JSON.stringify(row)).not.toMatch(/5125550134|https?:/);
    expect(await deliver()).toMatchObject({ sent: 1 });
    expect(seams.sms).toHaveLength(1);
    expect(seams.sms[0].to).toBe(SITE_E164);
    expect(seams.sms[0].body).toMatch(/^Blueprint: a deployment company applied to your job\. See it: \S+ Reply STOP to stop\.$/);
    expect(seams.sms[0].body).not.toMatch(/North|Robotics|\$|5,000/);
    expect(priceFindings(seams.sms[0].body)).toEqual([]);
    // Once per event: another pass, and the same answer again, send nothing more.
    await deliver();
    expect((await answer("interested", "again")).status).toBe(200);
    await deliver();
    expect(seams.sms).toHaveLength(1);
    expect(textRows().map(row => row.status)).toEqual(["sent"]);
  });

  it("queues nothing for a question or a not a fit, nor for a number not yet verified", async () => {
    await siteTextsOn();
    expect((await answer("needs_something", "Which pallet size?")).status).toBe(200);
    expect((await answer("declined")).status).toBe(200);
    expect(textRows()).toEqual([]);
    // A code was sent but never confirmed: no text.
    state.docs.delete(`inboundRequests/${ID}/robotTeamInterest/${sha(NORTH.email)}`);
    for (const row of docsUnder("captureOutbox/")) state.docs.delete(row.key);
    await siteTexts("", "POST", { phone: SITE_PHONE, statementVersion: SITE_TEXT_ALERTS_STATEMENT_VERSION });
    seams.sms.length = 0;
    expect((await answer("interested")).status).toBe(200);
    expect(textRows()).toEqual([]);
    await deliver();
    expect(seams.sms).toEqual([]);
  });

  it("sends nothing when the mirrored email would be cancelled: a held job, a withdrawn one, a changed answer, a stopped number", async () => {
    await siteTextsOn();
    expect((await answer("interested")).status).toBe(200);
    const held = { ...jobDoc(), operator_listing_hold: { held: true, atIso: "2026-11-28T00:00:00.000Z", by: "ops" } };
    const original = jobDoc();
    state.docs.set(`inboundRequests/${ID}`, held);
    await deliver();
    expect(textRows().map(row => [row.status, row.lastError])).toEqual([["cancelled", "notice_not_current"]]);
    // A changed answer: the email of the application is no longer true.
    state.docs.clear();
    state.docs.set(`inboundRequests/${ID}`, original);
    state.docs.set(`robotTeamAccess/${sha(NORTH.email)}`, NORTH);
    state.docs.set(`captureUploadSessions/${CAPTURE}`, { company_clip: sharedCompanyClip(CAPTURE) });
    state.docs.set(`siteTaskBriefs/${ID}`, { requestId: ID, summary: "Stack cartons onto the pallet", confirmedAtIso: null });
    expect((await answer("interested")).status).toBe(200);
    expect((await answer("declined")).status).toBe(200);
    await deliver();
    expect(textRows().find(row => row.kind === "site_company_applied")?.status).toBe("cancelled");
    expect(seams.sms).toEqual([]);
  });

  it("cancels the text when the email it mirrors was cancelled, or the texts were turned off since", async () => {
    await siteTextsOn();
    expect((await answer("interested")).status).toBe(200);
    const emailKey = `captureOutbox/${ID}:company_answered:A-interested`;
    state.docs.set(emailKey, { ...state.docs.get(emailKey), status: "cancelled" });
    await deliver();
    expect(textRows()[0]).toMatchObject({ status: "cancelled", lastError: "email_cancelled" });
    expect(seams.sms).toEqual([]);
  });

  it("holds an alert outside quiet hours and sends it once the window opens", async () => {
    await siteTextsOn();
    expect((await answer("interested")).status).toBe(200);
    const night = atCentralHour(2);
    expect(await deliver(night)).toMatchObject({ held: 1, sent: 0 });
    const [row] = textRows();
    expect(row).toMatchObject({ status: "pending", lastError: "quiet_hours" });
    // Texas: 08:00 Central.
    expect(new Intl.DateTimeFormat("en-US", { timeZone: "America/Chicago", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
      .format(new Date(row.nextAttemptAtMs))).toBe("08:00");
    expect(await deliver(row.nextAttemptAtMs - 60_000)).toMatchObject({ examined: 0 });
    expect(await deliver(row.nextAttemptAtMs)).toMatchObject({ sent: 1 });
    expect(seams.sms).toHaveLength(1);
  });

  // Found in review: the pass read a fixed first batch of pending rows, so rows held for quiet hours or a retry hid
  // every due row behind them (a lost-link text could wait hours).
  it("finds a due text behind held ones: held rows never use up the pass", async () => {
    await siteTextsOn();
    expect((await answer("interested")).status).toBe(200);
    const [row] = textRows();
    const { key: _key, ...due } = row as Record<string, any>;
    // Five rows that sort before it, each held until tomorrow.
    for (let index = 0; index < 5; index += 1)
      state.docs.set(`textOutbox/!held-${index}`, { ...due, nextAttemptAtMs: atCentralHour(12) + 24 * 60 * 60 * 1000, lastError: "quiet_hours" });
    textOutbox.setTextOutboxPageSizeForTests(2);
    try {
      expect(await textOutbox.deliverTextOutbox({ limit: 1, now: () => atCentralHour(12) })).toMatchObject({ examined: 1, sent: 1 });
      expect(seams.sms).toHaveLength(1);
    } finally { textOutbox.setTextOutboxPageSizeForTests(100); }
  });

  it("uses each state's zone, and Central 09:00 to 20:00 when the state is unknown", () => {
    expect(textOutbox.quietWindowFor("CA")).toEqual({ zone: "America/Los_Angeles", openHour: 8, closeHour: 21 });
    expect(textOutbox.quietWindowFor("NY")).toEqual({ zone: "America/New_York", openHour: 8, closeHour: 21 });
    expect(textOutbox.quietWindowFor(null)).toEqual({ zone: "America/Chicago", openHour: 9, closeHour: 20 });
    const window = textOutbox.quietWindowFor(null);
    expect(textOutbox.quietUntil(window, atCentralHour(8))).not.toBeNull();
    expect(textOutbox.quietUntil(window, atCentralHour(12))).toBeNull();
    expect(textOutbox.quietUntil(window, atCentralHour(20))).not.toBeNull();
  });

  it("stops on Twilio's 21610: the number is deleted, nothing more is sent, and the page says why", async () => {
    await siteTextsOn();
    expect((await answer("interested")).status).toBe(200);
    seams.answer = () => ({ sent: false, provider: "twilio", messageId: null, reason: "send_failed", httpStatus: 400, errorCode: 21610 });
    await deliver();
    expect(textRows()[0]).toMatchObject({ status: "stopped", lastError: "replied_stop", errorCode: 21610 });
    const stored = jobDoc().text_alerts;
    expect(stored).toMatchObject({ state: "stopped", stopReason: "replied_stop", stoppedAtIso: expect.any(String) });
    for (const key of ["phone", "ending", "phoneHash"]) expect(stored).not.toHaveProperty(key);
    expect((await call("GET", `/api/site-task-brief/${token()}/status`)).body.textAlerts)
      .toEqual({ available: true, state: "stopped", stopReason: "replied_stop" });
    // An offer that fits now: no text is queued to a stopped number.
    await call("PUT", "/api/site-worlds/pilot-offer", OFFER, signIn(NORTH));
    await queueSiteOfferNotice(ID);
    expect(textRows().filter(row => row.kind === "site_offer_fits")).toEqual([]);
    // Turning texts on again starts over with a new code.
    seams.answer = null;
    expect((await siteTexts("", "POST", { phone: SITE_PHONE, statementVersion: SITE_TEXT_ALERTS_STATEMENT_VERSION })).body.textAlerts.state).toBe("code_sent");
  });

  it("turns texts off with its own reason for a number that cannot take texts", async () => {
    await siteTextsOn();
    expect((await answer("interested")).status).toBe(200);
    seams.answer = () => ({ sent: false, provider: "twilio", messageId: null, reason: "send_failed", httpStatus: 400, errorCode: 21614 });
    await deliver();
    expect((await call("GET", `/api/site-task-brief/${token()}/status`)).body.textAlerts)
      .toEqual({ available: true, state: "stopped", stopReason: "number_failed" });
  });

  it("retries a refused send at most three times, and never sends an unknown outcome again", async () => {
    await siteTextsOn();
    expect((await answer("interested")).status).toBe(200);
    seams.answer = () => ({ sent: false, provider: "twilio", messageId: null, reason: "send_failed", httpStatus: 429 });
    let at = atCentralHour(10);
    for (let i = 0; i < 5; i += 1) { await deliver(at); at += 60 * 60 * 1000; }
    expect(seams.sms).toHaveLength(3);
    expect(textRows()[0]).toMatchObject({ status: "failed", attempts: 3 });
    // A send with no answer (a timeout): unknown, and never sent again.
    state.docs.delete(textRows()[0].key);
    state.docs.delete(`inboundRequests/${ID}/robotTeamInterest/${sha(NORTH.email)}`);
    for (const row of docsUnder("captureOutbox/")) state.docs.delete(row.key);
    seams.sms.length = 0;
    seams.answer = () => { throw new Error("socket hang up"); };
    expect((await answer("interested")).status).toBe(200);
    await deliver();
    await deliver();
    expect(seams.sms).toHaveLength(1);
    expect(textRows()[0]).toMatchObject({ status: "unknown", attempts: 1 });
  });

  it("texts once when a deployment offer first fits, mirroring the site's one email", async () => {
    await siteTextsOn();
    await call("PUT", "/api/site-worlds/pilot-offer", OFFER, signIn(NORTH));
    expect(await queueSiteOfferNotice(ID)).toMatchObject({ queued: true });
    expect(await queueSiteOfferNotice(ID)).toMatchObject({ queued: false });
    expect(textRows().map(row => row.kind)).toEqual(["site_offer_fits"]);
    await deliver();
    expect(seams.sms.map(message => message.body)).toEqual([expect.stringMatching(
      /^Blueprint: a deployment offer fits your job\. See it: \S+ Reply STOP to stop\.$/)]);
    await deliver();
    expect(seams.sms).toHaveLength(1);
  });

  it("caps the texts one number gets in a day, every kind and the code counted", async () => {
    await siteTextsOn();
    const row = (i: number) => ({ schemaVersion: 1, kind: "site_link_by_phone", requestId: ID, recipient: "site", recipientId: ID,
      mirrors: null, phoneHash: jobDoc().text_alerts.phoneHash, status: "pending", attempts: 0, deferrals: 0,
      createdAtIso: new Date().toISOString(), createdAtMs: Date.now() + i, nextAttemptAtMs: null });
    for (let i = 0; i < textAlerts.TEXTS_PER_NUMBER_PER_DAY + 2; i += 1) state.docs.set(`textOutbox/text:link:${ID}:n${i}`, row(i));
    await textOutbox.deliverTextOutbox({ limit: 100 });
    // The code took one of the day's texts.
    expect(seams.sms).toHaveLength(textAlerts.TEXTS_PER_NUMBER_PER_DAY - 1);
    expect(textRows().filter(row => row.lastError === "cap_reached")).toHaveLength(3);
  });
});

/* ------------------------------------------------------------------ C: the company's text */

describe("a company's texts", () => {
  beforeEach(() => enableTexts());

  it("turns on in Settings, then texts once when a site asks for its offer, with its job page and nothing of the site", async () => {
    expect((await call("GET", "/api/site-worlds/text-alerts", undefined, signIn(NORTH))).body)
      .toMatchObject({ textAlerts: { available: true, state: "off" }, statement: { version: COMPANY_TEXT_ALERTS_STATEMENT_VERSION } });
    // Only an approved deployment company.
    state.docs.set(`robotTeamAccess/${sha("contact@pending.example")}`, company("Pending", { status: "applied" }));
    expect((await call("POST", "/api/site-worlds/text-alerts", { phone: COMPANY_PHONE, statementVersion: COMPANY_TEXT_ALERTS_STATEMENT_VERSION },
      signIn({ email: "contact@pending.example" }))).status).toBe(403);
    expect((await call("POST", "/api/site-worlds/text-alerts", { phone: COMPANY_PHONE, statementVersion: SITE_TEXT_ALERTS_STATEMENT_VERSION },
      signIn(NORTH))).status).toBe(409);
    expect((await call("POST", "/api/site-worlds/text-alerts", { phone: COMPANY_PHONE, statementVersion: COMPANY_TEXT_ALERTS_STATEMENT_VERSION },
      signIn(NORTH))).body.textAlerts).toEqual({ available: true, state: "code_sent", ending: "77" });
    expect((await call("POST", "/api/site-worlds/text-alerts/confirm", { code: lastCode() }, signIn(NORTH))).body.textAlerts)
      .toEqual({ available: true, state: "on", ending: "77" });
    expect(JSON.stringify(state.docs.get(`robotTeamAccess/${sha(NORTH.email)}`))).not.toContain("7375550177");
    seams.sms.length = 0;
    await call("PUT", "/api/site-worlds/pilot-offer", OFFER, signIn(NORTH));
    const status = await call("GET", `/api/site-task-brief/${token()}/status`);
    // The site's page never carries the company's number.
    expect(status.raw).not.toMatch(/7375550177|555-0177|"77"/);
    const [offer] = status.body.companyStatus.pilotOffers.offers;
    expect((await call("POST", `/api/site-task-brief/${token()}/pilot-requests`, { offerRef: offer.offerRef,
      statementVersion: INTRODUCTION_REQUEST_STATEMENT_VERSION, offerRevision: offer.revision }, await siteBrowser())).status).toBe(200);
    expect(textRows().map(row => [row.kind, row.recipient])).toEqual([["company_site_asked", "company"]]);
    await deliver();
    expect(seams.sms).toEqual([{ to: COMPANY_E164,
      body: `Blueprint: a site asked for your deployment offer. Open the job: https://tryblueprint.io/jobs/${ID} Reply STOP to stop.` }]);
    expect(seams.sms[0].body).not.toMatch(/owner@|Austin|5125550134/);
    // The company's page carries no number of either side.
    const page = await call("GET", `/api/site-worlds/jobs/${ID}`, undefined, signIn(NORTH));
    expect(page.raw).not.toMatch(/5125550134|7375550177|text_alerts|phoneHash/);
  });

  it("sends nothing once the request no longer waits on the company", async () => {
    await textAlerts.startTextAlerts({ scope: "company", id: sha(NORTH.email), phone: COMPANY_PHONE, statementVersion: COMPANY_TEXT_ALERTS_STATEMENT_VERSION });
    await textAlerts.confirmTextAlerts({ scope: "company", id: sha(NORTH.email), code: lastCode() });
    seams.sms.length = 0;
    await call("PUT", "/api/site-worlds/pilot-offer", OFFER, signIn(NORTH));
    const [offer] = (await call("GET", `/api/site-task-brief/${token()}/status`)).body.companyStatus.pilotOffers.offers;
    await call("POST", `/api/site-task-brief/${token()}/pilot-requests`, { offerRef: offer.offerRef, statementVersion: INTRODUCTION_REQUEST_STATEMENT_VERSION,
      offerRevision: offer.revision }, await siteBrowser());
    expect((await answer("declined")).status).toBe(200);
    await deliver();
    expect(textRows()[0]).toMatchObject({ status: "cancelled", lastError: "notice_not_current" });
    expect(seams.sms).toEqual([]);
  });
});

/* ------------------------------------------------------------------ D: a second way back in */

describe("the way back in by phone", () => {
  beforeEach(() => enableTexts());
  const ask = async (phone: string) => {
    const result = await call("POST", "/api/site-task-brief/find-by-phone", { phone });
    await textAlerts.settleFindsForTests();
    await new Promise(resolve => setTimeout(resolve, 20));
    await textOutbox.deliverTextOutbox();
    return result;
  };

  it("answers the same for a known and an unknown number, and texts only the known one its job link", async () => {
    await siteTextsOn();
    const unknown = await ask("(415) 555-0100");
    expect(seams.sms).toEqual([]);
    const known = await ask(SITE_PHONE);
    expect([unknown.status, unknown.raw]).toEqual([known.status, known.raw]);
    expect(known.status).toBe(202);
    expect(known.body).toEqual({ ok: true, message: FIND_BY_PHONE_ANSWER });
    expect(seams.sms).toHaveLength(1);
    expect(seams.sms[0].to).toBe(SITE_E164);
    expect(seams.sms[0].body).toMatch(/^Blueprint: your job link: \S+\/\S+$/);
    expect(seams.sms[0].body).toContain("http");
  });

  it("texts no job that is withdrawn or whose number is not verified, and nothing past three asks a day", async () => {
    await siteTexts("", "POST", { phone: SITE_PHONE, statementVersion: SITE_TEXT_ALERTS_STATEMENT_VERSION });
    seams.sms.length = 0;
    await ask(SITE_PHONE);
    expect(seams.sms).toEqual([]);
    await siteTexts("/confirm", "POST", { code: /code: (\d{6})/.exec(JSON.stringify(seams.sms))?.[1] ?? "" });
    state.docs.clear();
    __resetDurableDailyCapsForTests();
    // A fresh job, texts on; then the asks.
    state.docs.set(`inboundRequests/${ID}`, { requestId: ID, contact: { email: `encrypted:${SITE.email}` }, request: {
      consent_attestation: { ...sharedRecordingGrant(), statement_version: "2026-11-23.v6" } } });
    await textAlerts.startTextAlerts({ scope: "site", id: ID, phone: SITE_PHONE, statementVersion: SITE_TEXT_ALERTS_STATEMENT_VERSION });
    await textAlerts.confirmTextAlerts({ scope: "site", id: ID, code: lastCode() });
    seams.sms.length = 0;
    for (let i = 0; i < 4; i += 1) expect((await ask(SITE_PHONE)).body).toEqual({ ok: true, message: FIND_BY_PHONE_ANSWER });
    expect(seams.sms).toHaveLength(3);
    // Withdrawn: nothing, and the same answer.
    __resetDurableDailyCapsForTests();
    for (const row of docsUnder("durableDailyCaps")) state.docs.delete(row.key);
    seams.sms.length = 0;
    state.docs.set(`inboundRequests/${ID}`, { ...jobDoc(), request: { consent_attestation: { ...jobDoc().request.consent_attestation,
      withdrawn_at_iso: "2026-11-28T01:00:00.000Z" } } });
    expect((await ask(SITE_PHONE)).body).toEqual({ ok: true, message: FIND_BY_PHONE_ANSWER });
    expect(seams.sms).toEqual([]);
  });

  it("allows five asks an hour from one network address, whatever the numbers", async () => {
    await siteTextsOn();
    for (let i = 0; i < 5; i += 1) await ask(`(415) 555-01${String(10 + i)}`);
    expect((await ask(SITE_PHONE)).body).toEqual({ ok: true, message: FIND_BY_PHONE_ANSWER });
    expect(seams.sms).toEqual([]);
  });
});

/* ------------------------------------------------------------------ privacy */

describe("the number never leaves its field", () => {
  beforeEach(() => enableTexts());

  it("is in no email, no introduction, no brief, no task context, no company page and no logger call", async () => {
    await siteTextsOn();
    await textAlerts.startTextAlerts({ scope: "company", id: sha(NORTH.email), phone: COMPANY_PHONE, statementVersion: COMPANY_TEXT_ALERTS_STATEMENT_VERSION });
    await textAlerts.confirmTextAlerts({ scope: "company", id: sha(NORTH.email), code: lastCode() });
    await call("PUT", "/api/site-worlds/pilot-offer", OFFER, signIn(NORTH));
    const [offer] = (await call("GET", `/api/site-task-brief/${token()}/status`)).body.companyStatus.pilotOffers.offers;
    await call("POST", `/api/site-task-brief/${token()}/pilot-requests`, { offerRef: offer.offerRef, statementVersion: INTRODUCTION_REQUEST_STATEMENT_VERSION,
      offerRevision: offer.revision }, await siteBrowser());
    // The company confirms: the introduction is made, with its two emails.
    expect((await call("POST", `/api/site-worlds/jobs/${ID}/pilot-request`, { decision: "confirm", statementVersion: COMPANY_RESPONSE_STATEMENT_VERSION },
      signIn(NORTH))).status).toBe(200);
    await deliver();
    const hashes = [jobDoc().text_alerts.phoneHash, (state.docs.get(`robotTeamAccess/${sha(NORTH.email)}`) as Record<string, any>).text_alerts.phoneHash];
    const numbers = ["5125550134", "555-0134", "7375550177", "555-0177", ...hashes];
    const introductions = docsUnder(`inboundRequests/${ID}/introductions/`);
    expect(introductions).toHaveLength(1);
    const emails = docsUnder("captureOutbox/");
    expect(emails.some(row => row.kind === "introduction_made_company")).toBe(true);
    const { decryptFieldValue } = await import("../utils/field-encryption");
    const { openShared } = await import("../utils/introductionShared");
    const opened = await Promise.all(introductions.map(async row => [await openShared(row.siteShared).catch(() => null),
      await openShared(row.companyShared).catch(() => null)]));
    const page = await call("GET", `/api/site-worlds/jobs/${ID}`, undefined, signIn(NORTH));
    const { siteJobBriefOf, jobBriefOfRecord } = await import("../utils/jobBrief");
    const { projectWebsiteTaskContext, taskContextSiteIdentity } = await import("../utils/websiteTaskContext");
    const { projectWebsiteCaptureRights } = await import("../utils/websiteCaptureRights");
    const brief = state.docs.get(`siteTaskBriefs/${ID}`) as never;
    const context = projectWebsiteTaskContext(brief, projectWebsiteCaptureRights(jobDoc()),
      { siteIdentity: await taskContextSiteIdentity(jobDoc()) } as never);
    const swept = JSON.stringify({ introductions, opened, emails, page: page.body, context,
      brief: [jobBriefOfRecord(jobDoc(), brief), siteJobBriefOf(jobDoc(), brief)], decrypted: await decryptFieldValue(`encrypted:x`) });
    for (const value of numbers) expect(swept, value).not.toContain(value);
    expect(swept).not.toContain("text_alerts");
    const logged = JSON.stringify(Object.values(logs).flatMap(fn => fn.mock.calls), (_key, value) => value instanceof Error ? value.message : value);
    for (const value of [...numbers, "+1512", "+1737"]) expect(logged, value).not.toContain(value);
  });

  it("normalises only US mobile numbers", () => {
    expect(usMobileNumber("(512) 555-0134")).toBe(SITE_E164);
    expect(usMobileNumber("+1 512.555.0134")).toBe(SITE_E164);
    expect(usMobileNumber("15125550134")).toBe(SITE_E164);
    for (const value of ["55501", "+44 20 7946 0958", "(911) 555-0134", "(512) 911-0134", "(976) 555-0134", "(888) 555-0134", "abc"])
      expect(usMobileNumber(value), value).toBeNull();
  });
});
