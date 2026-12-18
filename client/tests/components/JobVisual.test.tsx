import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ResultHeading } from "@/components/site/TaskEvidence";
import { JobVisual, JobGoals, RelatedDemo } from "@/components/site/JobVisual";
import type { JobAdvice } from "@/lib/jobAdvice";
import { jobCheck } from "@/lib/jobCheck";
import type { JobKindTodayExample } from "@/data/jobKindToday";

const review: JobAdvice = { kind: "sorting", related: true, goal: "quality", question: null, capability: null,
  workflow: [
    { activity: "inspect", label: "Check book condition" },
    { activity: "review", label: "Set aside exceptions" },
    { activity: "sort", label: "Sort into bins" },
  ] };
const example: JobKindTodayExample = { company: "Fixture", source: "https://fixture.example/", basis: "own_site",
  line: "Sorting.", checked: "2026-12-17", group: "A",
  video: { activity: "sort", caption: "Sorting books", path: "/job-examples/demo.mp4",
    poster: "/job-examples/poster.webp", captions: "/job-examples/demo.vtt" } };

it("uses a labeled diagram until a reviewed clip covers the relevant action", () => {
  const view = render(<JobVisual review={review} />);
  expect(screen.getByText("Example workflow")).toBeVisible();
  expect(screen.getAllByRole("listitem").map(li => li.textContent)).toEqual(review.workflow!.map(s => s.label));
  view.rerender(<JobVisual review={review} example={example} />);
  expect(view.container.querySelector("video")).toHaveAttribute("src", example.video!.path);
  expect(view.container.querySelector("video")).not.toHaveAttribute("autoplay");
  view.rerender(<JobVisual review={{ ...review, related: false }} example={example} />);
  expect(view.container.querySelector("video")).toBeNull();
  view.rerender(<JobVisual review={{ ...review, workflow: [{ activity: "fold", label: "Fold towels" }] }} example={example} />);
  expect(view.container).toBeEmptyDOMElement();
});

it("renders the team's current and requested output without multiplying by staff", () => {
  const check = jobCheck("Two people sort 960 books together per eight-hour shift. We want to reach 1,200 books per shift without adding staff.");
  const { container } = render(<JobGoals review={review} check={check} pace={check.figures.perHour!} target={check.required} />);
  for (const phrase of ["25.0% more", "Books per hour", "960 → 1,200", "120 → 150"]) expect(container).toHaveTextContent(phrase);
});

it("distinguishes counting from fastening and numbers the steps for duplicate or unknown symbols", () => {
  const steps = [{ activity: "count", label: "Count parts" }, { activity: "fasten", label: "Attach tag" }] as const;
  const view = render(<JobVisual review={{ ...review, workflow: [...steps] }} />);
  expect(view.container.querySelector(".lucide-list-ordered")).toBeInTheDocument();
  expect(view.container.querySelector(".lucide-paperclip")).toBeInTheDocument();
  for (const activity of ["count", "other"] as const) {
    view.rerender(<JobVisual review={{ ...review, workflow: [steps[0], { activity, label: "Check totals" }] }} />);
    expect([...view.container.querySelectorAll(".dj-step-number")].map(el => el.getAttribute("data-step"))).toEqual(["1", "2"]);
    expect(screen.getAllByRole("listitem").map(li => li.textContent)).toEqual(["Count parts", "Check totals"]);
  }
});

it("shows human review as a separate destination and never flattens a broken decision", () => {
  const flow: JobAdvice = { ...review, split: { normal: "Intact", exception: "Damaged" },
    workflow: [review.workflow![0], review.workflow![2], review.workflow![1]] };
  const view = render(<JobVisual review={flow} />);
  expect(screen.queryByRole("list")).toBeNull();
  expect(screen.getByText("Intact").nextElementSibling).toHaveTextContent("Sort into bins");
  expect(screen.getByText("Damaged").nextElementSibling).toHaveTextContent("Set aside exceptions");
  view.rerender(<JobVisual review={{ ...flow, workflow: flow.workflow!.slice(0, 2) }} />);
  expect(view.container).toBeEmptyDOMElement();
});

it("backs a positive headline with a current source and never borrows it for unrelated work", () => {
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date("2026-12-17"));
    const view = render(<ResultHeading kind="packing_kitting" related focus="bagging items" targetPace={150} />);
    expect(screen.getByText(/24 seconds per unit/)).toHaveTextContent("We haven’t verified that pace for your job.");
    expect(screen.getByRole("heading")).toHaveTextContent("A robot could help with packing.");
    expect(screen.getByRole("link", { name: "Ultra" })).toHaveAttribute("href", "https://ultra.tech/");
    view.rerender(<ResultHeading kind="packing_kitting" related={false} focus="banding paper bundles" targetPace={150} />);
    expect(screen.queryByText(/seconds per unit/)).toBeNull();
    expect(screen.getByRole("heading")).toHaveTextContent("We haven’t verified a robot for banding paper bundles yet.");
    expect(screen.queryByRole("link")).toBeNull();
    vi.setSystemTime(new Date("2027-12-17"));
    view.rerender(<ResultHeading kind="packing_kitting" related focus="bagging items" />);
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.getByRole("heading")).not.toHaveTextContent("could help");
  } finally { vi.useRealTimers(); }
});

