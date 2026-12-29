// @vitest-environment node
import { once } from "node:events";
import { existsSync } from "node:fs";
import express from "express";
import { beforeEach, expect, it, vi } from "vitest";
import { ADVICE_VERSION } from "../../client/src/lib/jobAdvice";
import { JOB_CHECK_VIDEO_STATEMENT_VERSION } from "../../client/src/lib/jobCheckVideo";
import router from "../routes/job-advice";
import availability from "../routes/public-job-check-video";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
import { JobCheckVideoRefused, admitJobCheckVideoTry, claimJobCheckVideo, deleteJobCheckVideo, jobCheckVideoAvailable, jobCheckVideoReading, jobCheckVideoStatus,
  storeJobCheckVideo } from "../utils/jobCheckVideo";

const outcomes = vi.hoisted(() => ({ recordOutcome: vi.fn(), checkAttribution: vi.fn() }));
vi.mock("../utils/measurement", () => outcomes);
const runtime = vi.hoisted(() => ({ production: true, managed: false }));
vi.mock("../../client/src/lib/firebaseAdmin", async () => ({
  dbAdmin: (await import("./helpers/fake-firestore")).sharedFakeFirestore, storageAdmin: null,
}));
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock("../utils/taskUpdateRuntime", () => ({
  productionUpdatesEnabled: () => runtime.production, managedIntakeEnabled: () => runtime.managed,
}));
vi.mock("../utils/jobCheckVideo", async importOriginal => ({
  ...(await importOriginal<typeof import("../utils/jobCheckVideo")>()),
  admitJobCheckVideoTry: vi.fn(), storeJobCheckVideo: vi.fn(), deleteJobCheckVideo: vi.fn(), jobCheckVideoStatus: vi.fn(), jobCheckVideoReading: vi.fn(), claimJobCheckVideo: vi.fn(),
  jobCheckVideoAvailable: vi.fn(),
}));

const VIDEO = "7b0d3f0e-5d0a-4c0e-9d57-0f6a2f1f8a11";
const post = globalThis.fetch;

async function serve<T>(work: (base: string) => Promise<T>): Promise<T> {
  const server = express().use(express.json()).use("/api/job-check", router).use("/api/public/job-check-video", availability).listen(0, "127.0.0.1");
  try {
    await once(server, "listening");
    const address = server.address();
    if (!address || typeof address === "string") throw Error("Missing test port");
    return await work(`http://127.0.0.1:${address.port}/api/job-check`);
  } finally {
    server.close();
  }
}
function form(statement: string | null = JOB_CHECK_VIDEO_STATEMENT_VERSION, withFile = true) {
  const body = new FormData();
  if (statement !== null) body.append("statement", statement);
  if (withFile) body.append("video", new Blob([Buffer.from("made-up video bytes")], { type: "video/mp4" }), "clip.mp4");
  return body;
}

beforeEach(() => {
  outcomes.recordOutcome.mockClear();
  state.docs.clear();
  runtime.production = true;
  runtime.managed = false;
  vi.mocked(admitJobCheckVideoTry).mockReset().mockResolvedValue(undefined);
  vi.mocked(storeJobCheckVideo).mockReset().mockResolvedValue({ id: VIDEO, done: Promise.resolve() });
  vi.mocked(jobCheckVideoStatus).mockReset().mockResolvedValue(null);
  vi.mocked(jobCheckVideoReading).mockReset().mockResolvedValue(null);
  vi.mocked(claimJobCheckVideo).mockReset().mockResolvedValue(true);
  vi.mocked(jobCheckVideoAvailable).mockReset().mockReturnValue(true);
  vi.mocked(deleteJobCheckVideo).mockReset().mockResolvedValue(false);
});

it("tells the home page whether to offer a video at all, and nothing else", async () => {
  await serve(async base => {
    const address = base.replace("/api/job-check", "/api/public/job-check-video");
    const on = await post(address);
    expect(on.status).toBe(200);
    expect(await on.json()).toEqual({ available: true });
    // The same for every visitor, so it may be kept for a few minutes.
    expect(on.headers.get("cache-control")).toBe("public, max-age=300");
    // Off when nothing can read a video or videos are switched off, and wherever the job check itself is off.
    vi.mocked(jobCheckVideoAvailable).mockReturnValue(false);
    expect(await (await post(address)).json()).toEqual({ available: false });
    vi.mocked(jobCheckVideoAvailable).mockReturnValue(true);
    runtime.production = false;
    expect(await (await post(address)).json()).toEqual({ available: false });
  });
});

