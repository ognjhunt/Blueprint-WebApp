// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { CITY_STATE_PRIVACY_VERSION, COMPANY_APPLICATION_VERSION, COMPANY_ESTIMATE_TERMS_VERSION, LAUNCH_COPY_VERSION, LIBRARY_MODEL_TERMS_VERSION,
  DEPLOYMENT_RECORD_VERSION, DESCRIBE_FIRST_VERSION, FREE_FOR_ALL_TERMS_VERSION, FULLSHIFT_NAME_VERSION, US_MEASUREMENT_PRIVACY_VERSION, MEET_WORDS_VERSION, NO_CHARGE_TERMS_VERSION, NO_EARLY_TRIAL_VERSION, NO_FACE_BLUR_VERSION, NO_TESTED_ANSWER_VERSION,
  RATES_BEFORE_POSTING_TERMS_VERSION, REGISTERED_NAME_VERSION, PERSONAL_LINKS_PRIVACY_VERSION, POSTED_VIDEO_PRIVACY_VERSION, VISIT_LOCATION_PRIVACY_VERSION, WEBSITE_NOTICE_TERMS_VERSION }
  from "../../client/src/lib/legalAcceptance";
import express from "express";
import { createServer } from "http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Server } from "node:http";
import { PRIVACY_VERSION, TERMS_VERSION } from "../../client/src/lib/legalAcceptance";

const sendEmail = vi.hoisted(() => vi.fn());
const notifySlackInboundRequest = vi.hoisted(() => vi.fn());

vi.mock("../../client/src/lib/firebaseAdmin", () => ({
  default: {},
  dbAdmin: null,
  storageAdmin: null,
  authAdmin: null,
}));

vi.mock("../utils/email", () => ({
  sendEmail,
}));

vi.mock("../utils/slack", () => ({
  notifySlackInboundRequest,
}));

vi.mock("../utils/rate-limit-redis", () => ({
  getRateLimitRedisClient: () => null,
}));

const devLogPath = path.join(os.tmpdir(), "blueprint-dev-inbound-requests.jsonl");
const originalNodeEnv = process.env.NODE_ENV;

describe("description authority independent from recording", () => {
  function descriptionPayload(requestId: string) {
    return { ...buildPayload(requestId, `${requestId}@example.com`), accountSignup: false,
      descriptionOnly: true, descriptionAuthority: { granted: true, statementVersion: "2026-10-06.v1" },
      consentAttestation: null, captureRegion: "us", captureMode: "self_capture" };
  }

  it.each(["us", "non_us"])("saves prose and returns a brief link with no recording or listing grant (%s)", async (captureRegion) => {
    process.env.NODE_ENV = "development";
    vi.resetModules();
    const { server, baseUrl } = await startRouterServer();
    try {
      const requestId = `description-${captureRegion}-${Date.now()}`;
      const response = await fetch(`${baseUrl}/`, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...descriptionPayload(requestId), captureRegion }) });
      expect(response.status).toBe(201);
      const savedResponse = await response.json();
      expect(savedResponse.captureUrl).toContain("/capture-upload/");
      expect(savedResponse.claimUrl).toContain("/claim/");
      const row = fs.readFileSync(devLogPath, "utf8").trim().split("\n").map(line => JSON.parse(line)).find(row => row.requestId === requestId);
      expect(row.request.description_authority).toMatchObject({ granted: true, statement_version: "2026-10-06.v1" });
      expect(row.request.description_authority.recorded_at_iso).toBeTruthy();
      expect(row.request.consent_attestation).toBeNull();
      expect(row.request.pilot_opportunity_visibility).not.toBe("public");
      expect(row.request.match_fee_authorized).toBeUndefined();
    } finally { await stopServer(server); }
  });

  // A-13 (stress test 2026-11-29, owner-approved): a sentence with no letter in it ("...!!!???", emoji only) was saved as the
  // job's sentence and listed. The route treats it like an empty one: the job is saved with no sentence, and its page asks
  // for one, as for a job sent with none.
  it.each(["...!!!???", "🧹🧽✨", "   "])("saves a sentence with no letter in it as no sentence (%j)", async (words) => {
    process.env.NODE_ENV = "development";
    vi.resetModules();
    const { server, baseUrl } = await startRouterServer();
    try {
      const requestId = `no-words-${Buffer.from(words).toString("hex").slice(0, 12)}-${Date.now()}`;
      const response = await fetch(`${baseUrl}/`, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...descriptionPayload(requestId), taskStatement: words, taskDescription: words }) });
      expect(response.status).toBe(201);
      const row = fs.readFileSync(devLogPath, "utf8").trim().split("\n").map(line => JSON.parse(line)).find(row => row.requestId === requestId);
      expect(row.request.taskStatement).toBe("");
      expect(row.request.taskDescription ?? null).toBeNull();
      expect(JSON.stringify(row)).not.toContain(words.trim() || "\u0000");
    } finally { await stopServer(server); }
  });

  it("accepts a site submission without a name", async () => {
    process.env.NODE_ENV = "development";
    vi.resetModules();
    const { server, baseUrl } = await startRouterServer();
    try {
      const requestId = `description-noname-${Date.now()}`;
      const response = await fetch(`${baseUrl}/`, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...descriptionPayload(requestId), firstName: "", lastName: "" }) });
      expect(response.status).toBe(201);
    } finally { await stopServer(server); }
  });

  it.each([
    { buyerType: "site_operator", budgetBucket: undefined },
    { buyerType: "site_operator", budgetBucket: null },
    { buyerType: "site_operator", budgetBucket: "" },
    { buyerType: "robot_team", budgetBucket: undefined },
    { buyerType: "robot_team", budgetBucket: "" },
  ])("accepts free intake without a budget (%j)", async ({ buyerType, budgetBucket }) => {
    process.env.NODE_ENV = "development";
    vi.resetModules();
    const { server, baseUrl } = await startRouterServer();
    try {
      const requestId = `description-no-budget-${crypto.randomUUID()}`;
      const response = await fetch(`${baseUrl}/`, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...descriptionPayload(requestId), buyerType, budgetBucket,
          email: `budget+${crypto.randomUUID()}@example.com`,
          targetSiteType: "Warehouse", proofPathPreference: "exact_site_required" }) });
      expect(response.status).toBe(201);
      expect((await response.json()).ok).toBe(true);
      const row = fs.readFileSync(devLogPath, "utf8").trim().split("\n").map(line => JSON.parse(line)).find(row => row.requestId === requestId);
      expect(row.request.budgetBucket).toBe("Undecided/Unsure");
    } finally { await stopServer(server); }
  });

  it.each([
    { buyerType: "robot_team", budgetBucket: "not-a-budget", error: "Invalid budget bucket" },
    { buyerType: "site_operator", budgetBucket: "not-a-budget", error: "Invalid budget bucket" },
  ])("rejects malformed optional legacy budget values (%j)", async ({ buyerType, budgetBucket, error }) => {
    process.env.NODE_ENV = "development";
    vi.resetModules();
    const { server, baseUrl } = await startRouterServer();
    try {
      const requestId = `description-budget-validation-${crypto.randomUUID()}`;
      const response = await fetch(`${baseUrl}/`, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...descriptionPayload(requestId), buyerType, budgetBucket,
          email: `budget+${crypto.randomUUID()}@example.com`,
          targetSiteType: "Warehouse", proofPathPreference: "exact_site_required" }) });
      expect(response.status).toBe(400);
      expect((await response.json()).message).toBe(error);
      expect(fs.existsSync(devLogPath) && fs.readFileSync(devLogPath, "utf8").includes(requestId)).toBeFalsy();
    } finally { await stopServer(server); }
  });

  it.each([
    { descriptionAuthority: undefined },
    { descriptionAuthority: { granted: false, statementVersion: "2026-10-06.v1" } },
    { descriptionAuthority: { granted: true, statementVersion: "old" } },
    { acceptedTerms: false },
    { hasExistingFootage: true },
    { taskVideoUrl: "https://example.com/clip.mov" },
    { taskVideoUrls: ["https://example.com/clip.mov"] },
    { consentAttestation: { granted: false, statementVersion: "2026-09-18.v1" } },
    { consentAttestation: { granted: true, statementVersion: "old" } },
  ])("refuses incomplete authority or footage without recording rights (%j)", async (override) => {
    process.env.NODE_ENV = "development";
    vi.resetModules();
    const { server, baseUrl } = await startRouterServer();
    try {
      const requestId = `description-denied-${crypto.randomUUID()}`;
      const response = await fetch(`${baseUrl}/`, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...descriptionPayload(requestId), ...override }) });
      expect(response.status).toBe(400);
      expect(fs.existsSync(devLogPath) && fs.readFileSync(devLogPath, "utf8").includes(requestId)).toBeFalsy();
    } finally { await stopServer(server); }
  });
});

function buildPayload(requestId: string, email: string) {
  return {
    requestId,
    firstName: "Ada",
    lastName: "Lovelace",
    company: "Analytical Engines",
    roleTitle: "Operations Lead",
    email,
    accountSignup: true,
    acceptedTerms: true,
    termsVersion: TERMS_VERSION,
    privacyVersion: PRIVACY_VERSION,
    budgetBucket: "$50K-$300K",
    requestedLanes: ["qualification"],
    buyerType: "site_operator",
    consentAttestation: { granted: true, statementVersion: "2026-09-18.v1" },
    commercialRequestPath: "site_claim",
    siteName: "Durham Facility",
    siteLocation: "Durham, NC",
    siteLocationMetadata: {
      source: "google_places",
      placeId: "place-durham-facility",
      formattedAddress: "Durham Facility, Durham, NC 27701, USA",
      lat: 35.994,
      lng: -78.8986,
      city: "Durham",
      state: "NC",
      country: "US",
      postalCode: "27701",
    },
    taskStatement: "Review a picking workflow.",
    workflowContext: "Backroom to staging handoff.",
    operatingConstraints: "Two shifts, restricted loading dock access.",
    privacySecurityConstraints: "No cameras in employee locker area.",
    knownBlockers: "Tight turn near the dock.",
    targetRobotTeam: "General humanoid team",
    displayCaptureMetadata: {
      targetName: "Dock A",
      addressLabel: "11 Warehouse Way",
      captureJobId: "capture-job-123",
      captureBrief: "Capture the dock doors and staging handoff.",
      privacyReminder: "Capture only approved areas.",
      allowedAdvisoryHints: ["hold_steady", "scan_corners", "unsupported_hint"],
    },
    details: "Need a fast feasibility read.",
    context: {
      sourcePageUrl: "http://localhost:5001/contact",
      referrer: "http://localhost:5001/",
      utm: {},
      timezoneOffset: 240,
      locale: "en-US",
      userAgent: "vitest",
    },
  };
}

