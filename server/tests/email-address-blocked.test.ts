// @vitest-environment node
/**
 * A spam complaint, a permanent bounce or a provider suppression stops later email to that address, but for an email its
 * owner has just asked for. An unsubscribe from optional emails stops those only. OFFLINE: the real webhook handler,
 * suppression store and outbox against the fake Firestore; only the signature check and the provider are fakes.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestore as db, sharedFakeFirestoreState as store } from "./helpers/fake-firestore";

const seam = vi.hoisted(() => ({ send: vi.fn(), verify: vi.fn() }));
vi.mock("../../client/src/lib/firebaseAdmin", async () => ({
  default: { firestore: { FieldValue: { serverTimestamp: () => "SERVER_TIMESTAMP" } } },
  dbAdmin: (await import("./helpers/fake-firestore")).sharedFakeFirestore,
  authAdmin: null,
}));
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock("../utils/email", () => ({ sendEmail: seam.send }));
vi.mock("resend", () => ({ Resend: class { webhooks = { verify: seam.verify }; } }));
// The other checks before a send are their own tests: here every notice is current.
vi.mock("../utils/taskLifecycleNotificationAuthority", () => ({ taskLifecycleNotificationIsCurrent: async () => true }));

const { resendWebhookHandler } = await import("../routes/resend-webhook");
const { recordEmailSuppression, isEmailSuppressed } = await import("../utils/email-suppression");
const { deliverOutbox, enqueueOutbox } = await import("../utils/captureOutbox");
const { mayEmail } = await import("../utils/finalTerms");
const { requestEmailRecipient } = await import("../utils/pilotOffers");
const { suppressedForJobAlerts } = await import("../utils/newJobAlerts");
const { accessRecordId } = await import("../utils/robotTeamEarlyAccess");
const { introductionCompanyKey, introductionSiteEmailKey, INTRODUCTION_COMPANY_KIND, INTRODUCTION_SITE_EMAIL_KIND } =
  await import("../utils/jobIntroductionGate");
const { billableEventId, BILLABLE_EVENTS_COLLECTION } = await import("../utils/billableEvents");

const SITE = "site@plant.example";

async function webhook(type: string, extra: Record<string, unknown> = {}, to = SITE) {
  seam.verify.mockReturnValue({ type, data: { to: [to], ...extra } });
  let status = 0;
  const res = { status: (code: number) => { status = code; return res; }, json: () => res };
  await resendWebhookHandler({ rawBody: "{}", header: () => "signed" } as never, res as never);
  expect(status).toBe(202);
}
const suppression = (email = SITE) => store.docs.get(`email_suppressions/${email}`) as Record<string, any> | undefined;
const row = (key: string) => store.docs.get(`captureOutbox/${key}`) as Record<string, any>;
const queue = (kind: string, to = SITE, key = `req-1:${kind}`) =>
  enqueueOutbox({ idempotencyKey: key, requestId: "req-1", kind: kind as never, to, subject: "s", body: "b" });
const mayEmailNow = (email = SITE) => db.runTransaction(tx => mayEmail(tx as never, email));

beforeEach(() => {
  store.docs.clear();
  seam.verify.mockReset();
  seam.send.mockReset().mockResolvedValue({ sent: true, provider: "resend", messageId: "m" });
  vi.stubEnv("IS_PULL_REQUEST", "false");
  vi.stubEnv("RESEND_WEBHOOK_SECRET", "whsec_test");
  store.docs.set("inboundRequests/req-1", {});
});

const BLOCKING = [["email.complained", {}], ["email.bounced", { bounce: { type: "Permanent" } }], ["email.suppressed", {}]] as const;

describe.each(BLOCKING)("after %s", (type, extra) => {
  it.each(["final_terms_site", "job_clarification", "site_offers_fit", "deployment_problem_site", "company_answered",
    "job_sent", "job_outcome_question", "introduction_made_site", "a_kind_added_later"])(
    "a queued %s row is cancelled and cleared, never sent", async kind => {
      await queue(kind);
      await webhook(type, extra);
      await deliverOutbox();
      expect(seam.send).not.toHaveBeenCalled();
      expect(row(`req-1:${kind}`)).toMatchObject({ status: "cancelled", lastError: "recipient_suppressed", to: "", body: "" });
      expect(row(`req-1:${kind}`).toDigest).toMatch(/^[a-f0-9]{64}$/);
    });

  it.each(["task_received", "fresh_link", "your_jobs", "robot_team_sign_in_link", "robot_team_application_status"])(
    "a %s the person just asked for still goes", async kind => {
      await webhook(type, extra);
      await queue(kind);
      await deliverOutbox();
      expect(seam.send).toHaveBeenCalledTimes(1);
      expect(row(`req-1:${kind}`)).toMatchObject({ status: "sent" });
    });

  it("a withdrawn job's company is still asked to delete its copy, as the Terms promise every company", async () => {
    await webhook(type, extra);
    const key = "req-1:job_withdrawn_company:company-1";
    store.docs.set("inboundRequests/req-1/companySends/company-1", { jobId: "req-1", companyId: "company-1" });
    await queue("job_withdrawn_company", SITE, key);
    await deliverOutbox();
    expect(seam.send).toHaveBeenCalledTimes(1);
    expect(row(key)).toMatchObject({ status: "sent" });
  });

  it("is read by every check made when an email is queued", async () => {
    await webhook(type, extra);
    expect(await mayEmailNow()).toBe(false);
    expect(await db.runTransaction(tx => requestEmailRecipient(tx as never, accessRecordId(SITE), { email: SITE }))).toBeNull();
    expect(await isEmailSuppressed(SITE, "optional_updates")).toBe(true);
    expect(suppressedForJobAlerts(suppression())).toBe(true);
  });
});

it("a temporary bounce stops nothing", async () => {
  await webhook("email.bounced", { bounce: { type: "Transient" } });
  expect(await mayEmailNow()).toBe(true);
  await queue("final_terms_site");
  await deliverOutbox();
  expect(seam.send).toHaveBeenCalledTimes(1);
});

it.each(["complaint", "bounced", "suppressed"])("an address stored before as %s, without the new scope, is stopped too", async reason => {
  store.docs.set(`email_suppressions/${SITE}`, { email: SITE, suppressed_scopes: ["lifecycle", "growth_campaign"], reason,
    source: "resend:webhook" });
  expect(await mayEmailNow()).toBe(false);
  await queue("final_terms_site");
  await deliverOutbox();
  expect(row("req-1:final_terms_site")).toMatchObject({ status: "cancelled", lastError: "recipient_suppressed" });
  // A later unsubscribe writes over the reason: the stop is kept.
  await recordEmailSuppression({ email: SITE, scope: "optional_updates", reason: "unsubscribe", source: "email_preferences_route" });
  expect(await mayEmailNow()).toBe(false);
});

it.each([
  ["an unsubscribe from new-job emails", () => recordEmailSuppression({ email: SITE, scope: "optional_updates",
    reason: "unsubscribe", source: "email_preferences_route" })],
  ["the provider's unsubscribe event", () => webhook("email.unsubscribed")],
])("%s still lets final terms and introductions through", async (_name, unsubscribe) => {
  await unsubscribe();
  expect(await mayEmailNow()).toBe(true);
  await queue("final_terms_company");
  await deliverOutbox();
  expect(seam.send).toHaveBeenCalledTimes(1);
});

it("a company introduction stopped this way ends the introduction: nothing introduced, not billable", async () => {
  const company = "company@robo.example", companyId = accessRecordId(company);
  const companyKey = introductionCompanyKey("req-1", companyId, 0), siteKey = introductionSiteEmailKey("req-1", companyId, 0);
  const event = `${BILLABLE_EVENTS_COLLECTION}/${billableEventId("req-1", companyId, 0)}`;
  const intro = `inboundRequests/req-1/introductions/${companyId}`;
  store.docs.set(intro, { siteShared: { a: 1 }, companyShared: { a: 1 } });
  store.docs.set(event, { status: "recorded" });
  await queue(INTRODUCTION_COMPANY_KIND, company, companyKey);
  await queue(INTRODUCTION_SITE_EMAIL_KIND, SITE, siteKey);
  await webhook("email.complained", {}, company);
  await deliverOutbox();
  expect(seam.send).not.toHaveBeenCalled();
  expect(row(companyKey)).toMatchObject({ status: "cancelled", lastError: "recipient_suppressed", to: "" });
  expect(row(siteKey)).toMatchObject({ status: "cancelled", lastError: "introduction_cancelled", to: "", subject: "", body: "",
    toDigest: expect.stringMatching(/^[a-f0-9]{64}$/) });
  expect(store.docs.get(intro)).toMatchObject({ cancelReason: "company_email_failed", siteShared: null, companyShared: null });
  expect(store.docs.get(event)).toMatchObject({ status: "void" });
});
