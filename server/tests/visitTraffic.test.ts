import { describe, expect, it } from "vitest";
import { buildMeasurementReport } from "../utils/measurementReport";
import type { MeasurementEvent } from "../../client/src/lib/measurementContract";
import { storedEvents } from "../utils/measurementRows";
import { packingAd, pilotCampaign, shelfAd, stackingAd, towelAd } from "../../client/src/lib/paidSource";

const DEC_23 = Date.UTC(2026, 11, 23, 18);
const minute = 60_000;
let nextId = 0;
const tags = (ad: string = stackingAd, extra: MeasurementEvent["tags"] = {}) =>
  ({ source: "fb", medium: "paid_social", campaign: pilotCampaign, ad, placement: "facebook_mobile_feed", ...extra });
type Step = MeasurementEvent["name"] | [MeasurementEvent["name"], Partial<MeasurementEvent>];
function visit(session: string, at: number, steps: Step[], shared: Partial<MeasurementEvent> = {}): MeasurementEvent[] {
  return steps.map((step, i) => {
    const [name, extra] = typeof step === "string" ? [step, {}] : step;
    return { id: String(++nextId), analytics: true, marketing: false, replay: false, visitor: "v-" + session, session,
      at: at + i, name, page: "home" as const, device: "mobile" as const, ...shared, ...extra };
  });
}
const active = (activeMs: number): Step => ["active_time", { activeMs }];
const report = (events: MeasurementEvent[], extra: Partial<Parameters<typeof buildMeasurementReport>[0]> = {}) =>
  buildMeasurementReport({ events, truncated: false, days: 1, now: DEC_23 + 3 * 3600_000, ...extra });

/** The shape of December 23: an ad that had never delivered, and 101 tagged arrivals. */
function december23() {
  const burst = Array.from({ length: 101 }, (_, i) => visit("burst-" + i, DEC_23 + i * 12_000,
    i < 81 ? ["page_view", active(400)] : ["page_view", active(4000)], { tags: tags() }));
  const ours = Array.from({ length: 34 }, (_, i) => visit("ours-" + i, DEC_23 + i * 30_000,
    ["page_view", "job_typing"], { tags: tags(), internalTest: true }));
  const people = [
    visit("in-rush-typed", DEC_23 + 5 * minute, ["page_view", active(20_000), "job_typing", "check_clicked", "check_completed"], { tags: tags() }),
    visit("in-rush-scrolled", DEC_23 + 8 * minute, ["page_view", ["scroll", { depth: 50 }]], { tags: tags() }),
    visit("later-reader", DEC_23 + 90 * minute, ["page_view", active(30_000)], { tags: tags() }),
    visit("direct", DEC_23 + 100 * minute, ["page_view", "waitlist_joined"]),
  ];
  return [...burst, ...ours, ...people].flat();
}