function buildRobotTeamPayload(requestId: string, email: string) {
  return {
    requestId,
    firstName: "Grace",
    lastName: "Hopper",
    company: "Compiler Robotics",
    roleTitle: "Autonomy Lead",
    email,
    accountSignup: true,
    acceptedTerms: true,
    termsVersion: TERMS_VERSION,
    privacyVersion: PRIVACY_VERSION,
    budgetBucket: "$50K-$300K",
    requestedLanes: ["qualification"],
    buyerType: "robot_team",
    commercialRequestPath: "world_model",
    siteName: "",
    siteLocation: "",
    taskStatement: "Can Fullshift show a proof path for pallet putaway in a warehouse?",
    targetSiteType: "Warehouse pallet putaway",
    proofPathPreference: "adjacent_site_acceptable",
    realSiteRobotEvalFit: {
      siteCardInput: {
        siteType: "Warehouse pallet putaway",
        knownGeometryAssets: "CAD for storage lanes exists.",
        visualConditions: "Reflective pallet wrap and mixed overhead lighting.",
        dynamicConditions: "Forklifts and workers cross the route.",
        safetyConstraints: "Forklift lane exclusion and pallet-rack clearance.",
        robotRelevantMetadata: "48 inch aisle with dock-edge no-go zone.",
      },
      taskCardInput: {
        task: "Pallet putaway from receiving to rack staging.",
        startState: "Robot starts at receiving lane with pallet localized.",
        successDefinition: "Pallet reaches staging without human intervention.",
        failureDefinition: "Dropped pallet, blocked route, or human recovery.",
        requiredMetrics: "95% success, under 90 seconds, fewer than 1 intervention per shift.",
      },
      scenarioCardInput: {
        normalScenario: "Clear route from receiving to staging.",
        variation: "Forklift blocks the cross aisle.",
        edgeCase: "Worker enters the staging lane.",
        knownRisk: "Pallet wrap glare affects perception.",
      },
      evalCardInput: {
        robotOrPolicyTested: "Humanoid policy container",
        preferredReviewPath: "Hosted review first.",
        resultsValidationExpectations: "Simulator traces, action logs, and human demo.",
        predictedVsActualHistory: "No actual pilot yet.",
      },
    },
    existingStackReviewWorkflow: "We review hosted artifacts before simulator ingestion.",
    humanGateTopics: "Raise rights, delivery scope, and security review early.",
    context: {
      sourcePageUrl: "http://localhost:5001/contact?persona=robot-team",
      referrer: "http://localhost:5001/",
      utm: {},
      timezoneOffset: 240,
      locale: "en-US",
      userAgent: "vitest",
    },
  };
}

async function startRouterServer(): Promise<{ server: Server; baseUrl: string }> {
  const { default: inboundRequestRouter } = await import("../routes/inbound-request");
  const app = express();
  app.use(express.json());
  app.use("/", inboundRequestRouter);

  const server = createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, () => resolve());
  });

  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("Failed to bind inbound request test server");
  }

  return {
    server,
    baseUrl: `http://127.0.0.1:${address.port}`,
  };
}

async function stopServer(server: Server) {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => {
      if (error) {
        reject(error);
        return;
      }

      resolve();
    });
  });
}

afterEach(() => {
  process.env.NODE_ENV = originalNodeEnv;
  sendEmail.mockReset();
  notifySlackInboundRequest.mockReset();

  if (fs.existsSync(devLogPath)) {
    fs.unlinkSync(devLogPath);
  }
});

