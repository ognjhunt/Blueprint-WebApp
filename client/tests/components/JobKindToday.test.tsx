import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import {
  JOB_KIND_TODAY_HEADING, JOB_KIND_TODAY_NONE, JOB_KIND_TODAY_REPORTED, JOB_KIND_TODAY_VARIANT, JobKindToday, checkedDateInWords,
  jobKindTodayAtSites,
} from "@/components/site/JobKindToday";
import { JOB_KIND_TODAY } from "@/data/jobKindToday";

const SOURCE = "From public sources, checked December 6, 2026. These are not companies on Blueprint, and this is not a "
  + "promise that one will take your job.";
const companiesOf = (kind: keyof typeof JOB_KIND_TODAY) => JOB_KIND_TODAY[kind].examples.map(example => example.company);

/** "This kind of job today" (owner, 2026-12-06): on a described job's own page, by the kind its offers are matched by. */
describe("This kind of job today", () => {
  it("defaults to the variant that names no company", () => {
    expect(JOB_KIND_TODAY_VARIANT).toBe("count_only");
  });

  it("count only: says companies that deploy AI robots do it at customer sites, with the count, and names none", () => {
    render(<JobKindToday kind="packing_kitting" variant="count_only" />);
    expect(screen.getByRole("heading", { name: JOB_KIND_TODAY_HEADING })).toBeVisible();
    const card = screen.getByTestId("job-kind-today");
    expect(card).toHaveTextContent("Companies that deploy AI robots say on their own websites that their robots do this kind of "
      + "job at customer sites today. We found 3.");
    for (const company of companiesOf("packing_kitting")) expect(document.body).not.toHaveTextContent(company);
    expect(document.body).not.toHaveTextContent(/own site|press report/);
    expect(screen.getByText(SOURCE)).toBeVisible();
    expect(document.querySelector("a")).toBeNull();
  });

  it("writes a count of one as a word and other counts as digits", () => {
    const lead = "Companies that deploy AI robots say on their own websites that their robots do this kind of job at customer "
      + "sites today.";
    expect(jobKindTodayAtSites(1)).toBe(`${lead} We found one.`);
    expect(jobKindTodayAtSites(2)).toBe(`${lead} We found 2.`);
    expect(jobKindTodayAtSites(3)).toBe(`${lead} We found 3.`);
  });

  it("count only: says we found one when one company says so on its own website", () => {
    expect(JOB_KIND_TODAY.pick_and_place.examples.filter(example => example.basis === "own_site")).toHaveLength(1);
    render(<JobKindToday kind="pick_and_place" variant="count_only" />);
    expect(screen.getByTestId("job-kind-today")).toHaveTextContent(/We found one\.$/);
    expect(screen.getByTestId("job-kind-today")).not.toHaveTextContent("We found 1.");
  });

  it("named: lists each example by company name, what it says and 'own site', as plain text with no link", () => {
    render(<JobKindToday kind="food_portioning" variant="named" />);
    const items = within(screen.getByTestId("job-kind-today")).getAllByRole("listitem");
    expect(items).toHaveLength(JOB_KIND_TODAY.food_portioning.examples.length);
    JOB_KIND_TODAY.food_portioning.examples.forEach((example, index) => {
      expect(items[index]).toHaveTextContent(example.company);
      expect(items[index]).toHaveTextContent(example.line);
      expect(items[index]).toHaveTextContent("own site");
      expect(items[index]).not.toHaveTextContent(example.source);
    });
    expect(screen.getByTestId("job-kind-today")).toHaveTextContent(jobKindTodayAtSites(2));
    expect(screen.getByText(SOURCE)).toBeVisible();
    expect(document.querySelector("a")).toBeNull();
  });

  it("says plainly when none was found, with no list in either variant", () => {
    for (const variant of ["count_only", "named"] as const) {
      const { unmount } = render(<JobKindToday kind="unloading" variant={variant} />);
      expect(screen.getByTestId("job-kind-today")).toHaveTextContent(JOB_KIND_TODAY_NONE);
      expect(screen.queryByRole("list")).toBeNull();
      expect(screen.getByText(SOURCE)).toBeVisible();
      unmount();
    }
  });

  it("says a reported kind as reported, and names a press report as one in the named variant", async () => {
    vi.resetModules();
    vi.doMock("@/data/jobKindToday", async importOriginal => {
      const actual = await importOriginal<typeof import("@/data/jobKindToday")>();
      const reported = { state: "reported" as const, examples: [{ company: "Example Robotics", group: "C" as const,
        line: "A press report of work at a plant.", source: "example.test", basis: "press_report" as const, checked: "2026-12-06" }] };
      return { ...actual, jobKindTodayOf: (kind: unknown) => kind === "sorting" ? reported : actual.jobKindTodayOf(kind as never) };
    });
    const { JobKindToday: Mocked } = await import("@/components/site/JobKindToday");
    const { unmount } = render(<Mocked kind="sorting" variant="count_only" />);
    expect(screen.getByTestId("job-kind-today")).toHaveTextContent(JOB_KIND_TODAY_REPORTED);
    expect(document.body).not.toHaveTextContent("Example Robotics");
    unmount();
    render(<Mocked kind="sorting" variant="named" />);
    expect(screen.getByRole("listitem")).toHaveTextContent("Example Robotics");
    expect(screen.getByRole("listitem")).toHaveTextContent("press report");
    vi.doUnmock("@/data/jobKindToday");
  });

  it("shows nothing when the kind is unknown or Other: no block, no filler", () => {
    for (const kind of [null, undefined, "other"] as const) {
      const { container, unmount } = render(<JobKindToday kind={kind} variant="named" />);
      expect(container).toBeEmptyDOMElement();
      unmount();
    }
  });

  it("writes the checked date the same in every browser", () => {
    expect(checkedDateInWords("2026-12-06")).toBe("December 6, 2026");
  });
});