it("leads with the owner's ranked measure and shows comparable totals without an invented hourly rate", () => {
  const words = "The crew processes 400 pouches per shift. Need 560 pouches per shift. Output comes first.";
  const check = jobCheck(words);
  const goals: JobAdvice = { ...review, goal: "output", priorityQuote: "Output comes first",
    target: { quote: "560 pouches per shift", value: 560, unit: "pouches", period: "shift" },
    baseline: { quote: "400 pouches per shift", value: 400, unit: "pouches", period: "shift" },
    metrics: [{ label: "Label reprints", unit: "percent", current: 7, target: 2, bound: "<", goal: "quality" }] };
  const view = render(<JobGoals review={goals} check={check} pace={null} />);
  expect(screen.getByRole("heading")).toHaveTextContent("Output first");
  expect(screen.getAllByRole("term").map(x => x.textContent)).toEqual(["Pouches per shift", "Label reprints"]);
  expect(view.container).toHaveTextContent("400 → 560");
  expect(view.container).toHaveTextContent("7% → <2%");
  expect(view.container).not.toHaveTextContent("per hour");
  view.rerender(<JobGoals review={{ ...goals, goal: "quality" }} check={check} pace={null} />);
  expect(screen.getAllByRole("term")[0]).toHaveTextContent("Label reprints");
});

it("does not invent a starting value for a standalone target", () => {
  const goals: JobAdvice = { ...review, metrics: [{ label: "Waste", unit: "percent", target: 2, bound: "<", goal: "quality" }] };
  const view = render(<JobGoals review={goals} check={jobCheck("Portion fresh fruit.")} pace={null} />);
  expect(view.container).toHaveTextContent("Waste<2%");
  expect(view.container).not.toHaveTextContent("→");
});

it("keeps the increase and known count unit when the owner prioritizes output and states only a target number", () => {
  const check = jobCheck("600 parcels per shift. We need to get to 900 without new hires. Eight-hour shifts.");
  const advice: JobAdvice = { ...review, goal: "output", priorityQuote: "Output comes first",
    baseline: { value: 600, unit: "parcels", period: "shift", quote: "600 parcels per shift" } };
  const view = render(<JobGoals review={advice} check={check} pace={75} target={112.5} />);
  expect(view.container).toHaveTextContent("50.0% more");
  expect(view.container).toHaveTextContent("Parcels per hour");
});

it("keeps a single related demo optional, attributed, local until clicked and independent of offer coverage", () => {
  const clock = vi.spyOn(Date, "now").mockReturnValue(Date.parse("2026-12-18"));
  try {
    const renderLink = (demoId: string) => <RelatedDemo review={{ ...review, related: false, demoId }} />;
    const view = render(renderLink("dyna-shirts"));
    const link = screen.getByRole("link", { name: /Laying out shirts/ });
    expect(link).toHaveTextContent("Dyna Robotics · Video");
    expect(link).toHaveAttribute("href", expect.stringMatching(/^https:\/\/www\.dyna\.co\/videos\/.*\.mp4$/));
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(view.container.querySelector("video, iframe")).toBeNull();
    const thumbnail = link.querySelector("img")!;
    expect(thumbnail).toHaveAttribute("src", "/api/public/job-demo-preview/dyna-shirts");
    expect(thumbnail).toHaveAttribute("referrerpolicy", "no-referrer");
    fireEvent.error(thumbnail);
    expect(thumbnail.hidden).toBe(true);
    expect(link).toBeVisible();
    expect(link.querySelector(".dj-demo-preview svg")).toBeVisible();
    view.rerender(renderLink("isaac"));
    expect(link).toHaveTextContent("Weave Robotics · Video");
    expect(link.querySelector("img")).toBeVisible();
    view.rerender(renderLink("cassie"));
    expect(screen.getByRole("link")).toHaveTextContent("Stacking cases");
    view.rerender(renderLink("https://example.test"));
    expect(view.container).toBeEmptyDOMElement();
    clock.mockReturnValue(Date.parse("2027-12-18"));
    view.rerender(renderLink("cassie"));
    expect(view.container).toBeEmptyDOMElement();
  } finally { clock.mockRestore(); }
});

it("quantifies the shortfall separately from the requested rate and quality", () => {
  const stage = { mode: "line_rate" as const, parallel: 1, batch: 95, seconds: 3600, quotes: [] };
  const limit = { maximum: 95, hours: 1, requested: 120, period: "hour" as const, unit: "books", exceeds: true, gap: 25, stage };
  const check = jobCheck("We sort 80 books per hour. We want 120 books per hour.");
  const view = render(<JobGoals review={review} check={{ ...check, targetNoun: "books" }}
    pace={80} target={120} goal="output" limit={limit} />);
  expect(view.container).toHaveTextContent("80 → 120");
  expect(view.container).toHaveTextContent("95 books per hour");
  expect(view.container).toHaveTextContent("25 short of your goal");
});

it("shows the change in daily workload without inventing hours, and never divides a workload with no target back to the manager", () => {
  const baseline = { value: 300, quote: "300 boxes a day", period: "day" as const, unit: "boxes" };
  const target = { ...baseline, value: 450, quote: "450 boxes a day" };
  const check = { ...jobCheck("Pack boxes"), target: 450, targetNoun: "boxes", targetPeriod: target.period };
  const view = render(<JobGoals review={{ baseline, target, question: null }} check={check} pace={null} />);
  expect(view.container.textContent).toContain("50.0% more");
  expect(view.container.textContent).not.toContain("per hour");
  view.rerender(<JobGoals review={{ baseline, question: null }} check={{
    ...check, target: undefined, dailyHours: 4, figures: { perHour: 75 } }} pace={75} />);
  // The workload is the manager's own figure. The pace it gives waits in the details under the email box.
  expect(view.container.textContent).toBe("");
});
