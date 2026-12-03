// @vitest-environment node
/**
 * A company's own website icon as its mark (owner, 2026-11-28), OFFLINE: every fetch is injected (fake DNS and a fake
 * socket under the real SSRF guard, or fake page and icon reads), against the fake Firestore. No real network, no email.
 *
 * What this pins:
 * - the icon is found on the company's own home page: the largest apple-touch-icon, else a PNG `rel="icon"`; never SVG,
 *   ICO or a data URI, never another host; a relative href resolved against the final page URL;
 * - a private address, an off-site redirect, a non-PNG body, an oversized body, a wrong signature, a huge, tiny or
 *   non-square image each store nothing and record a reason; a good PNG stores a 96 by 96 PNG and its digest;
 * - a failure is tried again no sooner than a day later, three times at most, and again once the website's host changes;
 * - the save never fails because of the icon; a paused offer and a company that may not offer are never fetched;
 * - the site's route answers only for an offer its page shows with `mark`, with the right headers, and is a bare 404
 *   otherwise; the company's route serves only its own copy, signed in.
 */
import express from "express";
import { EventEmitter } from "node:events";
import { createHash } from "node:crypto";
import { createServer, type Server } from "node:http";
import { Readable } from "node:stream";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
import { currentTermsAcceptance, passedPrivacyScreen, sharedCompanyClip, sharedJobListing, sharedRecordingGrant } from "./helpers/sharedJob";
import { PILOT_OFFER_STATEMENT_VERSION } from "../../client/src/lib/pilotOffers";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore, FAKE_FIELD_DELETE } = await import("./helpers/fake-firestore");
  return { default: { firestore: { FieldValue: { serverTimestamp: () => "SERVER_TIMESTAMP", delete: () => FAKE_FIELD_DELETE } } },
    dbAdmin: sharedFakeFirestore, authAdmin: null, storageAdmin: null };
});
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
vi.mock("../utils/field-encryption", async importOriginal => {
  const actual = await importOriginal<typeof import("../utils/field-encryption")>();
  return { ...actual, decryptFieldValue: vi.fn(async (value: unknown) => typeof value === "string" || value == null
    ? String(value ?? "").replace(/^encrypted:/, "") : actual.decryptFieldValue(value as never)) };
});
const seams = vi.hoisted(() => ({ tokens: new Map<string, { uid: string; email: string }>() }));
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
const { PNG, sanitizeTaskThumbnail } = await import("../utils/taskThumbnail");
const { cleanCompanyIcon, companyMarkFetchDeps, fetchAndStoreCompanyMark, fetchCompanyMark, findCompanyIconHref, markFetchOnSave,
  sweepCompanyMarks, COMPANY_MARK_MAX_ATTEMPTS } = await import("../utils/companyMark");
type FetchDeps = import("../utils/companyMark").CompanyMarkFetchDeps;

const ID = "req-mark";
const CAPTURE = `walkthrough-${ID}`;
const sha = (email: string) => createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
const digestOf = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const V6 = { ...sharedRecordingGrant(), statement_version: "2026-11-23.v6" };

function company(tag: string, extra: Record<string, unknown> = {}) {
  return { partnerRole: "deployment", termsAcceptance: currentTermsAcceptance(), termsAcceptedByUid: `uid-contact@${tag.toLowerCase()}.example`,
    name: `Person ${tag}`, email: `contact@${tag.toLowerCase()}.example`, company: `${tag} Robotics`, website: `https://${tag.toLowerCase()}.example`,
    status: "approved", newJobAlertsOptIn: false, appliedAtIso: "2026-11-01T00:00:00.000Z", updatedAtIso: "2026-11-01T00:00:00.000Z",
    decidedAtIso: "2026-11-02T00:00:00.000Z", decidedBy: "ops", decisionNote: null, ...extra };
}
const NORTH = company("North");
const SOUTH = company("South");
// The guard refuses special-use names such as `.example`; this company's website is under the reserved example.com.
const WEB = company("Web", { website: "https://www.web.example.com" });
const OFFER = {
  published: true, kinds: ["palletizing", "pick_and_place"],
  limits: { maxKg: 25, maxSide: null, minHours: null, states: ["TX"] },
  terms: { weeks: 6, sitePays: { kind: "nothing" }, siteProvides: ["floor_space"], earliestStart: "within_month", afterPilot: "per_task" },
  statementVersion: PILOT_OFFER_STATEMENT_VERSION,
};

