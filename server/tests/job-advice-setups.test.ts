// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { jobAdviceInstructions } from "../agents/job-advice-instructions";
import { currentDemos } from "../../client/src/data/jobDemos";

const now = Date.parse("2026-12-29");
afterEach(() => { vi.restoreAllMocks(); vi.resetModules(); vi.doUnmock("../../client/src/data/deployableSetups"); });

it("adds nothing to the prompt while no setup is listed", () => {
  const { fixed } = jobAdviceInstructions(currentDemos(now), {}, null as never);
  expect(fixed).not.toContain("setup-");
});

it("offers the model a listed setup by id and scope alone, and accepts it as a yes", async () => {
  vi.spyOn(Date, "now").mockReturnValue(now);
  const setup = { id: "setup-fixture", scope: "Stack loose bowls of one size on a table", title: "Stacking bowls",
    tests: [{ by: "Bench One", href: "https://one.example/runs", right: 20, tries: 20, unitsPerHour: 90, clip: "https://one.example/run.mp4", poster: "/one.webp",
      clipPermission: "https://one.example/licence", checked: "2026-12-20" }],
    equipment: [{ name: "Example robot arm", count: 2 }], cleared: "2026-12-22" };
  vi.doMock("../../client/src/data/deployableSetups", async original => {
    const real = await original<typeof import("../../client/src/data/deployableSetups")>();
    return { ...real, deployableSetups: [setup], currentSetups: () => [setup] };
  });
  const { getJobAdvice } = await import("../utils/jobAdvice");
  const none = { steps: ["stack the bowls"], constraints: [], bottlenecks: [], exceptions: [], quantities: [], future: [], secondary: [], retained: null };
  const call = vi.fn().mockResolvedValue({ status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify({
    kind: "other", goal: "staffing", uncertain: false, target: null, facts: none, siteState: null, related: false, verdict: "likely",
    approach: "An arm could pick up each bowl and set it on the stack.", match: "stack bowls between rushes", question: null, outlook: null,
    demo: { id: "setup-fixture", stepQuote: "stack the bowls" }, metrics: [], priorityQuote: null,
  }) }] }] });
  const review = await getJobAdvice("After lunch we stack the bowls by hand.", AbortSignal.timeout(5000), call);
  const sent = JSON.stringify(call.mock.calls[0][1]);
  expect(sent).toContain("setup-fixture");
  expect(sent).toContain("whole setup we can deploy");
  for (const hidden of ["one.example", "Example robot arm"]) expect(sent).not.toContain(hidden);
  expect(review).toMatchObject({ demoId: "setup-fixture", verdict: "likely" });
});


it.each([
  [75, 96, null],
  [94, 96, "You need 94 an hour"],
  [75, 97, "at least 97% success"],
] as const)("validates the compact review for %i trays/hour at %i%% before showing a setup", async (pace, quality, gap) => {
  vi.spyOn(Date, "now").mockReturnValue(now);
  const { getJobAdvice } = await import("../utils/jobAdvice");
  const { publishedAssessment } = await import("../../client/src/lib/firstRobot");
  const task = `Clear cutlery, small lids and paper cups from the table onto a tray in Texas. We need ${pace} trays per hour with ${quality}% success.`;
  const result = {
    kind: "other", goal: "output", siteState: "Texas", siteCity: null,
    steps: ["Clear cutlery", "onto a tray"], notes: [{ field: "items", quote: "small lids and paper cups" }],
    firstRobot: { scope: "first_robot", task: "clearTable", item: "setting", feed: "table", unit: "tray",
      variation: ["mix"], finish: ["clear"] },
    focus: "clearing a table", demoId: "setup-clear-table-to-tray", verdict: "likely", related: false,
    approach: "Two arms could put the items on a tray. Someone still resets the table.", question: null,
  };
  const call = vi.fn().mockResolvedValue({ status: "completed", output: [
    { type: "message", content: [{ type: "output_text", text: JSON.stringify(result) }] },
  ] });
  const flags = new Set<import("../utils/jobAdvice").ReviewFlag>();
  const telemetry = {};
  const review = await getJobAdvice(task, AbortSignal.timeout(5000), call, flags, telemetry, undefined, false);
  expect(telemetry).toMatchObject({ compactReview: true });
  expect(call).toHaveBeenCalledOnce();
  const request = call.mock.calls[0][1];
  expect(request.tools).toBeUndefined();
  expect(request.model).toBe("gpt-6.2-sol");
  expect(request.reasoning.effort).toBe("low");
  expect(request.input.at(-1).content).toContain(task);
  expect(request.input[0].content[0].text).not.toContain(task);
  expect(request.text.format.schema.properties).not.toHaveProperty("metrics");
  expect(request.text.format.schema.properties).not.toHaveProperty("target");
  expect([...request.text.format.schema.required].sort()).toEqual(Object.keys(result).sort());
  expect([...flags]).toEqual([]);
  expect(review).toMatchObject({ demoId: result.demoId, verdict: "likely", siteState: "TX",
    facts: { items: ["small lids and paper cups"], quantities: [`${pace} trays per hour`, `${quality}% success`], secondary: ["quality"] },
    target: { value: pace }, metrics: [{ target: quality, bound: "" }] });
  const comparison = publishedAssessment(task, review, null, now);
  if (gap) expect(comparison).toEqual({ match: null, gap: expect.stringContaining(gap) });
  else expect(comparison?.match?.tests[0]).toMatchObject({ right: 24, tries: 25, unitsPerHour: 93 });
});

