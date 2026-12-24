import { expect, it, vi } from "vitest";
import { adResultsFor, completedDays, dailySummary, queryForDay } from "./website-report";

const started = vi.hoisted(() => ({ server: false }));
vi.mock("../../client/src/lib/firebaseAdmin", () => { started.server = true; return { dbAdmin: null, storageAdmin: null, authAdmin: null }; });

it("reads one bounded UTC day from the measurement collection only", () => {
  const query = queryForDay(86400000);
  expect(query.from).toEqual([{ collectionId: "websiteMeasurements" }]);
  expect(query.limit).toBe(20001);
  expect(query.where.compositeFilter.filters.map(v => v.fieldFilter.value.integerValue)).toEqual(["86400000", "172920000"]);
  expect(query.select.fields.map(f => f.fieldPath)).toContain("events");
  expect(query.select.fields.map(f => f.fieldPath)).toContain("tags.ref");
  expect(dailySummary([{}], 0).status).toContain("unknown");
});
it("reports a verified session once and strips identifiers and free text", () => {
  const rows = ["page_view", "email_verified", "email_verified"].map((name, i) => ({ document: { fields: {
    id: { stringValue: "unique-" + i }, at: { integerValue: String(200 + i) }, name: { stringValue: name },
    page: { stringValue: "home" }, analytics: { booleanValue: true }, visitor: { stringValue: "private" },
    session: { stringValue: "private" }, email: { stringValue: "private" },
    tags: { mapValue: { fields: { source: { stringValue: "ig" }, ad: { stringValue: "123456789" } } } },
  } } }));
  const result = dailySummary(rows, 0);
  expect(result.totals).toMatchObject({ sessions: 1, verified: 1, views: 1 });
  expect(result.metaAds?.[0]).toMatchObject({ ad: "123456789", verified: 1 });
  expect(JSON.stringify(result)).not.toMatch(/unique-|private|recordings|heatmaps/);
});

it("excludes known QA campaigns before summarizing without exposing the campaign string", () => {
  const rows = ["fullshift_qa_20261222", "another_campaign"].map((tag, i) => ({ document: { fields: {
    id: { stringValue: String(i) }, at: { integerValue: "23" }, name: { stringValue: "email_verified" },
    session: { stringValue: String(i) }, visitor: { stringValue: "browser" }, page: { stringValue: "post" },
    analytics: { booleanValue: true }, tags: { mapValue: { fields: { campaign: { stringValue: tag } } } },
  } } }));
  const report = dailySummary(rows, 0);
  expect(report.totals?.verified).toBe(1);
  expect(report.analysis?.excluded).toBe(1);
  expect(report.analysis?.attribution.campaign.verified).toBe(1);
  expect(JSON.stringify(report)).not.toMatch(/another_campaign|fullshift_qa/);
  expect(dailySummary(rows.slice(0, 1), 0).status).toContain("unknown");
});

it("reports the two completed UTC days and withholds comparisons when a day is missing", async () => {
  const day = 86400000;
  const starts: number[] = [];
  const [today, prior] = await completedDays(day * 3 + 1, async query => {
    const start = Number(query.where.compositeFilter.filters[0].fieldFilter.value.integerValue);
    starts.push(start);
    return (start === day ? ["page_view", "email_verified"] : ["page_view", "waitlist_shown", "waitlist_joined"]).map((name, i) => ({
      document: { fields: { name: { stringValue: name }, page: { stringValue: "home" }, id: { stringValue: String(i) },
        at: { integerValue: String(start + i) }, visitor: { stringValue: "fiction" }, session: { stringValue: "fixture" },
        analytics: { booleanValue: true } } },
    }));
  });
  expect(starts).toEqual([day * 2, day]);
  expect(today.dateUTC).toBe("1970-01-03");
  expect(prior.dateUTC).toBe("1970-01-02");
  expect(today.changeVsPriorDay).toEqual({ sessions: 0, checks: 0, waitlistJoined: 1, verified: -1, unknownSource: 0, suspectedAutomated: 0, internal: 0 });
  expect((await completedDays(day * 3, async () => []))[0].changeVsPriorDay).toBeNull();
});

