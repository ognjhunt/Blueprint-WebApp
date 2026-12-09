/**
 * "If it stops" (spec 2026-12-09, "Shared lists"): three optional parts of a company's final terms, each a fixed choice
 * with its own sentence. Unknown codes are dropped, never refused; an object with no part set is dropped.
 */
import { describe, expect, it } from "vitest";
import {
  IF_IT_STOPS_ANSWER, IF_IT_STOPS_LABEL, IF_IT_STOPS_ON_SITE, IF_IT_STOPS_PAY, ifItStopsSentences, ifItStopsText, sanitizeIfItStops,
} from "@/lib/ifItStops";

describe("If it stops", () => {
  it("keeps the known codes only", () => {
    expect(sanitizeIfItStops({ answer: "within_2_hours", onSite: "nope", pay: "unchanged", extra: 1 }))
      .toEqual({ answer: "within_2_hours", pay: "unchanged" });
  });

  it("drops an object with no part set", () => {
    expect(sanitizeIfItStops({})).toBeUndefined();
    expect(sanitizeIfItStops(null)).toBeUndefined();
    expect(sanitizeIfItStops({ answer: "x" })).toBeUndefined();
    expect(sanitizeIfItStops("within_2_hours")).toBeUndefined();
    expect(sanitizeIfItStops([])).toBeUndefined();
  });

  it("joins the sentences in the order answer, on site, pay", () => {
    expect(ifItStopsText({ answer: "within_2_hours", onSite: "remote_only", pay: "not_for_stopped_days" }))
      .toBe("A person answers within 2 hours on working days. Fixed remotely; no visit is promised. The site does not pay for days the robot is stopped.");
    expect(ifItStopsSentences({ pay: "unchanged" })).toEqual(["What the site pays does not change while the robot is stopped."]);
    expect(ifItStopsSentences({ pay: "unchanged", answer: "next_working_day" }))
      .toEqual(["A person answers by the next working day.", "What the site pays does not change while the robot is stopped."]);
  });

  it("keeps the lists word for word", () => {
    expect(IF_IT_STOPS_LABEL).toBe("If it stops");
    expect(IF_IT_STOPS_ANSWER.map(item => [item.code, item.sentence])).toEqual([
      ["within_2_hours", "A person answers within 2 hours on working days."],
      ["same_working_day", "A person answers the same working day."],
      ["next_working_day", "A person answers by the next working day."]]);
    expect(IF_IT_STOPS_ON_SITE.map(item => [item.code, item.sentence])).toEqual([
      ["same_working_day", "On site the same working day."],
      ["next_working_day", "On site by the next working day."],
      ["within_3_working_days", "On site within 3 working days."],
      ["remote_only", "Fixed remotely; no visit is promised."]]);
    expect(IF_IT_STOPS_PAY.map(item => [item.code, item.sentence])).toEqual([
      ["not_for_stopped_days", "The site does not pay for days the robot is stopped."],
      ["unchanged", "What the site pays does not change while the robot is stopped."]]);
  });
});
