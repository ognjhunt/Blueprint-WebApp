// @vitest-environment node
/**
 * The shared film-link handoff: who gets it, and how it is sent.
 *
 * Both the capture-page button and the intake "someone else is filming" field
 * run through here, so these pin the gate (only a self-capture in an approved
 * region, with someone actually named) and the channel rules.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { CUSTOMER_JOB_EMAIL_IDENTITY } from "../utils/emailLayout";

const sendEmailMock = vi.fn(async () => ({ sent: true, provider: "resend" as const, messageId: "e1" }));
const sendSmsMock = vi.fn(async () => ({ sent: false, provider: null, messageId: null, reason: "not_configured" as const }));

vi.mock("../utils/email", () => ({ sendEmail: (a: unknown) => sendEmailMock(a as never) }));
vi.mock("../utils/sms", () => ({
  sendSms: (a: unknown) => sendSmsMock(a as never),
  looksLikePhoneNumber: (value: string) => /^\+[1-9]\d{7,14}$/.test(String(value).trim()),
}));

const { inferHandoffChannel, sendFilmLinkHandoff, shouldSendFilmerHandoff } = await import(
  "../utils/filmLinkHandoff"
);

afterEach(() => {
  sendEmailMock.mockClear();
  sendSmsMock.mockClear();
  sendSmsMock.mockResolvedValue({ sent: false, provider: null, messageId: null, reason: "not_configured" });
});

describe("the channel is inferred from the destination", () => {
  it("treats an @ as email and everything else as a phone number", () => {
    expect(inferHandoffChannel("maria@floor.example")).toBe("email");
    expect(inferHandoffChannel("+15551234567")).toBe("sms");
  });
});

describe("intake only hands the link on when it would actually work", () => {
  const ok = {
    filmerContact: "+15551234567",
    buyerType: "site_operator",
    captureMode: "self_capture",
    captureRegion: "us" as const,
  };

  it("sends for a self-capture in an approved region with someone named", () => {
    expect(shouldSendFilmerHandoff(ok)).toBe(true);
  });

  it("does not send when nobody was named", () => {
    expect(shouldSendFilmerHandoff({ ...ok, filmerContact: "  " })).toBe(false);
  });

  it("does not send for a capturer visit", () => {
    expect(shouldSendFilmerHandoff({ ...ok, captureMode: "site_visit" })).toBe(false);
  });

  it("does not send outside an approved region, where the link would wall anyway", () => {
    expect(shouldSendFilmerHandoff({ ...ok, captureRegion: "non_us" })).toBe(false);
    expect(shouldSendFilmerHandoff({ ...ok, captureRegion: null })).toBe(false);
  });
});

describe("sending composes a film-scoped link and reports honestly", () => {
  it("emails the link and returns sent", async () => {
    const result = await sendFilmLinkHandoff({
      requestId: "req-1",
      channel: "email",
      to: "maria@floor.example",
      taskSummary: "Move cartons onto a pallet",
    });
    expect(result.sent).toBe(true);
    expect(result.filmUrl).toMatch(/\/capture-upload\//);
    const { text, html } = sendEmailMock.mock.calls[0][0] as { text: string; html: string };
    expect(text).toContain(result.filmUrl);
    // Replies go where every other email to a site sends them (journey audit, 2026-11-20), not to ops@, and it comes
    // from the same address, in the same layout (e-021): a stranger's first email from Fullshift should not look like spam.
    expect(sendEmailMock.mock.calls[0][0]).toMatchObject({ replyTo: "hello@tryblueprint.io", fromEmail: "hello@tryblueprint.io",
      fromName: CUSTOMER_JOB_EMAIL_IDENTITY.fromName });
    expect(text).toContain("\n\n--\nBlueprint Robotics, Inc.");
    expect(html).toContain(">Film the job</a>");
    expect(text).toContain(`\n\nFilm the job:\n${result.filmUrl}\n\n`);
    // Says what opens: the browser recorder, on every phone. No capture app is in use (owner, 2026-11-11), so
    // nothing promises a Fullshift camera that the link never opens. The length is the start form's own words.
    expect(text).toContain("Open this link on your phone. The recorder opens in your browser, and no account is needed. "
      + "One full round of the job, about 30 seconds, is enough.");
    expect(text).not.toMatch(/actual cycle|Confirming the job details/);
    expect(text).not.toMatch(/iPhone|Fullshift camera|App Clip/i);
    expect(text).not.toMatch(/no app|app to install|app needed/i);
    // How to film the job, in the job page's own words: an arc around it, not a walk straight past.
    expect(text).toContain("\n\nWalk slowly in a half circle around where the job happens, keeping it in view.\n\n");
  });

  // Owner, 2026-11-30: a description may run to 5,000 characters, in paragraphs. The film-link email names the job on one
  // line, shortened for display with an ellipsis; the job keeps every word.
  it("names a long description in several paragraphs on one shortened line", async () => {
    const summary = `Stack each carton onto the pallet.\n\nEach one is about 16 by 12 by 10 inches.\n\n${"More detail. ".repeat(400)}`;
    expect(summary.length).toBeGreaterThan(5000 - 200);
    await sendFilmLinkHandoff({ requestId: "req-1", channel: "email", to: "maria@floor.example", taskSummary: summary });
    const { text } = sendEmailMock.mock.calls[0][0] as { text: string };
    const named = text.split("\n\n")[0];
    expect(named).toMatch(/^Someone has asked you to film a job for "Stack each carton onto the pallet\. Each one is about 16 by 12 by 10 inches\. More detail\. .*…"\. Fullshift turns/);
    // The first 117 characters and an ellipsis.
    expect(named.match(/for "(.*)"\. Fullshift/)![1]).toHaveLength(118);
  });

  it("refuses a bad email or number before sending", async () => {
    expect((await sendFilmLinkHandoff({ requestId: "r", channel: "email", to: "nope" })).code).toBe("invalid_email");
    expect((await sendFilmLinkHandoff({ requestId: "r", channel: "sms", to: "5551234" })).code).toBe("invalid_number");
    expect(sendEmailMock).not.toHaveBeenCalled();
    expect(sendSmsMock).not.toHaveBeenCalled();
  });

  it("says sms_unavailable when Twilio is off, and returns the link to share", async () => {
    const result = await sendFilmLinkHandoff({ requestId: "r", channel: "sms", to: "+15551234567" });
    expect(result).toMatchObject({ sent: false, code: "sms_unavailable" });
    expect(result.filmUrl).toMatch(/\/capture-upload\//);
  });

  it("texts the link when Twilio is configured", async () => {
    sendSmsMock.mockResolvedValueOnce({ sent: true, provider: "twilio", messageId: "SM1" });
    const result = await sendFilmLinkHandoff({ requestId: "r", channel: "sms", to: "+15551234567" });
    expect(result.sent).toBe(true);
    const body = (sendSmsMock.mock.calls[0][0] as { body: string }).body;
    expect(body).toContain(result.filmUrl);
    expect(body).not.toMatch(/no app|app to install|app needed/i);
  });
});
