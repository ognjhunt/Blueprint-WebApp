import { describe, expect, it } from "vitest";
import { composeJobDescription } from "@/lib/jobDetails";
import { jobDescriptionParts, sameAnswerText, withoutRepeatedAnswers } from "@/lib/jobDescriptionParts";
import { GENERIC_DETAIL_LABELS, jobDetailLabels } from "@/lib/jobDetailKinds";
import { PILOT_OFFER_JOB_TYPES } from "@/lib/pilotOffers";

describe("jobDescriptionParts", () => {
  it("returns words alone for a text with no details", () => {
    expect(jobDescriptionParts("  Move boxes.\n\nThen stack them. ")).toEqual({ words: "Move boxes.\n\nThen stack them.", details: [] });
  });

  it("returns details alone when the site wrote no words", () => {
    const text = composeJobDescription("", { handles: "Glass vials", where: "A table to a box" });
    expect(jobDescriptionParts(text)).toEqual({ words: "", details: [
      { label: GENERIC_DETAIL_LABELS[0], answer: "Glass vials" }, { label: GENERIC_DETAIL_LABELS[1], answer: "A table to a box" }] });
  });

  it("splits the owner's example into words and four details", () => {
    const text = "I need the robot to move a capsule from one side of table and put it in a small container.\n\n"
      + "What the robot handles: Less than 10 grams, glass containers.\n\nWhere it picks up and puts down: From the end of a table to a box.\n\n"
      + "How often, and for how long: 8 hour shifts.\n\nAnything unusual: Glass containers.";
    expect(jobDescriptionParts(text)).toEqual({ words: "I need the robot to move a capsule from one side of table and put it in a small container.", details: [
      { label: "What the robot handles", answer: "Less than 10 grams, glass containers" },
      { label: "Where it picks up and puts down", answer: "From the end of a table to a box" },
      { label: "How often, and for how long", answer: "8 hour shifts" },
      { label: "Anything unusual", answer: "Glass containers" }] });
  });

  it("round-trips every kind's labels through composeJobDescription", () => {
    for (const kind of [null, ...PILOT_OFFER_JOB_TYPES]) {
      const labels = jobDetailLabels(kind);
      const text = composeJobDescription("Do the job", { handles: "Answer 0", where: "Answer 1", often: "Answer 2", unusual: "Answer 3" }, kind);
      const parts = jobDescriptionParts(text);
      expect(parts.words).toBe("Do the job.");
      expect(parts.details.map(detail => detail.label)).toEqual([...labels]);
      expect(parts.details.map(detail => detail.answer)).toEqual(['Answer 0', 'Answer 1', 'Answer 2', 'Answer 3']);
    }
  });

  it("keeps a site-typed 'Note: x' in the words", () => {
    expect(jobDescriptionParts("Move boxes.\n\nNote: glass.")).toEqual({ words: "Move boxes.\n\nNote: glass.", details: [] });
  });

  it("keeps a single line break inside the words", () => {
    const text = `Line one\nline two.\n\n${GENERIC_DETAIL_LABELS[3]}: Wet floor.`;
    expect(jobDescriptionParts(text)).toEqual({ words: "Line one\nline two.", details: [{ label: GENERIC_DETAIL_LABELS[3], answer: "Wet floor" }] });
  });

  it("keeps a mangled label in the words, and stops at the first paragraph that is not a detail", () => {
    const text = "Move boxes.\n\nWhat the robot handle: Glass.";
    expect(jobDescriptionParts(text)).toEqual({ words: text, details: [] });
    const mixed = "Move boxes.\n\nAnything unusual: Wet.\n\nSomething else.\n\nHow often, and for how long: Daily.";
    expect(jobDescriptionParts(mixed)).toEqual({ words: "Move boxes.\n\nAnything unusual: Wet.\n\nSomething else.",
      details: [{ label: "How often, and for how long", answer: "Daily" }] });
  });

  it("drops a trailing full stop only when it is the answer's only sentence end", () => {
    const part = (answer: string) => jobDescriptionParts(`Words.\n\nAnything unusual: ${answer}`).details[0].answer;
    expect(part("Glass.")).toBe("Glass");
    expect(part("About 5.5 lb.")).toBe("About 5.5 lb");
    expect(part("Glass. Wet.")).toBe("Glass. Wet.");
    expect(part("Really?")).toBe("Really?");
    expect(part("Wait...")).toBe("Wait...");
    expect(part("Name [removed].")).toBe("Name [removed]");
  });
});

describe("withoutRepeatedAnswers", () => {
  const details = [{ label: "Where it picks up and puts down", answer: "From the end of a table to a box" }, { label: "How often, and for how long", answer: "8 hour shifts" }];
  const facts = [{ label: "From the table to the container", value: "“From the end of a table to a box.”" }, { label: "Hours", value: "One shift" },
    { label: "When", value: "Within three months" }];
  it("drops a fact that quotes the same text, ignoring case, quotes, final punctuation and spaces, and keeps one that only overlaps", () => {
    expect(withoutRepeatedAnswers(facts, fact => fact.value, details).map(fact => fact.label)).toEqual(["Hours", "When"]);
    expect(sameAnswerText("“From the  end of A table to a box!”", "from the end of a table to a box.")).toBe(true);
    expect(sameAnswerText("One shift", "8 hour shifts")).toBe(false);
    expect(sameAnswerText("", "")).toBe(false);
  });
  it("changes nothing without details", () => {
    expect(withoutRepeatedAnswers(facts, fact => fact.value, [])).toEqual(facts);
  });
});
