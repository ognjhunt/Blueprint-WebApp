/** Guards judged on the clause around the quote, not the quote alone (stress test, 2026-12-08). A guarded fact is not read: the question is asked. */
import { describe, expect, it } from "vitest";
import { readDescriptionFacts, type DescriptionFact } from "@/lib/descriptionFacts";

const read = (fact: DescriptionFact, quote: string, description: string) =>
  readDescriptionFacts([{ fact, quote }], description).map(item => item.code)[0] ?? null;

describe("facts read from a description: misreads stay unread", () => {
  it.each<[DescriptionFact, string, string]>([
    ["weight", "40 lb", "The cartons are not 40 lb, they are about 12 lb."],
    ["weight", "up to 60 lb", "Cartons might be up to 60 lb if we change suppliers, today 20 lb."],
    ["weight", "40 lb", "The cartons were 40 lb last year."],
    ["weight", "50 pounds", "Cartons are 40 pounds, not 50 pounds."],
    ["weight", "400 lb", "Each 40 lb, total 400 lb."],
    ["hours", "two shifts", "Maybe two shifts if the budget is approved."],
    ["hours", "three shifts", "We used to run three shifts."],
    ["hours", "24/7", "We want 24/7 someday."],
    ["rate", "100 an hour", "Maybe 100 an hour, we are not sure."],
    ["rate", "100 an hour", "We hope to reach 100 an hour."],
    ["rate", "12 an hour", "We do not do 12 an hour."],
    ["rate", "12 an hour", "It is not 12 an hour."],
    ["pickup", "from the conveyor", "Maybe from the conveyor."],
    ["pickup", "from the conveyor", "We used to take them from the conveyor."],
    ["size", "more than 2 ft", "Boxes are not more than 2 ft."],
    ["size", "3 ft long", "Boxes might be 3 ft long."],
    ["timing", "right away", "Right away is impossible."],
    ["timing", "next month", "Next month we move out, so it is too late."],
    ["timing", "this year", "This year was a disaster."],
    ["funding", "approved", "I hope it will be approved."],
    ["funding", "approved", "Approved last year, cancelled this year."],
    ["funding", "approved", "The budget is approved in principle."],
    ["funding", "approved", "Is it approved?"],
    ["funding", "funded", "It is funded by a grant that ended."],
    ["people", "4 workers", "We have 4 workers but need 0."],
    ["people", "1 worker", "1 worker on each of 3 shifts."],
    ["people", "20 employees", "20 employees were laid off."],
    ["people", "3 employees", "3 employees left last month."],
  ])("reads nothing: %s %j in %j", (fact, quote, description) => {
    expect(read(fact, quote, description)).toBeNull();
  });

  it("reads the figure said plainly beside a contrast", () => {
    expect(read("weight", "40 pounds", "Cartons are 40 pounds, not 50 pounds.")).toBe("40lb");
    expect(read("weight", "about 12 lb", "The cartons are not 40 lb, they are about 12 lb.")).toBe("12lb");
    expect(read("weight", "40 lb", "Each 40 lb, total 400 lb.")).toBe("40lb");
  });

  it("keeps the good cases good", () => {
    expect(read("weight", "30 lb", "Each carton is up to 30 lb. We have 12 cartons.")).toBe("30lb");
    expect(read("hours", "3 shifts", "We run 3 shifts.")).toBe("around_the_clock");
    expect(read("rate", "about 200 an hour", "We pack about 200 an hour.")).toBe("60_300");
    expect(read("pickup", "from the end of conveyor 3", "Take them from the end of conveyor 3.")).toBe("conveyor");
    expect(read("timing", "as soon as possible", "We want it as soon as possible.")).toBe("asap");
    expect(read("people", "4 workers", "We have 4 workers.")).toBe("4_10");
    expect(read("decider", "I decide", "I decide.")).toBe("decide");
    expect(read("funding", "approved", "The budget is approved.")).toBe("approved");
  });

  it("does not read what is not that fact", () => {
    for (const [fact, quote, text] of [["people", "12 cartons", "12 cartons"], ["people", "3 shifts", "3 shifts"], ["people", "2 robots", "2 robots"],
      ["rate", "Route 66", "Take Route 66."], ["weight", "Route 66", "Take Route 66."], ["weight", "40 lb", "Cartons of 40 lb."]] as const)
      if (fact === "people" || quote === "Route 66") expect(read(fact, quote, text)).toBeNull();
  });

  it("reads non-English text as nothing, and still works on long text", () => {
    expect(read("weight", "40 libras", "Cajas de 40 libras, no más.")).toBeNull();
    expect(read("weight", "40 lb", `${"x ".repeat(40000)}. Each is 40 lb.`)).toBe("40lb");
  });

  it("is not fooled by another sentence's hedge", () => {
    expect(read("weight", "up to 30 lb", "Maybe we will add a line. Each carton is up to 30 lb. Not sure about 2027.")).toBe("30lb");
    expect(read("funding", "approved", "The budget is approved, but the date is open.")).toBe("approved");
    expect(read("timing", "as soon as possible", "If the budget is approved we will say. We want it as soon as possible.")).toBe("asap");
  });
});
