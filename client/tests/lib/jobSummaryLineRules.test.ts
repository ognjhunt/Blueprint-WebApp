import { describe, expect, it } from "vitest";

import { SUMMARY_LINE_EDGE_WORDS, actionStartsWithAVerb, checkJobSummaryFields, edgeSmallWord, jobSummaryCheck, readsAsPlace,
  sentenceRuns, staysInOneSentence, withinWordLimit } from "@/lib/jobSummaryLine";

/**
 * The summary line's chips must read as short labels (owner, 2026-12-01: "some of the icons on the cards seem 'off'
 * (itself until 5am — like whats going on here)"). Each rule on its own, then the whole check, from the chips a test run
 * showed on Find jobs cards ("11 lb They arrive about", "shipping The shipping area is", "warehouse floors every night after
 * the", "itself until 5 am") and from real-looking jobs whose chips must all stay.
 */
const words = (phrase: string) => phrase.toLowerCase().split(" ");

/** The jobs behind the chips of the test run, and the chips its scripted picker took from each. */
const BAD = {
  arrive: { text: "Pick up boxes from the inbound conveyor and stack them on a pallet. Boxes weigh up to 11 lb. They arrive about every 30 seconds.",
    pick: { action: "Pick up", item: "boxes", from: "inbound conveyor", to: "11 lb They arrive about" } },
  shipping: { text: "Move totes from receiving to shipping. The shipping area is at the back of the building.",
    pick: { action: "Move", item: "totes", from: "receiving", to: "shipping The shipping area is" } },
  floors: { text: "Clean the warehouse floors every night after the last shift.",
    pick: { action: "Clean", item: "warehouse floors every night after the", from: null, to: null } },
  itself: { text: "Run the floor scrubber from the charging dock and leave it to itself until 5 am.",
    pick: { action: "Run", item: "floor scrubber", from: "charging dock", to: "itself until 5 am" } },
};

/** Real-looking jobs and the chips a good pick takes from each: every one stays. */
const GOOD = [
  ["palletizing", "Stack sealed cartons from the end of the packing line onto a pallet, about 600 cartons a shift.",
    { action: "Stack", item: "sealed cartons", from: "packing line", to: "pallet" }],
  ["unloading", "Unload boxes from the trailer onto the inbound conveyor. Boxes weigh up to 11 lb.",
    { action: "Unload", item: "boxes", from: "trailer", to: "inbound conveyor" }],
  ["machine tending", "Load metal blanks into the CNC lathe and take finished parts out to the parts bin.",
    { action: "Load", item: "metal blanks", from: null, to: "CNC lathe" }],
  ["cleaning", "Mop the warehouse floors every night after the last shift.",
    { action: "Mop", item: "warehouse floors", from: null, to: null }],
  ["moving totes", "Move empty totes from the packing stations to the tote washer near dock 4.",
    { action: "Move", item: "empty totes", from: "packing stations", to: "tote washer" }],
  ["a two-word action", "Pick up returned items from the returns desk and put them on the sorting shelf.",
    { action: "Pick up", item: "returned items", from: "returns desk", to: "sorting shelf" }],
  ["a numbered place", "Take finished parts off press 2 and set them in the blue bin by dock 4.",
    { action: "Take", item: "finished parts", from: "press 2", to: "dock 4" }],
] as const;