describe("who visited", () => {
  it("counts the people on December 23, names the burst and confirms no paid visit", () => {
    const r = report(december23());
    expect(r.traffic).toEqual({ human: 4,
      internal: { sessions: 34, reasons: [{ reason: "staff_test", sessions: 34 }] },
      automated: { sessions: 101, reasons: [{ reason: "burst", sessions: 101 }], adTagged: 101 } });
    expect(r.totals).toMatchObject({ sessions: 4, visitors: 4, views: 4, checks: 1, waitlistJoined: 1, bounced: 1 });
    expect(r.analysis.excluded).toBe(34);
    expect(r.metaAds).toMatchObject([{ ad: stackingAd, sessions: 3 }]);
    expect(r.analysis.journey!.ads[0].sessions).toBe(3);
    expect(r.daily[0]).toMatchObject({ sessions: 4, views: 4 });
    expect(r.paid.rows).toEqual([{ ad: stackingAd, tagged: 3, confirmed: 0, waitingForMeta: 0, notConfirmed: 3 }]);
  });
  it("counts twelve people who arrive from one ad within half an hour as people", () => {
    const events = Array.from({ length: 12 }, (_, i) => visit("person-" + i, DEC_23 + i * 2 * minute, [
      ["page_view", "job_typing"],
      ["page_view", ["scroll", { depth: 25 }]],
      ["page_view", active(15_000)],
    ][i % 3] as Step[], { tags: tags() })).flat();
    expect(report(events).traffic).toMatchObject({ human: 12, automated: { sessions: 0 } });
  });
  it("needs ten arrivals from one source and placement in thirty minutes, half of them empty", () => {
    const rush = (count: number, empty: number, gap = minute, extra = (_i: number) => tags()) =>
      report(Array.from({ length: count }, (_, i) => visit("s" + i, DEC_23 + i * gap,
        ["page_view", active(i < empty ? 200 : 5000)], { tags: extra(i) })).flat()).traffic.automated.sessions;
    expect(rush(10, 5)).toBe(10);
    expect(rush(9, 9)).toBe(0);
    expect(rush(10, 4)).toBe(0);
    expect(rush(12, 12, 4 * minute)).toBe(0);
    expect(rush(12, 12, minute, i => tags(stackingAd, { placement: i % 2 ? "instagram_feed" : "facebook_feed" }))).toBe(0);
    expect(rush(12, 12, minute, i => tags(stackingAd, { source: i % 2 ? "ig" : "fb" }))).toBe(0);
    // A rush of untagged visits says nothing about an ad.
    expect(rush(20, 20, minute, () => ({}) as ReturnType<typeof tags>)).toBe(0);
  });
  it("finds the same rush whether people arrive before it or after it", () => {
    const rush = (from: number) => Array.from({ length: 12 }, (_, i) => visit("rush-" + i, from + i * 20_000, ["page_view"],
      { tags: tags([stackingAd, packingAd, shelfAd][i % 3]) })).flat();
    const people = (from: number) => Array.from({ length: 14 }, (_, i) => visit("person-" + i, from + i * minute,
      ["page_view", active(9000), "click"], { tags: tags() })).flat();
    for (const events of [[...rush(DEC_23), ...people(DEC_23 + 5 * minute)], [...people(DEC_23), ...rush(DEC_23 + 15 * minute)]])
      expect(report(events).traffic).toMatchObject({ human: 14, automated: { sessions: 12, reasons: [{ reason: "burst", sessions: 12 }] } });
  });
  it("keeps the quiet readers who arrive while Meta checks the same ad", () => {
    const checks = Array.from({ length: 40 }, (_, i) => visit("check-" + i, DEC_23 + i * 20_000, ["page_view"], { tags: tags(), origin: "meta_network" }));
    const crawls = Array.from({ length: 10 }, (_, i) => visit("crawl-" + i, DEC_23 + i * 30_000, ["page_view"], { tags: tags(), origin: "cloud_network" }));
    const readers = Array.from({ length: 5 }, (_, i) => visit("reader-" + i, DEC_23 + i * minute, ["page_view", active(25_000)], { tags: tags() }));
    expect(report([...checks, ...crawls, ...readers].flat()).traffic).toMatchObject({ human: 5,
      automated: { sessions: 50, reasons: [{ reason: "meta_network", sessions: 40 }, { reason: "cloud_network", sessions: 10 }] } });
  });
  it("names what each sender was, and keeps a data center visitor who did something", () => {
    const r = report([
      ...visit("bot", DEC_23, ["page_view", "job_typing"], { origin: "declared_bot" }),
      ...visit("script", DEC_23 + 1, ["page_view"], { origin: "automation" }),
      ...visit("preview", DEC_23 + 2, ["page_view"], { origin: "meta_network" }),
      ...visit("crawler", DEC_23 + 3, ["page_view", active(9000)], { origin: "cloud_network" }),
      ...visit("vpn", DEC_23 + 4, ["page_view", "click"], { origin: "cloud_network" }),
      ...visit("phone", DEC_23 + 5, ["page_view"], { internalTest: true, internalReason: "staff_network" }),
      ...visit("laptop", DEC_23 + 6, ["page_view"], { internalTest: true, internalReason: "staff_browser" }),
      ...visit("preview-site", DEC_23 + 7, ["page_view"], { internalTest: true, internalReason: "not_live_site", origin: "automation" }),
      ...visit("later-marked", DEC_23 + 8, ["page_view", ["job_typing", { internalTest: true, internalReason: "staff_browser" }]]),
    ]);
    expect(r.traffic.human).toBe(1);
    expect(r.traffic.internal).toEqual({ sessions: 4, reasons: [{ reason: "staff_browser", sessions: 2 },
      { reason: "staff_network", sessions: 1 }, { reason: "not_live_site", sessions: 1 }] });
    expect(r.traffic.automated.sessions).toBe(4);
    expect(r.traffic.automated.reasons).toEqual(expect.arrayContaining([{ reason: "declared_bot", sessions: 1 },
      { reason: "automation", sessions: 1 }, { reason: "meta_network", sessions: 1 }, { reason: "cloud_network", sessions: 1 }]));
    expect(r.totals.sessions).toBe(1);
    expect(r.interactions.find(row => row.label === "Typed a job description")!.sessions).toBe(0);
  });
  it("says so when every visit was left out", () => {
    const r = report(visit("bot", DEC_23, ["page_view"], { origin: "declared_bot" }));
    expect(r.findings).toEqual(["No likely human visits in this window. 1 suspected automated and 0 internal sessions were left out."]);
  });
});

