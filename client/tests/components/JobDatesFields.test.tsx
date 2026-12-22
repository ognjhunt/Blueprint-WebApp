// The job's optional dates (owner, 2026-12-08): the two fields, the Job settings editor, and the site's own page.
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { JobDatesEditor, JobDatesFields } from "@/components/site/JobDatesFields";
import { CompaniesReadYourWords } from "@/components/site/SiteAnswer";
import { JOB_DATES_INVALID, JOB_DATES_NOT_SAVED, JOB_DATES_SAVED } from "@/lib/jobDates";

vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "X-CSRF-Token": "t" }) }));

afterEach(() => vi.unstubAllGlobals());

describe("the job's date fields", () => {
  it("are two plain date fields, a start and an end, neither required, sent under the names the form gives them", () => {
    render(<form aria-label="f"><JobDatesFields idPrefix="d" startName="startDate" endName="endDate" defaultStart="2027-01-05" /></form>);
    const start = screen.getByLabelText("Start date") as HTMLInputElement;
    const end = screen.getByLabelText("End date") as HTMLInputElement;
    expect(start).toHaveAttribute("type", "date");
    expect(end).toHaveAttribute("type", "date");
    expect(start).not.toBeRequired();
    expect(start.value).toBe("2027-01-05");
    expect(end.value).toBe("");
    const data = new FormData(screen.getByRole("form"));
    expect(data.get("startDate")).toBe("2027-01-05");
    expect(data.get("endDate")).toBe("");
    expect(screen.getByText("Companies see your dates with your job.")).toBeVisible();
  });

  it("says an error under the end date", () => {
    render(<JobDatesFields idPrefix="d" error="Check the dates." />);
    expect(screen.getByRole("alert")).toHaveTextContent("Check the dates.");
    expect(screen.getByLabelText("End date")).toBeInvalid();
  });
});

describe("Job settings' Dates", () => {
  it("saves both dates through the owner link with one Save, and says so", async () => {
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => ({ ok: true, status: 200,
      json: async () => ({ ok: true, dates: JSON.parse(String(init.body)) }) }));
    vi.stubGlobal("fetch", fetchMock);
    const saved = vi.fn();
    render(<JobDatesEditor token="tok.en" initial={{ start: "2027-01-05", end: null }} onSaved={saved} />);
    expect(screen.getByLabelText("Start date")).toHaveValue("2027-01-05");
    fireEvent.change(screen.getByLabelText("End date"), { target: { value: "2027-02-02" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save" })); });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/job-facts/tok.en/dates");
    expect(init).toMatchObject({ method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": "t" } });
    expect(JSON.parse(String(init.body))).toEqual({ start: "2027-01-05", end: "2027-02-02" });
    expect(await screen.findByRole("status")).toHaveTextContent(JOB_DATES_SAVED);
    expect(saved).toHaveBeenCalledWith({ start: "2027-01-05", end: "2027-02-02" });
  });

  it("sends an emptied date as empty, to take it off", async () => {
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => ({ ok: true, status: 200,
      json: async () => ({ ok: true, dates: { start: null, end: null }, echoed: JSON.parse(String(init.body)) }) }));
    vi.stubGlobal("fetch", fetchMock);
    render(<JobDatesEditor token="tok" initial={{ start: "2027-01-05", end: "2027-02-02" }} />);
    fireEvent.change(screen.getByLabelText("Start date"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("End date"), { target: { value: "" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save" })); });
    expect(JSON.parse(String(fetchMock.mock.calls[0][1].body))).toEqual({ start: "", end: "" });
  });

  it("does not send an end before the start, and says so", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    render(<JobDatesEditor token="tok" initial={null} />);
    fireEvent.change(screen.getByLabelText("Start date"), { target: { value: "2027-02-02" } });
    fireEvent.change(screen.getByLabelText("End date"), { target: { value: "2027-01-05" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save" })); });
    expect(await screen.findByRole("alert")).toHaveTextContent(JOB_DATES_INVALID);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("says plainly when the dates were not saved, and keeps them on the screen", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 503, json: async () => ({ ok: false, error: JOB_DATES_NOT_SAVED }) })));
    render(<JobDatesEditor token="tok" initial={null} />);
    fireEvent.change(screen.getByLabelText("Start date"), { target: { value: "2027-01-05" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save" })); });
    expect(await screen.findByRole("alert")).toHaveTextContent(JOB_DATES_NOT_SAVED);
    expect(screen.getByLabelText("Start date")).toHaveValue("2027-01-05");
  });
});

describe("what companies read, on the site's page", () => {
  it("shows the dates beside the site's words, as companies read them", () => {
    render(<CompaniesReadYourWords view={{ sentence: { text: "Stack cartons on the pallet." }, dates: { start: "2027-01-05", end: "2027-02-02" } }} />);
    const read = screen.getByRole("region", { name: "What companies read" });
    expect(within(read).getByText("Dates")).toBeVisible();
    expect(within(read).getByText("5 Jan 2027 to 2 Feb 2027")).toBeVisible();
  });

  it("says Start alone, and shows the row on its own while the words are not ready", () => {
    render(<CompaniesReadYourWords view={{ dates: { start: "2027-01-05", end: null } }} />);
    expect(screen.getByText("Start")).toBeVisible();
    expect(screen.getByText("5 Jan 2027")).toBeVisible();
  });

  it("shows nothing about dates for a job with none", () => {
    render(<CompaniesReadYourWords view={{ sentence: { text: "Stack cartons on the pallet." } }} />);
    const read = screen.getByRole("region", { name: "What companies read" });
    expect(within(read).queryByText(/^(Dates|Start|End)$/)).toBeNull();
  });
});

describe("a re-read of the job while the dates are being typed", () => {
  it("keeps what was typed after Save, and still shows another tab's dates in untouched fields", async () => {
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init: RequestInit) =>
      new Response(JSON.stringify({ ok: true, dates: JSON.parse(String(init.body)) }))));
    const view = render(<JobDatesEditor token="t" initial={null} />);
    const field = (name: string) => screen.getByLabelText(name) as HTMLInputElement;
    fireEvent.change(field("Start date"), { target: { value: "2027-01-05" } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save" })); });
    fireEvent.change(field("End date"), { target: { value: "2027-02-02" } });
    view.rerender(<JobDatesEditor token="t" initial={{ start: "2027-01-05", end: null }} />);
    expect(field("End date").value).toBe("2027-02-02");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save" })); });
    view.rerender(<JobDatesEditor token="t" initial={{ start: "2027-03-01", end: null }} />);
    expect([field("Start date").value, field("End date").value]).toEqual(["2027-03-01", ""]);
  });
});