describe("each rule", () => {
  it("a chip stays inside one sentence: never across a full stop and a capital, or a line break", () => {
    expect(staysInOneSentence(words("11 lb They arrive about"), BAD.arrive.text)).toBe(false);
    expect(staysInOneSentence(words("shipping The shipping area is"), BAD.shipping.text)).toBe(false);
    expect(staysInOneSentence(words("inbound conveyor"), BAD.arrive.text)).toBe(true);
    expect(staysInOneSentence(words("shipping area"), BAD.shipping.text)).toBe(true);
    expect(staysInOneSentence(words("press parts"), "Load the press\nparts go to the bin")).toBe(false);
    // A question or an exclamation ends one too; a quote or bracket after the stop changes nothing.
    expect(staysInOneSentence(words("bin Then"), "Is it the bin? Then the cart.")).toBe(false);
    expect(staysInOneSentence(words("bin Then"), "Put it in the bin!) Then the cart.")).toBe(false);
    // A full stop not followed by a capital is no sentence end: "No. 3", "1.5 m".
    expect(staysInOneSentence(words("pallet no 3"), "Stack cartons on pallet no. 3 and wrap them.")).toBe(true);
    expect(sentenceRuns("One. two. Three\nfour")).toEqual([["one", "two"], ["three"], ["four"]]);
  });

  it("a chip never starts or ends with a small word; the particle of an action is no small word", () => {
    expect(edgeSmallWord(words("warehouse floors every night after the"))).toBe("the");
    expect(edgeSmallWord(words("itself until 5 am"))).toBe("itself");
    expect(edgeSmallWord(words("11 lb They arrive about"))).toBe("about");
    expect(edgeSmallWord(words("shipping The shipping area is"))).toBe("is");
    for (const small of ["the", "a", "an", "about", "after", "is", "are", "of", "to", "and", "until", "every", "it", "itself", "they"]) {
      expect(SUMMARY_LINE_EDGE_WORDS.has(small), small).toBe(true);
      expect(edgeSmallWord([small, "pallet"]), small).toBe(small);
      expect(edgeSmallWord(["pallet", small]), small).toBe(small);
    }
    expect(edgeSmallWord(words("Pick up"))).toBeNull();
    expect(edgeSmallWord(words("Take off"))).toBeNull();
    // Inside a chip it is fine: "end of the line" names a place.
    expect(edgeSmallWord(words("end of the line"))).toBeNull();
  });

  it("a chip is short: an action of up to three words, an item of up to five, a place of up to four", () => {
    expect(withinWordLimit("action", words("Pick up and"))).toBe(true);
    expect(withinWordLimit("action", words("Pick up and stack"))).toBe(false);
    expect(withinWordLimit("item", words("small sealed brown cardboard cartons"))).toBe(true);
    expect(withinWordLimit("item", words("warehouse floors every night after the"))).toBe(false);
    expect(withinWordLimit("from", words("end of the line"))).toBe(true);
    expect(withinWordLimit("to", words("11 lb They arrive about"))).toBe(false);
    expect(withinWordLimit("item", [])).toBe(false);
  });

  it("an action starts as a verb does: not with a small word or a number", () => {
    expect(actionStartsWithAVerb(words("Stack"))).toBe(true);
    expect(actionStartsWithAVerb(words("Pick up"))).toBe(true);
    expect(actionStartsWithAVerb(words("11 lb"))).toBe(false);
    expect(actionStartsWithAVerb(words("Two pallets"))).toBe(false);
    expect(actionStartsWithAVerb(words("the cartons"))).toBe(false);
    expect(actionStartsWithAVerb(words("itself until"))).toBe(false);
  });

  it("a place is not a weight, a size, a time or how often", () => {
    for (const place of ["conveyor", "dock 4", "conveyor 3", "inbound conveyor", "packing line", "foot of the stairs", "second floor", "CNC lathe"])
      expect(readsAsPlace(words(place)), place).toBe(true);
    for (const notPlace of ["11 lb", "itself until 5 am", "5 am", "5am", "every night", "night", "20 minutes", "3", "2.5 kg", "40 an hour",
      "30 seconds", "morning", "3 feet", "thirds", "twice a day"])
      expect(readsAsPlace(words(notPlace)), notPlace).toBe(false);
  });
});