describe("where people came from", () => {
  it("groups likely human visits by place and counts those without one", () => {
    const austin = { country: "US", region: "TX", city: "Austin" };
    const r = report([
      ...visit("a", DEC_23, ["page_view", "check_completed"], { place: austin }),
      ...visit("b", DEC_23 + 1, ["page_view", "waitlist_joined"], { place: austin }),
      ...visit("c", DEC_23 + 2, ["page_view"], { place: { country: "CA" } }),
      ...visit("d", DEC_23 + 3, ["page_view"]),
      ...visit("bot", DEC_23 + 4, ["page_view"], { origin: "declared_bot", place: { country: "IE" } }),
    ]);
    expect(r.placesKnown).toBe(3);
    expect(r.places).toHaveLength(3);
    expect(r.places[0]).toMatchObject({ ...austin, sessions: 2, checks: 1, waitlistJoined: 1 });
    expect(r.places).toContainEqual(expect.objectContaining({ country: "CA", region: "Unknown", city: "Unknown", sessions: 1 }));
    expect(r.places).toContainEqual(expect.objectContaining({ country: "Unknown", city: "Unknown", sessions: 1 }));
  });
  it("lists at most fifty places", () => {
    const r = report(Array.from({ length: 60 }, (_, i) => visit("p" + i, DEC_23 + i, ["page_view"], { place: { city: "City " + i } })).flat());
    expect(r.places).toHaveLength(50);
    expect(r.placesKnown).toBe(60);
  });
});

describe("paid visits", () => {
  const during = Date.parse("2027-01-05T12:00:00-06:00");
  const arrivals = (ad: string, count: number, at = during, extra: MeasurementEvent["tags"] = {}) =>
    Array.from({ length: count }, (_, i) => visit(ad + "-" + at + "-" + i + (extra?.medium ?? ""), at + i * minute * 5,
      ["page_view", "job_typing"], { tags: tags(ad, extra) })).flat();
  const paid = (events: MeasurementEvent[], results?: Parameters<typeof buildMeasurementReport>[0]["results"]) =>
    buildMeasurementReport({ events, truncated: false, days: 30, now: Date.parse("2027-01-12T00:00:00Z"), results }).paid;
  const row = (ad: string, tagged: number, confirmed: number, waitingForMeta: number, notConfirmed: number) =>
    ({ ad, tagged, confirmed, waitingForMeta, notConfirmed });

  it("states the schedule on file", () => {
    expect(paid([]).schedule).toEqual({ from: Date.parse("2027-01-05T02:04:00Z"), until: Date.parse("2027-01-12T02:04:00Z"),
      label: "Jan 4, 2027, 8:04 PM to Jan 11, 2027, 8:04 PM Central time" });
  });
  it("waits for Meta inside the schedule and confirms nothing outside it", () => {
    const events = [...arrivals(stackingAd, 3), ...arrivals(stackingAd, 2, Date.parse("2027-01-04T20:00:00-06:00") - 3600_000),
      ...arrivals(towelAd, 1), ...arrivals(packingAd, 2, during, { medium: "social" })];
    expect(paid(events).rows).toEqual([row(stackingAd, 5, 0, 3, 2), row(towelAd, 1, 0, 0, 1)]);
  });
  it("confirms up to Meta's own count for the ad, whatever the schedule says", () => {
    const events = [...arrivals(stackingAd, 4), ...arrivals(packingAd, 2), ...arrivals(shelfAd, 2), ...arrivals(towelAd, 2)];
    const results = [
      { ad: stackingAd, cents: 100, revision: 1, outbound: 3, landings: 9 },
      { ad: packingAd, cents: 100, revision: 1, landings: 5 },
      { ad: shelfAd, cents: 100, revision: 1 },
      { ad: towelAd, cents: 100, revision: 1, outbound: 0, landings: 0 },
    ];
    expect(paid(events, results).rows).toEqual(expect.arrayContaining([row(stackingAd, 4, 3, 0, 1),
      row(packingAd, 2, 2, 0, 0), row(shelfAd, 2, 0, 2, 0), row(towelAd, 2, 0, 0, 2)]));
  });
  it("lists at most fifty ads, whatever tags a link carries", () => {
    const events = Array.from({ length: 60 }, (_, i) => arrivals(String(1234567 + i), 1)).flat();
    expect(paid([...events, ...arrivals(stackingAd, 2)]).rows).toHaveLength(50);
    expect(paid([...events, ...arrivals(stackingAd, 2)]).rows[0]).toEqual(row(stackingAd, 2, 0, 2, 0));
  });
});

