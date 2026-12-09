/**
 * Power, network and conditions read from the site's own description (spec 2026-12-09, "AI speed-ups", part A). The model
 * only points at words; plain code keeps a code only when exactly one of that fact's phrase lists matches them, and drops
 * anything else without a trace. A phrase that could mean two things gives nothing.
 */
import { describe, expect, it } from "vitest";
import { DESCRIPTION_FACTS, OWN_NEGATIONS, descriptionReadsOf, mergeDescriptionReads, readDescriptionFacts, type DescriptionFact } from "@/lib/descriptionFacts";
import { DESCRIPTION_READ_KEYS, KIND_JOB_FACT_KEYS, SITE_READ_KEYS } from "@/lib/jobFacts";

const read = (fact: DescriptionFact, quote: string, description = quote) =>
  readDescriptionFacts([{ fact, quote }], description).map(item => item.code)[0] ?? null;

describe("the three site facts read from a description", () => {
  it("are read, stored under their own questions, and never in the brief's catalog; floor space is not read", () => {
    expect(SITE_READ_KEYS).toEqual(["power", "network", "conditions"]);
    for (const key of SITE_READ_KEYS) {
      expect(DESCRIPTION_READ_KEYS as readonly string[]).toContain(key);
      expect(DESCRIPTION_FACTS as readonly string[]).toContain(key);
      expect(KIND_JOB_FACT_KEYS).not.toContain(key);
    }
    expect(DESCRIPTION_READ_KEYS as readonly string[]).not.toContain("floorSpace");
    expect(DESCRIPTION_FACTS as readonly string[]).not.toContain("floorSpace");
    expect(read("power", "a standard 120 V outlet by the table")).toBe("wall_outlet");
    expect(readDescriptionFacts([{ fact: "power", quote: "a standard 120 V outlet by the table" }], "a standard 120 V outlet by the table"))
      .toEqual([{ key: "power", code: "wall_outlet", quote: "a standard 120 V outlet by the table" }]);
    expect(readDescriptionFacts([{ fact: "floorSpace", quote: "two parking spaces" }], "We have two parking spaces by the line.")).toEqual([]);
  });

  it.each<[DescriptionFact, string, string]>([
    ["power", "a standard 120 V outlet by the table", "wall_outlet"],
    ["power", "the cell has 480 V three-phase", "higher_voltage"],
    ["power", "120 V outlets and a 240 V drop", "higher_voltage"],
    ["power", "There is no outlet near the packing table", "none_near"],
    ["network", "guest Wi-Fi we can share", "wifi_open"],
    ["network", "No Wi-Fi on the floor, only wired Ethernet", "wired_only"],
    ["network", "the corporate Wi-Fi", "wifi_it"],
    ["network", "no internet in the back room", "none"],
    ["conditions", "in our blast freezer", "cold"],
    ["conditions", "floors hosed every shift", "wet"],
    ["conditions", "the outdoor dock yard, dusty in summer", "hot_dusty_outdoor"],
    ["conditions", "our climate-controlled warehouse", "ordinary"],
  ])("reads %s from %j as %s", (fact, quote, code) => {
    expect(read(fact, quote, `We pack cartons. ${quote}.`)).toBe(code);
  });

  it.each<[DescriptionFact, string]>([
    ["network", "We have Wi-Fi."],
    ["network", "No Wi-Fi on the floor."],
    ["power", "we hope to add 240 V next year"],
    ["network", "We used to have guest Wi-Fi"],
    ["network", "IT will put it on the corporate Wi-Fi once security approves"],
    ["conditions", "Hot kitchen line near the fryers"],
    ["conditions", "Pack frozen meals into cases"],
    ["conditions", "a wash-down cooler"],
    ["power", "Is there a 240 V outlet?"],
    ["power", "We don't know if there is no outlet near the line"],
  ])("reads nothing for %s from %j", (fact, words) => {
    expect(read(fact, words)).toBeNull();
    expect(read(fact, words, `We pack cartons. ${words}`)).toBeNull();
  });

  it("reads nothing from words that are not in the description, or a quote that is in it but not plain in its clause", () => {
    expect(read("power", "480 V three-phase", "The cell has 120 V outlets.")).toBeNull();
    expect(read("conditions", "in our blast freezer", "We pack cartons in the warehouse.")).toBeNull();
    expect(read("network", "guest Wi-Fi", "We used to have guest Wi-Fi.")).toBeNull();
    expect(read("power", "240 V", "Is there a 240 V outlet?")).toBeNull();
    // Another fact's negation in the clause still blocks: only the fact's own value phrases are set aside.
    expect(read("network", "only wired Ethernet", "No Wi-Fi, and we do not have a free port, only wired Ethernet.")).toBeNull();
    // A negation of the fact's own kind outside the quote is not set aside.
    expect(read("power", "120 V outlets", "120 V outlets on the wall and no power at the dock.")).toBeNull();
  });

  it("gives each of the three facts its own negations, and funding none", () => {
    expect(Object.keys(OWN_NEGATIONS).sort()).toEqual(["network", "power"]);
    expect(OWN_NEGATIONS.funding).toBeUndefined();
  });

  it("never overwrites a tapped power, and a power the site removed is not read again", () => {
    const description = "We pack cartons. The cell has 480 V three-phase.";
    const reads = readDescriptionFacts([{ fact: "power", quote: "The cell has 480 V three-phase" }], description);
    expect(reads).toEqual([{ key: "power", code: "higher_voltage", quote: "The cell has 480 V three-phase" }]);
    const now = "2026-12-09T10:00:00.000Z";
    expect(mergeDescriptionReads({ power: "wall_outlet", updatedAtIso: now }, reads, description, now)).toBeNull();
    expect(mergeDescriptionReads({ power: "unsure", updatedAtIso: now }, reads, description, now)).toBeNull();
    expect(mergeDescriptionReads({ removedFromDescription: { power: "The cell has 480 V three-phase" }, updatedAtIso: now }, reads, description, now))
      .toBeNull();
    const merged = mergeDescriptionReads(null, reads, description, now);
    expect(merged).toEqual({ power: "higher_voltage", fromDescription: { power: "The cell has 480 V three-phase" }, updatedAtIso: now });
    // Where the site sees today's readings ("We read"), it appears as the others do.
    expect(descriptionReadsOf(merged)).toEqual(reads);
  });
});
