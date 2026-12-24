import { describe, expect, it } from "vitest";
import { buildMeasurementReport } from "../utils/measurementReport";
import type { MeasurementEvent } from "../../client/src/lib/measurementContract";

const now = Date.UTC(2026, 5, 12, 12);
let nextId = 0;
function event(name: MeasurementEvent["name"], extra: Partial<MeasurementEvent> = {}): MeasurementEvent {
  return { id: String(++nextId), analytics: true, marketing: false, replay: false, visitor: "secret-visitor", session: "secret-session",
    at: now - 5000 + nextId, name, page: "home", device: "mobile", ...extra };
}
function report(events: MeasurementEvent[], days = 1) { return buildMeasurementReport({ events, truncated: false, days, now }); }

describe("measurement reporting", () => {
  it("counts distinct sessions and browsers, bounces, UTC boundaries, returning and incremental time", () => {
    const view = event("page_view");
    const result = report([view, view, event("scroll", { depth: 75 }), event("scroll", { depth: 100 }),
      event("active_time", { activeMs: 9000 }), event("page_view", { session: "other" }), event("click", { session: "other" }),
      event("page_view", { visitor: "repeat", session: "alt", returning: true, at: Date.UTC(2026, 5, 12) }),
      event("page_view", { at: Date.UTC(2026, 5, 12) - 1 }), event("page_view", { at: now + 1 }), event("page_view", { analytics: false })]);
    expect(result.totals).toMatchObject({ sessions: 3, visitors: 2, returning: 2, bounced: 2, views: 3, activeSeconds: 9 });
    expect(result.pages[0]).toMatchObject({ views: 3, sessions: 3, deepScrolls: 1, activeSeconds: 9 });
    expect(result.daily[0]).toMatchObject({ date: "2026-06-12", sessions: 3, views: 3 });
    expect(report([], 7).daily).toHaveLength(7);
    expect(report([], 30).from).toBe("2026-05-14");
  });
  it("assigns actions to the UTC day they happen even in a session crossing midnight", () => {
    const midnight = Date.UTC(2026, 5, 12);
    const events = [
      event("page_view", { at: midnight - 60000 }),
      event("check_completed", { at: midnight - 1 }),
      event("page_view", { at: midnight }),
      event("waitlist_joined", { at: midnight + 5000 }),
      event("email_verified", { at: midnight + 60000 }),
      event("email_verified", { at: midnight + 70000 }),
    ];
    const week = report(events, 7);
    expect(week.totals).toMatchObject({ sessions: 1, views: 2, checks: 1, verified: 1 });
    expect(week.daily.at(-2)).toMatchObject({ sessions: 1, views: 1, checks: 1, waitlistJoined: 0, verified: 0 });
    expect(week.daily.at(-1)).toEqual(report(events).daily[0]);
    expect(week.daily.at(-1)).toMatchObject({ sessions: 1, views: 1, checks: 0, waitlistJoined: 1, verified: 1 });
    expect(week.findings[0]).toEqual(report(events).findings[0]);
  });
  it("separates ordered pathways from observed outcomes and groups campaign attribution by session", () => {
    const events = [event("page_view", { tags: { campaign: "test_01", source: "meta", medium: "paid", ad: "123" } }), event("check_started"),
      event("check_completed"), event("check_result"), event("signup_shown"), event("email_started"), event("email_requested"), event("email_verified"), event("email_verified"),
      event("job_posted", { session: "other" }), event("post_started", { session: "other" })];
    const r = report(events.reverse());
    expect(r.totals).toMatchObject({ sessions: 2, checks: 1, verified: 1, jobs: 1 });
    expect(r.analysis.signup.find(row => row.label === "Verified in order")).toMatchObject({ eligible: 1, reached: 1 });
    expect(r.funnel.find(row => row.label === "Job posting completed")).toMatchObject({ eligible: 0, reached: 0 });
    expect(r.campaigns).toContainEqual({ source: "meta", medium: "paid", campaign: "test_01", ad: "123", sessions: 1, videosSelected: 0, videosUploaded: 0, checks: 1, waitlistJoined: 0, verified: 1, jobs: 0 });
  });
  it("projects only allowlisted labels and replay-consented events into bounded anonymous samples", () => {
    const malformed = { campaign: "person@example.org", ad: "https://a.com?secret" };
    const r = report([event("page_view", { tags: malformed }), event("click", { x: 0, y: 0, target: "more" }),
      event("click", { x: 19, y: 19, target: "example", replay: true }), event("scroll", { depth: 50, replay: true }),
      event("click", { x: 20, y: -1, replay: true })]);
    expect(r.heatmaps[0].cells).toHaveLength(25);
    expect(r.heatmaps[0].cells.reduce((a,b) => a+b)).toBe(1);
    expect(r.heatmaps[0].cells[24]).toBe(1);
    expect(r.recordings[0].steps.map(s => s.action)).toEqual(["click · example", "scroll", "click"]);
    expect(JSON.stringify(r)).not.toMatch(/secret|person@example|https:|secret-visitor|secret-session/);
    expect(r.findings.join(" ")).toContain("small counts");
  });
  it("measures typing drop-off, device outcomes and numeric Meta ads independently of server checks", () => {
    const r = report([event("page_view", { tags: { source: "fb", ad: "123" }, page: "post" }), event("job_typing"),
      event("video_selected"), event("video_uploaded"), event("email_verified"), event("page_view", { session: "second" }),
      event("job_typing", { session: "second" }), event("check_clicked", { session: "second" })]);
    expect(r.typingFunnel.map(({ eligible, reached }) => [eligible, reached])).toEqual([[2, 2], [2, 1]]);
    expect(r.metaAds[0]).toMatchObject({ ad: "123", sessions: 1, verified: 1, videosSelected: 1, videosUploaded: 1 });
    expect(r.devices[0]).toMatchObject({ sessions: 2, verified: 1, videosUploaded: 1 });
    expect(r.pages.some(page => page.page === "Job check")).toBe(true);
  });
});

