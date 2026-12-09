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

// Pre-review fix (owner: "i wouldnt want to ever reduce accuracy"): a phrase that can mean two things reads nothing, and a
// few other spellings of phrases already in the table read as those phrases do.
describe("the site facts' table: two meanings read nothing, other spellings read the same", () => {
  it.each<[DescriptionFact, string]>([
    // 1. "cooler" and "walk-in" alone, and "freezer" naming a thing, are no room.
    ["conditions", "it is cooler by the door"],
    ["conditions", "the water cooler"],
    ["conditions", "walk-in customers"],
    ["conditions", "pack freezer bags into cartons"],
    ["conditions", "totes come out of the cooler"],
    // 2. "outdoor" and "dusty" said of a thing.
    ["conditions", "boxes of outdoor furniture"],
    ["conditions", "outdoor gear"],
    ["conditions", "dusty boxes"],
    ["conditions", "dusty and heavy cartons"],
    // 3. "no power" naming a thing that is not power.
    ["power", "no power cords at all"],
    ["power", "no power tools near the line"],
    ["power", "no power strips by the table"],
  ])("reads nothing for %s from %j", (fact, words) => {
    expect(read(fact, words)).toBeNull();
    expect(read(fact, words, `We pack cartons. ${words}.`)).toBeNull();
  });

  it.each<[DescriptionFact, string, string]>([
    ["conditions", "in the walk-in cooler", "cold"],
    ["conditions", "in our blast freezer", "cold"],
    ["conditions", "a walk-in freezer", "cold"],
    ["conditions", "the walk-in fridge", "cold"],
    ["conditions", "the walk-in refrigerator", "cold"],
    ["conditions", "the outdoor dock yard, dusty in summer", "hot_dusty_outdoor"],
    ["conditions", "the robot works outdoors", "hot_dusty_outdoor"],
    ["conditions", "the shop gets dusty", "hot_dusty_outdoor"],
    ["conditions", "a dusty warehouse", "hot_dusty_outdoor"],
    ["power", "There is no outlet near the packing table", "none_near"],
    ["power", "no power at the dock", "none_near"],
    ["power", "no power outlets by the table", "none_near"],
    ["power", "no electricity near the yard", "none_near"],
    // 5. Volts and phases in their other spellings.
    ["power", "120 volts at the table", "wall_outlet"],
    ["power", "a 120 volt outlet", "wall_outlet"],
    ["power", "a 120-volt outlet", "wall_outlet"],
    ["power", "240 volts at the cell", "higher_voltage"],
    ["power", "a 240-volt drop", "higher_voltage"],
    ["power", "a 480 volt line", "higher_voltage"],
    ["power", "three phase at the cell", "higher_voltage"],
    ["power", "3 phase at the cell", "higher_voltage"],
    // 6.
    ["conditions", "an open air dock", "hot_dusty_outdoor"],
    ["conditions", "an air conditioned room", "ordinary"],
    ["conditions", "we wash down the line", "wet"],
    ["conditions", "between the freezers", "cold"],
    ["conditions", "in the cold rooms", "cold"],
    ["conditions", "in the walk-in coolers", "cold"],
    // 7.
    ["network", "a guest network we can share", "wifi_open"],
    ["network", "the visitor network", "wifi_open"],
    // 4. "no Wi-Fi or Ethernet" is no network at all, never wired only.
    ["network", "No Wi-Fi or Ethernet at the dock", "none"],
    ["network", "no Wi-Fi and no Ethernet", "none"],
    ["network", "no Ethernet or Wi-Fi at the dock", "none"],
    ["network", "No Wi-Fi on the floor, only wired Ethernet", "wired_only"],
  ])("reads %s from %j as %s", (fact, quote, code) => {
    expect(read(fact, quote)).toBe(code);
    expect(read(fact, quote, `We pack cartons. ${quote}.`)).toBe(code);
  });

});