it("takes one video in one request: counted first, then stored, and the uploaded file is deleted", async () => {
  const stillThere: unknown[] = [];
  vi.mocked(storeJobCheckVideo).mockImplementationOnce(async (_file, _statement, _visitor, _deps, wanted) => {
    stillThere.push(wanted?.());
    return { id: VIDEO, done: Promise.resolve() };
  });
  await serve(async base => {
    const response = await post(base + "/video", { method: "POST", body: form() });
    expect(response.status).toBe(201);
    expect(outcomes.recordOutcome.mock.calls.map(call => call.slice(2))).toEqual([["video_uploaded", VIDEO]]);
    expect(await response.json()).toEqual({ video: VIDEO });
    expect(response.headers.get("cache-control")).toBe("no-store");
  });
  // The visitor's try is counted before any byte of the body is read.
  expect(vi.mocked(admitJobCheckVideoTry).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(storeJobCheckVideo).mock.invocationCallOrder[0]);
  expect(vi.mocked(admitJobCheckVideoTry).mock.calls[0][0]).toMatch(/127\.0\.0\.1/);
  const [file, statement, visitor] = vi.mocked(storeJobCheckVideo).mock.calls[0];
  expect(file).toMatchObject({ originalname: "clip.mp4", size: "made-up video bytes".length });
  expect(statement).toBe(JOB_CHECK_VIDEO_STATEMENT_VERSION);
  // The video is counted for the same visitor the try was: the address as the server's limiters read it.
  expect(visitor).toBe(vi.mocked(admitJobCheckVideoTry).mock.calls[0][0]);
  // The store is told how to ask whether the page is still there, so a video taken back mid-request is not kept. Asked
  // while the request was open, the answer was yes.
  expect(stillThere).toEqual([true]);
  // The spooled upload does not stay on the server's disk.
  expect(existsSync(file.path)).toBe(false);
});

it("answers a refusal with its status and fixed code, and still deletes the uploaded file", async () => {
  vi.mocked(storeJobCheckVideo).mockRejectedValueOnce(new JobCheckVideoRefused(422, "video_too_long"));
  await serve(async base => {
    const response = await post(base + "/video", { method: "POST", body: form() });
    expect(response.status).toBe(422);
    expect(outcomes.recordOutcome).not.toHaveBeenCalled();
    expect(await response.json()).toEqual({ code: "video_too_long" });
  });
  expect(existsSync(vi.mocked(storeJobCheckVideo).mock.calls[0][0].path)).toBe(false);
});

it("stores nothing when the day's limit refuses the video, when no file came, or when the address carries a query", async () => {
  vi.mocked(admitJobCheckVideoTry).mockRejectedValueOnce(new JobCheckVideoRefused(429, "video_daily_limit"));
  await serve(async base => {
    const refused = await post(base + "/video", { method: "POST", body: form() });
    expect(refused.status).toBe(429);
    expect(await refused.json()).toEqual({ code: "video_daily_limit" });
    expect((await post(base + "/video", { method: "POST", body: form(JOB_CHECK_VIDEO_STATEMENT_VERSION, false) })).status).toBe(400);
    expect((await post(base + "/video?job=secret", { method: "POST", body: form() })).status).toBe(400);
  });
  expect(storeJobCheckVideo).not.toHaveBeenCalled();
});

it("is off wherever the job check itself is off", async () => {
  runtime.production = false;
  await serve(async base => {
    expect((await post(base + "/video", { method: "POST", body: form() })).status).toBe(503);
    expect((await post(base + "/video/" + VIDEO)).status).toBe(503);
  });
  expect(admitJobCheckVideoTry).not.toHaveBeenCalled();
  expect(storeJobCheckVideo).not.toHaveBeenCalled();
});

it("says where a video stands, and nothing about an id it does not hold", async () => {
  vi.mocked(jobCheckVideoStatus).mockImplementation(async id => id === VIDEO ? "reading" : null);
  await serve(async base => {
    const known = await post(base + "/video/" + VIDEO);
    expect(known.status).toBe(200);
    expect(await known.json()).toEqual({ status: "reading" });
    expect(known.headers.get("cache-control")).toBe("no-store");
    expect((await post(base + "/video/00000000-0000-4000-8000-000000000000")).status).toBe(404);
    // A record that could not be read just now is not the same as no record: the page asks again.
    vi.mocked(jobCheckVideoStatus).mockRejectedValueOnce(new Error("store down"));
    expect((await post(base + "/video/" + VIDEO)).status).toBe(503);
  });
});

it("deletes a video for the page that holds its id", async () => {
  vi.mocked(deleteJobCheckVideo).mockImplementation(async id => id === VIDEO);
  await serve(async base => {
    expect((await post(base + "/video/" + VIDEO, { method: "DELETE" })).status).toBe(204);
    expect(deleteJobCheckVideo).toHaveBeenCalledWith(VIDEO);
    expect((await post(base + "/video/00000000-0000-4000-8000-000000000000", { method: "DELETE" })).status).toBe(404);
    vi.mocked(deleteJobCheckVideo).mockRejectedValueOnce(new Error("store down"));
    expect((await post(base + "/video/" + VIDEO, { method: "DELETE" })).status).toBe(503);
    runtime.production = false;
    expect((await post(base + "/video/" + VIDEO, { method: "DELETE" })).status).toBe(503);
  });
});

