import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ShiftSummaries, type ShiftAction } from "@/components/site/ShiftSummaries";
import { SHIFT_SHARING_STATEMENT_VERSION, type ShiftRecord } from "@/lib/deploymentShifts";
import type { FinalTermsVersionView } from "@/lib/finalTerms";

const agreed: FinalTermsVersionView = { n: 4, status: "agreed", sentAtIso: "2026-01-01T00:00:00.000Z",
  terms: { startDate: "2026-01-01", endDate: "2026-12-15", robots: { count: 2, which: "Arm" },
    work: "Pack orders", successRule: "720 accepted orders per shift.", siteProvides: [],
    sitePays: { kind: "nothing" }, afterPilot: "undecided" } };
const row: ShiftRecord = { date: "2026-12-10", shift: 1, termsVersion: 4, revision: 3, by: "company",
  atIso: "2026-12-11T00:00:00.000Z", status: "reported", facts: { minutes: 480, accepted: 711, manual: 2,
    assistanceMinutes: 0, unit: "order", proof: "operator_log" } };
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
function setup(reader: "site" | "company" = "site", rows = [row], sharing = { site: true, company: true }, reply: string | null = null) {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-14T12:00:00Z"));
  const press = vi.fn(async (_: ShiftAction) => reply), onChanged = vi.fn();
  render(<ShiftSummaries {...{ reader, agreed, sharing, rows, press, onChanged }} />);
  fireEvent.click(screen.getByText("Shift summaries"));
  return { press, onChanged };
}
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("optional shift evidence", () => {
  it("shows neither reports nor editor until both opt in, never submits on mount", async () => {
    const { press, onChanged } = setup("site", [row], { site: false, company: true });
    expect(press).not.toHaveBeenCalled();
    expect(document.body.textContent).not.toMatch(/711|Add a shift|Confirm shift/);
    click("Allow shift sharing");
    expect(press).toHaveBeenCalledWith({ action: "allow", termsVersion: 4, statementVersion: SHIFT_SHARING_STATEMENT_VERSION });
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
  });

  it("keeps original text private, clears stale values, and submits only the operator's reviewed summary", async () => {
    const { press, onChanged } = setup("company", []);
    click("Add a shift");
    expect(screen.getByText(/Agreed rule/).textContent).toContain("720");
    expect(screen.getByLabelText("Accepted robot output")).toHaveValue(null);
    fireEvent.change(screen.getByLabelText("Payment for this shift"), { target: { value: "yes" } });
    fireEvent.paste(screen.getByLabelText("Paste a shift report"), { clipboardData: {
      getData: () => "date,minutes,accepted,unit,rejects,private\n2026-12-12,480,711,orders,0,DO-NOT-SEND",
    } });
    expect(screen.getByText("711 accepted")).toBeTruthy();
    expect(screen.getByLabelText("Payment for this shift")).toHaveValue("");
    expect(press).not.toHaveBeenCalled();
    click("Share shift");
    await waitFor(() => expect(onChanged).toHaveBeenCalledOnce());
    expect(press).toHaveBeenCalledWith({ action: "report", date: "2026-12-12", shift: 1, termsVersion: 4, revision: 0,
      facts: { minutes: 480, accepted: 711, unit: "order", rejects: 0 } });
  });

  it("clears old counts and paid status if a replacement import fails", () => {
    const { press } = setup("company", []);
    click("Add a shift");
    const paste = (text: string) => fireEvent.paste(screen.getByLabelText("Paste a shift report"), { clipboardData: { getData: () => text } });
    paste("date,minutes,accepted\n2026-12-12,480,711");
    click("Edit or add details");
    fireEvent.change(screen.getByLabelText("Payment for this shift"), { target: { value: "yes" } });
    paste("date,minutes,accepted\n2026-12-11,480,500\n2026-12-10,480,300");
    expect(screen.getByLabelText("Payment for this shift")).toHaveValue("");
    expect(screen.getByLabelText("Accepted robot output")).toHaveValue(null);
    click("Share shift");
    expect(press).not.toHaveBeenCalled();
  });

  it("binds review to the exact revision and keeps private amounts off the wire", async () => {
    const { press } = setup();
    fireEvent.click(screen.getByText("Compare costs privately"));
    fireEvent.change(screen.getByLabelText("Previous cost for this output"), { target: { value: "449" } });
    fireEvent.change(screen.getByLabelText("New cost including service and labor"), { target: { value: "320" } });
    expect(screen.getByText(/Estimated savings/).textContent).toContain("129.00");
    click("Confirm shift");
    await waitFor(() => expect(press).toHaveBeenCalledWith({ action: "confirm", date: row.date, termsVersion: 4, shift: 1, revision: 3 }));
  });

  it("cannot confirm one's own report, preserves a failed edit, and supports a same-value dispute resolution", async () => {
    const { press } = setup("company", [row], undefined, "A newer version exists.");
    expect(screen.queryByRole("button", { name: "Confirm shift" })).toBeNull();
    click("Correct");
    fireEvent.change(screen.getByLabelText("Accepted robot output"), { target: { value: "720" } });
    click("Share correction");
    await screen.findByText("A newer version exists.");
    expect(screen.getByLabelText("Accepted robot output")).toHaveValue(720);
    expect(press.mock.calls[0][0]).toMatchObject({ action: "report", revision: 3, facts: { accepted: 720 } });
    cleanup();
    const other = setup("site", [{ ...row, status: "disputed" }]);
    click("Confirm after review");
    await waitFor(() => expect(other.onChanged).toHaveBeenCalledOnce());
  });

  it("tells the company, and only the company, that its own AI agent can write the report", () => {
    setup("company", []);
    click("Add a shift");
    expect(screen.getByRole("link", { name: "Fullshift Station folder" }).getAttribute("href")).toBe("https://github.com/ognjhunt/fullshift-station");
    expect(screen.getByText(/Tell it: “Give me the shift line for today\.”/)).toBeTruthy();
    cleanup();
    setup("site", []);
    click("Add a shift");
    expect(screen.getByLabelText("Paste a shift report")).toBeTruthy();
    expect(document.body.textContent).not.toContain("Fullshift Station folder");
  });

  it("asks before revoking and never sends shift details on revoke", async () => {
    const { press } = setup();
    fireEvent.click(screen.getByText("Sharing settings"));
    click("Stop sharing");
    expect(press).not.toHaveBeenCalled();
    click("Remove reports and stop sharing");
    await waitFor(() => expect(press).toHaveBeenCalledWith({ action: "revoke", termsVersion: 4, statementVersion: SHIFT_SHARING_STATEMENT_VERSION }));
  });
});
