// @vitest-environment node
/**
 * The order the outbox sends in. A link someone has just pressed for does not wait behind a queue of job alerts, whose
 * document ids sort first, and one pump pass works through a backlog larger than one page.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestore, sharedFakeFirestoreState as state } from "./helpers/fake-firestore";

vi.mock("../../client/src/lib/firebaseAdmin", async () => ({ dbAdmin: (await import("./helpers/fake-firestore")).sharedFakeFirestore,
  authAdmin: null, storageAdmin: null, default: { firestore: { FieldValue: { serverTimestamp: () => "SERVER_TIMESTAMP" } } } }));
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
const sendEmail = vi.hoisted(() => vi.fn());
vi.mock("../utils/email", () => ({ sendEmail }));

const { buildOutboxEntry, deliverOutbox, deliverOutboxRow, runOutboxPumpPass } = await import("../utils/captureOutbox");
const { requestCompanySignInLink } = await import("../utils/companySignInLink");
const { accessRecordId } = await import("../utils/robotTeamEarlyAccess");
const { emailApplicationLinkSoon } = await import("../utils/applicationReceipt");

const email = "team@robot.example";
const linkRows = () => [...state.docs.entries()].filter(([key]) => key.startsWith("captureOutbox/robot_team_sign_in_link:") && !key.includes("/deliveryReceipts/"))
  .map(([, row]) => row as { status: string });
const sentTo = () => sendEmail.mock.calls.map(([message]) => (message as { to: string }).to);
/** Waiting rows whose ids sort ahead of `robot_team_sign_in_link:`, as a job's alerts do. */
function queueAhead(count: number) {
  for (let i = 0; i < count; i += 1) {
    const id = `robot_team_new_task:req-1:${String(i).padStart(3, "0")}`;
    state.docs.set(`captureOutbox/${id}`, buildOutboxEntry({ idempotencyKey: id, requestId: "req-1", kind: "fresh_link",
      to: `company${i}@example.test`, subject: "s", body: "b" }) as never);
  }
}

beforeEach(() => {
  state.docs.clear();
  sendEmail.mockReset().mockResolvedValue({ sent: true, provider: "resend", messageId: "accepted" });
  vi.stubEnv("BLUEPRINT_REQUEST_REVIEW_TOKEN_SECRET", "test-sign-in-link-secret");
  state.docs.set(`robotTeamAccess/${accessRecordId(email)}`, { status: "approved", email, name: "Team Person",
    decidedAtIso: "2026-11-02T00:00:00.000Z", decidedBy: "ops@example.com" } as never);
});
afterEach(() => vi.unstubAllEnvs());

describe("a sign-in link someone just asked for", () => {
  it("goes at once, without waiting for a pump pass or the alerts ahead of it", async () => {
    queueAhead(60);
    await requestCompanySignInLink(email);
    await vi.waitFor(() => expect(linkRows()).toMatchObject([{ status: "sent" }]), { timeout: 15_000 });
    expect(sentTo()).toEqual([email]);
  });

  it("is read first by the pass that retries it", async () => {
    queueAhead(60);
    state.docs.set("captureOutbox/robot_team_sign_in_link:a:1", buildOutboxEntry({ idempotencyKey: "robot_team_sign_in_link:a:1",
      requestId: "robot-team-access:a", kind: "robot_team_sign_in_link", to: email, subject: "s", body: "b" }) as never);
    await deliverOutbox({ limit: 50 });
    expect(sentTo()[0]).toBe(email);
  });
});

describe("the link to an application, just asked for", () => {
  it("goes at once too, and alone", async () => {
    queueAhead(60);
    const waiting = "new-company@example.test";
    state.docs.set(`robotTeamAccess/${accessRecordId(waiting)}`, { status: "applied", email: waiting, name: "New Person" } as never);
    emailApplicationLinkSoon({ email: waiting, reason: "asked" });
    await vi.waitFor(() => expect(sentTo()).toEqual([waiting]), { timeout: 15_000 });
  });
});

describe("delivering one row", () => {
  it("sends that row and no other, whatever sorts ahead of it", async () => {
    queueAhead(5);
    state.docs.set("captureOutbox/zz", buildOutboxEntry({ idempotencyKey: "zz", requestId: "req-2", kind: "fresh_link",
      to: "asked@example.test", subject: "s", body: "b" }) as never);
    await deliverOutboxRow("zz");
    await deliverOutboxRow("zz");
    expect(sentTo()).toEqual(["asked@example.test"]);
  });

  it("sends once when a pump pass takes the same row at the same moment", async () => {
    state.docs.set("captureOutbox/zz", buildOutboxEntry({ idempotencyKey: "zz", requestId: "req-2", kind: "fresh_link",
      to: "asked@example.test", subject: "s", body: "b" }) as never);
    await Promise.all([deliverOutboxRow("zz"), deliverOutbox({ limit: 50 }), deliverOutboxRow("zz")]);
    expect(sentTo()).toEqual(["asked@example.test"]);
  });

  it("sends nothing from a pull request's preview, and nothing for a row that is not there", async () => {
    queueAhead(1);
    await deliverOutboxRow("no-such-row");
    vi.stubEnv("IS_PULL_REQUEST", "true");
    await deliverOutboxRow("robot_team_new_task:req-1:000");
    expect(sendEmail).not.toHaveBeenCalled();
  });
});

describe("a pump pass with a backlog", () => {
  it("keeps going past one page", async () => {
    queueAhead(120);
    const summary = await runOutboxPumpPass();
    expect(summary.sent).toBe(120);
  });

  it("stops after a full page that sent nothing, rather than trying every waiting row", async () => {
    queueAhead(120);
    sendEmail.mockResolvedValue({ sent: false, provider: null, messageId: null, outcome: "not_sent", failure: "transient" });
    await runOutboxPumpPass();
    expect(sendEmail).toHaveBeenCalledTimes(50);
  });

  it("tries a page once when no row can be claimed, rather than again and again until the time is up", async () => {
    queueAhead(120);
    const claims = vi.spyOn(sharedFakeFirestore, "runTransaction").mockRejectedValue(new Error("firestore_unavailable"));
    try {
      await deliverOutbox({ limit: 50 });
      const onePage = claims.mock.calls.length;
      claims.mockClear();
      await runOutboxPumpPass();
      expect(onePage).toBeGreaterThanOrEqual(50);
      expect(claims.mock.calls.length).toBe(onePage);
    } finally { claims.mockRestore(); }
  });
});