it("does not invent a pace or round a strict requirement into a pass", async () => {
  const { shortJob } = await import("../utils/shortJob");
  expect(shortJob("Sort the empty bins by color.")).toEqual({ target: null, metrics: [] });
  expect(shortJob("Stack bowls. We need 85 bowls an hour with at least 96.5% accuracy.")).toMatchObject({
    target: { unit: "bowls", value: 85, period: "hour" }, metrics: [{ targetQuote: "at least 96.5% accuracy" }],
  });
  for (const words of [
    "We need 75 trays per hour.", "Stack boxes. We need 0 boxes per hour.",
    "Clear the table. We need 75 trays per hour with over 96% success.",
    "Clear the table. We need 75 trays per hour with 97% success, not 96%.",
    "Stack boxes. We need 10 boxes per hour with 101% accuracy.",
    "Stack boxes. Currently 75 boxes an hour, target 96.", "Lift a box every 30 seconds.",
    "Sort shirts. We want 75 units per operator per hour.", "Ship boxes for $7 each.",
    "Put one item into each box.", "We pay twenty per hour.", "Someone has to stay with the crew.",
    "Clear the table. We want to finance it.", "Do it without hiring.", "Sort a pile. We want a trial.",
    "Clear the table on weekdays.", "Clear the table Monday through Friday.",
    "We only need monitoring.", "Reassign the workers to another shift.",
    "Someone clears the table.", "Place fifteen cups on the table.", "Clear forty light cups.",
    "An operator stacks the bowls.", "A quarter of the trays will be damaged.",
  ]) expect(shortJob(words), words).toBeUndefined();
});

it("does not turn an unsupported selection in the short reply into a positive result", async () => {
  vi.spyOn(Date, "now").mockReturnValue(now);
  const { getJobAdvice } = await import("../utils/jobAdvice");
  const task = "Put a loose cup onto a tray from the table.";
  const result = {
    kind: "other", goal: "unknown", siteState: null, siteCity: null,
    steps: ["Imagined step"], notes: [{ field: "constraints", quote: "invented" }],
    firstRobot: { scope: "first_robot", task: "clearTable", item: "setting", feed: "table", unit: "tray",
      variation: [], finish: ["clear"] },
    focus: "clearing cups", demoId: "setup-clear-table-to-tray", related: false, verdict: "likely",
    approach: "An arm could move the cup.", question: null,
  };
  const call = vi.fn().mockResolvedValue({ status: "completed", output: [
    { type: "message", content: [{ type: "output_text", text: JSON.stringify(result) }] },
  ] });
  const review = await getJobAdvice(task, AbortSignal.timeout(5000), call, undefined, undefined, undefined, false);
  expect(review.demoId).toBeUndefined();
  expect(review.verdict).toBe("unclear");
  expect(review.facts).toMatchObject({ steps: [], constraints: [] });
  expect(review.target).toBeUndefined();
  expect(call).toHaveBeenCalledOnce();
});
