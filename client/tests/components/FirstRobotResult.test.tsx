import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { FirstRobotResult, PublishedEconomics } from "@/components/site/FirstRobotResult";
import { businessCase, type PublicRun } from "@/lib/managedContract";
import { firstNumbers, firstReading, outside, publishedAssessment, publishedExplanation, publishedMatch, reviewCopy } from "@/lib/firstRobot";
import type { JobAdvice } from "@/lib/jobAdvice";
import type { UpdateTask } from "@/lib/taskUpdates";
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (h: unknown) => h }));
vi.mock("@/lib/appCheck", () => ({ withAppCheckHeader: async (h: unknown) => h }));
vi.mock("@/lib/useMeasuredView", () => ({ useMeasuredView: () => undefined }));
const task = {
  kind: "other",
  source: "self",
  task: "Put one sealed pack into each tray label up, varying positions, individually separated.",
} as UpdateTask;
const advice = {
  verdict: "likely",
  target: { value: 600, period: "shift", unit: "trays" },
  basis: { shiftHours: 8, people: 1, weekHours: 40, pay: 25, payroll: "unknown" },
  firstRobot: {
    task: "tray",
    item: "bag",
    feed: "separate",
    unit: "tray",
    variation: ["pose"],
    finish: ["single", "up"],
    scope: "first_robot",
  },
} as unknown as JobAdvice;
const run: PublicRun = {
  source: "Test lab",
  href: "https://test.example/row",
  arms: ["Arm A", "Arm A"],
  gripper: "Grip B",
  cameras: "Two wrist views",
  successes: 95,
  attempts: 100,
  elapsedSeconds: 4560,
  clips: [
    {
      source: "Test lab",
      href: "https://test.example/run",
      id: "clip-aaaaaaaaaaaaaaaa",
      title: "One pack into each tray",
      difference: "Check pack size",
      format: "video/mp4",
    },
  ],
};
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
const input = (name: RegExp, value: string) => fireEvent.change(screen.getByLabelText(name), { target: { value } });
const press = (name: RegExp) => fireEvent.click(screen.getByRole("button", { name }));

