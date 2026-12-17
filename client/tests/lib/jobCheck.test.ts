import { expect, it, vi } from "vitest";
import { jobCheck, shortTask, suggestedCriterion, withoutPay } from "@/lib/jobCheck";
import { jobKindFromWords } from "@/lib/jobDetailKinds";
import { readOnDevice } from "@/lib/localJobReader";

const example = "One person packs 300 pre-sorted T-shirts into mailers per eight-hour shift. We run five shifts a week and pay $25 an hour. Can we get to 350 per shift without adding staff?";
it("separates achieved team pace, desired output, schedule and local wages", () => {
  const check = jobCheck(example);
  expect(check).toMatchObject({ figures: { perHour: 37.5, weekHours: 40, people: 1 }, hours: 8, shifts: 5,
    goal: "output", target: 350, required: 43.75, noHiring: true, pay: 25 });
  expect(suggestedCriterion(check.goal, check.required)).toEqual({ barrier: "pace", minimum: { value: 43.75, unit: "good_units_hour" } });
  expect(withoutPay(example)).not.toMatch(/25|pay/);
  expect(jobCheck("Two workers pack 300 orders per eight-hour shift, five shifts a week").figures)
    .toEqual({ people: 2, perHour: 37.5, weekHours: 40 });
  expect(jobCheck("Pack 200 orders per day").figures).toEqual({});
  expect(jobCheck("Pack 300 orders per eight-hour shift. 80 orders per hour.").conflict).toBe(true);
  expect(jobCheck("Pack 300 orders per eight-hour shift. We pay $25 an hour. Need 350 without hiring.").required).toBe(43.75);
  expect(jobCheck("We pay $20-$25 per hour").pay).toBeUndefined();
  expect(jobCheck("We need 200 good orders an hour").required).toBe(200);
  const mixed = jobCheck("Pack 300 shirts per eight-hour shift. Need 350 cases per shift.");
  expect(mixed.conflict).toBe(true);
  expect(mixed.required).toBeUndefined();
  expect(jobCheck("We’d pay $18 per finished order").pay).toBeUndefined();
  expect(jobCheck("We would pay $18 an hour").pay).toBeUndefined();
  expect(jobCheck("We pay $21 an hour or pay $26 an hour").pay).toBeUndefined();
});
it.each([
  ["Strip dirty sheets off hotel beds and put them in a laundry cart", "other"],
  ["Remove fitted sheets from mattresses and load the cart", "other"],
  ["Scoop rice and chicken into meal trays, with vegetarian exceptions", "food_portioning"],
  ["Reject stained towels and stack clean towels in piles of ten", "laundry_folding"],
  ["Carry folded linens to each floor", "transport"],
])("classifies the primary action in %s", (words, kind) => expect(jobKindFromWords(words)).toBe(kind));
it.each([
  ["We are struggling to find people willing to work overnight.", "nights"],
  ["How can we lower labor costs?", "cost"],
  ["Help us cut errors and improve quality", "quality"],
  ["We need to increase production to 350 orders without hiring.", "output"],
  ["We are short staffed", "staffing"],
])("recovers the manager’s priority from %s", (words, goal) => expect(jobCheck(words).goal).toBe(goal));
it("keeps late restrictions in the proposed update", () => {
  const text = "Pack orders. " + "Use paper. ".repeat(40) + "Reject chipped bottles.";
  expect(shortTask(text)).toContain("Reject chipped bottles");
  expect(shortTask(text).length).toBeLessThanOrEqual(240);
});
it("uses an installed device model only and discards invented facts, invalid categories and late responses", async () => {
  const destroy = vi.fn();
  const prompt = vi.fn(async (_text: string) => JSON.stringify({ action: "packs", kind: "fake", goal: "cost",
    reason: "less money", steps: ["mailers", "packs", "not in the task"], exception: "invented" }));
  const model = { availability: async () => "downloadable", create: vi.fn(async () => ({ prompt, destroy })) };
  const controller = new AbortController();
  expect(await readOnDevice(example, controller.signal, model)).toBeNull();
  expect(model.create).not.toHaveBeenCalled();
  model.availability = async () => "available";
  expect(await readOnDevice(example, controller.signal, model)).toEqual({ steps: ["packs", "mailers"] });
  expect(prompt.mock.calls[0][0]).not.toContain("$25");
  prompt.mockImplementationOnce(async () => { controller.abort(); return "{}"; });
  expect(await readOnDevice(example, controller.signal, model)).toBeNull();
  expect(destroy).toHaveBeenCalledTimes(2);
});
