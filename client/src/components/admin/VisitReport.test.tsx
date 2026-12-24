// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { buildMeasurementReport } from "../../../../server/utils/measurementReport";
import { VisitReportBody } from "./VisitReport";

afterEach(cleanup);
const at = Date.UTC(2026, 11, 24, 12);
const data = (truncated: boolean) => buildMeasurementReport({ truncated, days: 1, now: at, events: ["page_view", "waitlist_joined"].map((name, i) => (
  { id: String(i), name: name as "page_view", at: at - 10 + i, analytics: true, marketing: false, replay: false, page: "home" as const, visitor: "v", session: "s" })) });
const shown = (label: string) => screen.getByText(label, { selector: ".visit-summary dt" }).nextElementSibling!.textContent;

it("shows no headline rate worked out from a partial sample", () => {
  const view = render(<VisitReportBody data={data(false)} />);
  expect(shown("Waitlist signup rate")).toBe("100.0%");
  view.rerender(<VisitReportBody data={data(true)} />);
  for (const label of ["Waitlist signup rate", "Verification rate", "Bounce rate"]) expect(shown(label)).toBe("—");
  // Counts are still counts of what was read.
  expect(shown("Sessions")).toBe("1");
});
