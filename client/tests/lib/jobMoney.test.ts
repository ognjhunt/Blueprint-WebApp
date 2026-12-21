/** The posted copy of a description never holds the site's pay, and keeps every other fact about the job. */
import { describe, expect, it } from "vitest";
import { hasMoney, withoutPay } from "@/lib/jobMoney";

const PAY = [
  "18 $/h", "18 € an hour", "18$ an hour", "They make 18 an hour.", "People get 18 an hour.", "Workers get paid 18 an hour.",
  "They earn 18 hourly.", "3 workers at 18 an hour, 40 hours a week.", "2 people at 18 an hour pack orders.", "3 people at 18/hr.",
  "Starting at 17.50/hr.", "Starting at 18 an hour.", "Hourly rate is 22.", "The hourly rate: 22", "Labor runs 22 an hour.",
  "Labor is 22.", "Labor is 22/hour per person.", "Labour cost is 22.", "We hire temps at 21 an hour.", "18.50 per hour",
  "25/hr", "We pay them eighteen fifty an hour.", "Temps are twenty one an hour.", "Crew is at 16 to 19 an hour.",
  "Between 16 and 19 per hour.", "18 gross per hour", "18 per person per hour", "18 p/h", "18 an hr plus tips",
];
const FACTS = [
  "We pack 200 orders an hour.", "200 orders an hour", "We fold 101 an hour.", "About 300 an hour come off the line.",
  "We handle 12 pounds an hour.", "It costs us 3 hours a day.", "3 workers, 40 hours a week.", "We run 2 shifts of 8 hours.",
  "One person checks it 4 times an hour.", "It jams about 1 an hour.", "Boxes weigh up to 30 pounds.", "A mistake costs 20 minutes.",
  "Shift starts at 6 an hour before opening.", "Starting at 6 am we load 24 pallets.", "We make 500 candles a day.",
  "They get 2 breaks a day.", "People make 40 boxes an hour.", "Labor is short on weekends, so 2 people cover.",
  "The belt moves at 30 m/h.", "Pick 12 items per order.", "We do 40 hourly checks.", "Fees apply after 5 pm.",
  "Scan the price label on 24 cartons.", "We need 2 labor shifts.", "Pay attention to the 3 fragile items.", "Stack 48x40 pallets.",
  "Payroll runs on day 15; pack 60 kits an hour.", "We ship 1200 parcels a day.", "Open 24/7, one person per shift.",
];

describe("pay in a job description", () => {
  it.each(PAY)("is taken out of %s", words => {
    expect(hasMoney(words)).toBe(true);
    const posted = withoutPay("Fold towels. " + words);
    expect(posted).toContain("Fold towels.");
    expect(posted.replace(/40 hours a week|[23] (?:workers|people)/g, "")).not.toMatch(/\d|[$€£]|eighteen|twenty/i);
    expect(hasMoney(posted)).toBe(false);
  });

  it("keeps the hours a week and the people beside the pay it removes", () => {
    expect(withoutPay("3 workers at 18 an hour, 40 hours a week.")).toMatch(/3 workers.*40 hours a week/);
  });

  it.each(FACTS)("takes nothing from %s", words => {
    expect(hasMoney(words)).toBe(false);
    expect(withoutPay(words)).toBe(words);
  });

  it("finds no money left in any posted copy, whatever the wording", () => {
    const starts = ["", "We pay", "They make", "People get", "Workers earn", "Temps paid", "Starting at", "Hourly rate is",
      "Labor runs", "3 workers at", "Our budget is", "It costs", "Pack 200 boxes, pay"];
    const amounts = ["18", "18.50", "$18", "18 $", "18€", "£ 18", "eighteen", "18-22", "1,200", "50k", "18 dollars", "USD 18",
      "about 18", "$", "450"];
    const units = ["", " an hour", "/hr", " $/h", " per hour", " a week", " hourly", " per person per hour"];
    const tails = [".", ", 40 hours a week.", " for 3 people and $2 a box.", " and pack 200 orders an hour; we pay 19."];
    let checked = 0;
    for (const start of starts) for (const amount of amounts) for (const unit of units) for (const tail of tails) {
      const words = `${start} ${amount}${unit}${tail}`.trim();
      const posted = withoutPay(words);
      if (hasMoney(posted) || /\p{Sc}/u.test(posted)) expect({ words, posted }).toBe("no money left");
      if (!hasMoney(words)) expect(posted).toBe(words);
      checked++;
    }
    expect(checked).toBeGreaterThan(3000);
  });
});
