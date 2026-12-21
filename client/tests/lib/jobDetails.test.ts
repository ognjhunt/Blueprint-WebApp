import { describe, expect, it, vi } from "vitest";
import { JOB_EXAMPLES, jobExampleHref, GENERIC_DETAIL_HINTS } from "@/lib/jobExamples";
import { JOB_DETAIL_FIELDS, cleanJobDetails, composeJobDescription, composedLength, endsSentence } from "@/lib/jobDetails";
import { exampleFromLink, jobFromLink } from "@/lib/jobLink";
import { EXAMPLE_KIND, jobDetailHints, jobDetailLabels, jobKindFromWords } from "@/lib/jobDetailKinds";
import { PILOT_OFFER_JOB_TYPES } from "@/lib/pilotOffers";
import { hoursFromWords, pickupFromWords, rateFromWords, sizeFromWords, weightFromWords } from "@/lib/descriptionFacts";

const readers = { weight: weightFromWords, size: sizeFromWords, rate: rateFromWords, hours: hoursFromWords, pickup: pickupFromWords };
const factsOf = (words: string) => Object.fromEntries(Object.entries(readers).map(([name, read]) => [name, read(words)]).filter(([, value]) => value));

describe("the job's details, composed into the description", () => {
  it("joins the filled ones after the words, in the form's order, and leaves empty ones out", () => {
    expect(composeJobDescription("Fold towels.", { unusual: "stains", handles: "bath towels", often: "  " }))
      .toBe("Fold towels.\n\nWhat the robot handles: bath towels.\n\nAnything unusual: stains.");
    expect(composeJobDescription(" Fold towels. ", {})).toBe("Fold towels.");
    expect(composeJobDescription("", { where: "the dock" })).toBe("Where it picks up and puts down: the dock.");
  });

  it("ends each part in a full stop when any detail is filled, and sends a lone description as typed", () => {
    expect(composeJobDescription("Fold towels", { handles: "bath towels" })).toBe("Fold towels.\n\nWhat the robot handles: bath towels.");
    expect(composeJobDescription("Fold towels", {})).toBe("Fold towels");
    expect(composeJobDescription("  Fold towels  ", null)).toBe("Fold towels");
    // Already ending in . ! ? : or a closing quote or bracket after one: left alone.
    expect(composeJobDescription("Fold towels!", { often: "a day?" })).toBe("Fold towels!\n\nHow often, and for how long: a day?");
    expect(composeJobDescription('Say "go."', { unusual: "(stains.)  " })).toBe('Say "go."\n\nAnything unusual: (stains.)');
    expect(composeJobDescription("Fold:", { where: "the table: " })).toBe("Fold:\n\nWhere it picks up and puts down: the table:");
    // A closing bracket alone is not a stop.
    expect(composeJobDescription("Fold (towels)", { often: "x" })).toBe("Fold (towels).\n\nHow often, and for how long: x.");
  });

  it("counts the combined length the way the composed text measures", () => {
    for (const details of [{}, { often: "a day" }, { handles: "x", unusual: "yy." }]) {
      for (const words of ["", "Fold towels.", "Fold towels", "Fold towels!  "]) {
        expect(composedLength(words.trim().length, endsSentence(words), details)).toBe(composeJobDescription(words, details).length);
      }
    }
  });

  it("keeps only text details of the four known keys", () => {
    expect(cleanJobDetails({ handles: "a", bogus: "b", where: 3, often: "  " })).toEqual({ handles: "a" });
    expect(cleanJobDetails(null)).toBeNull();
  });

  it("has a hint for each of the four fields, for every example and for none, written as examples", () => {
    expect(JOB_DETAIL_FIELDS).toHaveLength(4);
    for (const hints of [GENERIC_DETAIL_HINTS, ...JOB_EXAMPLES.map(example => example.hints)]) {
      expect(hints).toHaveLength(4);
      hints.forEach(hint => expect(hint).toMatch(/^e\.g\. /));
    }
  });

  it("round-trips each starter and its key through the home tile's link", () => {
    for (const example of JOB_EXAMPLES) {
      const search = jobExampleHref(example).split("?")[1];
      expect(jobFromLink(`?${search}`)).toBe(example.starter);
      expect(exampleFromLink(`?${search}`)).toBe(example.key);
      expect(example.starter).not.toMatch(/[\[\]\n]/);
    }
    expect(exampleFromLink("?example=nope")).toBeNull();
    expect(exampleFromLink("")).toBeNull();
  });
});

// The "We read" facts come from the site's words (descriptionFacts.ts reads quotes the brief names, value from the words
// alone). Nothing here changes the parser: this checks that the form's labels and starters add no false fact.
describe("the fact readers on the starters and a composed description", () => {
  it("read no fact from any label or any starter, except what a starter's own sentence says (a cart it takes from)", () => {
    for (const field of JOB_DETAIL_FIELDS) expect(factsOf(`${field.label}: `)).toEqual({});
    for (const example of JOB_EXAMPLES) {
      expect(factsOf(example.starter)).toEqual(example.key === "fold" ? { pickup: "mobile" } : {});
    }
  });

  it("read the site's answers from the paragraphs they are in, and never the label", () => {
    const fold = JOB_EXAMPLES.find(example => example.key === "fold")!;
    const composed = composeJobDescription(fold.starter, { handles: "bath towels and hand towels, up to 3 lb, all dry",
      where: "from the laundry cart to the folding table by the window", often: "about 300 pieces an hour, two shifts", unusual: "stained pieces set aside" });
    const paragraphs = composed.split("\n\n");
    expect(paragraphs).toHaveLength(5);
    expect(factsOf(paragraphs[1])).toEqual({ weight: "3lb" });
    expect(factsOf(paragraphs[3])).toEqual({ rate: "60_300", hours: "two_shifts" });
    expect(factsOf(paragraphs[2])).toEqual({ pickup: "mobile" });
    expect(factsOf(paragraphs[4])).toEqual({});
  });
});

