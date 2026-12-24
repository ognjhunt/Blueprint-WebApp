// @vitest-environment node
/**
 * Sending the record-only link to whoever is doing the filming.
 *
 * The person we reach in outreach is often not the person on the floor, so an
 * owner can hand the film-scoped link straight to them. This pins the boundary
 * (owner only), the channels (email works; SMS says so when it is off), and the
 * relay cap that stops one link spraying a number.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import { createServer } from "node:http";
import type { Server } from "node:http";

import { sharedFakeFirestoreState } from "./helpers/fake-firestore";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, FAKE_FIELD_DELETE } = await import("./helpers/fake-firestore");
  return {
    default: {
      firestore: {
        FieldValue: {
          serverTimestamp: () => "SERVER_TIMESTAMP",
          delete: () => FAKE_FIELD_DELETE,
          increment: (n: number) => ({ __increment: n }),
        },
      },
    },
    dbAdmin: sharedFakeFirestore,
    storageAdmin: null,
  };
});

vi.mock("../logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

vi.mock("../utils/captureOutbox", () => ({
  enqueueOutbox: vi.fn(async () => ({ enqueued: true })),
  deliverOutbox: vi.fn(async () => ({ examined: 0, sent: 0, failed: 0, exhausted: 0 })),
}));

const sendEmailMock = vi.fn(async () => ({ sent: true, provider: "resend" as const, messageId: "e1" }));
vi.mock("../utils/email", () => ({ sendEmail: (args: unknown) => sendEmailMock(args as never) }));

const sendSmsMock = vi.fn(async () => ({ sent: false, provider: null, messageId: null, reason: "not_configured" as const }));
vi.mock("../utils/sms", () => ({
  sendSms: (args: unknown) => sendSmsMock(args as never),
  looksLikePhoneNumber: (value: string) => /^\+[1-9]\d{7,14}$/.test(String(value).trim()),
}));

const briefRouter = (await import("../routes/site-task-brief")).default;
const { createCaptureUploadToken } = await import("../utils/captureUploadToken");

let server: Server;
let baseUrl: string;

beforeEach(async () => {
  sharedFakeFirestoreState.docs.clear();
  // Each case starts with no address's hourly link emails used (`siteLinkEmailLimit.ts`, B-3): the store is in-process.
  (await import("../utils/siteLinkEmailLimit")).resetSiteLinkEmailLimitForTests();
  sendEmailMock.mockClear();
  sendSmsMock.mockClear();
  sendSmsMock.mockResolvedValue({ sent: false, provider: null, messageId: null, reason: "not_configured" });
  const app = express();
  app.use(express.json());
  app.use("/api/site-task-brief", briefRouter);
  server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const address = server.address();
  baseUrl = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;

  sharedFakeFirestoreState.docs.set("inboundRequests/req-1", {
    requestId: "req-1",
    request: { buyerType: "site_operator", capture_mode: "self_capture", capture_region: "us" },
    contact: { email: "ops@acme.example", firstName: "Dana" },
  });
});

afterEach(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

function token(scope: "owner" | "film") {
  return createCaptureUploadToken({ requestId: "req-1", captureId: "cap-1", sceneId: "scene-1", scope });
}

function send(t: string, body: unknown) {
  return fetch(`${baseUrl}/api/site-task-brief/${t}/film-link/send`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("only an owner link can hand the film link on", () => {
  it("refuses a film-only link", async () => {
    const response = await send(token("film"), { channel: "email", to: "maria@floor.example" });
    expect(response.status).toBe(403);
    expect(((await response.json()) as { code: string }).code).toBe("capture_token_film_only");
    expect(sendEmailMock).not.toHaveBeenCalled();
  });
});

describe("email always works; the film link is what gets sent", () => {
  it("emails a film-scoped link to the person filming", async () => {
    const response = await send(token("owner"), { channel: "email", to: "maria@floor.example" });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true, channel: "email", sent: true });

    expect(sendEmailMock).toHaveBeenCalledTimes(1);
    const arg = sendEmailMock.mock.calls[0][0] as { to: string; text: string };
    expect(arg.to).toBe("maria@floor.example");
    // A film-scoped link, not the owner's own.
    expect(arg.text).toMatch(/\/capture-upload\//);
  });

  it("rejects an address that is not an email", async () => {
    const response = await send(token("owner"), { channel: "email", to: "not-an-email" });
    expect(response.status).toBe(400);
    expect(((await response.json()) as { code: string }).code).toBe("invalid_email");
  });
});

describe("SMS is best effort and honest when it is off", () => {
  it("says so and returns the link to share instead", async () => {
    const response = await send(token("owner"), { channel: "sms", to: "+15551234567" });
    expect(response.status).toBe(503);
    const body = (await response.json()) as { code: string; filmUrl: string };
    expect(body.code).toBe("sms_unavailable");
    expect(body.filmUrl).toMatch(/\/capture-upload\//);
  });

  it("texts the link when Twilio is configured", async () => {
    sendSmsMock.mockResolvedValueOnce({ sent: true, provider: "twilio", messageId: "SM1" });
    const response = await send(token("owner"), { channel: "sms", to: "+15551234567" });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ ok: true, channel: "sms", sent: true });
    const arg = sendSmsMock.mock.calls[0][0] as { to: string; body: string };
    expect(arg.to).toBe("+15551234567");
    expect(arg.body).toMatch(/\/capture-upload\//);
  });

  it("rejects a number that is not full international form", async () => {
    const response = await send(token("owner"), { channel: "sms", to: "5551234567" });
    expect(response.status).toBe(400);
    expect(((await response.json()) as { code: string }).code).toBe("invalid_number");
    expect(sendSmsMock).not.toHaveBeenCalled();
  });
});

describe("the relay is bounded", () => {
  it("refuses once a link has been shared with a lot of people", async () => {
    sharedFakeFirestoreState.docs.set("inboundRequests/req-1", {
      requestId: "req-1",
      request: { buyerType: "site_operator", capture_mode: "self_capture", capture_region: "us" },
      site_capture_handoff_sends: 25,
    });
    const response = await send(token("owner"), { channel: "email", to: "maria@floor.example" });
    expect(response.status).toBe(429);
    expect(((await response.json()) as { code: string }).code).toBe("handoff_send_limit");
    expect(sendEmailMock).not.toHaveBeenCalled();
  });

  // Stress test 2026-11-29 (lane I): the page's send reached any address with no daily cap, so a stranger who posted a job
  // could have Fullshift email one address 25 times per job. The intake's own film-link handoff to the same unverified
  // kind of address takes the daily message caps (`admitIntakeMessage`); each send here now counts against them too.
  // Lead's review 2026-11-30 (the I-4/B-3 driver): an address's daily count includes the emails of its own jobs, so a refusal
  // here told anyone holding a job link that another address had posted jobs today. Held back by the per-address cap, the
  // answer is the one a sent email gets and nothing is sent, as with the hourly limit (B-3, owner-approved 2026-11-30).
  it("takes the intake's daily message caps: two a day to one address, then held back with the answer a sent one gets", async () => {
    const answers: string[] = [];
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const response = await send(token("owner"), { channel: "email", to: attempt === 2 ? "Maria@Floor.example" : "maria@floor.example" });
      answers.push(`${response.status} ${JSON.stringify(await response.json())}`);
    }
    expect(new Set(answers)).toEqual(new Set(['200 {"ok":true,"channel":"email","sent":true}']));
    expect(sendEmailMock).toHaveBeenCalledTimes(2);
    // Another address has its own two.
    expect((await send(token("owner"), { channel: "email", to: "lee@floor.example" })).status).toBe(200);
    expect(sendEmailMock).toHaveBeenCalledTimes(3);
  });

  it("an address whose own jobs used up its day: a filming link sent there gets the answer a sent one gets", async () => {
    const { admitIntakeMessage } = await import("../utils/betaAbuseCaps");
    for (const requestId of ["req-own-1", "req-own-2"])
      expect(await admitIntakeMessage({ requestId, recipient: "owner-of-two@site.example", kind: "confirmation" })).toEqual({ send: true });
    const response = await send(token("owner"), { channel: "email", to: "owner-of-two@site.example" });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, channel: "email", sent: true });
    expect(sendEmailMock).not.toHaveBeenCalled();
  });

  it("shares the day's whole budget of intake messages", async () => {
    vi.stubEnv("BLUEPRINT_INTAKE_EMAIL_DAILY_LIMIT", "1");
    try {
      expect((await send(token("owner"), { channel: "email", to: "maria@floor.example" })).status).toBe(200);
      expect((await send(token("owner"), { channel: "email", to: "lee@floor.example" })).status).toBe(429);
      expect(sendEmailMock).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

// Finding F7-3: on a "Send a new video" page the filming link named the first video, so the colleague was told it was
// already received and could not film.
describe("a filming link made on a new-video page films the new video", () => {
  const supplement = { parent_capture_id: "walkthrough-req-1", parent_bundle_digest: "sha256:parent",
    parent_manifest_uri: "gs://fixture/manifest.json", coverage_digest: "sha256:coverage" };
  const captureId = `supplement-${"a".repeat(40)}`;
  const updateToken = () => createCaptureUploadToken({ requestId: "req-1", captureId, sceneId: "site-req-1", scope: "owner",
    supplement, via: "email" });
  const filming = async (url: string) => {
    const { verifyCaptureUploadToken } = await import("../utils/captureUploadToken");
    const payload = verifyCaptureUploadToken(/\/capture-upload\/([A-Za-z0-9_.-]+)/.exec(url)![1])!;
    expect(payload).toMatchObject({ requestId: "req-1", captureId, supplement, scope: "film" });
    expect(payload).not.toHaveProperty("via");
    expect(payload.exp - Math.floor(Date.now() / 1000)).toBeGreaterThan(60 * 60 * 24 * 6);
  };

  it("in the link the page shows", async () => {
    const response = await fetch(`${baseUrl}/api/site-task-brief/${updateToken()}/film-link`);
    await filming(((await response.json()) as { filmUrl: string }).filmUrl);
  });

  it("in the email, the text and the fallback link", async () => {
    expect((await send(updateToken(), { channel: "email", to: "maria@floor.example" })).status).toBe(200);
    await filming((sendEmailMock.mock.calls[0][0] as { text: string }).text);
    const unsent = await send(updateToken(), { channel: "sms", to: "+15551234567" });
    await filming(((await unsent.json()) as { filmUrl: string }).filmUrl);
    await filming((sendSmsMock.mock.calls[0][0] as { body: string }).body);
  });
});