describe("inbound request route", () => {
  it("uses the dev fallback when Firebase Admin is unavailable outside production", async () => {
    process.env.NODE_ENV = "development";
    vi.resetModules();

    const { server, baseUrl } = await startRouterServer();

    try {
      const requestId = `dev-${Date.now()}`;
      const response = await fetch(`${baseUrl}/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(buildPayload(requestId, `ada+${Date.now()}@example.com`)),
      });

      expect(response.status).toBe(201);

      const json = (await response.json()) as {
        ok: boolean;
        requestId: string;
        siteSubmissionId?: string;
        status: string;
        message?: string;
      };

      expect(json.ok).toBe(true);
      expect(json.requestId).toBe(requestId);
      expect(json.siteSubmissionId).toBe(requestId);
      expect(json.message).toMatch(/Development mode/i);
      expect(sendEmail).not.toHaveBeenCalled();
      expect(notifySlackInboundRequest).not.toHaveBeenCalled();
      expect(fs.existsSync(devLogPath)).toBe(true);

      const lines = fs.readFileSync(devLogPath, "utf8").trim().split("\n");
      const savedRequest = lines
        .map((line) => JSON.parse(line) as {
          requestId: string;
          request?: {
            commercialRequestPath?: string;
            siteLocationMetadata?: {
              source?: string;
              placeId?: string;
              formattedAddress?: string;
              lat?: number;
              lng?: number;
              city?: string;
              state?: string;
              country?: string;
              postalCode?: string;
            };
            displayCaptureMetadata?: {
              targetName?: string;
              addressLabel?: string;
              requestId?: string;
              captureJobId?: string;
              captureBrief?: string;
              privacyReminder?: string;
              allowedAdvisoryHints?: string[];
            };
          };
          debug?: { mode?: string };
          structured_intake?: { calendar_disposition?: string; recommended_path?: string };
          ops_automation?: { recommended_path?: string };
        })
        .find((entry) => entry.requestId === requestId);

      expect(savedRequest).toBeDefined();
      expect(savedRequest?.request?.siteLocationMetadata).toMatchObject({
        source: "google_places",
        placeId: "place-durham-facility",
        formattedAddress: "Durham Facility, Durham, NC 27701, USA",
        lat: 35.994,
        lng: -78.8986,
        city: "Durham",
        state: "NC",
        country: "US",
        postalCode: "27701",
      });
      expect(savedRequest?.request?.commercialRequestPath).toBe("site_claim");
      expect(savedRequest?.request?.displayCaptureMetadata).toMatchObject({
        targetName: "Dock A",
        addressLabel: "11 Warehouse Way",
        requestId,
        captureJobId: "capture-job-123",
        captureBrief: "Capture the dock doors and staging handoff.",
        privacyReminder: "Capture only approved areas.",
        allowedAdvisoryHints: ["hold_steady", "scan_corners"],
      });
      expect(savedRequest?.debug?.mode).toBe("dev_fallback");
      expect(savedRequest?.structured_intake?.calendar_disposition).toBe("required_before_next_step");
      expect(savedRequest?.ops_automation?.recommended_path).toBe("intake_then_required_scoping_call");
    } finally {
      await stopServer(server);
    }
  }, 60_000);

  it("still fails in production when Firebase Admin is unavailable", async () => {
    process.env.NODE_ENV = "production";
    vi.resetModules();

    const { server, baseUrl } = await startRouterServer();

    try {
      const response = await fetch(`${baseUrl}/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(buildPayload(`prod-${Date.now()}`, `ada+prod-${Date.now()}@example.com`)),
      });

      expect(response.status).toBe(500);

      const json = (await response.json()) as {
        ok: boolean;
        message?: string;
      };

      expect(json.ok).toBe(false);
      expect(json.message).toBe("Something went wrong on our side. Please try again.");
      expect(sendEmail).not.toHaveBeenCalled();
      expect(notifySlackInboundRequest).not.toHaveBeenCalled();
      expect(fs.existsSync(devLogPath)).toBe(false);
    } finally {
      await stopServer(server);
    }
  }, 60_000);

  it("accepts robot-team proof-path intake without a named site when site type is provided", async () => {
    process.env.NODE_ENV = "development";
    vi.resetModules();

    const { server, baseUrl } = await startRouterServer();

    try {
      const requestId = `robot-${Date.now()}`;
      const response = await fetch(`${baseUrl}/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(
          buildRobotTeamPayload(requestId, `grace+${Date.now()}@example.com`)
        ),
      });

      expect(response.status).toBe(201);

      const lines = fs.readFileSync(devLogPath, "utf8").trim().split("\n");
      const savedRequest = lines
        .map((line) => JSON.parse(line) as {
          requestId: string;
          request?: Record<string, unknown>;
          structured_intake?: {
            calendar_disposition?: string;
            owner_lane?: string;
            missing_structured_fields?: string[];
            missing_structured_field_labels?: string[];
            routing_summary?: string;
            proof_ready_criteria?: string[];
          };
        })
        .find((entry) => entry.requestId === requestId);

      expect(savedRequest?.request?.targetSiteType).toBe("Warehouse pallet putaway");
      expect(savedRequest?.request?.commercialRequestPath).toBe("world_model");
      expect(savedRequest?.request?.proofPathPreference).toBe("adjacent_site_acceptable");
      expect(savedRequest?.request?.realSiteRobotEvalFit).toMatchObject({
        taskCardInput: {
          requiredMetrics: "95% success, under 90 seconds, fewer than 1 intervention per shift.",
        },
        evalCardInput: {
          robotOrPolicyTested: "Humanoid policy container",
        },
      });
      expect(savedRequest?.request?.siteName).toBe("");
      expect(savedRequest?.structured_intake?.calendar_disposition).toBe("eligible_optional");
      expect(savedRequest?.structured_intake?.owner_lane).toBe("buyer-solutions-agent");
      expect(savedRequest?.structured_intake?.missing_structured_fields).toEqual([]);
      expect(savedRequest?.structured_intake?.missing_structured_field_labels).toEqual([]);
      expect(savedRequest?.structured_intake?.proof_ready_criteria).toEqual(
        expect.arrayContaining([
          "robot_or_stack",
          "metric_thresholds",
          "safety_constraints",
          "evidence_validation_needs",
        ]),
      );
      expect(savedRequest?.structured_intake?.routing_summary).toMatch(/buyer-solutions-agent/i);
    } finally {
      await stopServer(server);
    }
  });

  it("persists and measures the robot-team proof-ready intake outcome", async () => {
    process.env.NODE_ENV = "development";
    vi.resetModules();

    const { server, baseUrl } = await startRouterServer();

    try {
      const requestId = `robot-proof-ready-${Date.now()}`;
      const payload = {
        ...buildRobotTeamPayload(requestId, `proof-ready+${Date.now()}@example.com`),
        requestedLanes: ["deeper_evaluation"],
        siteName: "Durham fulfillment center",
        siteLocation: "Durham, NC",
        targetRobotTeam: "AMR fleet",
        targetSiteType: "Warehouse",
        proofPathPreference: "exact_site_required",
        realSiteRobotEvalFit: {
          ...buildRobotTeamPayload(requestId, `unused-${Date.now()}@example.com`).realSiteRobotEvalFit,
          evalCardInput: {
            robotOrPolicyTested: "AMR fleet policy API",
            preferredReviewPath: "Hosted review first.",
            resultsValidationExpectations: "Simulator traces and robot action logs.",
            predictedVsActualHistory: "Prior pilot was slower than expected.",
          },
        },
      };

      const response = await fetch(`${baseUrl}/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      expect(response.status).toBe(201);

      const lines = fs.readFileSync(devLogPath, "utf8").trim().split("\n");
      const savedRequest = lines
        .map((line) => JSON.parse(line) as {
          requestId: string;
          structured_intake?: {
            proof_ready_outcome?: string;
            proof_path_outcome?: string;
            proof_readiness_score?: number;
            proof_ready_criteria?: string[];
            missing_proof_ready_fields?: string[];
            missing_structured_field_labels?: string[];
            proof_path_summary?: string;
            calendar_summary?: string;
          };
          ops_automation?: { recommended_path?: string; next_action?: string };
        })
        .find((entry) => entry.requestId === requestId);

      expect(savedRequest?.structured_intake).toMatchObject({
        proof_ready_outcome: "proof_ready_intake",
        proof_path_outcome: "exact_site",
        proof_readiness_score: 100,
        missing_proof_ready_fields: [],
        missing_structured_field_labels: [],
      });
      expect(savedRequest?.structured_intake?.proof_ready_criteria).toEqual(
        expect.arrayContaining([
          "metric_thresholds",
          "safety_constraints",
          "evidence_validation_needs",
        ]),
      );
      expect(savedRequest?.structured_intake?.proof_path_summary).toMatch(/site-task and decision path/i);
      expect(savedRequest?.structured_intake?.calendar_summary).toMatch(/recommended/i);
      expect(savedRequest?.ops_automation?.recommended_path).toBe("intake_then_recommended_scoping_call");
    } finally {
      await stopServer(server);
    }
  });

  it("accepts an agent-friendly location-only robot-team request without granting access", async () => {
    process.env.NODE_ENV = "development";
    vi.resetModules();

    const { server, baseUrl } = await startRouterServer();

    try {
      const requestId = `robot-location-${Date.now()}`;
      const payload = {
        ...buildRobotTeamPayload(requestId, `location-agent+${Date.now()}@example.com`),
        requestedLanes: ["deeper_evaluation"],
        commercialRequestPath: "hosted_evaluation",
        siteName: "",
        siteLocation: "123 Unknown St",
        targetSiteType: "",
        taskStatement: "warehouse tote",
        targetRobotTeam: "robot-team agent",
        proofPathPreference: "exact_site_required",
        realSiteRobotEvalFit: {
          siteCardInput: {
            safetyConstraints: "No-go zones around handoff.",
          },
          taskCardInput: {
            requiredMetrics: "95% success and one intervention per shift.",
          },
          evalCardInput: {
            robotOrPolicyTested: "robot-team agent",
            resultsValidationExpectations: "Simulator traces and action logs.",
          },
        },
        context: {
          sourcePageUrl:
            "http://localhost:5001/contact?source=site-worlds&buyerType=robot_team&path=hosted-review&location=123%20Unknown%20St&workflow=warehouse%20tote",
          referrer: "http://localhost:5001/world-models",
          utm: {},
          // Where the visitor arrived from (`arrivalSource.ts`): stored cleaned, its other keys dropped, and the referring
          // host only with the switch on (off by default).
          arrivalSource: { ref: "Robot Week", utmCampaign: "dec", referrerHost: "news.example", email: "someone@example.com" },
          timezoneOffset: 240,
          locale: "en-US",
          userAgent: "vitest",
        },
      };

      const response = await fetch(`${baseUrl}/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      expect(response.status).toBe(201);

      const lines = fs.readFileSync(devLogPath, "utf8").trim().split("\n");
      const savedRequest = lines
        .map((line) => JSON.parse(line) as {
          requestId: string;
          request?: Record<string, unknown>;
          ops?: {
            proof_path?: Record<string, unknown>;
            capture_status?: string;
            quote_status?: string;
          };
          structured_intake?: {
            proof_ready_outcome?: string;
            proof_path_outcome?: string;
            missing_structured_fields?: string[];
          };
        })
        .find((entry) => entry.requestId === requestId);

      expect(savedRequest?.request).toMatchObject({
        buyerType: "robot_team",
        commercialRequestPath: "hosted_evaluation",
        siteName: "",
        siteLocation: "123 Unknown St",
        taskStatement: "warehouse tote",
        targetRobotTeam: "robot-team agent",
      });
      expect(savedRequest?.structured_intake).toMatchObject({
        proof_ready_outcome: "proof_ready_intake",
        proof_path_outcome: "exact_site",
        missing_structured_fields: [],
      });
      expect(savedRequest?.ops?.capture_status).toBe("not_requested");
      expect(savedRequest?.ops?.quote_status).toBe("not_started");
      expect((savedRequest as { context?: Record<string, unknown> })?.context?.arrivalSource)
        .toEqual({ ref: "robot_week", utmCampaign: "dec" });
      expect(savedRequest?.ops?.proof_path?.hosted_review_started_at).toBeNull();
      expect(savedRequest?.ops?.proof_path?.proof_pack_delivered_at).toBeNull();
    } finally {
      await stopServer(server);
    }
  });

  it("marks operator rights and privacy boundaries as requiring a calendar checkpoint before movement", async () => {
    process.env.NODE_ENV = "development";
    vi.resetModules();

    const { server, baseUrl } = await startRouterServer();

    try {
      const requestId = `operator-rights-${Date.now()}`;
      const payload = {
        ...buildPayload(requestId, `operator+${Date.now()}@example.com`),
        privacySecurityConstraints: "No cameras in private storage, faces must be redacted.",
        derivedScenePermission: "Keep private until owner review.",
      };
      const response = await fetch(`${baseUrl}/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      expect(response.status).toBe(201);

      const lines = fs.readFileSync(devLogPath, "utf8").trim().split("\n");
      const savedRequest = lines
        .map((line) => JSON.parse(line) as {
          requestId: string;
          structured_intake?: {
            calendar_disposition?: string;
            calendar_reasons?: string[];
            owner_lane?: string;
          };
          human_review_required?: boolean;
        })
        .find((entry) => entry.requestId === requestId);

      expect(savedRequest?.structured_intake?.calendar_disposition).toBe("required_before_next_step");
      expect(savedRequest?.structured_intake?.calendar_reasons).toContain(
        "operator_named_rights_privacy_or_commercialization_boundary",
      );
      expect(savedRequest?.human_review_required).toBe(true);
    } finally {
      await stopServer(server);
    }
  });

  it("persists and measures the site-operator claim and access-boundary outcome", async () => {
    process.env.NODE_ENV = "development";
    vi.resetModules();

    const { server, baseUrl } = await startRouterServer();

    try {
      const requestId = `operator-claim-${Date.now()}`;
      const payload = {
        ...buildPayload(requestId, `operator-claim+${Date.now()}@example.com`),
        taskStatement: "Claim this facility for a controlled robot-team evaluation.",
        operatingConstraints: "Escorted access on weekdays, no capture near the cash office.",
        privacySecurityConstraints: "No employee-only rooms and redact faces.",
        derivedScenePermission: "Keep private until owner review.",
      };
      const response = await fetch(`${baseUrl}/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      expect(response.status).toBe(201);

      const lines = fs.readFileSync(devLogPath, "utf8").trim().split("\n");
      const savedRequest = lines
        .map((line) => JSON.parse(line) as {
          requestId: string;
          structured_intake?: {
            site_operator_claim_outcome?: string;
            access_boundary_outcome?: string;
            site_claim_readiness_score?: number;
            missing_site_claim_fields?: string[];
            routing_summary?: string;
            calendar_summary?: string;
            proof_path_summary?: string;
          };
        })
        .find((entry) => entry.requestId === requestId);

      expect(savedRequest?.structured_intake).toMatchObject({
        site_operator_claim_outcome: "site_claim_access_boundary_ready",
        access_boundary_outcome: "access_boundary_defined",
        site_claim_readiness_score: 100,
        missing_site_claim_fields: [],
      });
      expect(savedRequest?.structured_intake?.routing_summary).toMatch(/site-operator-partnership-agent/i);
      expect(savedRequest?.structured_intake?.calendar_summary).toMatch(/required/i);
      expect(savedRequest?.structured_intake?.proof_path_summary).toMatch(/operator/i);
    } finally {
      await stopServer(server);
    }
  });

  // R047: buyers/operators must accept Terms of Service + Privacy Policy at signup,
  // and the acceptance must be recorded server-side.
  it("rejects a buyer/operator signup that does not accept Terms and Privacy", async () => {
    process.env.NODE_ENV = "development";
    vi.resetModules();

    const { server, baseUrl } = await startRouterServer();

    try {
      const requestId = `no-consent-${Date.now()}`;
      // Keeps accountSignup: true (from buildPayload) but drops the acceptance,
      // reproducing a buyer/operator signup attempt without consent.
      const payload = buildPayload(requestId, `no-consent+${Date.now()}@example.com`) as Record<
        string,
        unknown
      >;
      delete payload.acceptedTerms;

      const response = await fetch(`${baseUrl}/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      expect(response.status).toBe(400);

      const json = (await response.json()) as { ok: boolean; message?: string };
      expect(json.ok).toBe(false);
      expect(json.message).toMatch(/Terms of Service and Privacy Policy/i);

      // No consent means no persisted record is written for this request.
      const persisted = fs.existsSync(devLogPath)
        ? fs
            .readFileSync(devLogPath, "utf8")
            .trim()
            .split("\n")
            .filter(Boolean)
            .map((line) => JSON.parse(line) as { requestId: string })
            .find((entry) => entry.requestId === requestId)
        : undefined;
      expect(persisted).toBeUndefined();
    } finally {
      await stopServer(server);
    }
  });

  // Planner, 2026-11-13 (D2b): a form records exactly the versions it showed, when they still count as current; a page
  // opened before Privacy 2026-11-13.1 (or before forms sent versions) records 2026-11-12.2, so its job stays an older
  // job for the data-class gate (it never reaches Anthropic: provider-privacy-gate and agent-session-runtime tests).
  // Owner, 2026-11-17: a job started from a form opened before 2026-11-17.1 stays under the Privacy version it showed,
  // so the Pipeline still blurs it; only a job started from the current form is under 2026-11-17.1. Since 2026-11-19.1
  // (no early trial) a form opened before it records the 2026-11-17.1 pair it showed, which still counts. Since
  // 2026-11-21.1 (launch copy) a form opened before it records the 2026-11-19.1 pair it showed, which still counts.
  // Since Privacy 2026-11-23.1 (a company sees the city and state) a start under it records Terms 2026-11-21.1 beside
  // Privacy 2026-11-23.1, and a form opened before it records the 2026-11-21.1 pair it showed, which still counts. Since
  // 2026-11-23.2 (a company applies; a site sees its name and website) a start under it records both as 2026-11-23.2, and
  // a form opened before it records Terms 2026-11-21.1 beside Privacy 2026-11-23.1, which still counts. Since Terms
  // 2026-11-23.3 (a company's estimate is its own, not a quote) a start under it records Terms 2026-11-23.3 beside Privacy
  // 2026-11-23.2, and a form opened before it records the 2026-11-23.2 pair it showed, which still counts. Since Terms
  // 2026-11-23.4 (a library model in a simulation stays under its own license) a start under it records Terms 2026-11-23.4
  // beside Privacy 2026-11-23.2, and a form opened before it records Terms 2026-11-23.3 beside Privacy 2026-11-23.2, which
  // still counts. Since 2026-11-25.2 (our first look stays with the site; a company answers Apply, Not a fit or Need more
  // details) a start under it records both as 2026-11-25.2, and a form opened before it records Terms 2026-11-23.4 beside
  // Privacy 2026-11-23.2, which still counts. Since 2026-11-29.1 (the documents say what is live) a start under it records
  // both as 2026-11-29.1, and a form opened before it records the 2026-11-25.2 pair it showed, which still counts. Since
  // 2026-12-01.1 ("meet", never "introduction"; reading the public website of a site's company) a start under it records
  // both as 2026-12-01.1, and a form opened before it records the 2026-11-29.1 pair it showed, which still counts. Since
  // Terms 2026-12-01.2 (the company section's money line) a start under it records Terms 2026-12-01.2 beside Privacy
  // 2026-12-01.1, and a form opened before it records the 2026-12-01.1 pair it showed, which still counts. Since Terms
  // 2026-12-08.1 ("Free for sites and for deployment companies.") a start under it records Terms 2026-12-08.1 beside
  // Privacy 2026-12-01.1, and a form opened before it records the 2026-12-01.2 pair it showed, which still counts. Since
  // 2026-12-09.1 (the deployment record and the profiles) a start under it records both
  // as 2026-12-09.1, and a form opened before it records Terms 2026-12-08.1 beside Privacy 2026-12-01.1, which still counts.
  // Since 2026-12-15.1 (the documents call the company Fullshift) a start under it records both as 2026-12-15.1, and a form
  // opened before it records the 2026-12-09.1 pair it showed, which still counts. Since Terms 2026-12-16.1 (under the
  // current offer statement, anyone who describes a job of a kind a company takes sees its terms) a start under it records
  // Terms 2026-12-16.1 beside Privacy 2026-12-15.1, and a form opened before it records the 2026-12-15.1 pair it showed,
  // which still counts. Since Privacy 2026-12-23.1 (website measurement starts on in the United States) a start under it
  // records Terms 2026-12-16.1 beside Privacy 2026-12-23.1, and a form opened before it records the pair it showed. Since
  // 2026-12-23.2 (the company's new registered name) a start under it records both as 2026-12-23.2, and a form opened before it
  // records the pair it showed.
  // Since Privacy 2026-12-28.1 a start records it beside Terms 2027-01-02.1, and a form opened before it the pair it showed.
  it.each([
    ["the current form", { termsVersion: TERMS_VERSION, privacyVersion: PRIVACY_VERSION }, [TERMS_VERSION, PRIVACY_VERSION]],
    ["a form opened before the contact addresses changed", { termsVersion: WEBSITE_NOTICE_TERMS_VERSION, privacyVersion: PERSONAL_LINKS_PRIVACY_VERSION }, [WEBSITE_NOTICE_TERMS_VERSION, PERSONAL_LINKS_PRIVACY_VERSION]],
    ["a form opened before Privacy 2026-12-28.1", { termsVersion: WEBSITE_NOTICE_TERMS_VERSION, privacyVersion: POSTED_VIDEO_PRIVACY_VERSION }, [WEBSITE_NOTICE_TERMS_VERSION, POSTED_VIDEO_PRIVACY_VERSION]],
    ["a form opened before Privacy 2027-01-02.2", { termsVersion: WEBSITE_NOTICE_TERMS_VERSION, privacyVersion: VISIT_LOCATION_PRIVACY_VERSION }, [WEBSITE_NOTICE_TERMS_VERSION, VISIT_LOCATION_PRIVACY_VERSION]],
    ["a form opened before 2027-01-02.1", { termsVersion: REGISTERED_NAME_VERSION, privacyVersion: REGISTERED_NAME_VERSION }, [REGISTERED_NAME_VERSION, REGISTERED_NAME_VERSION]],
    ["a form opened before 2026-12-23.2", { termsVersion: RATES_BEFORE_POSTING_TERMS_VERSION, privacyVersion: US_MEASUREMENT_PRIVACY_VERSION }, [RATES_BEFORE_POSTING_TERMS_VERSION, US_MEASUREMENT_PRIVACY_VERSION]],
    ["a form opened before Privacy 2026-12-23.1", { termsVersion: RATES_BEFORE_POSTING_TERMS_VERSION, privacyVersion: FULLSHIFT_NAME_VERSION }, [RATES_BEFORE_POSTING_TERMS_VERSION, FULLSHIFT_NAME_VERSION]],
    ["a form opened before Terms 2026-12-16.1", { termsVersion: FULLSHIFT_NAME_VERSION, privacyVersion: FULLSHIFT_NAME_VERSION }, [FULLSHIFT_NAME_VERSION, FULLSHIFT_NAME_VERSION]],
    ["a form opened before 2026-12-15.1", { termsVersion: DEPLOYMENT_RECORD_VERSION, privacyVersion: DEPLOYMENT_RECORD_VERSION }, [DEPLOYMENT_RECORD_VERSION, DEPLOYMENT_RECORD_VERSION]],
    ["a form opened before 2026-12-09.1", { termsVersion: FREE_FOR_ALL_TERMS_VERSION, privacyVersion: MEET_WORDS_VERSION }, [FREE_FOR_ALL_TERMS_VERSION, MEET_WORDS_VERSION]],
    ["a form opened before Terms 2026-12-08.1", { termsVersion: NO_CHARGE_TERMS_VERSION, privacyVersion: MEET_WORDS_VERSION }, [NO_CHARGE_TERMS_VERSION, MEET_WORDS_VERSION]],
    ["a form opened before Terms 2026-12-01.2", { termsVersion: MEET_WORDS_VERSION, privacyVersion: MEET_WORDS_VERSION }, [MEET_WORDS_VERSION, MEET_WORDS_VERSION]],
    ["a form opened before 2026-12-01.1", { termsVersion: DESCRIBE_FIRST_VERSION, privacyVersion: DESCRIBE_FIRST_VERSION }, [DESCRIBE_FIRST_VERSION, DESCRIBE_FIRST_VERSION]],
    ["a form opened before 2026-11-29.1", { termsVersion: NO_TESTED_ANSWER_VERSION, privacyVersion: NO_TESTED_ANSWER_VERSION }, [NO_TESTED_ANSWER_VERSION, NO_TESTED_ANSWER_VERSION]],
    ["a form opened before 2026-11-25.2", { termsVersion: LIBRARY_MODEL_TERMS_VERSION, privacyVersion: COMPANY_APPLICATION_VERSION }, [LIBRARY_MODEL_TERMS_VERSION, COMPANY_APPLICATION_VERSION]],
    ["a form opened before Terms 2026-11-23.4", { termsVersion: COMPANY_ESTIMATE_TERMS_VERSION, privacyVersion: COMPANY_APPLICATION_VERSION }, [COMPANY_ESTIMATE_TERMS_VERSION, COMPANY_APPLICATION_VERSION]],
    ["a form opened before Terms 2026-11-23.3", { termsVersion: COMPANY_APPLICATION_VERSION, privacyVersion: COMPANY_APPLICATION_VERSION }, [COMPANY_APPLICATION_VERSION, COMPANY_APPLICATION_VERSION]],
    ["a form opened before 2026-11-23.2", { termsVersion: LAUNCH_COPY_VERSION, privacyVersion: CITY_STATE_PRIVACY_VERSION }, [LAUNCH_COPY_VERSION, CITY_STATE_PRIVACY_VERSION]],
    ["a form opened before Privacy 2026-11-23.1", { termsVersion: LAUNCH_COPY_VERSION, privacyVersion: LAUNCH_COPY_VERSION }, [LAUNCH_COPY_VERSION, LAUNCH_COPY_VERSION]],
    ["a form opened before the launch-copy version", { termsVersion: NO_EARLY_TRIAL_VERSION, privacyVersion: NO_EARLY_TRIAL_VERSION }, [NO_EARLY_TRIAL_VERSION, NO_EARLY_TRIAL_VERSION]],
    ["a form opened before the no-early-trial version", { termsVersion: NO_FACE_BLUR_VERSION, privacyVersion: NO_FACE_BLUR_VERSION }, [NO_FACE_BLUR_VERSION, NO_FACE_BLUR_VERSION]],
    ["a form opened before the no-blur version", { termsVersion: "2026-11-12.2", privacyVersion: "2026-11-13.1" }, ["2026-11-12.2", "2026-11-13.1"]],
    ["a form opened before Privacy 2026-11-13.1", { termsVersion: "2026-11-12.2", privacyVersion: "2026-11-12.2" }, ["2026-11-12.2", "2026-11-12.2"]],
    ["a form that sends no versions (opened before forms sent them)", {}, ["2026-11-12.2", "2026-11-12.2"]],
  ] as const)("records the versions %s showed, never rewritten to the current ones", async (_label, versions, expected) => {
    process.env.NODE_ENV = "development";
    vi.resetModules();

    const { server, baseUrl } = await startRouterServer();

    try {
      const requestId = `consent-${Date.now()}-${expected[0]}-${expected[1]}-${Object.keys(versions).length}`;
      const payload = { ...buildPayload(requestId, `consent+${Date.now()}@example.com`) } as Record<string, unknown>;
      delete payload.termsVersion;
      delete payload.privacyVersion;
      const response = await fetch(`${baseUrl}/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, ...versions }),
      });

      expect(response.status).toBe(201);

      const lines = fs.readFileSync(devLogPath, "utf8").trim().split("\n");
      const savedRequest = lines
        .map((line) => JSON.parse(line) as { requestId: string; terms_acceptance?: Record<string, unknown>;
          privacy_version_at_submission?: string })
        .find((entry) => entry.requestId === requestId);

      expect(savedRequest?.terms_acceptance).toMatchObject({ accepted_terms: true, terms_version: expected[0],
        privacy_version: expected[1], terms_url: "/terms", privacy_url: "/privacy" });
      // The job's version for the Privacy gate: the one the form showed, written once, at submission.
      expect(savedRequest?.privacy_version_at_submission).toBe(expected[1]);
      expect(Number.isNaN(Date.parse(String(savedRequest?.terms_acceptance?.accepted_at ?? "")))).toBe(false);
      expect([TERMS_VERSION, PRIVACY_VERSION]).toEqual(["2027-01-02.3", "2026-12-29.1"]);
    } finally {
      await stopServer(server);
    }
  });

  it.each([
    ["an older Privacy version", { termsVersion: "2026-11-12.2", privacyVersion: "2026-11-02.1" }],
    ["an older Terms version", { termsVersion: "2026-11-12.1", privacyVersion: "2026-11-13.1" }],
    ["an older Terms version beside the current Privacy Policy", { termsVersion: "2026-11-12.1", privacyVersion: MEET_WORDS_VERSION }],
    ["the current Privacy Policy beside a Terms version no page showed it with", { termsVersion: DESCRIBE_FIRST_VERSION, privacyVersion: MEET_WORDS_VERSION }],
    ["the previous Privacy Policy beside an older Terms version no page showed it with", { termsVersion: NO_TESTED_ANSWER_VERSION, privacyVersion: DESCRIBE_FIRST_VERSION }],
    ["the previous Privacy Policy beside a Terms version no page showed it with", { termsVersion: LAUNCH_COPY_VERSION, privacyVersion: COMPANY_APPLICATION_VERSION }],
    ["the current Terms beside the previous Privacy Policy, which no page showed them with", { termsVersion: REGISTERED_NAME_VERSION, privacyVersion: US_MEASUREMENT_PRIVACY_VERSION }],
    ["the current Privacy Policy beside the previous Terms, which no page showed it with", { termsVersion: RATES_BEFORE_POSTING_TERMS_VERSION, privacyVersion: REGISTERED_NAME_VERSION }],
    ["the previous Terms beside a Privacy version no page showed them with (2026-12-16.1)", { termsVersion: RATES_BEFORE_POSTING_TERMS_VERSION, privacyVersion: MEET_WORDS_VERSION }],
    ["the previous Terms beside an older Privacy Policy, which no page showed them with (2026-12-16.1)", { termsVersion: RATES_BEFORE_POSTING_TERMS_VERSION, privacyVersion: DEPLOYMENT_RECORD_VERSION }],
    ["the current Privacy Policy beside the Terms before these, which no page showed it with (2027-01-02.1)", { termsVersion: RATES_BEFORE_POSTING_TERMS_VERSION, privacyVersion: VISIT_LOCATION_PRIVACY_VERSION }],
    ["the new Privacy Policy beside the Terms before these, which no page showed it with (2027-01-02.1)", { termsVersion: REGISTERED_NAME_VERSION, privacyVersion: VISIT_LOCATION_PRIVACY_VERSION }],
    ["the new Privacy Policy beside the Terms before these, which no page showed it with (2027-01-02.2)", { termsVersion: REGISTERED_NAME_VERSION, privacyVersion: POSTED_VIDEO_PRIVACY_VERSION }],
    ["the new Privacy Policy beside the Terms before these, which no page showed it with (2026-12-28.1)", { termsVersion: REGISTERED_NAME_VERSION, privacyVersion: PERSONAL_LINKS_PRIVACY_VERSION }],
    ["the previous Privacy Policy beside older Terms, which no page showed it with (2026-12-23.1)", { termsVersion: FULLSHIFT_NAME_VERSION, privacyVersion: US_MEASUREMENT_PRIVACY_VERSION }],
    ["the previous Terms beside a Privacy version no page showed them with (2026-12-15.1)", { termsVersion: FULLSHIFT_NAME_VERSION, privacyVersion: MEET_WORDS_VERSION }],
    ["the previous Terms beside the Privacy Policy before them, which no page showed them with (2026-12-15.1)", { termsVersion: FULLSHIFT_NAME_VERSION, privacyVersion: DEPLOYMENT_RECORD_VERSION }],
    ["the previous Terms beside a Privacy version no page showed them with (2026-12-09.1)", { termsVersion: DEPLOYMENT_RECORD_VERSION, privacyVersion: MEET_WORDS_VERSION }],
    ["the previous Terms beside a Privacy version no page showed them with (2026-12-08.1)", { termsVersion: FREE_FOR_ALL_TERMS_VERSION, privacyVersion: DESCRIBE_FIRST_VERSION }],
    ["the previous Terms beside a Privacy version no page showed them with (2026-12-01.2)", { termsVersion: NO_CHARGE_TERMS_VERSION, privacyVersion: DESCRIBE_FIRST_VERSION }],
    ["the previous Terms beside a Privacy version no page showed them with (2026-12-01.1)", { termsVersion: MEET_WORDS_VERSION, privacyVersion: DESCRIBE_FIRST_VERSION }],
    ["the previous Terms beside a Privacy version no page showed them with (2026-11-29.1)", { termsVersion: DESCRIBE_FIRST_VERSION, privacyVersion: NO_TESTED_ANSWER_VERSION }],
    ["the previous Terms beside an older Privacy version no page showed them with", { termsVersion: NO_TESTED_ANSWER_VERSION, privacyVersion: COMPANY_APPLICATION_VERSION }],
    ["the previous Terms beside a Privacy version no page showed them with", { termsVersion: LIBRARY_MODEL_TERMS_VERSION, privacyVersion: CITY_STATE_PRIVACY_VERSION }],
    ["the version published ahead and replaced before it took effect", { termsVersion: "2026-11-25.1", privacyVersion: "2026-11-25.1" }],
    ["unknown versions", { termsVersion: "client-supplied-stale", privacyVersion: "client-supplied-stale" }],
  ])("refuses a form that showed %s, recording nothing", async (_label, versions) => {
    process.env.NODE_ENV = "development";
    vi.resetModules();

    const { server, baseUrl } = await startRouterServer();

    try {
      const requestId = `consent-refused-${Date.now()}-${versions.privacyVersion}`;
      const response = await fetch(`${baseUrl}/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...buildPayload(requestId, `refused+${Date.now()}@example.com`), ...versions }),
      });
      expect(response.status).toBe(400);
      expect(((await response.json()) as { message?: string }).message).toMatch(/changed while this page was open/);
      const persisted = fs.existsSync(devLogPath)
        ? fs.readFileSync(devLogPath, "utf8").trim().split("\n").filter(Boolean)
          .map((line) => JSON.parse(line) as { requestId: string }).find((entry) => entry.requestId === requestId)
        : undefined;
      expect(persisted).toBeUndefined();
    } finally {
      await stopServer(server);
    }
  });

  it("still accepts a non-signup lead submission (contact/pilot) without acceptance", async () => {
    process.env.NODE_ENV = "development";
    vi.resetModules();

    const { server, baseUrl } = await startRouterServer();

    try {
      const requestId = `lead-${Date.now()}`;
      // Shared lead forms reuse this route without the account-signup marker or
      // acceptance; they must keep working and record no acceptance.
      const payload = buildPayload(requestId, `lead+${Date.now()}@example.com`) as Record<
        string,
        unknown
      >;
      delete payload.accountSignup;
      delete payload.acceptedTerms;

      const response = await fetch(`${baseUrl}/`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      expect(response.status).toBe(201);

      const lines = fs.readFileSync(devLogPath, "utf8").trim().split("\n");
      const savedRequest = lines
        .map((line) => JSON.parse(line) as {
          requestId: string;
          terms_acceptance?: unknown;
        })
        .find((entry) => entry.requestId === requestId);

      expect(savedRequest).toBeDefined();
      expect(savedRequest?.terms_acceptance ?? null).toBeNull();
    } finally {
      await stopServer(server);
    }
  });

  it("fills site identity from the email when a site skips the optional fields", async () => {
    process.env.NODE_ENV = "development";
    vi.resetModules();

    const { server, baseUrl } = await startRouterServer();

    try {
      const requestId = `identity-${Date.now()}`;
      const payload = buildPayload(requestId, `ops+${Date.now()}@acmefoundry.example`);
      delete payload.firstName;
      delete payload.lastName;
      delete payload.company;
      payload.accountSignup = false;
      payload.acceptedTerms = false;
      // What the camera-first form itself sends: captureRegion decides whether
      // a link may be minted at all, and captureMode that nobody has to travel.
      payload.captureMode = "self_capture";
      payload.captureRegion = "us";

      const response = await fetch(`${baseUrl}/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      expect(response.status).toBe(201);
      const json = (await response.json()) as { ok: boolean; captureUrl?: string | null };
      expect(json.ok).toBe(true);
      // The whole point: a site that skipped identity still gets its camera.
      expect(json.captureUrl ?? "").toContain("/capture-upload/");
    } finally {
      await stopServer(server);
    }
  });

  // Stress test, 2026-11-24: one limit on a job's description everywhere, the start form's (5,000 characters since the
  // owner's 2026-11-30 direction), so a site can always correct what it sent; a longer one is refused in a plain sentence
  // and nothing is saved.
  it("refuses a job description over 10,000 characters in a plain sentence", async () => {
    process.env.NODE_ENV = "development";
    vi.resetModules();
    const { server, baseUrl } = await startRouterServer();
    try {
      const requestId = `long-description-${Date.now()}`;
      const payload = buildPayload(requestId, `site+${Date.now()}@example.com`);
      payload.taskStatement = "x".repeat(10001);
      const response = await fetch(`${baseUrl}/`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ ok: false, code: "task_statement_too_long",
        message: "Shorten the description to 10,000 characters or fewer." });
    } finally {
      await stopServer(server);
    }
  });

  it("keeps identity required for robot teams, whose form still asks for it", async () => {
    process.env.NODE_ENV = "development";
    vi.resetModules();

    const { server, baseUrl } = await startRouterServer();

    try {
      const requestId = `robot-identity-${Date.now()}`;
      const payload = buildPayload(requestId, `team+${Date.now()}@example.com`);
      payload.buyerType = "robot_team";
      delete payload.company;

      const response = await fetch(`${baseUrl}/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      expect(response.status).toBe(400);
      const json = (await response.json()) as { message?: string };
      // The form shows this text as is, so it names no field ids (launch copy, 2026-11-20): only this field is missing.
      expect(json.message).toBe("Some details are missing. Check the form and try again.");
    } finally {
      await stopServer(server);
    }
  });
});

/**
 * The public form's payload, byte for byte.
 *
 * The contact funnel broke once already because the server required a field
 * (`proofPathPreference`) that the only mounted robot-team form never sent,
 * and nothing caught it: server tests built payloads the client does not send,
 * and the e2e mocked the endpoint away. These tests post the exact client
 * shape - the Contact page's ScreeningForm and SiteCaptureStart bodies - so
 * the two ends cannot drift again.
 */
describe("inbound request: public-form payload contract", () => {
  function buildRobotScreeningPayload(requestId: string, email: string) {
    return {
      requestId,
      firstName: "Grace",
      lastName: "Hopper",
      email,
      company: "Compiler Robotics",
      roleTitle: "Autonomy Lead",
      buyerType: "robot_team",
      accountSignup: false,
      budgetBucket: ">$1M",
      requestedLanes: [],
      siteName: "Compiler Robotics",
      siteLocation: "right_opportunity",
      targetSiteType: null,
      taskStatement: "Pallet putaway with a wheeled humanoid.",
      taskDescription: "Pallet putaway with a wheeled humanoid.",
      whatGoesWrong: null,
      siteTaskGates: {
        hardwareMaturity: "deployed",
        deploymentGeography: "right_opportunity",
        engineerCapacity: "allocated",
        deploymentTimeline: "six_months",
      },
      proofPathPreference: "adjacent_site_acceptable",
      siteTaskSpec: {
        budgetBand: "over_1m",
        taskFamily: "palletizing",
      },
      context: { sourcePageUrl: "https://fullshift.us/contact/robot-team" },
    };
  }

  function buildSiteScreeningPayload(requestId: string, email: string) {
    return {
      requestId,
      firstName: "Ada",
      lastName: "Lovelace",
      email,
      company: "Analytical Engines",
      roleTitle: "Site operator",
      buyerType: "site_operator",
      accountSignup: false,
      budgetBucket: "$50K-$300K",
      requestedLanes: [],
      siteName: "11 Warehouse Way, Austin, TX",
      siteLocation: "11 Warehouse Way, Austin, TX",
      targetSiteType: null,
      taskStatement: "Move sealed cartons from the conveyor onto a pallet.",
      taskDescription: "Move sealed cartons onto a pallet.",
      whatGoesWrong: "Cartons jam at the conveyor corner.",
      taskVideoUrl: "https://drive.example.com/watch?v=taskclip",
      taskVideoUrls: [
        "https://drive.example.com/watch?v=taskclip",
        "https://drive.example.com/watch?v=taskclip2",
        "javascript:alert(1)",
      ],
      siteTaskGates: {},
      captureMode: "self_capture",
      captureRegion: "us",
      siteTaskSpec: { budgetBand: "fifty_to_250k" },
      consentAttestation: {
        granted: true,
        statementVersion: "2026-09-18.v1",
      },
      context: { sourcePageUrl: "https://fullshift.us/contact/site-operator" },
    };
  }

  it("accepts the robot-team application exactly as the public form sends it", async () => {
    process.env.NODE_ENV = "development";
    vi.resetModules();

    const { server, baseUrl } = await startRouterServer();

    try {
      const requestId = `robot-form-${Date.now()}`;
      const response = await fetch(`${baseUrl}/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          buildRobotScreeningPayload(requestId, `grace+${Date.now()}@example.com`),
        ),
      });

      expect(response.status).toBe(201);

      const lines = fs.readFileSync(devLogPath, "utf8").trim().split("\n");
      const savedRequest = lines
        .map((line) => JSON.parse(line) as {
          requestId: string;
          request?: {
            proofPathPreference?: string;
            consent_attestation?: unknown;
            capture_mode?: unknown;
            capture_region?: unknown;
          };
        })
        .find((entry) => entry.requestId === requestId);

      expect(savedRequest).toBeDefined();
      expect(savedRequest?.request?.proofPathPreference).toBe("adjacent_site_acceptable");
      // A robot team is never captured: no attestation, no capture fields.
      expect(savedRequest?.request?.consent_attestation ?? null).toBeNull();
      expect(savedRequest?.request?.capture_mode ?? null).toBeNull();
      expect(savedRequest?.request?.capture_region ?? null).toBeNull();
    } finally {
      await stopServer(server);
    }
  });

  it("rejects the robot-team application when the proof-path answer is missing", async () => {
    process.env.NODE_ENV = "development";
    vi.resetModules();

    const { server, baseUrl } = await startRouterServer();

    try {
      const requestId = `robot-form-missing-${Date.now()}`;
      const payload = buildRobotScreeningPayload(
        requestId,
        `grace2+${Date.now()}@example.com`,
      ) as Record<string, unknown>;
      delete payload.proofPathPreference;

      const response = await fetch(`${baseUrl}/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      expect(response.status).toBe(400);
      const json = (await response.json()) as { message?: string };
      expect(json.message).toBe("Some details are missing. Check the form and try again.");
    } finally {
      await stopServer(server);
    }
  });

  it("rejects a robot-team application whose role is the old constant placeholder", async () => {
    process.env.NODE_ENV = "development";
    vi.resetModules();

    const { server, baseUrl } = await startRouterServer();

    try {
      const requestId = `robot-form-role-${Date.now()}`;
      const payload = {
        ...buildRobotScreeningPayload(requestId, `grace3+${Date.now()}@example.com`),
        roleTitle: undefined,
      };

      const response = await fetch(`${baseUrl}/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      expect(response.status).toBe(400);
      const json = (await response.json()) as { message?: string };
      expect(json.message).toBe("Some details are missing. Check the form and try again.");
    } finally {
      await stopServer(server);
    }
  });

  it("records the site rights attestation and refuses an unchecked box", async () => {
    process.env.NODE_ENV = "development";
    vi.resetModules();

    const { server, baseUrl } = await startRouterServer();

    try {
      const requestId = `site-form-${Date.now()}`;
      const email = `ada+${Date.now()}@example.com`;
      const response = await fetch(`${baseUrl}/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(buildSiteScreeningPayload(requestId, email)),
      });

      expect(response.status).toBe(201);

      const lines = fs.readFileSync(devLogPath, "utf8").trim().split("\n");
      const savedRequest = lines
        .map((line) => JSON.parse(line) as {
          requestId: string;
          request?: {
            consent_attestation?: {
              granted?: boolean;
              statement_version?: string | null;
            } | null;
            taskVideoUrls?: (string | null)[] | null;
            taskVideoUrl?: string | null;
            capture_region?: string | null;
          };
        })
        .find((entry) => entry.requestId === requestId);

      expect(savedRequest).toBeDefined();
      expect(savedRequest?.request?.consent_attestation?.granted).toBe(true);
      expect(savedRequest?.request?.consent_attestation?.statement_version).toBe(
        "2026-09-18.v1",
      );
      // Every link the operator pasted is kept - the http(s) check drops the
      // javascript: URL rather than storing it, and the first valid link
      // mirrors into the primary field.
      expect(savedRequest?.request?.taskVideoUrls).toHaveLength(2);
      expect(savedRequest?.request?.taskVideoUrl).toBe(
        "https://drive.example.com/watch?v=taskclip",
      );
      expect(savedRequest?.request?.capture_region).toBe("us");

      // The same form with the box unticked is refused outright.
      const refusedId = `site-form-refused-${Date.now()}`;
      const refused = await fetch(`${baseUrl}/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...buildSiteScreeningPayload(refusedId, email),
          consentAttestation: { granted: false, statementVersion: "2026-09-18.v1" },
        }),
      });
      expect(refused.status).toBe(400);
    } finally {
      await stopServer(server);
    }
  });

  it("records footage attested under the v1 or v2 rights sentence and refuses any other version", async () => {
    process.env.NODE_ENV = "development";
    vi.resetModules();
    const { server, baseUrl } = await startRouterServer();
    try {
      const post = (requestId: string, statementVersion: unknown) => fetch(`${baseUrl}/`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...buildSiteScreeningPayload(requestId, `${requestId}@example.com`),
          consentAttestation: { granted: true, statementVersion } }),
      });
      const saved = (requestId: string) => fs.readFileSync(devLogPath, "utf8").trim().split("\n")
        .map(line => JSON.parse(line)).find(row => row.requestId === requestId);
      // v1 is what older open pages and stored records carry; v2 is the sentence shown now.
      for (const version of ["2026-09-18.v1", "2026-11-02.v2"]) {
        const requestId = `rights-${version.replace(/\W/g, "-")}-${crypto.randomUUID()}`;
        expect((await post(requestId, version)).status).toBe(201);
        expect(saved(requestId)?.request?.consent_attestation).toMatchObject({ granted: true, statement_version: version });
      }
      for (const version of ["2026-11-02.v3", "2026-09-18.v2", "2026-11-02.V2", "2026-10-06.v1", "", null]) {
        const requestId = `rights-refused-${crypto.randomUUID()}`;
        const response = await post(requestId, version);
        expect(response.status).toBe(400);
        // The site never ticks a box here: starting with footage is the grant.
        expect((await response.json()).message).toBe("Recording permission was not confirmed, so the request cannot be accepted");
        expect(saved(requestId)).toBeUndefined();
      }
    } finally {
      await stopServer(server);
    }
  });

  it("retains explicit Claude disclosure only for an approved US self-capture", async () => {
    process.env.NODE_ENV = "development";
    vi.resetModules();
    const { server, baseUrl } = await startRouterServer();
    try {
      const requestId = `site-claude-${Date.now()}`;
      const payload = { ...buildSiteScreeningPayload(requestId, `ada+${Date.now()}@example.com`),
        claudeAuthoringConsent: { granted: true, statementVersion: "2026-09-24.v1" } };
      const response = await fetch(`${baseUrl}/`, { method: "POST",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      expect(response.status).toBe(201);
      const saved = fs.readFileSync(devLogPath, "utf8").trim().split("\n")
        .map(line => JSON.parse(line))
        .find(row => row.requestId === requestId);
      expect(saved?.request?.claude_authoring_consent).toMatchObject({
        granted: true, statement_version: "2026-09-24.v1" });
      const refused = await fetch(`${baseUrl}/`, { method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, requestId: `${requestId}-outside`, captureRegion: "non_us" }) });
      expect(refused.status).toBe(400);
      const unticked = await fetch(`${baseUrl}/`, { method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, requestId: `${requestId}-unticked`,
          claudeAuthoringConsent: { ...payload.claudeAuthoringConsent, granted: false } }) });
      expect(unticked.status).toBe(400);
    } finally {
      await stopServer(server);
    }
  });

  it("ignores both development authoring consents in production, so a hand-made request cannot set them (A-04)", async () => {
    process.env.NODE_ENV = "production";
    vi.resetModules();
    const { server, baseUrl } = await startRouterServer();
    try {
      const requestId = `site-dev-consent-prod-${Date.now()}`;
      // In a development build each of these is refused with its own 400 (above); production never reads the fields.
      for (const [suffix, changes] of [
        ["claude-unticked", { claudeAuthoringConsent: { granted: false, statementVersion: "2026-09-24.v1" } }],
        ["mixed", { claudeAuthoringConsent: { granted: true, statementVersion: "2026-09-24.v1" },
          solAgentsApiConsent: { granted: true, statementVersion: "2026-09-24.v1" } }],
      ] as const) {
        const response = await fetch(`${baseUrl}/`, { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...buildSiteScreeningPayload(`${requestId}-${suffix}`, `ada+${suffix}@example.com`), ...changes }) });
        const json = await response.json() as { message?: string };
        expect(json.message ?? "").not.toMatch(/authoring needs/);
        expect(response.status).not.toBe(400);
      }
    } finally {
      await stopServer(server);
    }
  }, 60_000);

  it("retains explicit Sol managed-agent disclosure and refuses mixed or non-US grants", async () => {
    process.env.NODE_ENV = "development";
    vi.resetModules();
    const { server, baseUrl } = await startRouterServer();
    try {
      const requestId = `site-sol-agents-${Date.now()}`;
      const payload = { ...buildSiteScreeningPayload(requestId, `ada+${Date.now()}@example.com`),
        solAgentsApiConsent: { granted: true, statementVersion: "2026-09-24.v1" } };
      const response = await fetch(`${baseUrl}/`, { method: "POST",
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      expect(response.status).toBe(201);
      const saved = fs.readFileSync(devLogPath, "utf8").trim().split("\n")
        .map(line => JSON.parse(line)).find(row => row.requestId === requestId);
      expect(saved?.request?.sol_agents_api_consent).toMatchObject({
        granted: true, statement_version: "2026-09-24.v1" });
      for (const [suffix, changes] of [
        ["outside", { captureRegion: "non_us" }],
        ["unticked", { solAgentsApiConsent: { granted: false, statementVersion: "2026-09-24.v1" } }],
        ["mixed", { claudeAuthoringConsent: { granted: true, statementVersion: "2026-09-24.v1" } }],
      ] as const) {
        const refused = await fetch(`${baseUrl}/`, { method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...payload, requestId: `${requestId}-${suffix}`, ...changes }) });
        expect(refused.status).toBe(400);
      }
    } finally {
      await stopServer(server);
    }
  });
});

// A plain hash of an email or a network address can be matched by trying them all, so the code an intake limit counts and
// logs by is keyed with the server's secret. The code kept on the job is `clientIpHash` (`inbound-request-privacy-version`).
describe("the code an intake limit counts an address by", () => {
  it("is keyed, never a plain hash, in the line a limit logs", async () => {
    process.env.NODE_ENV = "development";
    vi.resetModules();
    const { createHash, randomUUID } = await import("node:crypto");
    const { server, baseUrl } = await startRouterServer();
    const { logger } = await import("../logger");
    const warn = vi.spyOn(logger, "warn").mockImplementation(() => undefined as never);
    try {
      const email = `${randomUUID()}@example.com`, statuses: number[] = [];
      for (let i = 0; i < 4; i++) statuses.push((await fetch(`${baseUrl}/`, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...buildPayload(`email-code-${randomUUID()}`, email), acceptedTerms: true }) })).status);
      expect(statuses).toEqual([201, 201, 201, 429]);
      const { dailyCapSubjectKey } = await import("../utils/dailyCapSubjectKey");
      expect(warn).toHaveBeenCalledWith({ emailHash: dailyCapSubjectKey("intake-email", email) }, "Email address rate limit exceeded");
      const plain = createHash("sha256").update(email).digest("hex").slice(0, 16);
      expect(JSON.stringify(warn.mock.calls)).not.toContain(plain);
    } finally { warn.mockRestore(); await stopServer(server); }
  });
});

describe("an email it cannot send to", () => {
  function sitePayload(requestId: string, email: string) {
    return { ...buildPayload(requestId, email), accountSignup: false,
      descriptionOnly: true, descriptionAuthority: { granted: true, statementVersion: "2026-10-06.v1" },
      consentAttestation: null, captureRegion: "us", captureMode: "self_capture" };
  }

  // The same table as client/tests/lib/emailAddress.test.ts: the browser and the server agree on refused versus accepted.
  it.each([
    ["yeet@mailinator.com", "temporary_address", "We can't send to a temporary email address. Use one you check."],
    ["jöhn@example.com", "invalid", "Check your email address."],
    ["owner@example", "invalid", "Check your email address."],
    ["plainaddress", "invalid", "Check your email address."],
  ])("answers %s with the email field, the reason and its sentence, and saves nothing", async (email, code, message) => {
    process.env.NODE_ENV = "development";
    vi.resetModules();
    const { server, baseUrl } = await startRouterServer();
    try {
      const requestId = `email-refused-${crypto.randomUUID()}`;
      const response = await fetch(`${baseUrl}/`, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sitePayload(requestId, email)) });
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ ok: false, field: "email", code, message });
      expect(fs.existsSync(devLogPath) && fs.readFileSync(devLogPath, "utf8").includes(requestId)).toBeFalsy();
    } finally { await stopServer(server); }
  });

  // Accepted, including every address the browser only hints about (a Gmail name of an unusual length).
  it.each(["yeet@gmail.com", "yeet+longertag@gmail.com", "yeet@googlemail.com", "a.b.c@gmail.com", "a.b.c.d.e.f@gmail.com",
    "yee_ter@gmail.com", "yeeter@gmail.com", "yeet@outlook.com", "yeeter+jobs@gmail.com", "YEETER@GMAIL.COM"])(
    "accepts %s and saves the job", async (email) => {
      process.env.NODE_ENV = "development";
      vi.resetModules();
      const { server, baseUrl } = await startRouterServer();
      try {
        const requestId = `email-accepted-${crypto.randomUUID()}`;
        const response = await fetch(`${baseUrl}/`, { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify(sitePayload(requestId, email)) });
        expect(response.status).toBe(201);
        const row = fs.readFileSync(devLogPath, "utf8").trim().split("\n").map(line => JSON.parse(line)).find(row => row.requestId === requestId);
        expect(row).toBeTruthy();
      } finally { await stopServer(server); }
    });
});

/**
 * Owner, 2026-11-30 (friction audit S-7; docs/decisions/owner-decisions.md: "a description, ... the place, an email"): a site's job is posted with its
 * place. One with no place was saved (201) and its page opened, and companies then got no city or state. It is refused now
 * with the place field named and the form's own sentence, and nothing is saved; a place typed (not picked) is enough.
 */
describe("a site's job with no place", () => {
  function sitePayload(requestId: string, place: Record<string, unknown>) {
    return { ...buildPayload(requestId, `${requestId}@example.com`), accountSignup: false,
      descriptionOnly: true, descriptionAuthority: { granted: true, statementVersion: "2026-10-06.v1" },
      consentAttestation: null, captureRegion: "us", captureMode: "self_capture", ...place };
  }

  it.each([
    ["no place", { siteLocation: "", siteName: "", siteLocationMetadata: undefined }],
    ["spaces only", { siteLocation: "   ", siteName: "   ", siteLocationMetadata: undefined }],
    ["the field left out", { siteLocation: undefined, siteName: undefined, siteLocationMetadata: undefined }],
  ])("is refused with the place field and its sentence, and nothing is saved (%s)", async (_label, place) => {
    process.env.NODE_ENV = "development";
    vi.resetModules();
    const { server, baseUrl } = await startRouterServer();
    try {
      const requestId = `place-missing-${crypto.randomUUID()}`;
      const response = await fetch(`${baseUrl}/`, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sitePayload(requestId, place)) });
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ ok: false, field: "siteLocation", code: "site_location_required",
        message: "Add the site's address." });
      expect(fs.existsSync(devLogPath) && fs.readFileSync(devLogPath, "utf8").includes(requestId)).toBeFalsy();
    } finally { await stopServer(server); }
  });

  it("is saved with a typed place, no suggestion picked", async () => {
    process.env.NODE_ENV = "development";
    vi.resetModules();
    const { server, baseUrl } = await startRouterServer();
    try {
      const requestId = `place-typed-${crypto.randomUUID()}`;
      const response = await fetch(`${baseUrl}/`, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sitePayload(requestId, { siteLocation: "Austin, TX", siteName: "Austin, TX", siteLocationMetadata: undefined })) });
      expect(response.status).toBe(201);
    } finally { await stopServer(server); }
  });

  // A job is posted with "a description, as detailed as the site likes", the place and an email (docs/decisions/
  // owner-decisions.md, 2026-11-30): two words post and are kept as typed, never refused for being short.
  it("is saved with a two-word description, kept as typed", async () => {
    process.env.NODE_ENV = "development";
    vi.resetModules();
    const { server, baseUrl } = await startRouterServer();
    try {
      const requestId = `two-words-${crypto.randomUUID()}`;
      const response = await fetch(`${baseUrl}/`, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sitePayload(requestId, { taskStatement: "move boxes", siteLocation: "Austin, TX", siteName: "Austin, TX",
          siteLocationMetadata: undefined })) });
      expect(response.status, "A short description still posts (owner-decisions.md, 2026-11-30).").toBe(201);
      const saved = fs.readFileSync(devLogPath, "utf8").trim().split("\n").map(line => JSON.parse(line) as { requestId: string;
        request?: { taskStatement?: string } }).find(entry => entry.requestId === requestId);
      expect(saved?.request?.taskStatement).toBe("move boxes");
    } finally { await stopServer(server); }
  });
});

// Stress test I-9 (owner-approved, 2026-11-30): an email sent as a number or a list, or the sentence as a number or an
// object, answered 500. A field of the wrong type is a malformed form: a 400 naming the field, and nothing saved.
describe("a field of the wrong type", () => {
  const sitePayload = (requestId: string, override: Record<string, unknown>) => ({ ...buildPayload(requestId, `site+${crypto.randomUUID()}@example.com`),
    accountSignup: false, descriptionOnly: true, descriptionAuthority: { granted: true, statementVersion: "2026-10-06.v1" },
    consentAttestation: null, captureRegion: "us", captureMode: "self_capture", ...override });

  it.each([
    ["email", 12345], ["email", ["a@example.com", "b@example.com"]], ["taskStatement", { $gt: "" }], ["taskStatement", 42],
    ["siteLocation", ["Austin, TX"]], ["siteName", 7], ["company", { name: "x" }], ["firstName", true], ["captureRegion", ["us"]],
    ["taskDescription", 3], ["filmerContact", 5], ["retryToken", 9],
  ])("answers %s sent as %j with 400 naming the field, and saves nothing", async (field, value) => {
    process.env.NODE_ENV = "development";
    vi.resetModules();
    const { server, baseUrl } = await startRouterServer();
    try {
      const requestId = `wrong-type-${crypto.randomUUID()}`;
      const response = await fetch(`${baseUrl}/`, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sitePayload(requestId, { [field]: value })) });
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ ok: false, field, code: "field_invalid",
        message: "Some details could not be read. Check the form and try again." });
      expect(fs.existsSync(devLogPath) && fs.readFileSync(devLogPath, "utf8").includes(requestId)).toBeFalsy();
    } finally { await stopServer(server); }
  });
});

// Stress test I-10 (owner-approved, 2026-11-30): the place, the site's name and the company had no length limit at the
// public start route (a 300 KB company name was saved, a 220 KB place answered 500). Each is now refused past its limit
// with the field named and a plain sentence, as the description's limit is.
describe("the place, the site's name and the company have a length limit", () => {
  const sitePayload = (requestId: string, override: Record<string, unknown>) => ({ ...buildPayload(requestId, `site+${crypto.randomUUID()}@example.com`),
    accountSignup: false, descriptionOnly: true, descriptionAuthority: { granted: true, statementVersion: "2026-10-06.v1" },
    consentAttestation: null, captureRegion: "us", captureMode: "self_capture", ...override });
  const post = async (override: Record<string, unknown>) => {
    process.env.NODE_ENV = "development";
    vi.resetModules();
    const { server, baseUrl } = await startRouterServer();
    try {
      const requestId = `length-${crypto.randomUUID()}`;
      const response = await fetch(`${baseUrl}/`, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sitePayload(requestId, override)) });
      return { status: response.status, body: await response.json(),
        saved: Boolean(fs.existsSync(devLogPath) && fs.readFileSync(devLogPath, "utf8").includes(requestId)) };
    } finally { await stopServer(server); }
  };

  it.each([
    ["siteLocation", "A".repeat(301), "site_location_too_long", "Shorten the place to 300 characters or fewer."],
    ["siteLocation", "Austin, TX ".repeat(5_000), "site_location_too_long", "Shorten the place to 300 characters or fewer."],
    ["siteName", "B".repeat(301), "site_location_too_long", "Shorten the place to 300 characters or fewer."],
    ["company", "C".repeat(201), "company_name_too_long", "Shorten the company name to 200 characters or fewer."],
    ["company", "C".repeat(60_000), "company_name_too_long", "Shorten the company name to 200 characters or fewer."],
  ])("refuses a %s past its limit with the field named, and saves nothing", async (field, value, code, message) => {
    const result = await post({ [field]: value });
    expect(result.status).toBe(400);
    expect(result.body).toMatchObject({ ok: false, field, code, message });
    expect(result.saved).toBe(false);
  });

  it("takes each at its limit", async () => {
    const result = await post({ siteLocation: "A".repeat(300), siteName: "B".repeat(300), company: "C".repeat(200) });
    expect(result.status).toBe(201);
    expect(result.saved).toBe(true);
  });
});

// Stress test I-14 (owner-approved, 2026-11-30): NUL and BEL in a site's sentence were stored and reached the company's
// job page. Control characters other than a newline and a tab are taken out of the sentence and the answers at intake,
// before anything is stored.
describe("control characters in a site's words", () => {
  it("are taken out of the sentence and the answers before storage, keeping newlines and tabs", async () => {
    process.env.NODE_ENV = "development";
    vi.resetModules();
    const { server, baseUrl } = await startRouterServer();
    try {
      const requestId = `control-${crypto.randomUUID()}`;
      const response = await fetch(`${baseUrl}/`, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...buildPayload(requestId, `site+${crypto.randomUUID()}@example.com`), accountSignup: false,
          descriptionOnly: true, descriptionAuthority: { granted: true, statementVersion: "2026-10-06.v1" }, consentAttestation: null,
          captureRegion: "us", captureMode: "self_capture",
          taskStatement: "Pick up each carton\u0000 and place it\u0007 on the cart.\nThen\tstack\u001b it\u007f\u0085.",
          taskDescription: "Cartons\u0000 to the cart", siteTaskGates: { frequency: "Every\u0008 day" },
          successCriteria: { successDefinition: "Each\u0000 carton on the cart" } }) });
      expect(response.status).toBe(201);
      const line = fs.readFileSync(devLogPath, "utf8").trim().split("\n").find(row => row.includes(requestId)) ?? "";
      expect(line).not.toBe("");
      expect(line).not.toMatch(/\\u00(?:0[0-8bcef]|1[0-9a-f]|7f|8[0-9a-f]|9[0-9a-f])/i);
      const row = JSON.parse(line);
      expect(JSON.stringify(row)).toContain("Pick up each carton and place it on the cart.\\nThen\\tstack it.");
      expect(JSON.stringify(row)).toContain("Every day");
    } finally { await stopServer(server); }
  });
});

describe("the bot trap", () => {
  it("answers a filled trap with a fake success and saves nothing", async () => {
    process.env.NODE_ENV = "development";
    vi.resetModules();
    const { server, baseUrl } = await startRouterServer();
    try {
      const requestId = `bot-trap-${crypto.randomUUID()}`;
      const response = await fetch(`${baseUrl}/`, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...buildPayload(requestId, "owner@example.com"), honeypot: "https://spam.example" }) });
      // Stress test I-7 (owner-approved, 2026-11-30): a 202 without the job links told a bot it was caught. The trap now
      // answers with a real post's status and shape, its links pointing nowhere usable.
      expect(response.status).toBe(201);
      const body = await response.json();
      expect(Object.keys(body).sort()).toEqual(["captureUrl", "claimUrl", "ok", "requestId", "siteSubmissionId", "status"]);
      expect(body).toMatchObject({ ok: true, requestId, siteSubmissionId: requestId, status: "submitted" });
      expect(body.captureUrl).toMatch(/\/capture-upload\/[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
      expect(body.claimUrl).toMatch(/^\/claim\/[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/);
      const { verifyCaptureUploadToken, requestIdFromExpiredCaptureUploadToken } = await import("../utils/captureUploadToken");
      const { verifySiteClaimToken } = await import("../utils/request-review-auth");
      const captureToken = String(body.captureUrl).split("/capture-upload/")[1];
      expect(verifyCaptureUploadToken(captureToken)).toBeNull();
      expect(requestIdFromExpiredCaptureUploadToken(captureToken)).toBeNull();
      expect(verifySiteClaimToken(String(body.claimUrl).slice("/claim/".length))).toBeNull();
      expect(fs.existsSync(devLogPath) && fs.readFileSync(devLogPath, "utf8").includes(requestId)).toBeFalsy();
      expect(sendEmail).not.toHaveBeenCalled();
      // Whatever the trap holds, the answer is the same shape.
      for (const honeypot of [1, true, [], {}]) {
        const other = await fetch(`${baseUrl}/`, { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...buildPayload(`bot-trap-${crypto.randomUUID()}`, "owner@example.com"), honeypot }) });
        expect(other.status).toBe(201);
        expect(Object.keys(await other.json()).sort()).toEqual(["captureUrl", "claimUrl", "ok", "requestId", "siteSubmissionId", "status"]);
      }
    } finally { await stopServer(server); }
  });
});

// Stress test, 2026-11-29 (lane I, finding I-1): the request id came from the body unchecked, and the store reads a
// slash as a path, so `<another job's id>/introductions/<company id>` wrote a whole intake record inside another job's
// introductions (that job's Accept then answered "You have already accepted this company"), and a 409 against a 201
// told a stranger whether another job had a given record. A request id is one plain segment, as the company routes'
// job id rule (`videoAsks.ts`) says; anything else is refused before any record, counter or email.
describe("a request id that is not one plain segment", () => {
  const sitePayload = (requestId: unknown) => ({ ...buildPayload("placeholder", `site+${crypto.randomUUID()}@example.com`),
    requestId, accountSignup: false, descriptionOnly: true, descriptionAuthority: { granted: true, statementVersion: "2026-10-06.v1" },
    consentAttestation: null, captureRegion: "us", captureMode: "self_capture" });

  it.each([
    ["another job's record", "capture-victim/introductions/" + "a".repeat(64)],
    ["another job's sends", "capture-victim/companySends/system-" + "b".repeat(64)],
    ["a dot segment", ".."],
    ["a leading dot", ".capture-victim"],
    ["a space", "capture victim"],
    ["too long", "x".repeat(121)],
    ["a number", 42],
    ["an object", { id: "capture-victim" }],
  ])("refuses %s and saves nothing", async (_label, requestId) => {
    process.env.NODE_ENV = "development";
    vi.resetModules();
    const { server, baseUrl } = await startRouterServer();
    try {
      const response = await fetch(`${baseUrl}/`, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sitePayload(requestId)) });
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ ok: false, code: "request_id_invalid",
        message: "Something went wrong starting this job. Reload the page and try again." });
      const saved = fs.existsSync(devLogPath) ? fs.readFileSync(devLogPath, "utf8") : "";
      expect(typeof requestId === "string" && requestId.length > 2 && saved.includes(JSON.stringify(requestId))).toBe(false);
      expect(sendEmail).not.toHaveBeenCalled();
    } finally { await stopServer(server); }
  });

  it.each([`capture-${crypto.randomUUID()}`, `consent-${Date.now()}-2026-11-25.2`, `itest_like_${Date.now()}`])(
    "still accepts an id of one plain segment (%s)", async (requestId) => {
      process.env.NODE_ENV = "development";
      vi.resetModules();
      const { server, baseUrl } = await startRouterServer();
      try {
        const response = await fetch(`${baseUrl}/`, { method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify(sitePayload(requestId)) });
        expect(response.status).toBe(201);
      } finally { await stopServer(server); }
    });
});

// The kind of robot a site wants (owner, 2026-12-01; `client/src/lib/robotPreference.ts`): stored on the job as a closed
// list of robot kinds, each once, in the form's order; absent or empty is any kind; anything else refused, nothing stored.
describe("the kinds of robot a site wants", () => {
  const sitePayload = (requestId: string, robotKinds?: unknown) => ({ ...buildPayload(requestId, `${requestId}@example.com`),
    accountSignup: false, descriptionOnly: true, descriptionAuthority: { granted: true, statementVersion: "2026-10-06.v1" },
    consentAttestation: null, captureRegion: "us", captureMode: "self_capture", ...(robotKinds !== undefined ? { robotKinds } : {}) });
  const logged = (requestId: string) => fs.existsSync(devLogPath) ? fs.readFileSync(devLogPath, "utf8").trim().split("\n")
    .map(line => JSON.parse(line)).find(row => row.requestId === requestId) : undefined;

  it.each([
    [["humanoid_wheeled"], ["humanoid_wheeled"]],
    [["cobot", "arm"], ["arm", "cobot"]],
    [[], undefined],
    [null, undefined],
    [undefined, undefined],
  ])("stores %j as %j", async (sent, stored) => {
    process.env.NODE_ENV = "development";
    vi.resetModules();
    const { server, baseUrl } = await startRouterServer();
    try {
      const requestId = `robots-${crypto.randomUUID()}`;
      const response = await fetch(`${baseUrl}/`, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sitePayload(requestId, sent)) });
      expect(response.status).toBe(201);
      expect(logged(requestId)?.robot_kinds_wanted).toEqual(stored);
    } finally { await stopServer(server); }
  });

  it.each([
    ["a kind not in the list", ["bipedal_robot"]],
    ["a kind twice", ["arm", "arm"]],
    ["a word, not a list", "humanoid"],
    ["a label, not a key", ["Humanoid on wheels"]],
    ["a number", [1]],
    ["an object", { kinds: ["arm"] }],
  ])("refuses %s, naming the field, and records nothing", async (_case, sent) => {
    process.env.NODE_ENV = "development";
    vi.resetModules();
    const { server, baseUrl } = await startRouterServer();
    try {
      const requestId = `robots-refused-${crypto.randomUUID()}`;
      const response = await fetch(`${baseUrl}/`, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sitePayload(requestId, sent)) });
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ ok: false, code: "robot_kinds_invalid", field: "robotKinds" });
      expect(logged(requestId)).toBeUndefined();
    } finally { await stopServer(server); }
  });
});

