/**
 * The final-terms statement each page shows and sends: `statementVersionNow` when the server gives it, else
 * `statementVersion` (a payload from before the new field). The words on the page are those of the id the press sends.
 */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FINAL_TERMS_COMPANY_STATEMENT, FINAL_TERMS_COMPANY_STATEMENT_2, FINAL_TERMS_COMPANY_STATEMENT_2_VERSION, FINAL_TERMS_COMPANY_STATEMENT_VERSION,
  FINAL_TERMS_COMPANY_STATEMENT_3, FINAL_TERMS_COMPANY_STATEMENT_3_VERSION,
  FINAL_TERMS_SITE_STATEMENT_3_VERSION, finalTermsSiteStatement3, FINAL_TERMS_SITE_ORIGINAL_FULLSHIFT_VERSION, finalTermsOriginalFullshift,
  FINAL_TERMS_SITE_STATEMENT_2_VERSION, FINAL_TERMS_SITE_STATEMENT_VERSION, finalTermsSiteStatement, finalTermsSiteStatement2,
} from "@/lib/finalTerms";

vi.mock("@/lib/firebaseAuthHeaders", () => ({ withFirebaseAuthHeaders: async (_user: unknown, headers: Record<string, string> = {}) => headers }));
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => headers }));

const { SiteFinalTermsCard } = await import("@/components/site/FinalTerms");
const { FinalTermsCompanySection } = await import("@/components/site/FinalTermsCompany");
const fetchMock = vi.fn();
beforeEach(() => { fetchMock.mockReset(); fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ ok: true }) });
  vi.stubGlobal("fetch", fetchMock); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const sent = () => JSON.parse(String((fetchMock.mock.calls[0] as [string, RequestInit])[1].body));
const TERMS = { startDate: "2027-01-04", weeks: 4, robots: { count: 1, which: "Arm" }, work: "Fold towels", successRule: "Folded",
  siteProvides: [], sitePays: { kind: "nothing" }, afterPilot: "undecided" };
const OPEN = [{ n: 1, status: "open", terms: TERMS, sentAtIso: "2026-12-09T10:00:00.000Z" }];

