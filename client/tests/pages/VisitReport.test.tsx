import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { VisitReportBody } from "@/components/admin/VisitReport";
import { buildMeasurementReport } from "../../../server/utils/measurementReport";

describe("visit report", () => {
  it("renders empty observations with undefined rates and discloses partial samples", () => {
    const data = buildMeasurementReport({ events: [], days: 7, now: Date.UTC(2026, 0, 1), truncated: true });
    render(<VisitReportBody data={data} />);
    expect(screen.getByRole("status")).toHaveTextContent("partial sample");
    expect(screen.getByText("No consenting visits were observed in this window.")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Conversion and drop-off"));
    expect(screen.getByRole("table", { name: "Session funnel" })).toHaveTextContent("—");
    expect(screen.queryByRole("button", { name: "Play steps" })).toBeNull();
  });
  it("changes the selected step without reading any raw event data", () => {
    const data = buildMeasurementReport({ events: [], days: 1, now: Date.UTC(2026, 0, 1), truncated: false });
    data.recordings = [{ steps: [{ second: 0, action: "page view", page: "Home" }, { second: 5, action: "click · example", page: "Home" }], shortened: false }];
    render(<VisitReportBody data={data} />);
    fireEvent.click(screen.getByText("Visit playback"));
    fireEvent.change(screen.getByRole("slider"), { target: { value: "1" } });
    expect(screen.getByText("+5s · Home · click · example")).toBeInTheDocument();
  });
  it("computes USD costs only for entered spend and reviewed counts in this window", () => {
    const data = buildMeasurementReport({ events: [], days: 1, now: Date.UTC(2026, 0, 1), truncated: false });
    data.metaAds = [{ ...data.totals, ad: "111", verified: 5 }];
    const { rerender } = render(<VisitReportBody key="1" data={data} />);
    fireEvent.click(screen.getByText("Meta ad costs"));
    fireEvent.change(screen.getByLabelText("Ad spend (USD)"), { target: { value: "100" } });
    fireEvent.change(screen.getByLabelText("Manually qualified sessions"), { target: { value: "2" } });
    expect(screen.getByText("$20.00")).toBeInTheDocument();
    expect(screen.getByText("$50.00")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Manually qualified sessions"), { target: { value: "6" } });
    expect(screen.getByRole("alert")).toHaveTextContent("from 0 to 5");
    rerender(<VisitReportBody key="7" data={data} />);
    expect(screen.getByLabelText("Ad spend (USD)")).toHaveValue(null);
  });
});
