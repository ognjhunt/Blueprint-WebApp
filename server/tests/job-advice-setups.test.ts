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