// Fix round 1 (review): the code judged the quoted words almost alone. Each rule here only ever reads less.
describe("the site facts read only what the whole description and the work area agree on", () => {
  /** [fact, description, quote (the whole description when absent)] */
  const NOTHING: Array<[DescriptionFact, string, string?]> = [
    // A. The whole description must agree.
    ["power", "120 V outlets and no power at the dock", "no power at the dock"],
    ["power", "120 V outlets and no power at the dock", "120 V outlets"],
    ["power", "120 V outlets and no power at the dock"],
    ["power", "no outlet near the table but 240 V at the cell", "240 V at the cell"],
    ["power", "no outlet near the table but 240 V at the cell", "no outlet near the table"],
    ["conditions", "Totes come from the freezer; the robot is in the ambient warehouse", "the robot is in the ambient warehouse"],
    ["conditions", "Totes come from the freezer; the robot is in the ambient warehouse", "Totes come from the freezer"],
    ["conditions", "Totes come from the freezer. The robot is in the ambient warehouse.", "The robot is in the ambient warehouse"],
    ["conditions", "a wash-down cooler"],
    ["conditions", "the walk-in cooler is next door, the work is in the dry room, hosed nightly", "hosed nightly"],
    ["conditions", "The dock is outdoors but the robot works inside"],
    ["conditions", "The dock is outdoors but the robot works inside", "The dock is outdoors"],
    ["conditions", "outdoor dock in summer, indoors in winter", "outdoor dock in summer"],
    ["conditions", "outdoors is where the trucks wait; the robot stays inside", "outdoors is where the trucks wait"],
    ["network", "guest network for visitors, IT must approve anything else", "guest network for visitors"],
    ["network", "guest network for visitors, IT must approve anything else"],
    // B. Wanting is not having.
    ["power", "The robot arm we looked at needs 240 V"],
    ["power", "We'd like 240 V at the cell"],
    ["power", "The robot requires 480 V"],
    ["power", "240 V should be added"],
    ["network", "We want guest Wi-Fi for the robot"],
    ["conditions", "the robot needs a freezer"],
    ["power", "The cell needs 240 V to be run to it"],
    ["power", "240 V would have to be installed"],
    ["power", "the old robot needed 480 V"],
    // C. "No network" before a word for a thing.
    ["network", "We have no network issues"],
    ["network", "no network drops to add"],
    ["network", "no internet outages"],
    ["network", "We have no Wi-Fi problems; Ethernet everywhere"],
    ["network", "We have no Wi-Fi problems; Ethernet everywhere", "Ethernet everywhere"],
    ["network", "no Wi-Fi dead spots and Ethernet at every station"],
    // D. Where the work is.
    ["network", "corporate office is in Ohio; Wi-Fi is fine"],
    ["network", "corporate office is in Ohio, Wi-Fi is fine"],
    ["network", "secured cage, Wi-Fi works there"],
    ["network", "Secured pallets go to the dock and there is Wi-Fi in the warehouse"],
    ["network", "Our corporate IT team runs the Wi-Fi"],
    ["conditions", "next to the freezer section of the store"],
    ["conditions", "Restock the freezer aisle at night"],
    ["conditions", "freezer-safe labels"],
    ["conditions", "Fill freezer-grade bags with ice"],
    ["conditions", "Pack freezer pops into cartons"],
    ["conditions", "cartons coming out of the blast freezer tunnel into cases in the packing room"],
    ["conditions", "Kitting in the back room next to the walk-in cooler"],
    ["conditions", "cold storage boxes"],
    ["conditions", "We are a cold storage company and the robot works in the office mailroom"],
    ["power", "120 V outlets every ten feet, 480 V only in the machine shop next door", "480 V only in the machine shop next door"],
    ["power", "120 V outlets every ten feet, 480 V only in the machine shop next door", "120 V outlets every ten feet"],
    ["power", "120 V outlets every ten feet, 480 V only in the machine shop next door"],
    ["network", "Public Wi-Fi only in the lobby, the laundry has none"],
    ["network", "Public Wi-Fi only in the lobby, the laundry has none", "Public Wi-Fi only in the lobby"],
    // E. Small guards.
    ["network", "the guest Wi-Fi is being removed"],
    ["network", "Guest Wi-Fi is blocked for devices"],
    ["power", "We sell 240 V welders; the robot restocks shelves", "We sell 240 V welders"],
    ["power", "Restock shelves of 12 V batteries and 120 V extension cords"],
    ["power", "normal outlet covers"],
    ["conditions", "climate-controlled trucks"],
    ["conditions", "wet floor signs go in the closet"],
    ["conditions", "open-air market stock"],
  ];
  it.each(NOTHING.map(([fact, description, quote]): [DescriptionFact, string, string] => [fact, description, quote ?? description]))(
    "reads nothing for %s in %j (quote %j)", (fact, description, quote) => {
    expect(read(fact, quote, description)).toBeNull();
  });

  const STILL: Array<[DescriptionFact, string, string, string?]> = [
    ["power", "120 V outlets and a 240 V drop", "higher_voltage"],
    ["power", "The CNC machines run on 480 V three-phase at the cell", "higher_voltage"],
    ["power", "The robot charges from a normal wall outlet", "wall_outlet"],
    ["network", "No Wi-Fi on the floor, only wired Ethernet", "wired_only"],
    ["network", "No Wi-Fi or Ethernet at the dock", "none"],
    ["network", "no network there", "none"],
    ["network", "the corporate Wi-Fi", "wifi_it"],
    ["network", "Wi-Fi is IT-managed", "wifi_it"],
    ["conditions", "in our blast freezer", "cold"],
    ["conditions", "tray picking in the freezer", "cold"],
    ["conditions", "in the walk-in cooler", "cold"],
    ["conditions", "inside our cold storage warehouse", "cold"],
    ["conditions", "our climate-controlled warehouse", "ordinary"],
  ];
  it.each(STILL)("still reads %s in %j as %s", (fact, description, code, quote) => {
    expect(read(fact, quote ?? description, description)).toBe(code);
  });
});