it("reports optional city completion without projecting the city, email, role or code", () => {
  const fields = queryForDay(0).select.fields.map(field => field.fieldPath);
  expect(fields).toContain("cityProvided");
  for (const key of ["city", "role", "code", "email"]) expect(fields).not.toContain(key);
  const rows = ["verification_started", "email_verified"].map((name, i) => ({ document: { fields: {
    name: { stringValue: name }, id: { stringValue: String(i) }, at: { integerValue: String(200 + i) },
    analytics: { booleanValue: true }, visitor: { stringValue: "visitor" }, session: { stringValue: "visit" },
    page: { stringValue: "post" }, cityProvided: { booleanValue: true }, city: { stringValue: "Plano" },
  } } }));
  const result = dailySummary(rows, 0);
  expect(result.analysis?.signupDetails).toEqual({ cityKnown: 1, withCity: 1, codeStarted: 1, verifiedAfterCode: 1 });
  expect(JSON.stringify(result)).not.toContain("Plano");
});

it("applies the server's retrospective QA classification before daily conversion counts", async () => {
  const now = 3 * 86_400_000;
  const [latest] = await completedDays(now, async query => {
    const start = query.where.compositeFilter.filters[0].fieldFilter.value.integerValue;
    return ["qa", "external"].map(session => ({ document: { fields: {
      id: { stringValue: session }, analytics: { booleanValue: true }, page: { stringValue: "home" },
      name: { stringValue: "check_completed" }, at: { integerValue: start },
      visitor: { stringValue: "browser" }, session: { stringValue: session },
    } } }));
  }, async events => events.map(e => e.session === "qa" ? { ...e, internalTest: true } : e));
  expect(latest.totals).toMatchObject({ sessions: 1, checks: 1 });
  expect(latest.analysis?.excluded).toBe(1);
});

const DAY_MS = 86_400_000;
function visitRows(session: string, at: number, names: string[], extra: Record<string, object> = {}) {
  return names.map((name, i) => ({ document: { fields: { id: { stringValue: session + i }, at: { integerValue: String(at + i) },
    name: { stringValue: name }, page: { stringValue: "home" }, analytics: { booleanValue: true },
    visitor: { stringValue: "v-" + session }, session: { stringValue: session }, ...extra } } }));
}

it("reads why a visit was left out and roughly where the others came from", () => {
  const fields = queryForDay(0).select.fields.map(field => field.fieldPath);
  expect(fields).toEqual(expect.arrayContaining(["internalReason", "origin", "place.country", "place.region", "place.city"]));
  const place = { mapValue: { fields: { country: { stringValue: "US" }, region: { stringValue: "TX" }, city: { stringValue: "Austin" } } } };
  const result = dailySummary([
    ...visitRows("person", 100, ["page_view", "click"], { place }),
    ...visitRows("bot", 200, ["page_view"], { origin: { stringValue: "declared_bot" } }),
    ...visitRows("ours", 300, ["page_view"], { internalTest: { booleanValue: true }, internalReason: { stringValue: "staff_network" } }),
  ], 0);
  expect(result.traffic).toEqual({ human: 1,
    internal: { sessions: 1, reasons: [{ reason: "staff_network", sessions: 1 }] },
    automated: { sessions: 1, reasons: [{ reason: "declared_bot", sessions: 1 }], adTagged: 0 } });
  expect(result.places).toMatchObject([{ country: "US", region: "TX", city: "Austin", sessions: 1 }]);
  expect(result.placesKnown).toBe(1);
  expect(result.placeSource).toBe("IP Geolocation by DB-IP (https://db-ip.com)");
  expect(result.guidance).toContain("not a baseline");
});

it("still prints the traffic split for a day with no likely human visit", () => {
  const result = dailySummary(visitRows("bot", 100, ["page_view"], { origin: { stringValue: "automation" } }), 0);
  expect(result.status).toContain("No likely human visits");
  expect(result.traffic).toMatchObject({ human: 0, automated: { sessions: 1 } });
  expect(result.guidance).toContain("not a baseline");
});

it("confirms paid visits from the ad results entered for exactly that day", async () => {
  const ad = "120252725030760564";
  const tags = { mapValue: { fields: { source: { stringValue: "ig" }, medium: { stringValue: "paid_social" }, ad: { stringValue: ad } } } };
  const asked: number[] = [];
  const [latest, previous] = await completedDays(3 * DAY_MS, async query => {
    const start = Number(query.where.compositeFilter.filters[0].fieldFilter.value.integerValue);
    return [...visitRows("a", start, ["page_view", "click"], { tags }), ...visitRows("b", start + 9, ["page_view", "click"], { tags })];
  }, undefined, async start => {
    asked.push(start);
    return start === 2 * DAY_MS ? [{ ad, cents: 500, revision: 1, outbound: 1 }] : [];
  });
  expect(asked).toEqual([2 * DAY_MS, DAY_MS]);
  expect(latest.paid.rows).toEqual([{ ad, tagged: 2, confirmed: 1, waitingForMeta: 0, notConfirmed: 1 }]);
  expect(previous.paid.rows).toEqual([{ ad, tagged: 2, confirmed: 0, waitingForMeta: 0, notConfirmed: 2 }]);
});

