import type { JobAdvice } from "@/lib/jobAdvice";
import { expect, it, vi } from "vitest";
import { jobCheck, minimumGap, suggestedCriterion, withoutPay } from "@/lib/jobCheck";
import { jobKindFromWords } from "@/lib/jobDetailKinds";
import { assessJob, statedState } from "@/lib/jobAssessment";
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
  expect(assessJob(text, "packing_kitting", { priority: null, answer: "" }).task).toBe(text);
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

it.each(["lower costs", "to spend less"])("keeps the wage and minimum invariant when the goal says %s", goal => {
  const check = jobCheck("Take sealed cases from the end of our line and stack them on pallets. One person does it 10 hours a week at $17 an hour. We want " + goal + ".");
  expect(check).toMatchObject({ goal: "cost", pay: 17, figures: { weekHours: 10, people: 1 } });
  expect(Math.round(minimumGap("palletizing", { people: 1, weekHours: 10, perHour: null, payAnHour: check.pay! })!.gap)).toBe(383);
});

it("keeps a team total distinct from a target and does not invent operating hours", () => {
  expect(jobCheck("Two packers complete 600 orders together in eight hours.").figures).toEqual({ people: 2, perHour: 75 });
  expect(jobCheck("Two packers each complete 600 orders in eight hours.").figures).toEqual({ people: 2 });
  expect(jobCheck("We need 450 meals an hour")).toMatchObject({ goal: "output", targetNoun: "meals", required: 450, figures: {} });
  const daily = jobCheck("We want to get 350 done each day without hiring anyone.");
  expect(daily).toMatchObject({ target: 350, targetPeriod: "day", goal: "output", noHiring: true, perShift: false });
  expect(daily.required).toBeUndefined();
});

it("preserves coverage, timing and intervention in the same reviewable task", () => {
  const hotel = "Our housekeepers strip used sheets off king beds and put them in a laundry cart. Night shifts are hard to fill. We need coverage in Austin, Texas, on weekends.";
  const result = assessJob(hotel, "other", { priority: null, answer: "No one until morning" });
  expect(result.task).toContain(hotel);
  expect(result.task).toContain("No one until morning");
  expect(result.state).toBe("TX");
  expect(statedState("Cover shifts in Texas or Ohio")).toBe("");
  expect(statedState("Work in West Virginia")).toBe("WV");
  expect(statedState("Move boxes IN OR OUT")).toBe("");
});

it("shares corrections and the answered question without financial details", () => {
  const result = assessJob(example, "packing_kitting", { priority: "output", answer: "Sealing and labeling" }, { perHour: 39 });
  expect(result.task).toContain("39 completed per hour");
  expect(result.task).toContain("Where do orders pile up? Sealing and labeling.");
  expect(result.task).not.toMatch(/25|pay|\$/);
  expect(result.suggested).toMatchObject({ barrier: "pace", minimum: { value: 43.75 } });
});

it.each([
  ["We would pay up to $18 an hour for a robot.", 18, "usd_robot_hour"],
  ["Our maximum robot service price is $0.085 per completed item.", 0.085, "usd_item"],
])("keeps the service cap separate from the wage in %s", (budget, value, unit) => {
  const result = assessJob("Stack cases. We pay $25 an hour. " + budget, "palletizing", { priority: null, answer: "" });
  expect(result.check.pay).toBe(25);
  expect(result.task).toBe("Stack cases.");
  expect(result.suggested).toEqual({ barrier: "price", maximum: { value, unit } });
  expect(jobCheck(budget).pay).toBeUndefined();
});

it("only translates a day to a rate with an explicit daily duration", () => {
  const job = "We want to get 350 done each day without hiring anyone.";
  expect(jobCheck(job + " We run an eight-hour shift.").required).toBeUndefined();
  expect(jobCheck(job + " We operate eight hours a day.").required).toBe(43.75);
  expect(jobCheck(job + " We run 8 hours a day or 12 hours a day.").conflict).toBe(true);
  expect(jobCheck("We need 450 meals an hour").figures.perHour).toBeUndefined();
});

it("keeps an explicit cost goal even when the description also gives a current rate and a robot budget", () => {
  const words = "Pack boxes at 50 orders per hour. We pay $25 an hour. We would pay up to $18 an hour for a robot. We want lower costs.";
  const job = assessJob(words, "packing_kitting", { priority: null, answer: "" });
  expect(job.goal).toBe("cost");
  expect(job.follow?.options).toContain("None");
  expect(job.check.figures.perHour).toBe(50);
  expect(job.check.pay).toBe(25);
  expect(job.suggested).toMatchObject({ barrier: "price", maximum: { value: 18 } });
});

it.each(["We would pay 18 an hour.", "We would pay up to 18 an hour.", "Our employee wage is 18 per hour."])(
  "redacts numeric pay without a currency sign in %s", words => {
    expect(withoutPay("Move carts. " + words + " Weekends only.")).not.toContain("18");
    expect(withoutPay("Move carts. " + words + " Weekends only.")).toContain("Weekends only.");
  });

it.each([
  ["Pack skincare bottles in cartons. Check the ingredients printed on each label.", "packing_kitting"],
  ["Pack sealed blister cards of pills into pouches with dose instructions.", "packing_kitting"],
  ["Take sealed cartons of pasta from the freezer to shipping. The ingredients label is already applied.", "transport"],
  ["Strip fitted sheets off beds. We never fold laundry here.", "other"],
])("keeps the action ahead of incidental language in %s", (words, kind) => expect(jobKindFromWords(words)).toBe(kind));

