import { describe, expect, it } from "vitest";
import { OPEN_TO_CHOICES, OPEN_TO_FIELD, OPEN_TO_QUESTION, nextOpenTo, openToFact, openToOf, parseOpenTo } from "@/lib/openTo";

// The design of 2026-12-14 (10): what the site would be open to, several answers, "Just exploring for now" alone.
describe("what the site is open to", () => {
  it("asks one question with five fixed choices, stored under its own field", () => {
    expect(OPEN_TO_QUESTION).toBe("If a company looks like a good fit, what would you be open to?");
    expect(OPEN_TO_CHOICES.map(choice => [choice.code, choice.label])).toEqual([
      ["conversation", "A conversation"], ["demonstration", "A demonstration"], ["site_visit", "A visit to our site"],
      ["trial", "Trying a robot here"], ["exploring", "Just exploring for now"],
    ]);
    expect(OPEN_TO_FIELD).toBe("open_to");
  });

  it("takes a closed list, each once, in the form's order, and 'Just exploring for now' only alone", () => {
    expect(parseOpenTo(["site_visit", "conversation"])).toEqual(["conversation", "site_visit"]);
    expect(parseOpenTo([])).toEqual([]);
    expect(parseOpenTo(["exploring"])).toEqual(["exploring"]);
    expect(parseOpenTo(["exploring", "trial"])).toBeNull();
    expect(parseOpenTo(["trial", "trial"])).toBeNull();
    expect(parseOpenTo(["a call"])).toBeNull();
    expect(parseOpenTo("trial")).toBeNull();
    expect(openToOf({ open_to: ["trial", "exploring"] })).toEqual([]);
    expect(openToOf({ open_to: ["trial"] })).toEqual(["trial"]);
    expect(openToOf(null)).toEqual([]);
  });

  it("clears the others when 'Just exploring for now' is chosen, and clears it when another is", () => {
    expect(nextOpenTo(["conversation", "trial"], "exploring")).toEqual(["exploring"]);
    expect(nextOpenTo(["exploring"], "demonstration")).toEqual(["demonstration"]);
    expect(nextOpenTo(["trial"], "conversation")).toEqual(["conversation", "trial"]);
    expect(nextOpenTo(["conversation", "trial"], "trial")).toEqual(["conversation"]);
  });

  it("reads to a company as 'Open to' with the choices' words, and nothing for no answer", () => {
    expect(openToFact(["conversation", "site_visit"])).toEqual({ label: "Open to", value: "A conversation, A visit to our site" });
    expect(openToFact([])).toBeNull();
    expect(openToFact(undefined)).toBeNull();
  });
});
