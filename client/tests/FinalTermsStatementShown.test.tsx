/**
 * The final-terms statement each page shows and sends: `statementVersionNow` when the server gives it, else
 * `statementVersion` (a payload from before the new field). The words on the page are those of the id the press sends.
 */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  FINAL_TERMS_COMPANY_STATEMENT, FINAL_TERMS_COMPANY_STATEMENT_2, FINAL_TERMS_COMPANY_STATEMENT_2_VERSION, FINAL_TERMS_COMPANY_STATEMENT_VERSION,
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

  it("shows and sends the .1 the new field names for terms sent under the company's .1", async () => {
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

  it("falls back to statementVersion when the new field is absent", async () => {
    expect(await press({ statementVersion: FINAL_TERMS_COMPANY_STATEMENT_VERSION }))
      .toEqual({ shown: FINAL_TERMS_COMPANY_STATEMENT, statementVersion: FINAL_TERMS_COMPANY_STATEMENT_VERSION });
  });
});
