import { describe, expect, it } from "vitest";
import { CARD_KEY_FACT_VALUE_MAX, cardKeyFacts, fitSummary, type FitSummaryRow } from "@/lib/companyJobPage";

/**
 * A Find jobs card's key facts (owner, 2026-12-01: "make the card do the work with key facts beside the picture (heaviest
 * item, rate, shifts)"): picked from exactly the At a glance rows the job's page shows, so a card never says more.
 */
describe("cardKeyFacts", () => {
  it("leads with the heaviest item, the rate and the hours, in the page's own words", () => {
    const rows = fitSummary({ palletPattern: "fixed", maxLoadedWeightKg: "35lb", peakPerMinute: "8", hours: "two_shifts", timing: "asap",
      funding: "approved", deciderRole: "decide", peopleOnJob: "2_3" }, "Palletizing", { kind: "palletizing", object: "cartons", others: [] });
    expect(cardKeyFacts(rows)).toEqual([{ label: "Heaviest loaded item", value: "35 lb (about 16 kg)" },
      { label: "Peak incoming rate", value: "8 items/min" }, { label: "Hours a day", value: "Two shifts" },
      // Then the business answers the site gave, in their order (owner, 2026-12-07), never in place of a fit fact.
      { label: "When", value: "As soon as possible", kind: "business", key: "timing" }, { label: "Approval", value: "Yes, approved", kind: "business", key: "funding" },
      { label: "Who you're talking to", value: "I decide", kind: "business", key: "deciderRole" }, { label: "People on the job", value: "2 to 3", kind: "business", key: "peopleOnJob" }]);
  });

  it("says only the business answers given, never \"Not sure\" or \"Not stated\", and does not take a fit fact's place", () => {
    const some = cardKeyFacts(fitSummary({ funding: "planned", deciderRole: "unsure", updatedAtIso: "" }, "Palletizing",
      { kind: "palletizing", object: "cartons", others: [] }));
    expect(some).toEqual([{ label: "Approval", value: "Planned, not approved yet", kind: "business", key: "funding" }]);
    const full = cardKeyFacts(fitSummary({ maxLoadedWeightKg: "35lb", peakPerMinute: "8", hours: "one_shift", size: "under_30cm", timing: "asap",
      updatedAtIso: "" }, "Palletizing", { kind: "palletizing", object: "cartons", others: [] }));
    expect(full.map(fact => fact.label)).toEqual(["Heaviest loaded item", "Peak incoming rate", "Hours a day", "When"]);
  });

  it("fills up to three with the page's other answers, in its order, and leaves out what the card already says", () => {
    const rows = fitSummary({ palletPattern: "fixed", hours: "one_shift", timing: "asap", funding: "approved" }, "Palletizing",
      { kind: "palletizing", object: "cartons", others: [] });
    // Never the object (the title names it); the business answers follow the facts.
    expect(cardKeyFacts(rows)).toEqual([{ label: "Hours a day", value: "One shift" }, { label: "Pallet pattern", value: "One stack pattern" },
      { label: "When", value: "As soon as possible", kind: "business", key: "timing" }, { label: "Approval", value: "Yes, approved", kind: "business", key: "funding" }]);
  });

  it("is empty when the site answered none, or only \"Not sure\"", () => {
    expect(cardKeyFacts(fitSummary(null, "Palletizing", null))).toEqual([]);
    expect(cardKeyFacts(fitSummary({ weight: "unsure", hours: "unsure" }, "Transport", null))).toEqual([]);
  });

  it("reads a brief's rows by their labels, quotes the site's words, and never shows Blueprint's estimate or a long value", () => {
    const rows: FitSummaryRow[] = [
      { key: "object", label: "Object", value: "carton", state: "from_video" },
      { key: "brief:carton_weight", label: "Carton weight", value: "About 8 to 11 kg", state: "from_video", source: "video_estimate" },
      { key: "brief:route", label: "Route", value: "x".repeat(CARD_KEY_FACT_VALUE_MAX + 1), state: "stated", source: "site_sentence" },
      { key: "brief:heaviest", label: "Heaviest carton", value: "18 to 35 lb", state: "stated", source: "site_sentence" },
      { key: "brief:facing", label: "Which way they face", value: "Yes, labels out", state: "stated", source: "site" },
      { key: "brief:waves", label: "How often a wave comes", value: "Twice a shift", state: "stated", source: "site" },
      { key: "brief:skipped", label: "Pallet height", value: null, state: "not_stated", source: "site" },
      { key: "hours", label: "Hours a day", value: "Two shifts", state: "stated", source: "site" },
    ];
    expect(cardKeyFacts(rows)).toEqual([{ label: "Heaviest carton", value: "“18 to 35 lb”" },
      { label: "How often a wave comes", value: "Twice a shift" }, { label: "Hours a day", value: "Two shifts" }]);
  });
});