/** A PNG of the given size, each pixel from `fill`. */
function png(width: number, height: number, fill: (x: number, y: number) => [number, number, number, number] = () => [20, 90, 160, 255]) {
  const data = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) data.set(fill(x, y), (y * width + x) * 4);
  return PNG.sync.write({ width, height, data });
}
const GOOD = png(192, 192);
const HOME = `<html><head><link rel="icon" href="/favicon.ico"><link rel="icon" type="image/svg+xml" href="/icon.svg">
  <link rel="apple-touch-icon" sizes="120x120" href="/small.png"><link rel="apple-touch-icon" sizes="180x180" href="/apple.png">
  </head><body>North Robotics</body></html>`;

/* --------------------------------------------------------------- an offline transport under the real guard */

type Reply = { status?: number; headers?: Record<string, string>; body?: Buffer | string };
/** Fake DNS by host and a fake socket by URL: the guard itself (pinning, limits, redirects) runs unchanged. */
function transport(replies: Record<string, Reply>, addresses: Record<string, string> = {}) {
  const lookup = vi.fn(async (host: string) => [{ address: addresses[host] ?? "93.184.216.34", family: 4 }]);
  const requested: string[] = [];
  const request = vi.fn((url: URL, _config: unknown, onResponse: (body: any) => void) => {
    requested.push(url.href);
    const reply = replies[url.href] ?? { status: 404, headers: { "content-type": "text/html" }, body: "" };
    const req = new EventEmitter() as any;
    req.destroy = () => req.emit("close");
    req.end = () => queueMicrotask(() => {
      const bytes = Buffer.isBuffer(reply.body) ? reply.body : Buffer.from(reply.body ?? "");
      const chunks = [bytes];
      const body = new Readable({ read() { const next = chunks.shift(); this.push(next ?? null); } }) as any;
      body.statusCode = reply.status ?? 200;
      body.headers = reply.headers ?? { "content-type": "text/html; charset=utf-8" };
      onResponse(body);
    });
    return req;
  });
  return { deps: companyMarkFetchDeps({ lookup, request } as never), requested, lookup };
}
const html = (body: string): Reply => ({ headers: { "content-type": "text/html; charset=utf-8" }, body });
const image = (body: Buffer, type = "image/png"): Reply => ({ headers: { "content-type": type }, body });
const webSite = (icon: Reply, page: Reply = html(HOME)) => transport({ "https://www.web.example.com/": page,
  "https://www.web.example.com/apple.png": icon });

/** Fake page and icon reads, counting the home page reads (one per attempt). */
function fakeDeps(icon: Buffer | Error = GOOD): FetchDeps & { calls: string[] } {
  const calls: string[] = [];
  return { calls,
    fetchPage: async url => { calls.push(url); return { status: 200, finalUrl: url, html: HOME }; },
    fetchIcon: async url => { if (icon instanceof Error) throw icon; return { status: 200, finalUrl: url, body: icon, truncated: false }; } };
}