it("reconciles direct, example, checked and incomplete signups and excludes entire test sessions", () => {
  const path = (session: string, actions: MeasurementEvent["name"][]) =>
    actions.map(name => event(name, { session, visitor: session, page: "post" }));
  const r = report([
    ...path("direct", ["page_view", "signup_shown", "email_started", "direct_signup", "email_requested", "email_verified"]),
    ...path("example", ["page_view", "check_clicked", "example_preview", "example_signup", "email_verified"]),
    ...path("checked", ["page_view", "check_clicked", "check_started", "check_completed", "check_result", "result_visible", "email_verified"]),
    ...path("partial", ["email_verified"]), event("page_view", { session: "q", page: "questions" }),
    event("page_view", { session: "qa", visitor: "test", tags: { campaign: "fullshift_qa_20261222" } }),
    event("email_verified", { session: "qa", visitor: "test" }),
    event("page_view", { session: "sample", tags: { ad: "123456789012345678" } }),
  ]);
  expect(r.totals).toMatchObject({ sessions: 5, visitors: 5, verified: 4 });
  expect(r.analysis.paths).toEqual({ afterCheck: 1, direct: 1, example: 1, unknown: 1 });
  expect(r.analysis.excluded).toBe(2);
  expect(r.analysis.signup[2]).toMatchObject({ eligible: 1, reached: 1 });
  expect(r.funnel[0]).toMatchObject({ eligible: 3, reached: 2 });
  expect(r.funnel[1]).toMatchObject({ eligible: 1, reached: 1 });
  expect(r.funnel[4].reached).toBe(1);
  expect(r.analysis.attribution.unknown.verified).toBe(4);
});

