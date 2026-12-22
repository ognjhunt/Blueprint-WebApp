// @vitest-environment node
/**
 * The rules that take contact details and places out of a site's words, read from both sides at once: an ordinary job
 * sentence is neither held nor cut, and a phone number, an address or an access code written another common way is.
 * Each list was written against the other: a rule that lets the first through must still stop the second.
 */
import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

vi.mock("../../client/src/lib/firebaseAdmin", () => ({ default: {}, dbAdmin: {}, authAdmin: null, storageAdmin: null }));
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

const { describedJobSentenceHold, describedJobWordsForCompany } = await import("../utils/describedJob");
const { siteWordsDeterministic } = await import("../utils/freeTextScreening");
const { containsContactDetails, removeContactDetails, removeIdentifyingDetails } = await import("../../client/src/lib/contactRedaction");

const none = { names: [], addresses: [], contacts: [] };

/** Ordinary job sentences, by the rule each one met. */
const ORDINARY: Record<string, string[]> = {
  "shift hours, part and lot numbers, barcodes": [
    "Shift is 0600-1430, 5 days.",
    "Two shifts, 0600-1430 and 1430-2300.",
    "Hours are 0600 – 1430 5 days a week.",
    "Part number 100-200-3000.",
    "Parts numbered 12345-678-90 go left.",
    "Part 612-345-6789-01 goes in the bin.",
    "Lot 2026-11-1203 ships first.",
    "Scan UPC 012345678905 and place in tote.",
    "The case label 00012345678905 faces out.",
    "Order numbers look like 4000123456.",
    "The oven runs at 38.500 39.250 F.",
  ],
  "models, products and parts with a street word in them": [
    "Tend 2 Haas ST-20 lathes.",
    "Tend 3 Haas ST lathes all day.",
    "Assemble 300 Direct Drive motors a day.",
    "Pack 50 Hard Drive trays per hour.",
    "Pack 40 Solid State Drive boxes.",
    "Load a 5 Axis Drive housing.",
    "Restock 12 Food Court tables.",
    "Clean the 200 seat Food Court each night.",
    "Stack 24 Diet Dr Pepper cases per layer.",
    "Move 20 Square D breakers.",
    "Bend 80 aluminum street signs a day.",
    "Weld 15 cast iron street lamp bases a week.",
    "Load 60 heavy duty highway guardrails.",
  ],
  "goods with a street word in them, in lower case": [
    "Assemble 200 mountain road bikes per week.",
    "Paint 100 temporary road signs.",
    "Move 5 asphalt road cones.",
    "Load 20 steel road plates.",
    "Pack 12 gravel road tires a day.",
    "Stack 30 plastic road barriers.",
  ],
  "sizes and settings": [
    "Deburr 0.875, 1.250 and 1.500 inch shafts.",
    "Sort pins of 0.125 0.250 0.375 inch.",
    "We grind to 0.001, 0.002 tolerance.",
    "Load at 12.500, 25.000 and 50.000 kg settings.",
    "Shift the part by 0.250, -0.125 each pass.",
  ],
  "angles and counts": [
    "Rotate the part 90° E.",
    "Weld at 45° N side.",
    "Boxes come in packs x250.",
    "Pack x1000 units daily.",
    "Move x100 boxes per shift.",
    "Use extension 10 poles.",
    "Fit pipe extension 24 pieces.",
  ],
  "figures joined by a slash": [
    "We run 24/7.",
    "Wire the 110/220 V plugs.",
    "Fit the 3/4-10 bolts.",
    "Start on 12/11/2026.",
    "Start on 2026/11/12.",
    "Move 1/2 pallet at a time.",
    "Rows 100/200/300/400 only.",
    "Motors run at 480/277/120 V.",
    "Scan SKU 5550199 first.",
    "Reach 1200000 cycles a year.",
  ],
};

describe("an ordinary job sentence is neither held nor cut", () => {
  for (const [rule, sentences] of Object.entries(ORDINARY)) it.each(sentences)(`${rule}: %s`, sentence => {
    expect(describedJobSentenceHold(sentence)).toBeNull();
    expect(siteWordsDeterministic(sentence, none)).toBe(sentence.normalize("NFKC"));
  });
});

