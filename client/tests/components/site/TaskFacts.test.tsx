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
    for (const label of ["Deployment timing", "Deployment conditions", "Ongoing price target"])
      expect(screen.getByText(label, { exact: true })).toBeTruthy();
  });

  // Stress test 2026-11-29 (K-2, J-15; owner-approved): an older job's card showed the site's own first-stage price or
  // budget under "Site's proposed deployment price" / "Target deployment budget". The row is gone; the stored value stays.
  it("shows no row for the site's own first-stage price or budget", () => {
    for (const pilotPriceStatus of ["site_offer", "target_budget"] as const) {
      const { container } = render(<TaskFacts details={details({ pilotPriceStatus })} />);
      expect(container.textContent).not.toMatch(/proposed deployment price|deployment budget|\$5,000 per month/);
      cleanup();
    }
  });
});
