import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { JobVisual, JobGoals } from "@/components/site/JobVisual";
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