/** Details that hold the sentence, each close to one of the sentences above. */
const DETAILS: Record<string, string[]> = {
  "a phone number": [
    "Call 0600-1430 for the layout.",
    "Call 415-555-0199.",
    "To order 415-555-0199.",
    "For parts 512-555-0142.",
    "Part number 512-555-0142.",
    "Order at 020 7946 0958.",
    "Our number is 2123-0456.",
    "Orders: 461-0721 and ask for Dana.",
    "Orders: 8213 0141 for the layout.",
    "Parts: 612 345 678.",
    "Order number 555-0199.",
    "Stack cartons. Call 415/555-0199.",
    "Stack cartons, 415/555-0199.",
    "Stack cartons, 415/555/0199.",
    "Stack cartons. 0171/1234567",
    "Stack cartons. Tel. 089/1234567",
    "Stack cartons. 01/23/45/67/89",
    "Stack cartons. Call 612345678.",
    "Stack cartons. Call 5550199 for the dock.",
    "Stack cartons. Call Dana on 5550199.",
    // A labelled number with a figure after it: the figure is not a part of it.
    "Order 415-555-0199 5 days a week.",
    "Part number 415 555 0199 3 shifts.",
    "Orders: 555-0199 12 hours a day.",
    "Lot 4155550199 5 days a week.",
  ],
  "a street address": [
    "Stack cartons at 1200 Main Street burgers.",
    "12 Hilltop Drive receives pallets.",
    "Our dock, 12 Hilltop Drive, takes trailers.",
    "The dock at 12 Elm Street receives pallets.",
    "Clean 12 Elm Street offices.",
    "Clean 12 Hilltop Drive offices.",
    "Trucks use 554 Old Post Way entrance.",
    "Load 2321 Mill Road trucks.",
    "Unload 2228 Mill Boulevard dock doors.",
    "Move 633 Airport Rd receives pallets.",
    "Pack 3165 Warehouse Way orders.",
    "Move 9278 mill road trailers.",
    "Pack 12 Elm Street, Springfield, IL 62704 orders.",
    "Load 40 crates for 12 Sunset Dr Austin.",
    "Stack cartons at 5 Mill Place.",
    "Unload trucks at 15 mill road every morning.",
    "We are 15 mill road in town.",
    "Stack cartons at 15 mill road bays.",
    "Stack cartons at 4312 FM 1960.",
    "Stack cartons at one market street.",
    "One Market Street is our dock.",
    // Handled at an address, not goods with a street word in them: whatever thing follows, only known goods are goods.
    "Paint 12 elm street exterior walls every morning.",
    "Paint 12 Elm Street exterior walls every morning.",
    "Load 30 main st pallets each hour.",
    "Load 30 Main St pallets each hour.",
    "Load 12 Main ST pallets each hour.",
    "Move 450 commerce road inventory to the back.",
    "Paint 12 Hilltop Drive exterior walls.",
    "Pack 88 Pine Court groceries.",
    "Pick 7 Garden Way mail each day.",
    "Load 12 Main St-2 freight.",
    "Make 60 Main Street burgers an hour.",
    "Pack 20 Park Avenue gift sets.",
    "Sort 450 loading dock road mail.",
    "Weld 12 Elm Street signs.",
    "Stack 30 orange road barriers.",
    "Sort 450 Direct Drive mail.",
    "Load 12 Food Court pallets.",
    "Weld 12 elm street signs.",
    "Paint 12 mountain road walls.",
    "Stack cartons at one market street bays.",
  ],
  "a precise place": [
    "Stack cartons at the dock at 39.782, -89.650.",
    "Stack cartons at the dock at 39.782 N 89.650 W",
    "Stack cartons at the dock at 39.782, 89.650",
    "Stack cartons at the dock at 39.7817 89.6501",
    "Stack cartons at 39° 46' N 89° 39' W",
    "Stack cartons at 39.78° N, 89.65° W",
    "The dock at 39.782 89.650 in the yard.",
    "The dock at 39.78172 89.65012 in the yard.",
    "The dock at 39.7817, -89.6501 and 3 more.",
  ],
  "an extension": [
    "Ask Dana x4471 about the boxes.",
    "Ring extension 12 at the desk.",
    "Ring ext 12.",
    "Extension 447 has the details.",
    "Dana extension 44 has the details.",
    "Call x4471 orders desk.",
    "Dana x4471 units and pallets.",
    "Dispatch ext 4471 orders and returns.",
  ],
};

