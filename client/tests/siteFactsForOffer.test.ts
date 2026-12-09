import { describe, expect, it } from "vitest";
import { siteHasForOffer } from "@/lib/siteFactsForOffer";
import { SITE_PROVIDES, SITE_PROVIDES_LABELS } from "@/lib/pilotOffers";

// Spec 2026-12-09, "A site's record": the offer line says which things the offer asks the site for the site says it has.
describe("siteHasForOffer", () => {
  it("reads floor space, power and Wi-Fi from the space answers, and leaves out what no answer covers", () => {
    const result = siteHasForOffer([...SITE_PROVIDES], { floorSpace: "parking_space", power: "none_near", network: "unsure" });
    expect(result).toEqual([
      { item: "floor_space", label: SITE_PROVIDES_LABELS.floor_space, has: "has" },
      { item: "power", label: SITE_PROVIDES_LABELS.power, has: "has_not" },
      { item: "wifi", label: SITE_PROVIDES_LABELS.wifi, has: "not_sure" },
    ]);
    expect(result.some(entry => entry.item === "loading_access")).toBe(false);
  });

  it("counts each answer that means the site has it", () => {
    const has = (facts: Record<string, unknown>) => siteHasForOffer(["floor_space", "power", "wifi"], facts).map(entry => entry.has);
    expect(has({ floorSpace: "two_parking_spaces", power: "higher_voltage", network: "wifi_it" })).toEqual(["has", "has", "has"]);
    expect(has({ floorSpace: "more", power: "wall_outlet", network: "wifi_open" })).toEqual(["has", "has", "has"]);
    expect(has({ floorSpace: "under_parking_space", power: "none_near", network: "wired_only" })).toEqual(["has_not", "has_not", "has_not"]);
    expect(has({ network: "none" })).toEqual(["not_sure", "not_sure", "has_not"]);
    // An unknown code is no answer.
    expect(has({ floorSpace: "a lot", power: "unsure" })).toEqual(["not_sure", "not_sure", "not_sure"]);
  });

  it("leaves out an item no fact answers and anything unknown, and gives nothing for an empty list", () => {
    expect(siteHasForOffer(["a_person", "storage", "sample_items", "loading_access", "robot_arm"], { floorSpace: "more" })).toEqual([]);
    expect(siteHasForOffer([], { floorSpace: "more", power: "wall_outlet", network: "wifi_open" })).toEqual([]);
    expect(siteHasForOffer(["power"], {})).toEqual([{ item: "power", label: "Power", has: "not_sure" }]);
  });
});