it("runs the check with what the video shows, keeps the video with the check, and falls back to the words alone", async () => {
  vi.stubEnv("FIELD_ENCRYPTION_MASTER_KEY", Buffer.alloc(32, 8).toString("base64"));
  vi.stubEnv("FIELD_ENCRYPTION_KMS_KEY_NAME", "");
  vi.stubEnv("OPENAI_API_KEY", "test-only");
  vi.stubEnv("OPENAI_BASE_URL", "");
  const task = "We are based in Arizona. At a customer site we inspect ceramic tiles for chips before packing.";
  const seen = "A person lifts glazed tiles from a rack, turns each one under a lamp and stacks it in a carton.";
  const model = {
    kind: "other", goal: "quality", uncertain: false, siteState: null, related: false,
    facts: { steps: ["inspect ceramic tiles"], constraints: [], exceptions: [], quantities: [], bottlenecks: [], future: [], secondary: [], retained: null },
    target: null, approach: "A camera could spot chips before packing.", limitation: "Glare can hide cracks.", match: null, question: null,
  };
  const provider = vi.fn(async () => Response.json({ status: "completed", usage: { input_tokens: 10, output_tokens: 5 },
    output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(model) }] }] }));
  vi.stubGlobal("fetch", provider);
  try {
    vi.mocked(jobCheckVideoReading).mockImplementation(async id => id === VIDEO ? seen : null);
    await serve(async base => {
      const check = (video?: string) => post(base, { method: "POST", headers: { "Content-Type": "application/json", "X-Job-Check-Source": "video" },
        body: JSON.stringify({ consent: ADVICE_VERSION, task, video }) });

      const withVideo = await check(VIDEO);
      expect(withVideo.status).toBe(200);
      expect(await withVideo.json()).not.toHaveProperty("managedReview");
      // The answer says the video was used, so the page never claims it for an answer made without it.
      expect(withVideo.headers.get("x-job-check-video")).toBe("used");
      const sent = JSON.parse(String(provider.mock.calls[0][1]?.body));
      expect(sent.input.at(-1).content).toBe("Return JSON. Task: " + JSON.stringify({ task, video: seen }));
      expect(claimJobCheckVideo).toHaveBeenCalledWith(VIDEO);

      // A video that was not read, or an id that is not one, leaves the check exactly as it is without a video.
      runtime.managed = true;
      const unread = await check("00000000-0000-4000-8000-000000000000");
      expect(await unread.json()).toHaveProperty("managedReview", true);
      expect(unread.status).toBe(200);
      expect(unread.headers.get("x-job-check-video")).toBeNull();
      expect((await check("not-an-id")).status).toBe(200);
      for (const call of provider.mock.calls.slice(1)) expect(JSON.parse(String(call[1]?.body)).input.at(-1).content).toBe("Return JSON. Task: " + JSON.stringify({ task }));
      expect(claimJobCheckVideo).toHaveBeenCalledTimes(1);

      // The video's record could not be read just now. The check still answers from the words, and says the video was
      // not available rather than not held, so the page keeps it for the next check (second review, 2026-12-21).
      vi.mocked(jobCheckVideoReading).mockRejectedValueOnce(new Error("store down"));
      const later = await check(VIDEO);
      expect(later.status).toBe(200);
      expect(later.headers.get("x-job-check-video")).toBe("unavailable");
      expect(JSON.parse(String(provider.mock.calls.at(-1)![1]?.body)).input.at(-1).content).toBe("Return JSON. Task: " + JSON.stringify({ task }));

      // A page loaded before the notice named a video still sends the earlier version. Its words cover a check without a
      // video, so that check is taken and recorded under the version pressed; with a video it is not.
      const earlier = (video?: string) => post(base, { method: "POST", headers: { "Content-Type": "application/json", "X-Job-Check-Source": "post" },
        body: JSON.stringify({ consent: "job-advice-2026-12-18.1", task, video }) });
      expect((await earlier()).status).toBe(200);
      expect((await earlier(VIDEO)).status).toBe(400);
      const events = outcomes.recordOutcome.mock.calls.map(call => call.slice(2));
      expect(events).toEqual([["check_started", expect.any(String)], ["check_completed", events[0][1]]]);
    });
    await vi.waitFor(() => expect([...state.docs.values()].filter(row => row.status === "completed")).toHaveLength(5));
    const notices = [...state.docs.entries()].filter(([key]) => key.startsWith("privateJobChecks/")).map(([, row]) => row.notice).sort();
    expect(notices).toEqual(["job-advice-2026-12-18.1", ADVICE_VERSION, ADVICE_VERSION, ADVICE_VERSION, ADVICE_VERSION]);
    const records = [...state.docs.entries()].filter(([key]) => key.startsWith("privateJobChecks/")).map(([, row]) => row);
    // The check that used the video remembers which one, and says it came from the video step.
    expect(records.filter(row => row.video === VIDEO)).toHaveLength(1);
    expect(records.find(row => row.video === VIDEO)).toMatchObject({ source: "video", status: "completed" });
    expect(records.filter(row => "video" in row)).toHaveLength(1);
    // What the video shows is in no plain field of the check.
    expect(JSON.stringify(records)).not.toContain("glazed tiles");
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
});
