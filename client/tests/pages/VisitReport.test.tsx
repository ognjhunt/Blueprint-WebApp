// @vitest-environment jsdom
import { fireEvent, render, screen, within } from "@testing-library/react";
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

it("reports costs for exactly matched ads and submits only the edited aggregate", async () => {
  const now = Date.UTC(2026, 0, 2);
  const range = { zone: "UTC" as const, from: "2026-01-01T00:00", until: "2026-01-02T00:00", start: now - 86400000, end: now };
  const data = buildMeasurementReport({ events: [], days: 1, now, range, truncated: false });
  const ad = "120252725030760564";
  data.metaAds = [{ ...data.totals, ad, sessions: 110, waitlistJoined: 10, verified: 6 }];
  data.costs = { entries: [{ ad, cents: 14000, revision: 2, impressions: 5000, clicks: 50 }], truncated: false };
  const saved: unknown[] = [];
  render(<VisitReportBody data={data} save={async entry => { saved.push(entry); return true; }} />);
  fireEvent.click(screen.getByText("Delivery and signups by ad"));
  expect(screen.getAllByText("$23.33")).toHaveLength(1);
  expect(screen.getByText("$14.00")).toBeInTheDocument();
  expect(screen.getByText("Ad waitlist signup rate").parentElement).toHaveTextContent("9.1%");
  expect(screen.getByRole("region", { name: "Delivery and signups by ad" })).toHaveTextContent("9.1%");
  expect(screen.getByText("Cost per waitlist signup").parentElement).toHaveTextContent("—");
  expect(screen.getByText("1.00%")).toBeInTheDocument();
  expect(screen.getByText("Cost per verified").parentElement).toHaveTextContent("—");
  fireEvent.click(screen.getByText("Enter ad results"));
  fireEvent.change(screen.getByLabelText("Spend (USD)"), { target: { value: "142.50" } });
  fireEvent.click(screen.getByRole("button", { name: "Save ad results" }));
  expect(await screen.findByText("Ad results saved.")).toBeInTheDocument();
  expect(saved).toEqual([{ ad, cents: 14250, revision: 2, impressions: 5000, clicks: 50 }]);
  fireEvent.click(screen.getByText("Conversion and drop-off"));
  expect(screen.getByRole("table", { name: "Page baselines" })).toHaveTextContent("Result in view");
});

it("shows cost per unique qualified facility and withholds it during review or incomplete reporting", () => {
  const now = Date.UTC(2026, 0, 2);
  const range = { zone: "UTC" as const, from: "2026-01-01T00:00", until: "2026-01-02T00:00", start: now - 86400000, end: now };
  const data = buildMeasurementReport({ events: [], days: 1, now, range, truncated: false });
  const [a, b] = ["120252725030760564", "120252725164200564"];
  data.metaAds = [a, b].map(ad => ({ ...data.totals, ad, sessions: 10, verified: 6 }));
  data.facilities = [{ ad: a, qualified: 2, arms: 2, linked: 4, pending: 0 }, { ad: b, qualified: 1, arms: 1, linked: 3, pending: 0 }];
  data.costs = { entries: [
    { ad: a, cents: 14000, revision: 1 }, { ad: b, cents: 2000, revision: 1 },
    { ad: "120252737435520564", cents: 0, revision: 1 }, { ad: "120252737493370564", cents: 0, revision: 1 },
  ], truncated: false };
  const { rerender } = render(<VisitReportBody data={data} />);
  const total = () => screen.getByText("Cost per qualified facility").parentElement;
  expect(total()).toHaveTextContent("$53.33");
  expect(screen.getByText("$70.00")).toBeInTheDocument();
  data.facilities[1].pending = 1;
  rerender(<VisitReportBody data={{ ...data }} />);
  expect(total()).toHaveTextContent("—");
  expect(screen.queryByText("$70.00")).toBeNull();
  data.facilities[1].pending = 0;
  rerender(<VisitReportBody data={{ ...data, truncated: true }} />);
  expect(total()).toHaveTextContent("—");
  // An ad without observed visits can still cost money. Require a confirmed zero.
  data.costs.entries.pop();
  rerender(<VisitReportBody data={{ ...data }} />);
  expect(total()).toHaveTextContent("—");
});

it("shows the consented ad funnel, verified placement tags, previous revisions and aggregate task mix", () => {
  const now = Date.UTC(2027, 0, 12);
  const ad = "120252725164200564";
  const range = { zone: "UTC" as const, from: "2027-01-11T00:00", until: "2027-01-12T00:00", start: now - 86400000, end: now };
  const data = buildMeasurementReport({ events: [{ name: "page_view", page: "home", id: "e", visitor: "v", session: "s",
    at: now - 10, analytics: true, marketing: false, replay: false, tags: { source: "ig", ad, medium: "paid", revision: "v2", placement: "instagram_reels" } }],
    days: 1, now, range, truncated: false });
  data.costs = { entries: [{ ad, cents: 1200, revision: 2, impressions: 200, reach: 100, outbound: 4, landings: 3 }],
    history: [{ ad, cents: 900, updatedAt: now, revision: 1 }], truncated: false };
  data.usage = { attempts: 2, failed: 0, completed: 2, slow: 1, retries: 1, videoPasses: 0, checks: 2, visitorChecks: 2, truncated: false, models: [], videos: [],
    tasks: [{ ad, category: "Pick and place", checks: 2, failures: 0, retries: 1 }] };
  render(<VisitReportBody data={data} />);
  fireEvent.click(screen.getByText("Where people stop by ad"));
  const delivery = screen.getByRole("table", { name: "Tagged placements and assets" });
  expect(delivery).toHaveTextContent("v2");
  expect(delivery).toHaveTextContent("instagram reels");
  expect(delivery).toHaveTextContent("Unknown");
  expect(screen.getByRole("table", { name: "Check journey by ad" })).toHaveTextContent("Packing boxes");
  fireEvent.click(screen.getByText("Tasks submitted by ad"));
  expect(screen.getByRole("region", { name: "Task mix" })).toHaveTextContent("Pick and place");
  fireEvent.click(screen.getByText("Previous spend entries"));
  expect(screen.getByRole("region", { name: "Spend history" })).toHaveTextContent("$9.00");
  expect(screen.getByText("Entered spend").parentElement).toHaveTextContent("$12.00");
  fireEvent.click(screen.getByText("Delivery and signups by ad"));
  expect(screen.getByRole("region", { name: "Delivery and signups by ad" })).toHaveTextContent("75.0%");
});