// The dates a site gives for its job (owner, 2026-12-08; `client/src/lib/jobDates.ts`): optional start and end, stored as
// ISO YYYY-MM-DD; a bad format or an end before the start is refused, nothing stored.
describe("the dates a site gives for its job", () => {
  const sitePayload = (requestId: string, jobDates?: unknown) => ({ ...buildPayload(requestId, `${requestId}@example.com`),
    accountSignup: false, descriptionOnly: true, descriptionAuthority: { granted: true, statementVersion: "2026-10-06.v1" },
    consentAttestation: null, captureRegion: "us", captureMode: "self_capture", ...(jobDates !== undefined ? { jobDates } : {}) });
  const logged = (requestId: string) => fs.existsSync(devLogPath) ? fs.readFileSync(devLogPath, "utf8").trim().split("\n")
    .map(line => JSON.parse(line)).find(row => row.requestId === requestId) : undefined;
  const post = async (baseUrl: string, body: unknown) => fetch(`${baseUrl}/`, { method: "POST",
    headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

  it.each([
    [{ start: "2027-01-05", end: "2027-02-02" }, "2027-01-05", "2027-02-02"],
    [{ start: "2027-01-05" }, "2027-01-05", undefined],
    [{ start: "2027-01-05", end: "2027-01-05" }, "2027-01-05", "2027-01-05"],
    [{}, undefined, undefined],
    [null, undefined, undefined],
    [undefined, undefined, undefined],
  ])("stores %j", async (sent, start, end) => {
    process.env.NODE_ENV = "development";
    vi.resetModules();
    const { server, baseUrl } = await startRouterServer();
    try {
      const requestId = `dates-${crypto.randomUUID()}`;
      const response = await post(baseUrl, sitePayload(requestId, sent));
      expect(response.status).toBe(201);
      expect(logged(requestId)?.job_start_date).toEqual(start);
      expect(logged(requestId)?.job_end_date).toEqual(end);
    } finally { await stopServer(server); }
  });

  it.each([
    ["a date in words", { start: "next week" }],
    ["a slash date", { start: "05/01/2027" }],
    ["a date that is not a day", { start: "2027-02-30" }],
    ["an end before the start", { start: "2027-02-02", end: "2027-01-05" }],
    ["a word, not an object", "2027-01-05"],
    ["an extra key", { start: "2027-01-05", note: "x" }],
  ])("refuses %s, naming the field, and records nothing", async (_case, sent) => {
    process.env.NODE_ENV = "development";
    vi.resetModules();
    const { server, baseUrl } = await startRouterServer();
    try {
      const requestId = `dates-refused-${crypto.randomUUID()}`;
      const response = await post(baseUrl, sitePayload(requestId, sent));
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ ok: false, code: "job_dates_invalid", field: "jobDates" });
      expect(logged(requestId)).toBeUndefined();
    } finally { await stopServer(server); }
  });
});

