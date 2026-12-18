import { fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import {
  COMPANIES_BEFORE_KIND, COMPANIES_FAILED, COMPANIES_NONE, COMPANIES_TERMS_NOTE, CompaniesSection, EstimateSection, NOT_JOINED_LINE,
  NOT_JOINED_TITLE, bestYear, companyFigures, numberFromBox, sortFigures, type OffersState, type PickedRow,
} from "@/components/site/PostEstimate";
import { exampleNumbersFor, type EstimateNumbers } from "@/lib/jobEstimate";
import type { JobOfferRow } from "@/lib/jobOffers";
import type { OfferJobType, PilotOfferTerms } from "@/lib/pilotOffers";
import { notJoinedMonthly, notJoinedRateWords, notJoinedSays } from "@/lib/companyListRates";
import { notJoinedForKind } from "@/data/companiesNotJoined";

/** The kit's example companies (owner, 2026-12-16), as the public read would give them. */
const terms = (t: Partial<PilotOfferTerms> & Pick<PilotOfferTerms, "sitePays">): PilotOfferTerms =>
  ({ weeks: 4, siteProvides: [], earliestStart: "within_month", afterPilot: "subscription", ...t });
const row = (n: number, name: string, t: PilotOfferTerms, past = 0, states: JobOfferRow["offer"]["limits"]["states"] = "all_us"): JobOfferRow => ({
  slug: `c-${String(n).repeat(20)}`, name, robots: ["arm"], pastWorkOfKind: past,
  offer: { kinds: ["packing_kitting"], limits: { maxKg: null, maxSide: null, minHours: null, states }, terms: t },
});
const ROWS: JobOfferRow[] = [
  row(3, "Company C", terms({ sitePays: { kind: "by_robot" }, fleet: [{ kind: "humanoid_wheeled", rates: { month: 2900 } }], itemsPerHour: 30 })),
  row(4, "Company D", terms({ sitePays: { kind: "after_review" } }), 3),
  row(1, "Company A", terms({ sitePays: { kind: "by_robot" }, fleet: [{ kind: "arm", rates: { hour: 18 } }], itemsPerHour: 45 }), 2, ["TX", "OK"]),
  row(2, "Company B", terms({ sitePays: { kind: "per_item", low: 0.46, high: 0.46 } })),
  row(5, "Company E", terms({ sitePays: { kind: "after_review" } }), 1),
];
/** The kit's worked example, as a person would type it: one person packing orders, 40 hours a week, 25 an hour, 40 an hour. */
const WORKED: EstimateNumbers = { people: 1, weekHours: 40, payAnHour: 25, perHour: 40 };
const UNTOUCHED = { people: false, weekHours: false, payAnHour: false, perHour: false };

describe("the estimate's maths over the company rows", () => {
  it("sorts by saving, best first, then rows with no figure by past work of the kind", () => {
    expect(sortFigures(companyFigures(ROWS, WORKED)).map(f => f.row.name))
      .toEqual(["Company A", "Company C", "Company B", "Company D", "Company E"]);
  });
  it("gives the best year's saving, zero when none saves, and nothing when no row has a figure", () => {
    expect(Math.round(bestYear(companyFigures(ROWS, WORKED))!)).toBe(14560);
    expect(bestYear(companyFigures([ROWS[0]], WORKED))).toBe(0);
    expect(bestYear(companyFigures([ROWS[1]], WORKED))).toBeNull();
  });
  it("reads a box: blank or below zero is no number", () => {
    expect(numberFromBox("")).toBeNull();
    expect(numberFromBox("-2")).toBeNull();
    expect(numberFromBox("abc")).toBeNull();
    expect(numberFromBox("12.5")).toBe(12.5);
  });
});

function Estimate({ best = 14560, start = exampleNumbersFor("packing_kitting") }: { best?: number | null; start?: EstimateNumbers }) {
  const [numbers, setNumbers] = useState<EstimateNumbers>(start);
  const [touched, setTouched] = useState(UNTOUCHED);
  return <EstimateSection kind="packing_kitting" numbers={numbers} touched={touched} best={best}
    onNumber={(key, value) => { setNumbers(n => ({ ...n, [key]: value })); setTouched(t => ({ ...t, [key]: true })); }} />;
}

describe("section 2, Compare costs", () => {
  it("starts with the kind's example numbers and an empty pace, says they are examples, and shows the figures without a per-order line", () => {
    // Owner, 2026-12-16: "BLS pay, empty pace": packing and kitting starts at 17 an hour, the pace box empty with a hint.
    const { container } = render(<Estimate />);
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("Compare costs");
    expect(screen.getByLabelText("People on the job")).toHaveValue(1);
    expect(screen.getByLabelText("Hours a week")).toHaveValue(40);
    expect(screen.getByLabelText("Pay an hour ($)")).toHaveValue(17);
    expect(screen.getByLabelText("Orders an hour")).toHaveValue(null);
    expect(screen.getByLabelText("Orders an hour")).toHaveAttribute("placeholder", "e.g. 40");
    // No box has a name: the form never sends them.
    for (const input of container.querySelectorAll("input")) expect(input).not.toHaveAttribute("name");
    expect(container).toHaveTextContent("Example numbers. Change them to yours. Companies don’t see the pay you enter here.");
    const band = container.querySelector<HTMLElement>("[data-estimate-band]")!;
    expect(band).toHaveTextContent("$2,947a month using example inputs");
    expect(band).toHaveTextContent("$17.00an hour to break even at the same output");
    expect(band).toHaveTextContent("$14,560a year in possible savings at the stated pace");
    expect(band).not.toHaveTextContent("break-even");
    expect(container).toHaveTextContent("Assumes a robot takes over the whole job. If someone still has to help it, you save less.");
  });

  it("shows the per-order line once a pace is typed, and the worked example's figures", () => {
    const { container } = render(<Estimate start={WORKED} />);
    const band = container.querySelector<HTMLElement>("[data-estimate-band]")!;
    expect(band).toHaveTextContent("$4,333a month using example inputs");
    expect(band).toHaveTextContent("$25.00an hour to break even at the same output");
    expect(band).toHaveTextContent("Per order, the break-even is $0.625.");
    fireEvent.change(screen.getByLabelText("Orders an hour"), { target: { value: "" } });
    expect(band).not.toHaveTextContent("break-even");
  });

  it("keeps the example sentence while people, hours or pay is the example's; an empty pace is no example", () => {
    const { container } = render(<Estimate />);
    fireEvent.change(screen.getByLabelText("Orders an hour"), { target: { value: "40" } });
    expect(container).toHaveTextContent("Per order, the break-even is $0.425.");
    expect(container).toHaveTextContent("Example numbers.");
    fireEvent.change(screen.getByLabelText("People on the job"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Hours a week"), { target: { value: "45" } });
    expect(container).toHaveTextContent("Example numbers.");
    fireEvent.change(screen.getByLabelText("Pay an hour ($)"), { target: { value: "20" } });
    expect(container).not.toHaveTextContent("Example numbers.");
  });

  it("drops the example sentence once people, hours and pay are changed, the pace left empty", () => {
    const { container } = render(<Estimate />);
    fireEvent.change(screen.getByLabelText("People on the job"), { target: { value: "3" } });
    fireEvent.change(screen.getByLabelText("Hours a week"), { target: { value: "50" } });
    fireEvent.change(screen.getByLabelText("Pay an hour ($)"), { target: { value: "21" } });
    expect(screen.getByLabelText("Orders an hour")).toHaveValue(null);
    expect(container).not.toHaveTextContent("Example numbers.");
    expect(container).not.toHaveTextContent("break-even");
  });

  it("blanks the figures a blank box needs with a dash, never NaN, and drops the example sentences once every box is changed", () => {
    const { container } = render(<Estimate />);
    fireEvent.change(screen.getByLabelText("Pay an hour ($)"), { target: { value: "" } });
    const band = container.querySelector<HTMLElement>("[data-estimate-band]")!;
    expect(band.textContent).not.toMatch(/NaN/);
    expect(band).toHaveTextContent("–a month using example inputs");
    expect(band).not.toHaveTextContent("Per order");
    fireEvent.change(screen.getByLabelText("Pay an hour ($)"), { target: { value: "30" } });
    fireEvent.change(screen.getByLabelText("People on the job"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Hours a week"), { target: { value: "45" } });
    fireEvent.change(screen.getByLabelText("Orders an hour"), { target: { value: "60" } });
    expect(band).toHaveTextContent("$11,700a month");
    expect(container).not.toHaveTextContent("Example numbers.");
    expect(container).toHaveTextContent("Companies don’t see the pay you enter here.");
  });

  it("says no rate saves with zero, and leaves the third figure out when no row has a figure", () => {
    const { container, rerender } = render(<Estimate best={0} />);
    expect(container).toHaveTextContent("$0a year in estimated savings at the stated pace");
    rerender(<Estimate best={null} />);
    expect(container).not.toHaveTextContent("a year");
  });
});

function Companies({ offers, kind = "packing_kitting" }: { offers: OffersState; kind?: OfferJobType | null }) {
  const [picked, setPicked] = useState<PickedRow | null>(null);
  return <CompaniesSection kind={kind} offers={offers} numbers={WORKED} picked={picked} onPick={setPicked} />;
}
const ready = (rows: JobOfferRow[]): OffersState => ({ status: "ready", kind: "packing_kitting", rows });

describe("section 3, the companies", () => {
  it("asks for the job first", () => {
    render(<Companies kind={null} offers={{ status: "idle", kind: null, rows: [] }} />);
    expect(screen.getByText(COMPANIES_BEFORE_KIND)).toBeInTheDocument();
  });

  it("says it could not load them and keeps the page usable", () => {
    render(<Companies offers={{ status: "failed", kind: "packing_kitting", rows: [] }} />);
    expect(screen.getByText(COMPANIES_FAILED)).toBeInTheDocument();
  });

  it("shows each company's own terms, what they come to and the saving, best first, with the note", () => {
    const { container } = render(<Companies offers={ready(ROWS)} />);
    expect(container).toHaveTextContent("5 companies · Packing and kitting");
    expect(screen.getAllByRole("link", { name: "See all companies" })[0]).toHaveAttribute("href", "/companies");
    const rows = within(container.querySelector("ul")!).getAllByRole("listitem");
    expect(rows.map(li => li.querySelector("h3")!.textContent)).toEqual(["Company A", "Company C", "Company B", "Company D", "Company E"]);
    expect(rows[0]).toHaveTextContent("Texas, Oklahoma · Can start within a month");
    expect(rows[0]).toHaveTextContent("2 past deployments of this kind");
    // owner, 2026-12-16: customer confirmation of past work is dropped for now; nothing says it.
    expect(container).not.toHaveTextContent(/confirmed/i);
    expect(rows[0]).toHaveTextContent("$18 an hour");
    expect(rows[0]).toHaveTextContent("Up to 45 an hour: one robot at that pace could cover your 40");
    expect(rows[0]).toHaveTextContent("$3,120 a month for your job");
    expect(rows[0]).toHaveTextContent("Saves $1,213 a month");
    expect(rows[2]).toHaveTextContent("$0.46 an order");
    expect(rows[2]).toHaveTextContent("$3,189 a month");
    expect(rows[2]).toHaveTextContent("Check output first");
    expect(rows[2]).not.toHaveTextContent("Saves");
    expect(rows[2]).toHaveTextContent("Pace not stated");
    expect(rows[2]).not.toHaveTextContent("past deployment");
    expect(rows[1]).toHaveTextContent("Up to 30 an hour: at least 2 robots for your 40");
    expect(within(rows[1]).getByText("Costs $1,467 more a month")).toHaveClass("dj-costs");
    expect(rows[3]).toHaveTextContent("No rate yet");
    expect(screen.getByText(COMPANIES_TERMS_NOTE)).toBeInTheDocument();
    expect(within(rows[0]).getByRole("link", { name: "Company A" })).toHaveAttribute("href", "/companies/c-11111111111111111111");
  });

  it("picks one company at a time; pressing Picked un-picks", () => {
    const { container } = render(<Companies offers={ready(ROWS)} />);
    fireEvent.click(screen.getByRole("button", { name: "Ask to meet Company A" }));
    expect(screen.getByRole("button", { name: "Picked: Company A" })).toHaveAttribute("aria-pressed", "true");
    expect(container.querySelectorAll(".dj-company-picked")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Ask to meet Company B" }));
    expect(screen.getByRole("button", { name: "Ask to meet Company A" })).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(screen.getByRole("button", { name: "Picked: Company B" }));
    expect(container.querySelectorAll(".dj-company-picked")).toHaveLength(0);
  });

  it("with no listed company, says so and lists up to three not on Fullshift yet, each with its source and date", () => {
    const { container } = render(<Companies offers={ready([])} />);
    expect(screen.getByText(COMPANIES_NONE)).toBeInTheDocument();
    const outside = notJoinedForKind("packing_kitting").slice(0, 3);
    expect(outside.length).toBeGreaterThan(0);
    expect(screen.getByRole("heading", { name: NOT_JOINED_TITLE })).toBeInTheDocument();
    for (const company of outside) {
      expect(container).toHaveTextContent(company.name);
      expect(container).toHaveTextContent(`From its own website, read ${company.checked}.`);
    }
    expect(screen.getByText(NOT_JOINED_LINE)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Ask to meet/ })).toBeNull();
  });

  it("says what the company list says of a company not on Fullshift: the kind's own line and the same rate words", () => {
    // One wording on both pages (`companyListRates.ts`): the line for the kind being looked at, and the published rate in
    // the list's words, shown here because the job is described and the company takes its kind.
    const { container } = render(<Companies kind="palletizing" offers={{ status: "ready", kind: "palletizing", rows: [] }} />);
    const outside = notJoinedForKind("palletizing").slice(0, 3);
    const rated = outside.find(company => company.rate);
    expect(rated).toBeDefined();
    for (const company of outside) expect(container).toHaveTextContent(notJoinedSays(company, "palletizing"));
    expect(screen.getByText(notJoinedRateWords(rated!.rate!))).toBeInTheDocument();
    expect(screen.getByText(notJoinedMonthly(rated!.rate!, WORKED)!)).toBeInTheDocument();
  });
});

it("does not count an unknown pace, unmet volume or hidden staffing as a saving", () => {
  const unknown = row(7, "Example", terms({ sitePays: { kind: "by_robot" }, fleet: [{ kind: "arm", rates: { hour: 12 } }] }));
  const assisted = row(8, "Example", terms({ ...ROWS[2].offer.terms, siteProvides: ["a_person"] }));
  const minimum = row(9, "Example", ROWS[2].offer.terms);
  minimum.offer.limits.minRate = "60_300";
  const results = companyFigures([unknown, assisted, minimum, ROWS[3]], WORKED);
  expect(results[0]).toMatchObject({ saving: null, figure: null, note: expect.stringContaining("Output unknown") });
  expect(results[1]).toMatchObject({ saving: null, note: expect.stringContaining("provide a person") });
  expect(results[2]).toMatchObject({ saving: null, figure: null, note: expect.stringContaining("Below") });
  expect(results[3].saving).toBeNull();
  expect(results[3].note).toMatch(/assumes your full volume/);
  expect(bestYear(results)).toBeNull();
  expect(companyFigures(ROWS, { ...WORKED, perHour: null }).every(r => !r.saving && !r.figure)).toBe(true);
});

it("keeps fractional ceilings separate from example payroll and rounds only the resulting monthly totals", () => {
  const numbers = { weekHours: 30, payAnHour: 17.5, people: 2, perHour: 1200 };
  const props = { kind: "packing_kitting" as const, numbers, best: null, onNumber: () => {}, limitedHours: "None" as const,
    setupMaximum: 3295.5, capacity: { rate: 12.125, target: 3700 }, serviceLimit: { unit: "usd_robot_hour" as const, value: 12.125 } };
  const view = render(<EstimateSection {...props} touched={UNTOUCHED} />);
  expect(view.container).toHaveTextContent("$12.125 per robot hour");
  expect(view.container).toHaveTextContent("$3,295.50");
  expect(view.container).not.toHaveTextContent("service would add");
  view.rerender(<EstimateSection {...props} touched={{ weekHours: true, payAnHour: true, people: true, perHour: true }} />);
  expect(view.container).toHaveTextContent("limit of $12.125 an hour");
  expect(view.container).toHaveTextContent("service would add $1,576 a month");
  expect(view.container).toHaveTextContent("$0.00485 per additional");
  expect(view.container).not.toHaveTextContent("break even");
});

it("keeps a known service cost independent of a missing or impossible target", () => {
  const props = { kind: "machine_tending" as const, numbers: { weekHours: 40, payAnHour: 26.5, people: 1, perHour: 7.5 },
    best: null, onNumber: () => {}, limitedHours: "None",
    touched: { people: true, perHour: true, weekHours: true, payAnHour: true } };
  const view = render(<EstimateSection {...props} capacity={{ rate: 24 }} />);
  expect(view.container).toHaveTextContent("service would add $4,160 a month");
  expect(view.container).toHaveTextContent("With one robot at your limit · $8,753 a month");
  expect(view.container).not.toHaveTextContent("per additional");
  view.rerender(<EstimateSection {...props} capacity={{ rate: 24, exceeds: true, target: 11.25, unit: "parts" }} />);
  expect(view.container).toHaveTextContent("service would add $4,160 a month");
  expect(view.container).toHaveTextContent("cannot reach the requested output");
  expect(view.container).not.toHaveTextContent("for each extra");
  expect(view.container).not.toHaveTextContent("break even");
});

it("compares a retained crew's service cost on a quality project without asking for speed", () => {
  const view = render(<EstimateSection kind="sorting" numbers={{ weekHours: 40, payAnHour: 20, people: 2, perHour: null }}
    best={null} onNumber={() => {}} limitedHours="None" capacity={{ rate: 18, output: false }}
    touched={{ people: true, perHour: false, weekHours: true, payAnHour: true }} />);
  expect(view.container).toHaveTextContent("service would add $3,120 a month");
  expect(view.container).toHaveTextContent("With one robot at your limit · $10,053 a month");
  expect(view.container).not.toHaveTextContent(/break even|target rates|per additional|extra unit/);
});

it("uses the reviewed output unit rather than changing what an hourly count means", () => {
  const view = render(<EstimateSection kind="packing_kitting" outputUnit="trays"
    numbers={{ weekHours: 40, payAnHour: 20, people: 2, perHour: 80 }}
    best={null} onNumber={() => {}} touched={{ people: true, perHour: true, weekHours: true, payAnHour: true }} />);
  expect(screen.getByLabelText("Trays an hour")).toHaveValue(80);
  expect(view.container).not.toHaveTextContent(/Orders an hour|Per order/);
});

it("keeps partial reviewed inputs editable without an example payroll or a full-replacement price", () => {
  const props = { kind: "packing_kitting" as const, reviewedGoal: "staffing" as const, best: 5000,
    numbers: WORKED, touched: { ...UNTOUCHED, people: true }, onNumber() {} };
  const view = render(<EstimateSection {...props} />);
  expect(screen.getByLabelText("People on the job")).toHaveValue(1);
  expect(screen.getByLabelText("Hours a week")).toHaveValue(null);
  expect(screen.getByLabelText("Pay an hour ($)")).toHaveValue(null);
  expect(view.container.textContent).toContain("cost of extra help");
  expect(view.container.textContent).not.toMatch(/\$\d|break.even|Example numbers|possible savings/i);
  view.rerender(<EstimateSection {...props} touched={{ ...props.touched, weekHours: true, payAnHour: true }} />);
  expect(view.container.textContent).toContain("$4,333");
  expect(view.container.textContent).not.toMatch(/break.even|possible savings/i);
});