describe("cost per check", () => {
  const now = Date.UTC(2026, 11, 23);
  const report = () => buildMeasurementReport({ events: [], days: 7, now, truncated: false });
  // Ten checks at 7,500 tokens in and 600 out is $0.21; one video reading at 17,000 in and 1,000 out is $0.066.
  const usage = { attempts: 11, failed: 0, completed: 11, slow: 0, retries: 0, videoPasses: 1, checks: 10, visitorChecks: 5, staff: 5, truncated: false,
    models: [{ model: "gpt-6.2-sol", attempts: 11, metered: 10, input: 75_000, cached: 0, written: 0, output: 6_000 }],
    videos: [{ model: "gemini-4-neon", attempts: 1, metered: 1, input: 17_000, cached: 0, written: 0, output: 1_000 }] };
  const november = { month: "2026-11", revision: 1, render: 7526, google: 0, workspace: 840, other: 0 };
  const bills = { months: [november], share: 2000, used: [{ month: "2026-12", from: "2026-11" }] };
  const figure = (label: string) => screen.getByText(label).parentElement;

  it("fills in the prices and shows the AI and all-in cost without anyone typing", () => {
    render(<VisitReportBody data={{ ...report(), usage, bills }} />);
    expect(figure("AI cost in this window")).toHaveTextContent("$0.276");
    expect(figure("AI cost per check")).toHaveTextContent("$0.028");
    // Bills and AI together, over the five that were not our own tests.
    expect(figure("All-in cost per visitor check")).toHaveTextContent("$4.06");
    expect(screen.getByText("December 2026 has no bills yet, so November 2026’s are used.")).toBeInTheDocument();
    expect(screen.getByText(/1 attempt has no token count/)).toBeInTheDocument();
    expect(screen.queryByText(/not recorded/)).toBeNull();
    // A changed price changes the figure, on this screen only.
    fireEvent.click(screen.getByText("How the AI cost is worked out"));
    const checks = screen.getByRole("group", { name: "Checks: gpt-6.2-sol" });
    fireEvent.change(within(checks).getByLabelText("Output"), { target: { value: "20" } });
    expect(figure("AI cost in this window")).toHaveTextContent("$0.336");
    fireEvent.change(within(checks).getByLabelText("Output"), { target: { value: "" } });
    expect(figure("AI cost per check")).toHaveTextContent("—");
  });

  it("shows a dash, never a low figure, when part of the cost is unknown", () => {
    const { rerender } = render(<VisitReportBody data={{ ...report(), usage: { ...usage, videos: null }, bills }} />);
    expect(figure("AI cost per check")).toHaveTextContent("—");
    rerender(<VisitReportBody data={{ ...report(), usage: { ...usage, videos: [{ ...usage.videos[0], model: "new-model" }] }, bills }} />);
    expect(figure("AI cost per check")).toHaveTextContent("—");
    expect(screen.getByRole("alert")).toHaveTextContent("No price for new-model");
    // Past the row limit only some checks are read, beside every video and the whole of the bills.
    rerender(<VisitReportBody data={{ ...report(), usage: { ...usage, truncated: true }, bills }} />);
    for (const label of ["AI cost per check", "All-in cost per visitor check", "AI cost in this window"]) expect(figure(label)).toHaveTextContent("—");
    expect(screen.getByRole("alert")).toHaveTextContent("Choose a shorter window to see costs.");
    // A video read before readings were counted: the known part is shown, and the gap is said.
    rerender(<VisitReportBody data={{ ...report(), usage: { ...usage, videos: [] }, bills }} />);
    expect(screen.getByText("1 video reading was not recorded, so the real cost is a little higher.")).toBeInTheDocument();
    rerender(<VisitReportBody data={{ ...report(), usage, bills: { months: [], share: null, used: [] } }} />);
    expect(figure("AI cost per check")).toHaveTextContent("$0.028");
    expect(figure("All-in cost per visitor check")).toHaveTextContent("—");
    rerender(<VisitReportBody data={{ ...report(), usage: { ...usage, checks: 0, visitorChecks: 0 }, bills }} />);
    expect(figure("AI cost per check")).toHaveTextContent("—");
    rerender(<VisitReportBody data={{ ...report(), usage: null, bills }} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Check costs are unavailable.");
  });

  it("saves a month's bills as cents, against the revision on screen", async () => {
    const saved: unknown[] = [];
    render(<VisitReportBody data={{ ...report(), usage, bills }} saveBill={async bill => { saved.push(bill); return true; }} />);
    fireEvent.click(screen.getByText("Monthly bills"));
    expect(screen.getByLabelText("Render (USD)")).toHaveValue(75.26);
    fireEvent.change(screen.getByLabelText("Render (USD)"), { target: { value: "80.10" } });
    fireEvent.change(screen.getByLabelText("Other (USD)"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Save bills" }));
    expect(await screen.findByText("Bills saved.")).toBeInTheDocument();
    expect(saved).toEqual([{ ...november, render: 8010 }]);
  });
});
