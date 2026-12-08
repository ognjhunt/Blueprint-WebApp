// @vitest-environment node
/**
 * The site's first event email carries its private task link, so the link is
 * in their inbox and not only on the success screen.
 */
import express from "express";
import { createServer, type Server } from "node:http";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestore, sharedFakeFirestoreState } from "./helpers/fake-firestore";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, FAKE_FIELD_DELETE, fakeArrayUnion } = await import("./helpers/fake-firestore");
  return {
    default: { firestore: { FieldValue: {
      serverTimestamp: () => "SERVER_TIMESTAMP",
      delete: () => FAKE_FIELD_DELETE,
      arrayUnion: (...items: unknown[]) => fakeArrayUnion(...items),
    } } },
    dbAdmin: sharedFakeFirestore,
    storageAdmin: null,
    authAdmin: null,
  };
});
vi.mock("../utils/field-encryption", () => ({
  encryptInboundRequestForStorage: vi.fn(async (record: unknown) => record),
  decryptFieldValue: vi.fn(async (value: unknown) => value),
}));
vi.mock("../utils/email", () => ({ sendEmail: vi.fn(async () => ({ sent: true })) }));
vi.mock("../utils/slack", () => ({ notifySlackInboundRequest: vi.fn(async () => undefined) }));
vi.mock("../utils/rate-limit-redis", () => ({ getRateLimitRedisClient: () => null }));
vi.mock("../utils/siteTaskBrief", () => ({
  TASK_BRIEFS_COLLECTION: "siteTaskBriefs",
  // Confirm-at-upload has its own journey; these submissions keep the draft path.
  briefConfirmedAtSubmission: vi.fn(() => null),
  draftBrief: vi.fn((value: unknown) => value),
  saveBrief: vi.fn(async () => undefined),
}));
vi.mock("../utils/siteTaskBriefReading", () => ({ readBriefFromDescription: vi.fn(async () => null) }));
vi.mock("../utils/inboundRequestStats", () => ({ incrementInboundRequestStats: vi.fn(async () => undefined) }));

const { submitInboundRequest } = await import("../routes/inbound-request");

function payload(requestId: string, email: string) {
  return {
    requestId,
    firstName: "Site",
    lastName: "Owner",
    email,
    company: "Owner Co",
    roleTitle: "Site operator",
    buyerType: "site_operator",
    accountSignup: false,
    budgetBucket: "Undecided/Unsure",
    requestedLanes: [],
    siteName: "Austin site",
    siteLocation: "Austin, TX",
    taskStatement: "Move cartons onto a pallet",
    taskDescription: "Move cartons onto a pallet",
    siteTaskGates: {},
    siteTaskSpec: {},
    captureMode: "self_capture",
    captureRegion: "us",
    consentAttestation: { granted: true, statementVersion: "2026-09-18.v1" },
    context: { sourcePageUrl: "https://tryblueprint.io/sites" },
  };
}

async function start(): Promise<{ server: Server; baseUrl: string }> {
  const app = express();
  app.use(express.json());
  app.post("/", (req, res, next) => {
    const owner = req.header("x-test-owner");
    if (owner) res.locals.workspaceIntake = { account_owner_uid: owner };
    void submitInboundRequest(req, res).catch(next);
  });
  const server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("server did not bind");
  return { server, baseUrl: `http://127.0.0.1:${address.port}` };
}

beforeEach(() => { sharedFakeFirestoreState.docs.clear(); vi.restoreAllMocks(); });