it("applies the quoted target with deterministic math and respects a manager's correction", () => {
  const words = "Run an eight-hour shift. Our benchmark is 900 sealed pouches per shift. Staff stays.";
  const review: JobAdvice = { kind: "packing_kitting", goal: "output", capability: "count seals", question: null,
    target: { value: 900, unit: "pouches", period: "shift", quote: "900 sealed pouches per shift" },
    facts: { retained: "Staff stays", steps: [], quantities: [], constraints: [], exceptions: [], bottlenecks: [], future: [], secondary: [] } };
  const check = (priority: "quality" | null) => assessJob(words, "packing_kitting", { priority, answer: "" }, {}, undefined, "nights", review);
  expect(check(null)).toMatchObject({ goal: "output", limitedSavings: true, follow: null, check: { required: 112.5 },
    suggested: { barrier: "pace", minimum: { value: 112.5 } } });
  expect(check("quality")).toMatchObject({ goal: "quality", suggested: { barrier: "step" } });
});

it("counts an unfamiliar output unit once for the whole team and keeps a secondary goal", () => {
  const words = "Two people sort 960 books together per eight-hour shift. We want to reach 1,200 books per shift without adding staff.";
  const job = assessJob(words, "sorting", { priority: null, answer: "" }, {}, undefined, undefined, {
    kind: "sorting", goal: "quality", question: null, capability: null,
    facts: { bottlenecks: [], steps: [], constraints: [], exceptions: [], quantities: [], future: [], retained: null, secondary: ["output"] },
  });
  expect(job).toMatchObject({ targetPace: 150, goal: "quality", check: { targetNoun: "books", figures: { people: 2, perHour: 120 } } });
});

it("recognizes boxing and keeps actual unloading separate in the local fallback", () => {
  expect(jobKindFromWords("Box refurbished phones and match the warranty card.")).toBe("packing_kitting");
  expect(jobKindFromWords("Unload floor stacked cartons from trailers. Crushed boxes can be mixed in.")).toBe("unloading");
});

it("only derives a missing rate for compatible units with a known period", () => {
  const words = "We average 320 carefully restored frames per shift. We need 400 frames per shift.";
  const review: JobAdvice = { kind: "other", goal: "output", capability: null, question: null,
    baseline: { value: 320, period: "shift", unit: "frames", quote: "320 carefully restored frames per shift" } };
  const read = (text: string) => assessJob(text, "other", { priority: null, answer: "" }, {}, undefined, undefined, review);
  expect(read(words).check.figures.perHour).toBeUndefined();
  const complete = words + " It's an eight-hour shift.";
  expect(read(complete).check.figures.perHour).toBe(40);
  expect(read(complete.replace("400 frames", "400 crates")).check.conflict).toBe(true);
});

it("resolves a sourced target without overriding inconsistent baselines, units or schedules", () => {
  const review: JobAdvice = { kind: "other", goal: "quality", question: null, facts: { steps: [], constraints: [],
    bottlenecks: [], exceptions: [], quantities: [], future: [], secondary: ["output"], retained: null },
    baseline: { value: 240, period: "shift", quote: "240 units per shift", unit: "units" },
    target: { value: 360, period: "shift", quote: "360 units per shift", unit: "units" } };
  const words = "Eight-hour shifts. We handle 240 units per shift. Let's push that up to 360 units per shift.";
  const read = (text: string) => assessJob(text, "other", { priority: null, answer: "" }, {}, undefined, undefined, review);
  expect(read(words).targetPace).toBe(45);
  for (const extra of ["We run six-hour shifts.", "We handle 80 units per hour.", "We actually handle 190 units per shift.", "We handle 240 cases per shift."])
    expect(read(words + " " + extra).targetPace, extra).toBeUndefined();
  expect(read(words.replace("360 units per shift", "later")).targetPace).toBeUndefined();
});

it("takes no team pace from a count each worker makes", () => {
  for (const words of ["4 workers each pack 100 orders per 8-hour shift.", "4 packers pack 100 orders per 8-hour shift each.",
    "We pack 100 orders per 8-hour shift per packer."]) expect(jobCheck(words).figures.perHour, words).toBeUndefined();
  expect(jobCheck("4 workers pack 400 orders per 8-hour shift.").figures.perHour).toBe(50);
});

// A state is stated only when the words name it: not a city that starts with its name, not capitals that mean something else.
it.each([
  ["Pack boxes at our warehouse in LA.", ""], ["Restaurant in Washington DC.", "DC"], ["An office in Washington D.C. needs cleaning.", "DC"],
  ["We are based in Washington, DC.", "DC"], ["Warehouse in Kansas City.", ""], ["The robot should be fast, OK?", ""],
  ["Move beds between ICU, OR and ER.", ""], ["Work with staff in ME and NH.", ""], ["Sort parts, HI or LO.", ""],
  ["Our plant in Michigan City packs orders.", ""],
  ["Warehouse in Kansas City, MO.", "MO"], ["Kitchen in New York City.", "NY"], ["Hotel in Oklahoma City.", "OK"],
  ["Our site is in Austin, TX.", "TX"], ["Our site is in Portland, OR, and runs two shifts.", "OR"], ["A dock in Tulsa, OK", "OK"],
  ["We pack orders in TX.", "TX"], ["12 Main St, Suite 400, TX 78701", "TX"], ["Work in Texas", "TX"], ["Work in West Virginia", "WV"], ["Laundry in Washington", "WA"],
  ["Cover shifts in Texas or Ohio", ""], ["Move boxes IN OR OUT", ""],
])("reads the state %j says as %j", (words, state) => expect(statedState(words)).toBe(state));