describe("the whole check", () => {
  it.each(GOOD)("keeps every chip of a good pick: %s", (_name, text, pick) => {
    expect(jobSummaryCheck(pick, text)).toEqual({ fields: pick, dropped: [], refusal: null });
  });

  it("drops a place that runs into the next sentence, and keeps the rest", () => {
    expect(jobSummaryCheck(BAD.arrive.pick, BAD.arrive.text)).toEqual({
      fields: { action: "Pick up", item: "boxes", from: "inbound conveyor", to: null },
      dropped: [{ slot: "to", rule: "crosses_a_sentence", phrase: "11 lb They arrive about" }], refusal: null });
    expect(jobSummaryCheck(BAD.shipping.pick, BAD.shipping.text)).toEqual({
      fields: { action: "Move", item: "totes", from: "receiving", to: null },
      dropped: [{ slot: "to", rule: "crosses_a_sentence", phrase: "shipping The shipping area is" }], refusal: null });
  });

  it("drops a place that starts with a small word and is a time", () => {
    expect(jobSummaryCheck(BAD.itself.pick, BAD.itself.text)).toEqual({
      fields: { action: "Run", item: "floor scrubber", from: "charging dock", to: null },
      dropped: [{ slot: "to", rule: "small_word_at_edge", phrase: "itself until 5 am" }], refusal: null });
    const text = "Restock the shelves from the back room until 6 pm.";
    expect(jobSummaryCheck({ action: "Restock", item: "shelves", from: "back room", to: "6 pm" }, text).dropped)
      .toEqual([{ slot: "to", rule: "not_a_place", phrase: "6 pm" }]);
  });

  it("an item that is no label leaves no summary at all", () => {
    expect(jobSummaryCheck(BAD.floors.pick, BAD.floors.text)).toEqual({ fields: null, dropped: [],
      refusal: { slot: "item", rule: "small_word_at_edge", phrase: "warehouse floors every night after the" } });
    expect(checkJobSummaryFields(BAD.floors.pick, BAD.floors.text)).toBeNull();
    expect(checkJobSummaryFields({ action: "Clean", item: "warehouse floors every night after", from: null, to: null }, BAD.floors.text)).toBeNull();
  });

  it("an action that is no label leaves no summary at all", () => {
    const text = "Boxes weigh 11 lb and go from the dock to the shelf.";
    expect(jobSummaryCheck({ action: "11 lb", item: "Boxes", from: "dock", to: "shelf" }, text).refusal)
      .toEqual({ slot: "action", rule: "action_not_a_verb", phrase: "11 lb" });
    expect(jobSummaryCheck({ action: "go from", item: "Boxes", from: null, to: "shelf" }, text).refusal)
      .toEqual({ slot: "action", rule: "small_word_at_edge", phrase: "go from" });
    expect(jobSummaryCheck({ action: "Stack them on", item: "pallet", from: null, to: null }, BAD.arrive.text).refusal)
      .toMatchObject({ slot: "action", rule: "small_word_at_edge" });
  });

  it("words that are not the site's own still refuse the whole pick, whichever chip holds them, and keep no words", () => {
    // A place made up, or built from words in two places: no summary at all, as since 2026-11-29 (F-04).
    expect(jobSummaryCheck({ action: "Move", item: "totes", from: "receiving", to: "loading bay" }, BAD.shipping.text))
      .toEqual({ fields: null, dropped: [], refusal: { slot: "to", rule: "not_a_run_of_the_text" } });
    expect(jobSummaryCheck({ action: "Move", item: "totes", from: "receiving shipping area", to: null }, BAD.shipping.text).refusal)
      .toEqual({ slot: "from", rule: "not_a_run_of_the_text" });
    // Even when the action already failed for its shape: the words not being the site's own is what is recorded.
    expect(jobSummaryCheck({ action: "the", item: "totes", from: "loading bay", to: null }, BAD.shipping.text).refusal)
      .toEqual({ slot: "action", rule: "joining_words_only" });
    expect(jobSummaryCheck({ action: "receiving to", item: "totes", from: "loading bay", to: null }, BAD.shipping.text).refusal)
      .toEqual({ slot: "from", rule: "not_a_run_of_the_text" });
  });

  it("a stored summary is read through the same rules: a place that ran into another sentence is gone at once", () => {
    // As a summary stored before 2026-12-01 is read now: no model call, only the rules.
    const stored = { action: "Pick up", item: "boxes", from: "inbound conveyor", to: "11 lb They arrive about" };
    expect(checkJobSummaryFields(stored, BAD.arrive.text)).toEqual({ ...stored, to: null });
  });
});