describe("the site's card", () => {
  const press = async (finalTerms: Record<string, unknown>) => {
    render(<SiteFinalTermsCard token="tok" alias="Company A" company="Robo Co" marks={[]} finalTerms={{ versions: OPEN, ...finalTerms } as never} />);
    const shown = screen.getByText(/By pressing Agree to these terms/).textContent;
    fireEvent.click(screen.getByRole("button", { name: "Agree to these terms" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    return { shown, statementVersion: sent().statementVersion };
  };

  it("shows and sends statementVersionNow", async () => {
    expect(await press({ statementVersion: FINAL_TERMS_SITE_STATEMENT_VERSION, statementVersionNow: FINAL_TERMS_SITE_STATEMENT_2_VERSION }))
      .toEqual({ shown: finalTermsSiteStatement2("Robo Co"), statementVersion: FINAL_TERMS_SITE_STATEMENT_2_VERSION });
  });

  it("shows and sends the Fullshift version", async () => {
    expect(await press({ statementVersion: FINAL_TERMS_SITE_STATEMENT_VERSION, statementVersionNow: FINAL_TERMS_SITE_STATEMENT_3_VERSION }))
      .toEqual({ shown: finalTermsSiteStatement3("Robo Co"), statementVersion: FINAL_TERMS_SITE_STATEMENT_3_VERSION });
  });

  it("shows the original scope under the current name for an older open offer", async () => {
    expect(await press({ statementVersion: FINAL_TERMS_SITE_STATEMENT_VERSION, statementVersionNow: FINAL_TERMS_SITE_ORIGINAL_FULLSHIFT_VERSION }))
      .toEqual({ shown: finalTermsOriginalFullshift("Robo Co"), statementVersion: FINAL_TERMS_SITE_ORIGINAL_FULLSHIFT_VERSION });
  });

  it("retains the .1 words when an older response names them", async () => {
    expect(await press({ statementVersion: FINAL_TERMS_SITE_STATEMENT_VERSION, statementVersionNow: FINAL_TERMS_SITE_STATEMENT_VERSION }))
      .toEqual({ shown: finalTermsSiteStatement("Robo Co"), statementVersion: FINAL_TERMS_SITE_STATEMENT_VERSION });
  });

  it("falls back to statementVersion when the new field is absent", async () => {
    expect(await press({ statementVersion: FINAL_TERMS_SITE_STATEMENT_VERSION }))
      .toEqual({ shown: finalTermsSiteStatement("Robo Co"), statementVersion: FINAL_TERMS_SITE_STATEMENT_VERSION });
  });
});

describe("the company's form", () => {
  const press = async (extra: Record<string, unknown>) => {
    render(<FinalTermsCompanySection user={{ uid: "u1" } as never} jobId="j1" title="Fold towels" successRule="Folded" onChanged={vi.fn()}
      data={{ versions: OPEN, ownFleet: [], marks: [], ...extra } as never} />);
    fireEvent.click(screen.getByRole("button", { name: "Send changed terms" }));
    const shown = document.getElementById("final-terms-company-statement")!.textContent;
    fireEvent.submit(document.querySelector("form.final-terms-form")!);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    return { shown, statementVersion: sent().statementVersion };
  };

  it("shows and sends statementVersionNow", async () => {
    expect(await press({ statementVersion: FINAL_TERMS_COMPANY_STATEMENT_VERSION, statementVersionNow: FINAL_TERMS_COMPANY_STATEMENT_2_VERSION }))
      .toEqual({ shown: FINAL_TERMS_COMPANY_STATEMENT_2, statementVersion: FINAL_TERMS_COMPANY_STATEMENT_2_VERSION });
  });

  it("shows and sends the Fullshift version", async () => {
    expect(await press({ statementVersion: FINAL_TERMS_COMPANY_STATEMENT_VERSION, statementVersionNow: FINAL_TERMS_COMPANY_STATEMENT_3_VERSION }))
      .toEqual({ shown: FINAL_TERMS_COMPANY_STATEMENT_3, statementVersion: FINAL_TERMS_COMPANY_STATEMENT_3_VERSION });
  });

  it("falls back to statementVersion when the new field is absent", async () => {
    expect(await press({ statementVersion: FINAL_TERMS_COMPANY_STATEMENT_VERSION }))
      .toEqual({ shown: FINAL_TERMS_COMPANY_STATEMENT, statementVersion: FINAL_TERMS_COMPANY_STATEMENT_VERSION });
  });
});

// First-yes design, 2026-12-14: final terms never record "Determined after reviewing the job", and their form no longer
// starts on Nothing: with no earlier value, nothing is chosen, and the company chooses before it can send.
describe("what the site pays, in final terms", () => {
  it("starts with no choice, sends nothing until one is made, then sends the company's own Nothing", async () => {
    const { FINAL_TERMS_PAYS_CHOOSE } = await import("@/components/site/FinalTermsCompany");
    render(<FinalTermsCompanySection user={{ uid: "u1" } as never} jobId="j1" title="Fold towels" successRule="Folded" onChanged={vi.fn()}
      data={{ versions: [], ownFleet: [], marks: [] } as never} />);
    const figure = screen.getByRole("combobox", { name: "Your figure" });
    expect(figure).toHaveValue("");
    expect(screen.getByRole("option", { name: FINAL_TERMS_PAYS_CHOOSE })).toBeDisabled();
    fireEvent.change(document.querySelector("input[type=date]")!, { target: { value: "2027-01-04" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Length" }), { target: { value: "weeks" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Weeks" }), { target: { value: "4" } });
    fireEvent.change(screen.getByLabelText("Which robots"), { target: { value: "Arm" } });
    fireEvent.submit(document.querySelector("form.final-terms-form")!);
    expect(await screen.findByRole("alert")).toHaveTextContent(/^Check the terms/);
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.change(figure, { target: { value: "nothing" } });
    fireEvent.submit(document.querySelector("form.final-terms-form")!);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(sent().terms.sitePays).toEqual({ kind: "nothing" });
  });

  it("never takes Determined after reviewing the job as what the site pays", async () => {
    const { sanitizeFinalTerms } = await import("@/lib/finalTerms");
    expect(sanitizeFinalTerms(TERMS)).not.toBeNull();
    expect(sanitizeFinalTerms({ ...TERMS, sitePays: { kind: "after_review" } })).toBeNull();
  });
});

describe("a change to terms already agreed", () => {
  const agreed = { n: 1, status: "agreed", terms: TERMS, sentAtIso: "2026-12-09T10:00:00.000Z", agreedAtIso: "2026-12-10T10:00:00.000Z" };

  it("is refused as keeping the current terms, not as not going ahead", () => {
    render(<SiteFinalTermsCard token="tok" alias="Company A" company="Robo Co" marks={[]}
      finalTerms={{ versions: [agreed, { ...OPEN[0], n: 2 }], statementVersion: FINAL_TERMS_SITE_STATEMENT_VERSION } as never} />);
    expect(screen.queryByRole("button", { name: "Not going ahead" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Keep the current terms" }));
    expect(screen.getAllByRole("button", { name: "Keep the current terms" })).toHaveLength(2);
  });

  it("reads as kept once refused", () => {
    render(<SiteFinalTermsCard token="tok" alias="Company A" company="Robo Co" marks={[]} finalTerms={{ versions: [agreed,
      { ...OPEN[0], n: 2, status: "declined", declinedAtIso: "2026-12-12T10:00:00.000Z" }] } as never} />);
    expect(screen.getByText("The site kept the terms agreed before, Dec 12, 2026.")).toBeTruthy();
    expect(screen.queryByText(/not going ahead/)).toBeNull();
  });
});