it("credits one browser per page only for a later verification in the same session", () => {
  const tags = { campaign: "120252725030740564", ad: "120252725164200564", source: "ig", medium: "paid_social" };
  const data = report([
    event("page_view", { tags }), event("page_view", { tags }), event("email_verified"),
    event("result_visible", { page: "post" }), event("page_view", { session: "second" }),
    event("page_view", { session: "third", visitor: "second" }),
    event("email_verified", { session: "fourth", visitor: "second" }),
  ]);
  expect(data.analysis.baselines).toMatchObject([
    { browsers: 2, verified: 1 }, { browsers: 1, verified: 1 }, { browsers: 1, verified: 0 },
  ]);
  expect(data.analysis.adDevices[0]).toMatchObject({ device: "mobile", verified: 1 });
});

it("keeps local checks and unobserved server starts distinct", () => {
  const data = report([event("page_view"), event("check_clicked"), event("check_local"),
    event("page_view", { session: "lost" }), event("check_clicked", { session: "lost" })]);
  expect(data.funnel[0]).toMatchObject({ eligible: 2, reached: 2 });
  expect(data.funnel[1]).toMatchObject({ eligible: 1, reached: 0 });
});

it("separates code entry from verification and leaves pre-field city coverage unknown", () => {
  const result = report([
    event("verification_started"), event("verification_started"), event("email_verified", { cityProvided: true }),
    event("email_verified", { cityProvided: true }), event("email_verified", { session: "blank", cityProvided: false }),
    event("email_verified", { session: "old" }), event("verification_started", { session: "partial" }),
    event("email_verified", { session: "test", cityProvided: true, tags: { campaign: "fullshift_qa_20261222" } }),
  ]);
  expect(result.totals.verified).toBe(3);
  expect(result.analysis.signupDetails).toEqual({ codeStarted: 2, verifiedAfterCode: 1, withCity: 1, cityKnown: 2 });
});

it("separates visits, retries, partial journeys and tagged asset/placement without exposing any identifiers", () => {
  const ad = "120252725164200564";
  const tags = { source: "wa", medium: "paid_social", ad, placement: "whatsapp_status", asset: "video_9x16_v3" };
  const first = (name: MeasurementEvent["name"]) => event(name, { tags });
  const start = first("check_started");
  const r = report([
    first("page_view"), first("job_typing"), first("check_clicked"), start, start, first("check_failed"), first("check_started"),
    first("check_completed"), first("result_visible"), first("signup_shown"), first("email_started"), first("email_requested"),
    first("verification_started"), first("verification_failed"), first("verification_retry"), first("email_verified"),
    event("job_typing", { tags: { ...tags, placement: "private street", asset: "person@example.org" }, session: "partial" }),
    event("email_requested", { tags, session: "partial" }),
    event("page_view", { tags, session: "qa", internalTest: true }),
    event("email_verified", { tags, session: "qa" }),
  ]);
  expect(r.analysis.journey?.ads).toEqual([{ ad, sessions: 2, viewed: 1, typed: 2, typedWithoutClick: 1, previews: 0,
    clicked: 1, started: 1, completed: 1, failed: 1, repeated: 1, visible: 1, offered: 1, emailStarted: 1, requested: 2,
    codeStarted: 1, retried: 1, codeFailed: 1, waitlistOffered: 0, waitlistJoined: 0, verified: 1, requestedWithoutVerification: 1 }]);
  expect(r.analysis.journey?.links).toMatchObject([
    { source: "wa", placement: tags.placement, asset: tags.asset, sessions: 1, checks: 1, verified: 1 },
    { placement: "Unknown", asset: "Unknown", sessions: 1, checks: 0, verified: 0 },
  ]);
  expect(r.analysis.excluded).toBe(1);
  expect(JSON.stringify(r)).not.toMatch(/secret-visitor|secret-session|private street|person@example/);
});