it("reads the ad results of one day without starting the server's own database client", async () => {
  const rows = [{ ad: "120252725030760564", cents: 500, revision: 1, outbound: 1, key: "86400000_172800000", start: 86_400_000, end: 172_800_000, updatedAt: 5 }];
  const asked: unknown[][] = [];
  const query = { where: (...args: unknown[]) => { asked.push(args); return query; }, limit: () => query,
    get: async () => ({ size: rows.length, docs: rows.map(row => ({ data: () => row })) }) };
  const db = { collection: () => query } as unknown as FirebaseFirestore.Firestore;
  expect(await adResultsFor(db)(DAY_MS)).toEqual([{ ad: rows[0].ad, cents: 500, revision: 1, outbound: 1 }]);
  expect(asked).toEqual([["key", "==", "86400000_172800000"]]);
  // That client prints a line of its own, and this report's output is JSON.
  expect(started.server).toBe(false);
});

it("still reports the day when the ad results cannot be read, and says so", async () => {
  const [latest, previous] = await completedDays(3 * DAY_MS, async query => {
    const start = Number(query.where.compositeFilter.filters[0].fieldFilter.value.integerValue);
    return visitRows("a", start, ["page_view", "click"]);
  }, undefined, async start => {
    if (start === 2 * DAY_MS) throw new Error("unavailable");
    return [];
  });
  expect(latest.totals?.sessions).toBe(1);
  expect(latest.paidNote).toBe("Meta's results on file could not be read, so no visit is confirmed for this day.");
  expect(previous.paidNote).toBeUndefined();
});

it("counts a link carrying only ?ref= as an identified source, as the dashboard does", () => {
  const rows = visitRows("outreach", 100, ["page_view"], { tags: { mapValue: { fields: { ref: { stringValue: "newsletter" } } } } });
  // Read as Firestore would, with only the projected fields.
  const fields = queryForDay(0).select.fields.map(field => field.fieldPath);
  const projected = rows.map(({ document }) => ({ document: { fields: { ...document.fields, tags: { mapValue: { fields:
    Object.fromEntries(Object.entries({ ref: { stringValue: "newsletter" } }).filter(([key]) => fields.includes("tags." + key))) } } } } }));
  const result = dailySummary(projected, 0);
  expect(result.analysis?.attribution.other.sessions).toBe(1);
  expect(result.analysis?.attribution.unknown.sessions).toBe(0);
  expect(JSON.stringify(result)).not.toContain("newsletter");
});

// Firestore's REST form of a stored value.
const rest = (value: unknown): any => Array.isArray(value) ? { arrayValue: { values: value.map(rest) } }
  : typeof value === "object" && value ? { mapValue: { fields: Object.fromEntries(Object.entries(value).map(([k, v]) => [k, rest(v)])) } }
  : typeof value === "number" ? { integerValue: String(value) } : typeof value === "boolean" ? { booleanValue: value } : { stringValue: value };

it("reads a flush of several events as it reads single ones, keeping positions out", () => {
  const visit = { visitor: "v", session: "s", page: "home", analytics: true, device: "mobile", tags: { source: "ig" } };
  const events = [{ id: "1", name: "page_view", at: 100, place: { country: "US" } },
    { id: "2", name: "active_time", activeMs: 20000, at: 200 }, { id: "3", name: "click", target: "link", x: 3, y: 4, at: 300 },
    { id: "4", name: "page_view", page: "jobs", at: 400 }, { id: "5", name: "page_view", at: DAY_MS + 100 }];
  const row = (fields: object) => ({ document: { fields: rest(fields).mapValue.fields } });
  const batched = dailySummary([row({ ...visit, at: DAY_MS + 100, events })], 0);
  const single = dailySummary(events.slice(0, 4).map(event => row({ ...visit, ...event })), 0);
  expect(batched).toEqual(single);
  expect(batched.totals).toMatchObject({ sessions: 1, views: 2, activeSeconds: 20, bounced: 0 });
  expect(batched.clicks).toEqual([{ page: "Home", target: "link", count: 1 }]);
  expect(batched.placesKnown).toBe(1);
});