describe("December 23 in either stored shape", () => {
  // 101 tagged arrivals in 21 minutes: 81 left within a second, ten stayed and did nothing, ten read, pressed and checked.
  const arrivals = Array.from({ length: 101 }, (_, i) => {
    const visit = { analytics: true, marketing: false, replay: false, page: "home" as const, visitor: "v" + i, session: "s" + i,
      returning: false, device: "mobile" as const, tags: tags(stackingAd, { placement: "facebook_mobile_feed" }) };
    return { visit, at: DEC_23 + i * 12_000, beats: i < 81 ? [400, 400] : [15000, 15000, 4000], acts: i >= 91 };
  });
  const total = (beats: number[]) => beats.reduce((sum, ms) => sum + ms, 0);
  const outcome = (name: string, at: number, i: number, visit: object) => ({ ...visit, id: i + name, name, at });
  // As the old pages sent it: every beat, scroll step and click its own document.
  const single = ({ visit, at, beats, acts }: typeof arrivals[number], i: number) => [
    { ...visit, id: i + "p", name: "page_view", at },
    ...beats.map((activeMs, n) => ({ ...visit, id: i + "a" + n, name: "active_time", activeMs, at: at + 100 + n })),
    ...(acts ? [{ ...visit, id: i + "s1", name: "scroll", depth: 25, at: at + 150 }, { ...visit, id: i + "s2", name: "scroll", depth: 75, at: at + 160 },
      { ...visit, id: i + "c", name: "click", target: "link", at: at + 200 }, outcome("check_clicked", at + 300, i, visit),
      outcome("check_started", at + 310, i, visit), outcome("check_completed", at + 900, i, visit), outcome("result_visible", at + 1000, i, visit)] : []),
  ];
  // As the pages send it now: the view at once, then a flush with the time summed and the deepest scroll. Steps take the
  // queue with them. The server's own outcomes are still one document each.
  const batched = ({ visit, at, beats, acts }: typeof arrivals[number], i: number) => [
    { ...visit, at, events: [{ id: i + "p", name: "page_view", at }] },
    { ...visit, at: at + (acts ? 300 : 102), events: [
      { id: i + "a", name: "active_time", activeMs: total(beats), at: at + 102 },
      ...(acts ? [{ id: i + "s", name: "scroll", depth: 75, at: at + 160 }, { id: i + "c", name: "click", target: "link", at: at + 200 },
        { id: i + "k", name: "check_clicked", at: at + 300 }] : []),
    ] },
    ...(acts ? [outcome("check_started", at + 310, i, visit), outcome("check_completed", at + 900, i, visit),
      { ...visit, at: at + 1000, events: [{ id: i + "v", name: "result_visible", at: at + 1000 }] }] : []),
  ];
  const read = (rows: object[]) => report(rows.flatMap(row => storedEvents(row as Record<string, unknown>)));

  it("gives the same report for the same behaviour, alone or side by side", () => {
    const old = read(arrivals.flatMap(single));
    expect(old.traffic).toEqual({ human: 10, internal: { sessions: 0, reasons: [] },
      automated: { sessions: 91, reasons: [{ reason: "burst", sessions: 91 }], adTagged: 91 } });
    expect(old.totals).toMatchObject({ sessions: 10, checks: 10, activeSeconds: 340 });
    expect(old.analysis.journey?.ads[0].timing).toEqual({ samples: 10, medianMs: 700, p95Ms: 700 });
    expect(read(arrivals.flatMap(batched))).toEqual(old);
    // Tabs opened before the release keep sending single events beside the new flushes.
    expect(read(arrivals.flatMap((arrival, i) => i % 2 ? single(arrival, i) : batched(arrival, i)))).toEqual(old);
  });

  it("still sees a rush of ten when each visit's second is split over two flushes", () => {
    const split = (ms: number) => arrivals.slice(0, 10).flatMap(({ visit, at }, i) => [
      { ...visit, at, events: [{ id: i + "p", name: "page_view", at }, { id: i + "a", name: "active_time", activeMs: 500, at }] },
      { ...visit, at: at + 60000, events: [{ id: i + "b", name: "active_time", activeMs: ms, at: at + 60000 }] },
    ]);
    expect(read(split(499)).traffic).toMatchObject({ human: 0, automated: { sessions: 10 } });
    expect(read(split(500)).traffic).toMatchObject({ human: 10, automated: { sessions: 0 } });
  });
});