it("reports the one-step waitlist and historical verification separately across mixed traffic", () => {
  const tags = { ad: "120252725164200564", source: "ig", placement: "instagram_reels" };
  const steps = (session: string, ...names: MeasurementEvent["name"][]) =>
    names.map(name => event(name, { session, tags }));
  const r = report([
    ...steps("direct", "page_view", "waitlist_shown", "direct_signup", "waitlist_joined", "waitlist_joined"),
    ...steps("left", "page_view", "waitlist_shown", "email_started"),
    ...steps("historical", "page_view", "signup_shown", "email_started", "email_requested", "email_verified"),
    ...steps("outside-window", "waitlist_joined", "page_view"),
    event("waitlist_joined", { session: "test", tags, internalTest: true }),
  ]);
  expect(r.totals).toMatchObject({ sessions: 4, waitlistJoined: 2, verified: 1 });
  expect(r.metaAds[0]).toMatchObject({ sessions: 4, waitlistJoined: 2, verified: 1 });
  expect(r.analysis.journey?.ads[0]).toMatchObject({ waitlistOffered: 2, waitlistJoined: 2, emailStarted: 1, codeStarted: 0, verified: 1 });
  expect(r.analysis.journey?.links[0]).toMatchObject({ sessions: 4, waitlistJoined: 2, verified: 1 });
  expect(r.analysis.waitlistSignup).toEqual([{ label: "Joined after seeing the form", eligible: 2, reached: 1 }]);
  expect(r.analysis.signup.map(({ eligible, reached }) => [eligible, reached])).toEqual([[1, 1], [1, 1], [1, 1]]);
  expect(r.analysis.waitlistPaths).toEqual({ afterCheck: 0, direct: 1, example: 0, unknown: 1 });
  expect(r.analysis.baselines[0]).toMatchObject({ browsers: 1, waitlistJoined: 1, verified: 1 });
});

it("flags bounded link results and deduplicates distinct browser sessions in a large sample", () => {
  // Each one scrolls: this many silent arrivals from one source would read as automated.
  const r = report(Array.from({ length: 151 }, (_, i) => ["page_view" as const, "scroll" as const].map(name => event(name, {
    tags: { ad: String(1234567 + i), source: "fb", medium: "paid" }, session: String(i),
  }))).flat());
  expect(r.analysis.journey?.ads).toHaveLength(50);
  expect(r.analysis.journey?.links).toHaveLength(150);
  expect(r.analysis.journey?.limited).toBe(true);
  expect(r.totals.sessions).toBe(151);
});

it("times clean completed journeys and omits ambiguous, failed, preview and reversed sequences", () => {
  const tags = { ad: "120252725164200564", source: "fb" };
  const timed = (session: string, ms: number, extra?: MeasurementEvent["name"]) => {
    const step = (name: MeasurementEvent["name"], elapsed: number) => event(name, { tags, session, at: now - 60000 + elapsed });
    return [step("check_clicked", 0), step("check_started", 50), step("check_completed", 500),
      step("result_visible", ms), ...(extra ? [step(extra, 100)] : [])];
  };
  const row = report([...timed("a", 8600), ...timed("b", 12000), ...timed("c", 7300), ...timed("d", 100),
    ...timed("e", 17000, "check_started"), ...timed("f", 25000, "check_failed"),
    ...timed("g", 6000, "example_preview")]).analysis.journey!.ads[0];
  expect(row.timing).toEqual({ samples: 3, medianMs: 8600, p95Ms: 12000 });
});

it("splits checks by tagged ad revision even on a mixed-format placement", () => {
  const ad = "120252725164200564";
  const base = { ad, source: "ig", medium: "paid_social", placement: "instagram_reels" };
  const tags = [base, { ...base, revision: "v1" }, { ...base, revision: "v2" },
    { ...base, revision: "v2", asset: "video_4x5_v2" }];
  const result = report(tags.map((tags, i) => event("check_completed", { session: String(i), tags })));
  expect(result.analysis.journey?.links).toMatchObject([
    { ad, revision: "Unknown", asset: "Unknown", checks: 1 }, { ad, revision: "v1", asset: "Unknown", checks: 1 },
    { ad, revision: "v2", asset: "Unknown", checks: 1 }, { ad, revision: "v2", asset: "video_4x5_v2", checks: 1 },
  ]);
});
