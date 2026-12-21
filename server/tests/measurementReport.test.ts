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
      event("email_verified", { at: midnight + 60000 }),
      event("email_verified", { at: midnight + 70000 }),
    ];
    const week = report(events, 7);
    expect(week.totals).toMatchObject({ sessions: 1, views: 2, checks: 1, verified: 1 });
    expect(week.daily.at(-2)).toMatchObject({ sessions: 1, views: 1, checks: 1, verified: 0 });
    expect(week.daily.at(-1)).toEqual(report(events).daily[0]);
    expect(week.daily.at(-1)).toMatchObject({ sessions: 1, views: 1, checks: 0, verified: 1 });
    expect(week.findings[0]).toEqual(report(events).findings[0]);
  });
  it("separates ordered pathways from observed outcomes and groups campaign attribution by session", () => {
    const events = [event("page_view", { tags: { campaign: "test_01", source: "meta", medium: "paid", ad: "123" } }), event("check_started"),
      event("check_completed"), event("check_result"), event("email_requested"), event("email_verified"), event("email_verified"),
      event("job_posted", { session: "other" }), event("post_started", { session: "other" })];
    const r = report(events.reverse());
    expect(r.totals).toMatchObject({ sessions: 2, checks: 1, verified: 1, jobs: 1 });
    expect(r.funnel.find(row => row.label === "Verified email")).toMatchObject({ eligible: 1, reached: 1 });
    expect(r.funnel.find(row => row.label === "Job posting completed")).toMatchObject({ eligible: 0, reached: 0 });
    expect(r.campaigns).toContainEqual({ source: "meta", medium: "paid", campaign: "test_01", ad: "123", sessions: 1, videosSelected: 0, videosUploaded: 0, checks: 1, verified: 1, jobs: 0 });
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