describe("published examples before Office intake is enabled", () => {
  const words = "Clear cutlery and paper cups from the table onto a tray.";
  const now = Date.parse("2026-12-29T18:00:00Z");
  const listed: JobAdvice = {
    demoId: "setup-clear-table-to-tray", question: null, verdict: "likely",
    firstRobot: { task: "clearTable", item: "setting", feed: "table", finish: ["clear"], unit: "tray",
      variation: ["pose"], scope: "first_robot" },
  };
  it("keeps the licensed example and uses the reset-inclusive rate and corrected count", () => {
    expect(publishedMatch(words, listed, 93, now)?.tests[0]).toMatchObject({
      right: 24, tries: 25, unitsPerHour: 93, clip: "/setups/tray.mp4",
    });
    expect(publishedMatch(words, listed, 93.1, now)).toBeNull();
    const faster = { ...listed, target: { value: 94, period: "hour" as const, unit: "trays", quote: "94 trays per hour" } };
    expect(publishedAssessment(words, faster, 94, now)).toEqual({ match: null, gap: expect.stringMatching(/93 trays an hour.*reset.*94 an hour/) });
    expect(publishedAssessment("Fill shipping trays with cutlery packs from a table.", faster, 94, now)).toBeNull();
    expect(publishedAssessment(words, { ...faster, managedReview: true }, 94, now)).toBeNull();
    expect(publishedAssessment(words, faster, 94, Date.parse("2028-01-01"))).toBeNull();
    expect(publishedAssessment(words, { ...listed, metrics: [{ label: "success rate", goal: "quality", unit: "percent",
      target: 97, bound: "≥" }] }, 90, now)).toMatchObject({ match: null, gap: expect.stringMatching(/24 of 25.*97%/) });
    expect(publishedMatch(words, { ...listed, target: { value: 373, unit: "trays", period: "shift", quote: "373 trays" },
      basis: { shiftHours: 8, payroll: "unknown" } }, 47, now)).toBeNull();
    expect(publishedMatch(words, { ...listed, metrics: [{ label: "success rate", goal: "quality", unit: "percent",
      target: 97, bound: "≥" }] }, 90, now)).toBeNull();
  });
  it("explains the difference between an existing pace, a goal and a missing requirement", () => {
    const baseline = { value: 75, unit: "trays", period: "hour" as const, quote: "75 trays per hour" };
    expect(publishedExplanation(publishedAssessment(words, { ...listed, baseline }, 75, now)))
      .toContain("beat your current pace by about 18 trays an hour");
    expect(publishedExplanation(publishedAssessment(words, { ...listed, target: baseline }, 75, now)))
      .toContain("beat your speed target by about 18 trays an hour");
    expect(publishedExplanation(publishedAssessment(words, listed, null, now))).toContain("need your required pace");
    expect(publishedExplanation(null)).toBeUndefined();
  });

  it("compares full tables or trays and respects the scheduled days and strict quality goals", () => {
    const weekly = (value: number, unit = "trays", dailyHours?: number) => publishedMatch(words, {
      ...listed, target: { value, unit, period: "week", quote: `${value} ${unit} per week` },
      basis: { weekHours: 40, dailyHours, payroll: "unknown" },
    }, value / 40, now);
    expect(weekly(1860, "trays", 8)).not.toBeNull();
    expect(weekly(1861, "trays", 8)).toBeNull();
    expect(weekly(2605)).toBeNull();
    expect(weekly(100, "pieces")).toBeNull();
    expect(publishedMatch(words, { ...listed, metrics: [
      { label: "accuracy", goal: "quality", unit: "percent", target: 95, bound: "≥" },
      { label: "independent success", goal: "quality", unit: "percent", target: 96, bound: ">" },
    ] }, 90, now)).toBeNull();
  });
  it("cannot override task differences, a withdrawal, or a live catalog decision", () => {
    expect(publishedMatch(words, { ...listed, managedReview: true }, 75, now)).toBeNull();
    expect(publishedMatch(words, { ...listed, firstRobot: advice.firstRobot }, 75, now)).toBeNull();
    expect(publishedMatch(words, { ...listed, demoId: "setup-retired" }, 75, now)).toBeNull();
    expect(publishedMatch(words, listed, 75, Date.parse("2028-01-01"))).toBeNull();
    expect(publishedMatch("Put one cutlery pack from the table into each shipping tray.", listed, 75, now)).toBeNull();
    expect(publishedMatch("Move motor parts to a tray.", listed, 75, now)).toBeNull();
  });
});

