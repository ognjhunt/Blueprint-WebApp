import { expect, it } from "vitest";
import { dailySummary, queryForDay } from "./website-report";

it("reads one bounded UTC day from the measurement collection only", () => {
  const query = queryForDay(86400000);
  expect(query.from).toEqual([{ collectionId: "websiteMeasurements" }]);
  expect(query.limit).toBe(10001);
  expect(query.where.compositeFilter.filters.map(v => v.fieldFilter.value.integerValue)).toEqual(["86400000", "172800000"]);
  expect(query.select.fields.map(f => f.fieldPath)).not.toContain("tags.ref");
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