describe("a detail beside such words still holds the sentence, and is out of what a company reads", () => {
  for (const [kind, sentences] of Object.entries(DETAILS)) it.each(sentences)(`${kind}: %s`, sentence => {
    expect(describedJobSentenceHold(sentence)).toBe("contact_detail");
  });
  it.each([...DETAILS["a phone number"], "Stack cartons at 4312 FM 1960.", "Stack cartons at one market street.",
    "The dock at 39.782 89.650 in the yard."])("cut: %s", sentence => {
    const read = siteWordsDeterministic(sentence, none);
    expect(read).not.toBe(sentence);
    expect(read).not.toMatch(/\d{4}|market|89\.650/);
  });
  it.each(["415/555-0199", "0171/1234567", "612345678", "5550199"])("a company's name or profile holding %s is refused like any other", number => {
    expect(containsContactDetails(`Zed Robotics, call ${number}`)).toBe(true);
  });
});

describe("an access code or a password is out, under its common labels", () => {
  it.each([
    ["The lockbox code is 4512.", "The lockbox code is [removed]."],
    ["Lock box code 4512 by the gate.", "Lock box code [removed] by the gate."],
    ["Wifi pw Pelican88.", "Wifi pw [removed]."],
    ["Wi-Fi pass: pelican", "Wi-Fi pass: [removed]"],
    ["Wifi password Pelican88.", "Wifi password [removed]."],
  ])("%s", (sentence, read) => {
    expect(siteWordsDeterministic(sentence, none)).toBe(read);
    // The reading with the name check off takes the same secrets out.
    const plain = describedJobWordsForCompany(sentence, none);
    expect(plain).not.toMatch(/4512|pelican/i);
    expect(plain).toContain("[removed]");
  });
  it.each(["Pass 2 totes to the packer.", "Each pass takes 40 seconds.", "Fit PW 4512 valves.", "Hang the lockbox on hook 12."])("not %s", sentence => {
    expect(siteWordsDeterministic(sentence, none)).toBe(sentence);
  });
});

describe("a typed address whose part is an ordinary word", () => {
  const over = (address: string, text: string) => removeIdentifyingDetails(text, { names: [], addresses: [address], contacts: [] });
  it.each([
    ["Mobile, AL", "A mobile robot base carries bins."],
    ["Orange, CA", "Sort orange crates by size."],
    ["Orange, CA", "Pack fruit in orange crates."],
    ["Normal, IL", "Normal shift is 8 hours."],
    ["Bay 3\nReading", "Someone is reading labels at bay 3."],
    ["Warehouse, 12 Mill Rd", "Move totes from the warehouse rack to the dock."],
    ["Dock 4, Oakland", "Unload trucks at dock 4 and stack cartons."],
    ["Kitchen, Austin", "Wash trays in the kitchen."],
    ["The factory, Reno", "The robot in the factory moves boxes."],
    ["Line 2, Reno", "Pick parts on line 2 only."],
  ])("%s leaves whole: %s", (address, text) => expect(over(address, text)).toBe(text));
  it.each([
    ["Mobile, AL", "Our dock is in Mobile and busy.", "Mobile"],
    ["Mobile, AL", "Our dock is near mobile, al and busy.", "mobile"],
    ["Mobile, AL", "The Mobile team runs it.", "Mobile"],
    ["Orange, CA", "We are in orange.", "orange"],
    ["Austin, TX", "Our Austin team runs it.", "Austin"],
    ["Austin, TX", "our austin team runs it", "austin"],
    ["Austin, TX", "Austin has two docks.", "Austin"],
    ["12 Main Street, Columbus", "Stack cartons by the main street gate.", "main street"],
    ["Warehouse, 12 Mill Rd", "Trucks park on Mill Rd each day.", "Mill"],
    ["Warehouse, 12 Mill Rd", "Trucks come to Warehouse, 12 Mill Rd each day.", "12"],
  ])("%s goes from: %s", (address, text, gone) => expect(over(address, text)).not.toContain(gone));
});

describe("the rules of 2026-11-19", () => {
  it("read every sentence here as they did, so no digest bound to a job changes", () => {
    const sentences = [...Object.values(ORDINARY).flat(), ...Object.values(DETAILS).flat(), "Normal shift is 8 hours.", "The lockbox code is 4512."];
    const known = { names: ["Harbor Fresh"], addresses: ["Warehouse, 12 Mill Rd, Mobile, AL"], contacts: [] };
    const read = sentences.map(sentence => [removeContactDetails(sentence, "2026-11-19"),
      removeIdentifyingDetails(`At Mobile. ${sentence} In the warehouse.`, known, { rules: "2026-11-19" })]);
    expect(createHash("sha256").update(JSON.stringify(read)).digest("hex")).toBe("7243a03e62109c37c7f1b0133193361c3c6dad7fd1c55e8b437b4a4d9a7a5b71");
  });
});