describe("the kind of job read from the words", () => {
  const cases: Array<[string, string | null]> = [
    ["Bring clean linens from the laundry to each floor's supply closet", "transport"],
    ["Deliver supplies to the nurses' station on each ward", "transport"],
    ["Carry totes from the dock to the third floor", "transport"],
    ["Mop the lobby and hallway floors every night", "cleaning"],
    ["Vacuum the carpeted offices after hours", "cleaning"],
    ["Clean the restrooms twice a day", "cleaning"],
    ["Load the CNC lathe with blanks and take the finished parts out", "machine_tending"],
    ["Tend two injection molding machines", "machine_tending"],
    ["Unload cartons from the trailer onto a roller conveyor", "unloading"],
    ["Take cases off the end of the line and stack them on a pallet.", "palletizing"],
    ["Move sealed cartons to the pallet", "transport"],
    ["Move sealed cartons onto the pallet", "palletizing"],
    ["Move full pallets to storage", "transport"],
    ["Fold clean towels and linens from a laundry cart and stack them by size.", "laundry_folding"],
    ["Sort mixed items into the right bin or tote.", "sorting"],
    ["Pack a single pre-sorted T-shirt into a poly mailer and seal it.", "packing_kitting"],
    ["Pack a pre‑sorted T-shirt into a mailer.", "packing_kitting"],
    ["Pack pre sorted shirts.", "packing_kitting"],
    ["Sort the pre-sorted items again by size.", "sorting"],
    ["Pick the items for each order from bins and pack them into a box or mailer bag.", "packing_kitting"],
    ["Place a measured portion of each ingredient into trays moving on a conveyor.", "food_portioning"],
    ["Glass bottles\nCardboard carton\nCheck order, insert slip, tape and label", "packing_kitting"],
    ["Move boxes", null],
    ["Pick up parts from the bin and place them in the fixture", "pick_and_place"],
    ["Press the green button to start", null],
    ["Clean linens are stacked on the left", null],
    ["", null],
    // A truck or a trailer alone says no kind, and loading one is not unloading it.
    ["Load parcels from the conveyor into a trailer, stacked floor to ceiling.", "transport"],
    ["Load boxes onto the truck", "transport"],
    ["Loading shipping containers at the dock", "transport"],
    ["Pack orders and load them on the truck.", "packing_kitting"],
    ["Mop the floors in our warehouse after the trucks leave.", "cleaning"],
    ["Wash our delivery trucks", "cleaning"],
    ["Our trucks arrive at 6am", null],
    ["Take cartons off the truck", "unloading"],
    ["Cartons come out of the trailer onto the belt", "unloading"],
    ["Empty the shipping containers", "unloading"],
    ["Unload floor stacked cartons from trailers", "unloading"],
    ["Offload the delivery van", "unloading"],
    ["Truck unloading at bay 4", "unloading"],
    ["Our trucks get in at 2am. Loose cartons, no pallets. Can a robot empty them on its own?", "unloading"],
  ];
  it.each(cases)("%s -> %s", (words, kind) => expect(jobKindFromWords(words)).toBe(kind));

  // The post form reads its empty draft as it is first drawn: blank text answers at once, before any rule's pattern is
  // tried (a first test compiles a pattern, ~8 ms on a phone), and the answer is the one the rules would give.
  const readCountingTries = (words: string) => {
    const tried = vi.spyOn(RegExp.prototype, "test");
    const kind = jobKindFromWords(words), tries = tried.mock.calls.length;
    tried.mockRestore();
    return { kind, tries };
  };
  it.each(["", "   ", "\n", " \t\n "])("reads blank text %j as no kind without trying a rule", words => {
    expect(readCountingTries(words)).toEqual({ kind: null, tries: 0 });
  });

  it("still tries the rules on text with words, blank lines around it or not", () => {
    expect(readCountingTries("\n  Mop the lobby floors every night  \n").kind).toBe("cleaning");
    expect(readCountingTries(" \n\nCarry totes from the dock to the third floor").kind).toBe("transport");
    const none = readCountingTries("  Move boxes \n");
    expect(none.kind).toBeNull();
    expect(none.tries).toBeGreaterThan(0);
  });

  it("gives every example's starter its own kind", () => {
    for (const example of JOB_EXAMPLES) expect(jobKindFromWords(example.starter), example.key).toBe(EXAMPLE_KIND[example.key]);
  });

  it("has four labels and four hints for every kind", () => {
    for (const kind of PILOT_OFFER_JOB_TYPES) {
      expect(jobDetailLabels(kind)).toHaveLength(4);
      expect(jobDetailHints(kind, null)).toHaveLength(4);
      jobDetailHints(kind, null).forEach(hint => expect(hint).toMatch(/^e\.g\. /));
    }
    expect(jobDetailLabels("other")).toEqual(jobDetailLabels("pick_and_place"));
    expect(jobDetailLabels("transport")[2]).toBe("On the way (doors, elevators, ramps, people)");
  });

  it("composes with the labels of the kind", () => {
    expect(composeJobDescription("Bring linens up", { handles: "carts", unusual: "two doors" }, "transport"))
      .toBe("Bring linens up.\n\nWhat it carries: carts.\n\nHow often, and for how long: two doors.");
  });
});
