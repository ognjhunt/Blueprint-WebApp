// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { TaskFacts } from "@/components/site/TaskFacts";
import type { TaskListingDetails } from "@/types/taskBrowse";

/**
 * A company's job card facts (Find jobs). An older record can still carry the site's own timing, budget and conditions
 * for a first stage; the labels say "deployment", never "pilot" (owner, 2026-11-28; stress test 2026-11-29, J-15). The
 * stored field names stay as they are.
 */
const details = (extra: Partial<TaskListingDetails> = {}): TaskListingDetails => ({ title: "Move cartons", taskFamily: "Recurring work",
  siteType: "Warehouse", region: "Texas", objects: "Cartons", cycleTarget: "30 seconds (site target)", pilotTiming: "Within a month",
  pilotBudget: "$5,000 per month", pilotPriceStatus: "site_offer", pilotConditions: "Four weeks including setup", ongoingTarget: "$4,000 per month",
  opportunity: "open", ...extra });

afterEach(cleanup);

describe("TaskFacts", () => {
  it("labels an older record's first-stage facts as deployment facts, never pilot", () => {
    const { container } = render(<TaskFacts details={details()} />);
    expect(container.textContent).not.toMatch(/pilot/i);
    for (const label of ["Deployment timing", "Site's proposed deployment price", "Deployment conditions", "Ongoing price target"])
      expect(screen.getByText(label, { exact: true })).toBeTruthy();
    cleanup();
    const budget = render(<TaskFacts details={details({ pilotPriceStatus: "target_budget" })} />);
    expect(screen.getByText("Target deployment budget", { exact: true })).toBeTruthy();
    expect(budget.container.textContent).not.toMatch(/pilot/i);
  });
});