let server: Server;
let base = "";
function signIn(record: { email: string }) {
  const token = `token-${record.email}`;
  seams.tokens.set(token, { uid: `uid-${record.email}`, email: record.email });
  return { Authorization: `Bearer ${token}` };
}
const CSRF = { "content-type": "application/json", cookie: "csrf_token=p-test", "x-csrf-token": "p-test" };
async function call(method: string, url: string, body?: unknown, headers: Record<string, string> = {}) {
  const response = await fetch(`${base}${url}`, { method, headers: { ...CSRF, ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  const bytes = Buffer.from(await response.arrayBuffer());
  let json: Record<string, any> = {};
  try { json = JSON.parse(bytes.toString("utf8")); } catch { /* an image or an empty body */ }
  return { status: response.status, headers: response.headers, bytes, body: json };
}
const putOffer = (record: { email: string }, offer: unknown = OFFER) => call("PUT", "/api/site-worlds/pilot-offer", offer, signIn(record));
const token = (scope: "owner" | "film" = "owner") => createCaptureUploadToken({ requestId: ID, captureId: CAPTURE, sceneId: `site-${ID}`, scope });
async function siteOffers() {
  const result = await call("GET", `/api/site-task-brief/${token()}/status`);
  expect(result.status).toBe(200);
  return (result.body.companyStatus?.pilotOffers?.offers ?? []) as Array<Record<string, any>>;
}
const markRoute = (offerRef: string, scope: "owner" | "film" = "owner") => call("GET", `/api/site-task-brief/${token(scope)}/offer-marks/${offerRef}`);
const offerDoc = (record: { email: string }) => state.docs.get(`pilotOffers/${sha(record.email)}`) as Record<string, any>;
const markDoc = (record: { email: string }) => state.docs.get(`companyMarks/${sha(record.email)}`) as Record<string, any> | undefined;
const jobDoc = () => state.docs.get(`inboundRequests/${ID}`) as Record<string, any>;
const at = (iso: string) => () => new Date(iso);

beforeEach(async () => {
  state.docs.clear();
  seams.tokens.clear();
  vi.stubEnv("FIELD_ENCRYPTION_MASTER_KEY", Buffer.alloc(32, 7).toString("base64"));
  vi.stubEnv("FIELD_ENCRYPTION_KMS_KEY_NAME", "");
  state.docs.set(`captureUploadSessions/${CAPTURE}`, { company_clip: sharedCompanyClip(CAPTURE) });
  state.docs.set(`siteTaskBriefs/${ID}`, { requestId: ID, summary: "Stack cartons onto the pallet", confirmedAtIso: null,
    successCriteria: { successDefinition: "Every carton is on the pallet, square." } });
  state.docs.set(`inboundRequests/${ID}`, {
    requestId: ID,
    contact: { email: "encrypted:owner@site-mark.example" },
    request: { buyerType: "site_operator", capture_mode: "self_capture", siteLocation: "encrypted:1 Wombat Way, Austin",
      siteLocationMetadata: { country: "encrypted:US", state: "encrypted:Texas", city: "encrypted:Austin" }, consent_attestation: V6 },
    public_task_listing: sharedJobListing("Stack cartons onto the pallet"),
    capture_privacy_screen: passedPrivacyScreen(ID),
    job_facts: { weight: "5_15kg", hours: "two_shifts", updatedAtIso: "2026-11-28T00:00:00.000Z" },
  });
  for (const record of [NORTH, SOUTH, WEB]) state.docs.set(`robotTeamAccess/${sha(record.email)}`, record);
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

describe("finding the icon on the company's home page", () => {
  const PAGE = "https://north.example/en/home";
  it("picks the largest apple-touch-icon, resolving a relative href against the final page URL", () => {
    expect(findCompanyIconHref(HOME, PAGE, "north.example")).toBe("https://north.example/apple.png");
    expect(findCompanyIconHref(`<link rel="apple-touch-icon" href="icons/touch.png">`, PAGE, "north.example"))
      .toBe("https://north.example/en/icons/touch.png");
    expect(findCompanyIconHref(`<link href='//www.north.example/a.png' rel='apple-touch-icon'>`, PAGE, "north.example"))
      .toBe("https://www.north.example/a.png");
  });

  it("falls back to a PNG rel=icon, by type or by path, the largest first", () => {
    expect(findCompanyIconHref(`<link rel="icon" href="/favicon.ico"><link rel="shortcut icon" type="image/png" sizes="32x32" href="/f32">
      <link rel="icon" sizes="192x192" href="/f192.png">`, PAGE, "north.example")).toBe("https://north.example/f192.png");
    expect(findCompanyIconHref(`<link rel="icon" type="image/png" href="/f?v=1&amp;s=2">`, PAGE, "north.example"))
      .toBe("https://north.example/f?v=1&s=2");
  });

  it("ignores SVG, ICO and data URIs, and refuses an href on another host", () => {
    expect(findCompanyIconHref(`<link rel="icon" href="/favicon.ico"><link rel="icon" type="image/svg+xml" href="/i.svg">
      <link rel="apple-touch-icon" href="/touch.svg"><link rel="icon" href="data:image/png;base64,iVBORw0KGgo=">
      <link rel="apple-touch-icon" type="image/jpeg" href="/touch">`, PAGE, "north.example")).toBeNull();
    expect(findCompanyIconHref(`<link rel="apple-touch-icon" href="https://cdn.other.example/a.png">
      <link rel="icon" type="image/png" href="https://assets.north.example/i.png">`, PAGE, "north.example")).toBeNull();
    expect(findCompanyIconHref(`<link rel="apple-touch-icon" href="http://north.example/a.png">`, PAGE, "north.example")).toBeNull();
  });
});

describe("fetching and cleaning it", () => {
  async function owe() {
    expect((await putOffer(WEB)).status).toBe(200);
    expect(offerDoc(WEB).markFetch).toMatchObject({ host: "web.example.com", owed: true, attempts: 0 });
  }

  it("stores a 96 by 96 PNG whose bytes decode, with its digest, and clears the flag", async () => {
    await owe();
    const site = webSite(image(GOOD));
    const attempt = await fetchAndStoreCompanyMark(sha(WEB.email), { deps: site.deps });
    expect(attempt).toEqual({ fetched: true, stored: true });
    const stored = markDoc(WEB)!;
    expect(stored).toMatchObject({ schemaVersion: 1, host: "web.example.com" });
    const bytes = Buffer.from(stored.pngBase64, "base64");
    expect(stored.digest).toBe(digestOf(bytes));
    const decoded = PNG.sync.read(bytes, { checkCRC: true });
    expect([decoded.width, decoded.height]).toEqual([96, 96]);
    expect(offerDoc(WEB).markFetch).toMatchObject({ host: "web.example.com", owed: false, attempts: 1 });
    // Only the company's own home page and the icon it names were read, each through the pinned guard.
    expect(site.requested).toEqual(["https://www.web.example.com/", "https://www.web.example.com/apple.png"]);
    expect(site.lookup).toHaveBeenCalledTimes(2);
  });

  // Found in review: `pngjs` takes its size from the LAST header chunk and inflates an interlaced image with no limit,
  // so the size read before decoding has to be the only one the file can have (`pngHeaderSize`).
  it("refuses, before decoding anything, a PNG with a second header, an interlaced one, and one with bytes after its end", () => {
    const table = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
    const crc32 = (bytes: Buffer) => { let c = 0xffffffff; for (const byte of bytes) c = table[(c ^ byte) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
    const chunk = (type: string, data: Buffer) => { const head = Buffer.alloc(8); head.writeUInt32BE(data.length, 0); head.write(type, 4, "latin1");
      const tail = Buffer.alloc(4); tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0); return Buffer.concat([head, data, tail]); };
    const good = png(64, 64);
    expect(cleanCompanyIcon(good).ok).toBe(true);
    // A second header naming 2048 by 2048, with a valid CRC, right after the first: the decoder would use it.
    const bigHeader = Buffer.from(good.subarray(16, 29)); bigHeader.writeUInt32BE(2048, 0); bigHeader.writeUInt32BE(2048, 4);
    const twoHeaders = Buffer.concat([good.subarray(0, 33), chunk("IHDR", bigHeader), good.subarray(33)]);
    const read = vi.spyOn(PNG.sync, "read");
    expect(cleanCompanyIcon(twoHeaders)).toEqual({ ok: false, reason: "not_png" });
    // Interlaced, with its header's CRC made right again.
    const interlacedHeader = Buffer.from(good.subarray(16, 29)); interlacedHeader[12] = 1;
    const interlaced = Buffer.concat([good.subarray(0, 8), chunk("IHDR", interlacedHeader), good.subarray(33)]);
    expect(cleanCompanyIcon(interlaced)).toEqual({ ok: false, reason: "not_png" });
    expect(cleanCompanyIcon(Buffer.concat([good, Buffer.from("more")]))).toEqual({ ok: false, reason: "not_png" });
    expect(cleanCompanyIcon(good.subarray(0, good.length - 12))).toEqual({ ok: false, reason: "not_png" });
    expect(read).not.toHaveBeenCalled();
    read.mockRestore();
    // The job thumbnail's sanitiser reads the same header, so it refuses them too.
    expect(() => sanitizeTaskThumbnail(twoHeaders.toString("base64"))).toThrow("Use a PNG preview.");
    expect(() => sanitizeTaskThumbnail(interlaced.toString("base64"))).toThrow("Use a PNG preview.");
  });

  it("scales with premultiplied alpha, so a transparent neighbour does not darken an edge", () => {
    const striped = png(192, 192, x => x % 2 === 0 ? [255, 0, 0, 255] : [0, 0, 0, 0]);
    const cleaned = cleanCompanyIcon(striped);
    expect(cleaned.ok).toBe(true);
    const decoded = PNG.sync.read((cleaned as { png: Buffer }).png);
    expect([...decoded.data.subarray(0, 4)]).toEqual([255, 0, 0, 128]);
  });

  it.each([
    ["a private address", () => transport({ "https://www.web.example.com/": html(HOME) }, { "www.web.example.com": "10.0.0.7" }), "dns_private_address"],
    ["a link-local address", () => transport({ "https://www.web.example.com/": html(HOME) }, { "www.web.example.com": "169.254.169.254" }), "dns_private_address"],
    // Another registrable domain (owner, 2026-12-02: one registrable domain, subdomains on either side, is still the website).
    ["a home page redirected off the website", () => transport({ "https://www.web.example.com/": { status: 302,
      headers: { location: "https://parked.example.net/" } }, "https://parked.example.net/": html(HOME) }), "page_off_site"],
    ["an icon redirected off the website", () => transport({ "https://www.web.example.com/": html(HOME),
      "https://www.web.example.com/apple.png": { status: 301, headers: { location: "https://cdn.other.example.com/apple.png" } },
      "https://cdn.other.example.com/apple.png": image(GOOD) }), "icon_off_site"],
    ["a page that names no PNG", () => webSite(image(GOOD), html(`<link rel="icon" href="/favicon.ico">`)), "no_png_icon"],
    ["a non-PNG body", () => webSite(image(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>"), "image/svg+xml")), "content_type_refused"],
    ["an oversized body", () => webSite(image(Buffer.concat([GOOD, Buffer.alloc(310 * 1024)]))), "icon_too_large"],
    ["a wrong signature", () => webSite(image(Buffer.from("GIF89a".padEnd(400, "\0")))), "not_png"],
    ["a huge image", () => webSite(image(png(1100, 1100))), "icon_too_big"],
    ["a tiny image", () => webSite(image(png(16, 16))), "icon_too_small"],
    ["a non-square image", () => webSite(image(png(120, 64))), "icon_not_square"],
    ["a corrupt image", () => webSite(image(Buffer.concat([GOOD.subarray(0, 40), Buffer.from([1, 2, 3, 4]), GOOD.subarray(44)]))), "png_unreadable"],
  ])("stores nothing for %s and records the reason", async (_label, site, reason) => {
    await owe();
    const attempt = await fetchAndStoreCompanyMark(sha(WEB.email), { deps: site().deps, now: at("2026-11-28T10:00:00.000Z") });
    expect(attempt).toEqual({ fetched: true, stored: false, reason });
    expect(markDoc(WEB)).toBeUndefined();
    expect(offerDoc(WEB).markFetch).toEqual({ host: "web.example.com", owed: true, attempts: 1, lastReason: reason,
      lastAttemptAtIso: "2026-11-28T10:00:00.000Z" });
  });

  it("never throws, whatever the fetch does", async () => {
    await owe();
    const broken: FetchDeps = { fetchPage: async () => { throw new TypeError("socket"); }, fetchIcon: async () => { throw new TypeError("socket"); } };
    expect(await fetchCompanyMark("https://www.web.example.com", broken)).toEqual({ ok: false, reason: "page_unreadable" });
    await expect(sweepCompanyMarks({ deps: broken })).resolves.toEqual({ due: 1, stored: 0 });
  });
});

describe("when the icon is fetched", () => {
  it("tries again no sooner than a day later, three times at most, and again after the website's host changes", async () => {
    await putOffer(NORTH);
    const failing = fakeDeps(new Error("down"));
    await sweepCompanyMarks({ deps: failing, now: at("2026-11-28T10:00:00.000Z") });
    expect(offerDoc(NORTH).markFetch).toMatchObject({ attempts: 1, owed: true });
    await sweepCompanyMarks({ deps: failing, now: at("2026-11-29T09:59:00.000Z") });
    expect(failing.calls).toHaveLength(1);
    await sweepCompanyMarks({ deps: failing, now: at("2026-11-29T10:00:00.000Z") });
    await sweepCompanyMarks({ deps: failing, now: at("2026-11-30T10:00:00.000Z") });
    expect(offerDoc(NORTH).markFetch).toMatchObject({ attempts: COMPANY_MARK_MAX_ATTEMPTS, owed: false });
    await sweepCompanyMarks({ deps: failing, now: at("2026-12-10T10:00:00.000Z") });
    expect(failing.calls).toHaveLength(3);
    // Published again on the same website: still three, still initials.
    await putOffer(NORTH);
    expect(offerDoc(NORTH).markFetch).toMatchObject({ host: "north.example", attempts: 3, owed: false });
    await sweepCompanyMarks({ deps: failing, now: at("2026-12-11T10:00:00.000Z") });
    expect(failing.calls).toHaveLength(3);
    // A new website host: owed afresh, and fetched from the new host only.
    state.docs.set(`robotTeamAccess/${sha(NORTH.email)}`, { ...NORTH, website: "https://north-robots.example" });
    await putOffer(NORTH);
    expect(offerDoc(NORTH).markFetch).toMatchObject({ host: "north-robots.example", attempts: 0, owed: true });
    const working = fakeDeps();
    await sweepCompanyMarks({ deps: working, now: at("2026-12-11T10:01:00.000Z") });
    expect(working.calls[0]).toBe("https://north-robots.example/");
    expect(markDoc(NORTH)).toMatchObject({ host: "north-robots.example" });
  });

  it("owes nothing when a copy is stored for the website's host, and takes at most five a pass", async () => {
    expect(markFetchOnSave({ published: true, statementVersion: PILOT_OFFER_STATEMENT_VERSION, prior: undefined,
      host: "north.example", storedHost: "north.example", atIso: "x" })).toBeNull();
    expect(markFetchOnSave({ published: true, statementVersion: "an-older-statement", prior: undefined,
      host: "north.example", storedHost: null, atIso: "x" })).toBeNull();
    const many = Array.from({ length: 7 }, (_, index) => company(`Many${index}`));
    for (const record of many) {
      state.docs.set(`robotTeamAccess/${sha(record.email)}`, record);
      await putOffer(record);
    }
    const deps = fakeDeps();
    expect(await sweepCompanyMarks({ deps })).toEqual({ due: 5, stored: 5 });
    expect(await sweepCompanyMarks({ deps })).toEqual({ due: 2, stored: 2 });
    await putOffer(many[0]);
    expect(offerDoc(many[0]).markFetch).toMatchObject({ owed: false });
    // Nothing owed: the pass reads one empty query, not the seven published offers (finding E3).
    state.reads = 0;
    expect(await sweepCompanyMarks({ deps })).toEqual({ due: 0, stored: 0 });
    expect(state.reads).toBe(1);
  });

  // Found in review: five owed offers of companies that may no longer offer came first in every pass and kept every
  // other company's icon waiting for ever.
  it("does not let companies it cannot fetch for hold the pass's five places", async () => {
    const blocked = Array.from({ length: 6 }, (_, index) => company(`Blocked${index}`));
    const waiting = [company("Zeta"), company("Zulu")];
    for (const record of [...blocked, ...waiting]) {
      state.docs.set(`robotTeamAccess/${sha(record.email)}`, record);
      await putOffer(record);
    }
    // The six lose their approval after publishing.
    for (const record of blocked) state.docs.set(`robotTeamAccess/${sha(record.email)}`, { ...record, status: "applied" });
    const deps = fakeDeps();
    expect(await sweepCompanyMarks({ deps, now: at("2026-12-01T10:00:00.000Z") })).toEqual({ due: 2, stored: 2 });
    for (const record of waiting) expect(markDoc(record)).toMatchObject({ host: expect.any(String) });
    for (const record of blocked) {
      expect(markDoc(record)).toBeUndefined();
      expect(offerDoc(record).markFetch).toMatchObject({ owed: true, attempts: 0, lastReason: "company_may_not_offer" });
    }
    // Put off a day: the next pass reads none of them again.
    const before = deps.calls.length;
    expect(await sweepCompanyMarks({ deps, now: at("2026-12-01T10:05:00.000Z") })).toEqual({ due: 0, stored: 0 });
    expect(deps.calls.length).toBe(before);
  });

  it("never fails the save, and never fetches for a paused offer or a company that may not offer", async () => {
    // A stored copy that does not read is ignored: the save goes ahead and the icon is owed.
    state.docs.set(`companyMarks/${sha(NORTH.email)}`, { schemaVersion: 1, pngBase64: 42, host: null });
    const saved = await putOffer(NORTH);
    expect(saved.status).toBe(200);
    expect(offerDoc(NORTH).markFetch).toMatchObject({ owed: true });
    // A website that does not parse owes nothing, and the save still goes ahead.
    state.docs.set(`robotTeamAccess/${sha(SOUTH.email)}`, { ...SOUTH, website: "not a website" });
    expect((await putOffer(SOUTH)).status).toBe(200);
    expect(offerDoc(SOUTH)).not.toHaveProperty("markFetch");
    // Paused: kept owed on record, never fetched.
    await putOffer(NORTH, { ...OFFER, published: false });
    const deps = fakeDeps();
    await sweepCompanyMarks({ deps });
    expect(deps.calls).toEqual([]);
    // Published again, then the company loses its approval: never fetched.
    await putOffer(NORTH);
    state.docs.set(`robotTeamAccess/${sha(NORTH.email)}`, { ...NORTH, status: "applied" });
    expect(await fetchAndStoreCompanyMark(sha(NORTH.email), { deps, now: at("2026-12-01T10:00:00.000Z") }))
      .toEqual({ fetched: false, reason: "company_may_not_offer" });
    // Put off a day without using a try, so it is not first in every pass.
    expect(offerDoc(NORTH).markFetch).toMatchObject({ owed: true, attempts: 0, lastReason: "company_may_not_offer",
      lastAttemptAtIso: "2026-12-01T10:00:00.000Z" });
    expect(await fetchAndStoreCompanyMark(sha(NORTH.email), { deps, now: at("2026-12-01T11:00:00.000Z") }))
      .toEqual({ fetched: false, reason: "not_due" });
    state.docs.set(`robotTeamAccess/${sha(NORTH.email)}`, { ...NORTH, internal_test_company: { created_at_iso: "2026-11-25T00:00:00.000Z", created_by: "ops" } });
    expect(await fetchAndStoreCompanyMark(sha(NORTH.email), { deps, now: at("2026-12-02T10:00:00.000Z") }))
      .toEqual({ fetched: false, reason: "company_may_not_offer" });
    expect(deps.calls).toEqual([]);
    expect(markDoc(NORTH)).toMatchObject({ pngBase64: 42 });
  });
});

describe("the site's route", () => {
  async function northWithMark() {
    await putOffer(NORTH);
    await sweepCompanyMarks({ deps: fakeDeps() });
    const [offer] = await siteOffers();
    return offer;
  }

  it("answers the stored PNG with the right headers for an offer the job is shown, and the payload carries its digest", async () => {
    const offer = await northWithMark();
    const stored = markDoc(NORTH)!;
    expect(offer.mark).toEqual({ digest: stored.digest });
    const answer = await markRoute(offer.offerRef);
    expect(answer.status).toBe(200);
    expect(answer.headers.get("content-type")).toBe("image/png");
    expect(answer.headers.get("cache-control")).toBe("private, max-age=3600");
    expect(answer.headers.get("x-content-type-options")).toBe("nosniff");
    expect(answer.headers.get("content-disposition")).toBe("inline");
    expect(answer.bytes.equals(Buffer.from(stored.pngBase64, "base64"))).toBe(true);
    // No company id anywhere in the URL or the headers.
    const headers = JSON.stringify([...answer.headers.entries()]);
    for (const hidden of [sha(NORTH.email), NORTH.email, "north.example"]) expect(headers).not.toContain(hidden);
  });

  it("is a bare 404, with no mark in the payload, for an offer that does not fit, a paused one, a company no longer approved, or no copy", async () => {
    const offer = await northWithMark();
    const refused = async () => {
      const answer = await markRoute(offer.offerRef);
      expect(answer.status).toBe(404);
      expect(answer.bytes.length).toBe(0);
      expect((await siteOffers()).filter(entry => entry.mark)).toEqual([]);
    };
    await putOffer(NORTH, { ...OFFER, limits: { ...OFFER.limits, states: ["CA"] } });
    await refused();
    await putOffer(NORTH, { ...OFFER, published: false });
    await refused();
    await putOffer(NORTH);
    expect((await markRoute(offer.offerRef)).status).toBe(200);
    state.docs.set(`robotTeamAccess/${sha(NORTH.email)}`, { ...NORTH, termsAcceptance: null });
    await refused();
    state.docs.set(`robotTeamAccess/${sha(NORTH.email)}`, NORTH);
    expect((await markRoute(offer.offerRef)).status).toBe(200);
    // A copy for another website host than the company's current one is not shown.
    state.docs.set(`robotTeamAccess/${sha(NORTH.email)}`, { ...NORTH, website: "https://north-robots.example" });
    await refused();
    state.docs.set(`robotTeamAccess/${sha(NORTH.email)}`, NORTH);
    state.docs.delete(`companyMarks/${sha(NORTH.email)}`);
    await refused();
  });

  it("is a bare 404 for an unknown offerRef, a bad link, a film-scope link and a withdrawn job", async () => {
    const offer = await northWithMark();
    expect((await markRoute(`p-${"0".repeat(32)}`)).status).toBe(404);
    expect((await markRoute("not-a-ref")).status).toBe(404);
    expect((await markRoute(offer.offerRef, "film")).status).toBe(404);
    expect((await call("GET", `/api/site-task-brief/not-a-token/offer-marks/${offer.offerRef}`)).status).toBe(404);
    state.docs.set(`inboundRequests/${ID}`, { ...jobDoc(), request: { ...jobDoc().request,
      consent_attestation: { ...V6, withdrawn_at_iso: "2026-11-28T01:00:00.000Z" } } });
    const withdrawn = await markRoute(offer.offerRef);
    expect(withdrawn.status).toBe(404);
    expect(withdrawn.bytes.length).toBe(0);
  });

  it("gives the company its own copy only, signed in as that company", async () => {
    await northWithMark();
    const read = await call("GET", "/api/site-worlds/pilot-offer", undefined, signIn(NORTH));
    expect(read.body.mark).toEqual({ digest: markDoc(NORTH)!.digest });
    const own = await call("GET", "/api/site-worlds/pilot-offer/mark", undefined, signIn(NORTH));
    expect(own.status).toBe(200);
    expect(own.headers.get("content-type")).toBe("image/png");
    expect(own.headers.get("cache-control")).toBe("private, max-age=3600");
    expect(own.headers.get("x-content-type-options")).toBe("nosniff");
    expect(own.bytes.equals(Buffer.from(markDoc(NORTH)!.pngBase64, "base64"))).toBe(true);
    // Another company has no copy of its own, and is never served North's.
    expect((await call("GET", "/api/site-worlds/pilot-offer/mark", undefined, signIn(SOUTH))).status).toBe(404);
    expect((await call("GET", "/api/site-worlds/pilot-offer", undefined, signIn(SOUTH))).body).not.toHaveProperty("mark");
    // Signed out: refused, no image.
    const signedOut = await call("GET", "/api/site-worlds/pilot-offer/mark");
    expect(signedOut.status).toBe(403);
    expect(signedOut.headers.get("content-type")).not.toBe("image/png");
  });
});
