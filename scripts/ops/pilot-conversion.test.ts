import { describe, expect, it } from "vitest";
import { checkConversion, directCheck, pilot } from "./pilot-conversion";

const rule = { id: "123456789", is_archived: false, last_fired_time: "2026-12-20T09:00:00Z",
  pixel_rule: JSON.stringify({ and: [{ event: { eq: "JobCheckCompleted" } }] }) };
const report = { ...pilot, page_info: { has_next_page: false, total_count: 1 }, custom_conversions: [rule] };

describe("offline pilot conversion proposal", () => {
  it("never falls back to a registration or a button", () => {
    expect(checkConversion({ ...report, custom_conversions: [], page_info: { total_count: 0, has_next_page: false } }).proposal).toBeNull();
    expect(checkConversion(report).proposal).toBeNull();
    expect(checkConversion(report, "987654321").proposal).toBeNull();
  });
  it.each([{ ad_account_id: "98765432" }, { dataset_id: "98765432" }, { page_info: { has_next_page: true, total_count: 1 } },
    { page_info: { has_next_page: false, total_count: 2 } }])("requires full scoped evidence %j", overrides => {
    expect(checkConversion({ ...report, ...overrides }, rule.id).proposal).toBeNull();
  });
  it.each([{ is_archived: true }, { is_archived: undefined }, { last_fired_time: null }, { pixel_rule: "unknown" },
    { pixel_rule: '{"event":{"eq":"CompleteRegistration"}}' },
    { pixel_rule: '{"or":[{"event":{"eq":"JobCheckCompleted"}},{"event":{"eq":"PageView"}}]}' },
    { pixel_rule: '{"event":{"eq":"JobCheckCompleted"},"url":{"contains":"foo"}}' }])("requires a single confirmed event %j", overrides => {
    expect(checkConversion({ ...report, custom_conversions: [{ ...rule, ...overrides }] }, rule.id).proposal).toBeNull();
  });
  it("proposes only the exact confirmed conversion, with no status, budget or targeting fields", () => {
    expect(checkConversion(report, rule.id).proposal).toEqual({
      optimization_goal: "OFFSITE_CONVERSIONS", promoted_object: { custom_conversion_id: rule.id },
    });
  });
});

it("checks the direct website rule against the exact account, event and ad set", () => {
  const promoted_object = { pixel_id: pilot.dataset_id, custom_event_type: "OTHER", pixel_rule: rule.pixel_rule };
  const draft = { account_id: pilot.ad_account_id, id: pilot.adSet, campaign_id: pilot.campaign,
    optimization_goal: "OFFSITE_CONVERSIONS", promoted_object };
  expect(directCheck(draft)).toBe(true);
  expect(directCheck({ ...draft, id: "1234567" })).toBe(false);
  expect(directCheck({ ...draft, optimization_goal: "LINK_CLICKS" })).toBe(false);
  for (const change of [{ pixel_rule: "" }, { pixel_rule: '{"event":{"eq":"PageView"}}' },
    { pixel_id: "12345678" }, { custom_event_type: "COMPLETE_REGISTRATION" }])
    expect(directCheck({ ...draft, promoted_object: { ...promoted_object, ...change } })).toBe(false);
});