describe("first physical AI robot", () => {
  it("keeps the interactive illustration separate, including zero savings and losses", () => {
    render(<PublishedEconomics advice={{} as JobAdvice} range={[13016.50, 16016.50]} />);
    const slider = screen.getByRole("slider", { name: "Paid hours eliminated in the example month" });
    expect(screen.getByText("$500 saved")).toBeVisible();
    expect(screen.getByText("26.1–32.1 months")).toBeVisible();
    expect(screen.getByText("About $13,000–$16,000")).toBeVisible();
    expect(screen.getByText("20 paid hours")).toBeVisible();
    expect(screen.getByText("Labor + robot")).toBeVisible();
    expect(screen.getByText(/Remaining labor at \$25\/hour costs \$1,500.*Fullshift costs \$420 and upkeep costs \$80/)).toBeVisible();
    fireEvent.change(slider, { target: { value: "20" } });
    expect(screen.getByText("Break-even")).toBeVisible();
    expect(screen.queryByText("26.1–32.1 months")).toBeNull();
    fireEvent.change(slider, { target: { value: "0" } });
    expect(screen.getByText("$500 more")).toBeVisible();
    expect(screen.getByText(/no payback for equipment/)).toBeVisible();
    press(/Use my numbers/);
    for (const label of [/Paid team hours today/, /Labor cost per hour/, /Paid hours you’d actually save/, /Hours the robot would work/, /Upkeep and other costs/])
      expect(screen.getByLabelText(label)).toHaveValue(null);
    expect(screen.queryByText("$500 more")).toBeNull();
    input(/Paid team hours today/, "50");
    input(/Paid hours you’d actually save/, "51");
    expect(screen.getByRole("alert")).toHaveTextContent(/can’t exceed/);
    expect(screen.queryByText(/saved$/)).toBeNull();
  });

  it("compares the payback budget with both ends of the unrounded setup range", () => {
    render(<PublishedEconomics advice={{} as JobAdvice} range={[13016.50, 16016.50]} />);
    press(/Use my numbers/);
    input(/Paid team hours today/, "100");
    input(/Labor cost per hour/, "25");
    input(/Paid hours you’d actually save/, "60");
    input(/Hours the robot would work/, "65");
    input(/Upkeep and other costs/, "5");
    expect(screen.getByText(/Even the low end/)).toHaveTextContent("12-month payback target allows up to $12,000");
    input(/Target payback/, "13");
    expect(screen.getByText(/Even the low end/)).toHaveTextContent("$13,000");
    input(/Target payback/, "14");
    expect(screen.getByText(/Only part of the estimated range fits/)).toHaveTextContent("$14,000");
    input(/Target payback/, "17");
    expect(screen.getByText(/The estimated range fits/)).toHaveTextContent("$17,000");
    input(/Paid hours you’d actually save/, "0");
    expect(screen.queryByText(/payback allows/)).toBeNull();
  });

  it("withholds an illustrative return without a matching setup and honors unchanged payroll", () => {
    const { rerender } = render(<PublishedEconomics advice={{} as JobAdvice} />);
    expect(screen.getByText(/16.8 paid hours/)).toBeVisible();
    expect(screen.queryByRole("slider")).toBeNull();
    expect(screen.queryByText("$500 saved")).toBeNull();
    press(/Use my numbers/);
    expect(screen.getByText("Fullshift charges $3 per active hour for AI plus $100–$500 per month for management if a setup qualifies.")).toBeVisible();
    rerender(<PublishedEconomics key="reassigned" advice={{ basis: { payroll: "unchanged" } } as JobAdvice} range={[13016.50, 16016.50]} />);
    expect(screen.getByLabelText(/Paid hours you’d actually save/)).toHaveValue(0);
    expect(screen.queryByRole("slider")).toBeNull();
  });
  it("separates monthly payroll, hourly use, management and upkeep until an installed quote exists", () => {
    const e = { ...firstNumbers(advice), avoidedHours: 80, upkeep: 240, activeHours: 160 };
    expect(e.monthlyLaborHours).toBe(173.33);
    expect(businessCase(e)).toMatchObject({ inference: 480, fees: 780, monthly: 980, ceiling: 11760, payback: null });
    expect(businessCase({ ...e, avoidedHours: null }, 11000).targetHours).toBeCloseTo((1020 + 11000 / 12) / 25);
    expect(businessCase({ ...e, upkeep: null }, 11000).targetHours).toBeNull();
    expect(businessCase({ ...e, management: 0 }, 11000).payback).toBeCloseTo(11000 / 1280);
    expect(businessCase({ ...e, avoidedHours: 0 }, 11000)).toMatchObject({ monthly: -1020, payback: null, ceiling: 0 });
    expect(businessCase({ ...e, upkeep: null }, 11000)).toMatchObject({ monthly: null, payback: null, ceiling: null });
    expect(firstReading("Stack bowls in shipping trays")).toMatchObject({ task: "stack", item: "bowl" });
    expect(outside("We already own a robot.")).toBe(true);
    expect(outside("We don’t already own a robot.")).toBe(false);
    expect(outside("We don't already have a robot.")).toBe(false);
    expect(outside("We do not already use a robot.")).toBe(false);
    expect(outside("We don't already have an arm, but we already use a robot.")).toBe(true);
    expect(firstReading("The object is always in a fixed position.").variation).toEqual([]);
    expect(firstReading("Put packs in trays. Nothing changes.").variation).toEqual(["fixed"]);
    expect(firstReading("Stack mixed products except new SKUs.").variation).toEqual(["mix"]);
    expect(firstReading("Nothing changes except new SKUs.").variation).toEqual(["unseen"]);
    expect(firstReading("Stack mixed products, including new SKUs.").variation).toEqual(["mix", "unseen"]);
    expect(firstReading("Stack different sizes. No new SKUs.").variation).toEqual(["mix"]);
    expect(firstReading("Handle previously unseen products.").variation).toEqual(["unseen"]);
    expect(firstReading("Clear a table onto a tray")).toMatchObject({ task: "clearTable" });
    expect(firstReading("Put one bag into each shipping tray")).toMatchObject({ task: "tray" });
    const saved = reviewCopy({
      ...task,
      requirements: {
        steps: ["Put one sealed pack"],
        constraints: [],
        exceptions: [],
        secondary: [],
        quantities: ["$26 per hour"],
        retained: null,
        future: [],
        bottlenecks: [],
      },
    });
    expect(saved.requirements?.steps).toEqual(["Put one sealed pack"]);
    expect(saved.requirements?.quantities).toEqual([]);
  });
  it("does not conflate scheduled availability with active time or assume an unclear service is in scope", async () => {
    const request = vi.fn(async () => Response.json({ reason: "no_evidence" }));
    vi.stubGlobal("fetch", request);
    render(
      <FirstRobotResult
        task={task}
        advice={{ ...advice, firstRobot: { ...advice.firstRobot!, scope: "unclear" }, preferences: { robotHours: 40 } }}
      />,
    );
    expect(screen.getByText(/40 available hours a week. Only count the time/)).toBeVisible();
    expect(screen.getByLabelText(/Hours the robot would work/)).toHaveValue(null);
    expect(request).not.toHaveBeenCalled();
    fireEvent.click(screen.getByLabelText(/We want our first AI robot/));
    expect(await screen.findByText(/don’t have an approved setup/, {}, { timeout: 3000 })).toBeVisible();
    expect(request).toHaveBeenCalledTimes(1);
  });
  it("distinguishes a fixed presentation from unknown and variable items", () => {
    vi.stubGlobal("fetch", async () => Response.json({ reason: "no_evidence" }));
    render(
      <FirstRobotResult task={task} advice={{ ...advice, firstRobot: { ...advice.firstRobot!, variation: [] } }} />,
    );
    expect(screen.getByRole("heading", { name: "A few more details" })).toBeVisible();
    const fixed = screen.getByRole("button", { name: "Nothing changes" });
    const pose = screen.getByRole("button", { name: "Position or orientation" });
    expect(fixed).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(fixed);
    expect(fixed).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(pose);
    expect(fixed).toHaveAttribute("aria-pressed", "false");
    expect(pose).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(fixed);
    expect(pose).toHaveAttribute("aria-pressed", "false");
  });
  it("never decides yes from advice or an unavailable catalog", async () => {
    const request = vi.fn(async () => new Response("offline", { status: 503 }));
    vi.stubGlobal("fetch", request);
    const { rerender } = render(<FirstRobotResult task={task} advice={advice} />);
    expect(
      await screen.findByRole("heading", { name: "Benchmark check unavailable" }, { timeout: 3000 }),
    ).toBeVisible();
    expect(screen.queryByText(/Yes, a robot has done this/)).toBeNull();
    rerender(<FirstRobotResult key="out" task={{ ...task, task: "I just want a fixture" }} advice={advice} />);
    expect(screen.getByRole("heading", { name: "Not something we do" })).toBeVisible();
    expect(screen.queryByText(/Would it pay/)).toBeNull();
    expect(request).toHaveBeenCalledTimes(1);
  });
  it("asks for an inclusive minimum when the job requires strictly more than the measured rate", async () => {
    const request = vi.fn().mockImplementation(() => Promise.resolve(Response.json({ reason: "quality" })));
    vi.stubGlobal("fetch", request);
    render(<FirstRobotResult task={task} advice={{ ...advice, metrics: [
      { label: "accuracy", goal: "quality", unit: "percent", target: 95, bound: "≥" },
      { label: "independent success", goal: "quality", unit: "percent", target: 96, bound: ">" },
    ] }} />);
    expect(screen.getByText(/calls for over 96%/)).toBeVisible();
    expect(screen.getByLabelText(/Minimum success/)).toHaveValue(96);
    expect(request).not.toHaveBeenCalled();
    input(/Minimum success/, "96.5");
    await screen.findByRole("heading", { name: "Not yet" }, { timeout: 3000 });
    expect(request).toHaveBeenCalledTimes(1);
    expect(JSON.parse(request.mock.calls[0][1].body).work.minimumSuccess).toBe(96.5);
  });
  it("loads only a poster before a visitor asks to see the matched run. Changing the deadline removes the old result immediately", async () => {
    const calls: Record<string, unknown>[] = [];
    const revoke = vi.fn(),
      play = vi.fn().mockResolvedValue(undefined);
    vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(play);
    vi.stubGlobal(
      "URL",
      class extends URL {
        static createObjectURL() {
          return "blob:example";
        }
        static revokeObjectURL = revoke;
      },
    );
    vi.stubGlobal("fetch", async (path: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      calls.push(body);
      if (path.endsWith("/clip"))
        return new Response("fixture", {
          headers: { "Content-Type": body.poster ? "image/jpeg" : run.clips[0].format },
        });
      return Response.json(body.work.units === 600 ? { reason: "matched", run } : { reason: "pace" });
    });
    const { container } = render(<FirstRobotResult task={task} advice={advice} />);
    expect(await screen.findByText("Yes, a robot has done this.", {}, { timeout: 3000 })).toBeVisible();
    await screen.findByRole("button", { name: "Watch a successful run" });
    expect(container.querySelector("video")).toBeNull();
    expect(screen.getByText("2 × Arm A")).not.toBeVisible();
    fireEvent.click(screen.getByText("Equipment and technical details"));
    expect(screen.getByText("2 × Arm A")).toBeVisible();
    expect(calls.map((c) => c.poster)).toEqual([undefined, true]);
    expect(calls[0]).toEqual({ work: firstReading(task.task, advice) });
    expect(JSON.stringify(calls)).not.toContain(task.task);
    press(/Watch a successful run/);
    await waitFor(() => expect(container.querySelector("video")).toHaveAttribute("poster", "blob:example"));
    expect(calls[2].poster).toBe(false);
    expect(play).toHaveBeenCalledTimes(1);
    press(/Check or change job details/);
    input(/Good units needed/, "601");
    expect(screen.queryByText(/Yes, a robot has done this/)).toBeNull();
    expect(container.querySelector("video")).toBeNull();
    expect(await screen.findByText("Not yet", {}, { timeout: 3000 })).toBeVisible();
    expect(revoke).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("button", { name: "Tell me when it’s possible" })).toBeVisible();
  });
  it("offers a one-job confirmation without sending private arithmetic by default", async () => {
    const saves: any[] = [];
    vi.stubGlobal("fetch", async (path: string, init: RequestInit) => {
      if (path.endsWith("/check")) return Response.json({ reason: "matched", run: { ...run, clips: [] } });
      saves.push(JSON.parse(String(init.body)));
      return Response.json({ ok: true });
    });
    render(<FirstRobotResult task={task} advice={advice} />);
    await screen.findByText("Yes, a robot has done this.", {}, { timeout: 3000 });
    input(/Paid hours you’d actually save/, "80");
    input(/Hours the robot would work/, "160");
    input(/Upkeep and other costs/, "240");
    expect(screen.getByText("$11,760")).toBeVisible();
    expect(screen.queryByText(/Estimated simple payback/)).toBeNull();
    fireEvent.click(screen.getByLabelText(/I have an installed/));
    input(/All-in quote/, "11000");
    expect(screen.getByText("11.3 months")).toBeVisible();
    expect(screen.getByText("77.5 paid hours to save each month")).toBeVisible();
    press(/Request a deployment review/);
    input(/Work email/, "person@example.org");
    fireEvent.click(screen.getByLabelText(/My business wants/));
    press(/Send me a code/);
    await screen.findByLabelText(/Email code/);
    expect(saves[0].request.intent).toBe("review");
    expect(saves[0].request).not.toHaveProperty("economics");
    expect(JSON.stringify(saves[0])).not.toContain("11000");
    fireEvent.click(screen.getByLabelText(/Include my cost/));
    expect(screen.queryByLabelText(/Email code/)).toBeNull();
    press(/Send me a code/);
    await screen.findByLabelText(/Email code/);
    expect(saves[1].request.economics.management).toBe(300);
    input(/Email code/, "232323");
    press(/Confirm review request/);
    expect(await screen.findByText("Review requested")).toBeVisible();
    expect(saves[2].request).toEqual(saves[1].request);
  });
});