describe("the first event email", () => {
  it.each(["before", "after"])("recovers an interruption %s the atomic commit without a lost private-link intent", async (phase) => {
    const { server, baseUrl } = await start();
    const originalBatch = sharedFakeFirestore.batch.bind(sharedFakeFirestore);
    let interrupted = false;
    const batchSpy = vi.spyOn(sharedFakeFirestore, "batch").mockImplementation(() => {
      const batch = originalBatch();
      const commit = batch.commit.bind(batch);
      batch.commit = async () => {
        if (!interrupted) {
          interrupted = true;
          if (phase === "after") await commit();
          throw new Error("synthetic process interruption");
        }
        return commit();
      };
      return batch;
    });
    // Fault the former standalone write too, so the same regression can run
    // against the pre-fix route and expose request=true / receipt=false.
    const originalCollection = sharedFakeFirestore.collection.bind(sharedFakeFirestore);
    const collectionSpy = vi.spyOn(sharedFakeFirestore, "collection").mockImplementation(name => {
      const collection = originalCollection(name);
      if (name !== "inboundRequests") return collection;
      return { ...collection, doc: (id: string) => {
        const ref = collection.doc(id);
        return { ...ref, create: async (record: Record<string, unknown>) => {
          if (!interrupted) {
            interrupted = true;
            if (phase === "after") await ref.create(record);
            throw new Error("synthetic process interruption");
          }
          return ref.create(record);
        } };
      } };
    });
    const id = `atomic-crash-${phase}`;
    const body = { ...payload(id, `${id}@example.test`), retryToken: "r".repeat(64) };
    const post = () => fetch(baseUrl, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    try {
      expect((await post()).status).toBe(500);
      expect(sharedFakeFirestoreState.docs.has(`inboundRequests/${id}`)).toBe(phase === "after");
      expect(sharedFakeFirestoreState.docs.has(`captureOutbox/${id}:task_received`)).toBe(phase === "after");
      batchSpy.mockRestore();
      collectionSpy.mockRestore();
      expect((await post()).status).toBe(phase === "after" ? 200 : 201);
      expect(sharedFakeFirestoreState.docs.get(`captureOutbox/${id}:task_received`))
        .toMatchObject({ status: "pending", attempts: 0, to: body.email });
      expect([...sharedFakeFirestoreState.docs.keys()].filter(key => key === `captureOutbox/${id}:task_received`)).toHaveLength(1);
    } finally {
      batchSpy.mockRestore();
      collectionSpy.mockRestore();
      await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    }
  });

  it("emails a US site its private link as the first event, and a non-US site none", async () => {
    const { server, baseUrl } = await start();
    try {
      const post = (id: string, captureRegion: string) => fetch(`${baseUrl}/`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...payload(id, `${id}@example.com`), captureRegion }),
      });
      expect((await post("us-site", "us")).status).toBe(201);
      const row = sharedFakeFirestoreState.docs.get("captureOutbox/us-site:task_received") as Record<string, string>;
      expect(row.to).toBe("us-site@example.com");
      expect(row.body).toContain("/capture-upload/");

      expect((await post("abroad-site", "non_us")).status).toBe(201);
      expect(sharedFakeFirestoreState.docs.has("captureOutbox/abroad-site:task_received")).toBe(false);
    } finally {
      await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    }
  });

  it("tells a site outside the US that saves its description that companies can't see its job, and why", async () => {
    const { server, baseUrl } = await start();
    try {
      const response = await fetch(`${baseUrl}/`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...payload("abroad-description", "abroad-description@example.com"), captureRegion: "non_us",
          consentAttestation: null, descriptionOnly: true, acceptedTerms: true,
          descriptionAuthority: { granted: true, statementVersion: "2026-11-12.v5" } }),
      });
      expect(response.status).toBe(201);
      const row = sharedFakeFirestoreState.docs.get("captureOutbox/abroad-description:task_received") as Record<string, string>;
      expect(row.body).toContain("Deployment companies can't see your job: for now we list only jobs from sites in the United States.");
      expect(row.body).not.toMatch(/video/i);
      expect(row.body).not.toContain("A video is required");
    } finally {
      await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    }
  });

  // Stress test 2026-11-29 (lane G): a job posted from its description whose sentence holds a phone number, an email, a
  // link or a street address is not listed until it is reworded (`describedJobSentenceHold`). Its job link email said
  // "One step left: open your job from this link to put it in front of approved deployment companies", and opening the
  // link put it in front of no one. The email says what the job page says instead.
  it("tells a described job whose sentence holds a contact detail to reword it, never that the link posts it", async () => {
    const { server, baseUrl } = await start();
    try {
      const response = await fetch(`${baseUrl}/`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...payload("held-described", "held-described@example.test"), captureRegion: "us",
          taskStatement: "Call 512 555 0199, then stack the cartons onto the pallet.",
          taskDescription: "Call 512 555 0199, then stack the cartons onto the pallet.",
          consentAttestation: null, descriptionOnly: true, acceptedTerms: true,
          descriptionAuthority: { granted: true, statementVersion: "2026-11-29.v7" } }),
      });
      expect(response.status).toBe(201);
      const row = sharedFakeFirestoreState.docs.get("captureOutbox/held-described:task_received") as Record<string, string>;
      expect(row.body).not.toContain("put it in front of approved deployment companies");
      expect(row.body).not.toContain("Your job is posted.");
      expect(row.body).toContain("Take out phone numbers, emails, links, street addresses, map coordinates, door or gate codes, passwords and card or bank numbers. Then companies can see it.");
      // The held job is saved, not posted (this branch's held-job email, lane B): never "posted" or "one step left".
      expect(row.body).toContain("/capture-upload/");
    } finally {
      await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    }
  });
});