// The numbers a site typed for its estimate and changed (owner, 2026-12-16; `client/src/lib/jobNumbers.ts`): people on the
// job, hours a week and times an hour, stored under `job_numbers` and as the site's own answers to the matching quick
// questions; never the pay, which stays in the browser. Anything else is refused, nothing stored.
describe("the numbers a site typed for its estimate", () => {
  const sitePayload = (requestId: string, jobNumbers?: unknown) => ({ ...buildPayload(requestId, `${requestId}@example.com`),
    accountSignup: false, descriptionOnly: true, descriptionAuthority: { granted: true, statementVersion: "2026-10-06.v1" },
    consentAttestation: null, captureRegion: "us", captureMode: "self_capture", ...(jobNumbers !== undefined ? { jobNumbers } : {}) });
  const logged = (requestId: string) => fs.existsSync(devLogPath) ? fs.readFileSync(devLogPath, "utf8").trim().split("\n")
    .map(line => JSON.parse(line)).find(row => row.requestId === requestId) : undefined;
  const post = async (baseUrl: string, body: unknown) => fetch(`${baseUrl}/`, { method: "POST",
    headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

  it("stores the numbers and their quick-question answers", async () => {
    process.env.NODE_ENV = "development";
    vi.resetModules();
    const { server, baseUrl } = await startRouterServer();
    try {
      const requestId = `numbers-${crypto.randomUUID()}`;
      const response = await post(baseUrl, sitePayload(requestId, { people: 2, weekHours: 40, perHour: 120 }));
      expect(response.status).toBe(201);
      const row = logged(requestId);
      expect(row?.job_numbers).toEqual({ people: 2, weekHours: 40, perHour: 120 });
      expect(row?.job_facts).toMatchObject({ peopleOnJob: "2_3", hoursPerWeek: "20_to_40", perHour: "60_300" });
      expect(typeof row?.job_facts.updatedAtIso).toBe("string");
    } finally { await stopServer(server); }
  });

  it.each([[undefined], [null], [{}]])("stores nothing for %j", async sent => {
    process.env.NODE_ENV = "development";
    vi.resetModules();
    const { server, baseUrl } = await startRouterServer();
    try {
      const requestId = `numbers-none-${crypto.randomUUID()}`;
      expect((await post(baseUrl, sitePayload(requestId, sent))).status).toBe(201);
      expect(logged(requestId)).not.toHaveProperty("job_numbers");
      expect(logged(requestId)).not.toHaveProperty("job_facts");
    } finally { await stopServer(server); }
  });

  it.each([
    ["the pay", { people: 1, payAnHour: 25 }],
    ["the pay alone", { payAnHour: 25 }],
    ["an unknown key", { weekHours: 40, wage: 25 }],
    ["people that are not a whole number", { people: 1.5 }],
    ["hours over a week", { weekHours: 200 }],
    ["a number as text", { perHour: "40" }],
    ["a list", [1, 40]],
  ])("refuses %s, naming the field, and records nothing", async (_case, sent) => {
    process.env.NODE_ENV = "development";
    vi.resetModules();
    const { server, baseUrl } = await startRouterServer();
    try {
      const requestId = `numbers-refused-${crypto.randomUUID()}`;
      const response = await post(baseUrl, sitePayload(requestId, sent));
      expect(response.status).toBe(400);
      expect(await response.json()).toMatchObject({ ok: false, code: "job_numbers_invalid", field: "jobNumbers" });
      expect(logged(requestId)).toBeUndefined();
    } finally { await stopServer(server); }
  });
});
