/**
 * A company's standing statements on its offer page (spec 2026-12-09): one block apart from the offers, tap choices, the
 * three "If a robot stops" selects of the final-terms form, the statement beside its own Save, nothing required. Once
 * something is saved it reads as five short rows with one "Change".
 */
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { COMPANY_STATEMENTS_STATEMENT, COMPANY_STATEMENTS_STATEMENT_VERSION, type StandsBehind } from "@/lib/standsBehind";

vi.mock("@/lib/firebaseAuthHeaders", () => ({ withFirebaseAuthHeaders: async (user: unknown, headers: Record<string, string> = {}) =>
  user ? { ...headers, Authorization: "Bearer test-token" } : headers }));
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "X-CSRF-Token": "local-test" }) }));
const auth = vi.hoisted(() => ({ loading: false, currentUser: { uid: "u1", email: "team@example.test", emailVerified: true } }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => auth, useAuth: () => auth }));
vi.mock("@/components/blueprint/app/AppShell", () => ({ AppShell: ({ children }: { children: unknown }) => <main>{children as never}</main> }));
vi.mock("wouter", () => ({ Link: ({ href, children }: { href: string; children: unknown }) => <a href={href}>{children as never}</a> }));

const { CompanyStatementsBlock } = await import("@/components/workspace/CompanyStatementsBlock");
const USER = { uid: "u1" } as never;
const fetchMock = vi.fn();
beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const sent = () => JSON.parse(String((fetchMock.mock.calls[0] as [string, RequestInit])[1].body));
const answer = (body: unknown, ok = true) => ({ ok, status: ok ? 200 : 409, json: async () => body });
const block = () => screen.getByRole("region", { name: "Insurance, safety, repairs and cameras" });

describe("with nothing saved", () => {
  it("opens the inputs, requires nothing, and saves the taps with the version shown", async () => {
    render(<CompanyStatementsBlock user={USER} initial={{}} />);
    const region = block();
    expect(within(region).getByText(COMPANY_STATEMENTS_STATEMENT)).toHaveAttribute("id", "company-statements-statement");
    expect(region.querySelectorAll("[required]")).toHaveLength(0);
    // Each group starts at Not stated.
    for (const name of ["Risk assessment", "Remote operation", "Camera footage"])
      expect(within(within(region).getByRole("group", { name })).getByRole("radio", { name: "Not stated" })).toBeChecked();
    fireEvent.click(within(region).getByRole("checkbox", { name: "We carry general liability insurance" }));
    fireEvent.change(within(region).getByLabelText("Valid to"), { target: { value: "2027-06" } });
    fireEvent.click(within(region).getByRole("radio", { name: "Left to the site." }));
    fireEvent.change(within(region).getByLabelText("A person answers"), { target: { value: "same_working_day" } });
    fireEvent.click(within(region).getByRole("radio", { name: "Camera footage may be used to train the company's robots." }));
    const saved: StandsBehind = { insurance: { validTo: "2027-06" }, riskAssessment: "left_to_site", ifItStops: { answer: "same_working_day" },
      footage: "may_train" };
    fetchMock.mockResolvedValueOnce(answer({ standsBehind: saved }));
    fireEvent.click(within(region).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(fetchMock.mock.calls[0][0]).toBe("/api/site-worlds/company-statements");
    expect((fetchMock.mock.calls[0] as [string, RequestInit])[1].method).toBe("PUT");
    expect(sent()).toEqual({ statements: saved, statementVersion: COMPANY_STATEMENTS_STATEMENT_VERSION });
    // Saved: five short rows and one Change.
    const rows = await within(region).findByRole("list");
    expect(within(rows).getAllByRole("listitem").map(item => item.textContent)).toEqual([
      "InsuranceSays it carries general liability insurance, valid to June 2027.",
      "Risk assessmentLeft to the site.",
      "If a robot stopsA person answers the same working day.",
      "Remote operationNot stated",
      "Camera footageCamera footage may be used to train the company's robots.",
    ]);
    expect(within(region).queryByRole("button", { name: "Save" })).toBeNull();
    expect(within(region).getByRole("button", { name: "Change" })).toBeVisible();
  });

  it("asks for the insurance month when the box is ticked without one, and sends nothing", () => {
    render(<CompanyStatementsBlock user={USER} initial={{}} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "We carry general liability insurance" }));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("status")).toHaveTextContent("Enter the month your insurance is valid to, or untick it.");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("says the server's refusal", async () => {
    render(<CompanyStatementsBlock user={USER} initial={{}} />);
    fetchMock.mockResolvedValueOnce(answer({ error: "The wording on this page has changed. Reload the page, read it, then save again." }, false));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("The wording on this page has changed. Reload the page, read it, then save again.")).toBeVisible();
    expect(sent()).toEqual({ statements: {}, statementVersion: COMPANY_STATEMENTS_STATEMENT_VERSION });
  });
});

describe("with statements saved", () => {
  it("reads as rows; Change opens the inputs as saved, and Not stated takes one back", async () => {
    render(<CompanyStatementsBlock user={USER} initial={{ remoteOperation: "when_stuck", footage: "not_kept" }} />);
    const region = block();
    expect(within(region).getByText("A person off site steps in when the robot is stuck.")).toBeVisible();
    expect(within(region).queryByRole("radio")).toBeNull();
    fireEvent.click(within(region).getByRole("button", { name: "Change" }));
    expect(within(region).getByRole("radio", { name: "A person off site steps in when the robot is stuck." })).toBeChecked();
    fireEvent.click(within(within(region).getByRole("group", { name: "Camera footage" })).getByRole("radio", { name: "Not stated" }));
    fetchMock.mockResolvedValueOnce(answer({ standsBehind: { remoteOperation: "when_stuck" } }));
    fireEvent.click(within(region).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    expect(sent()).toEqual({ statements: { remoteOperation: "when_stuck" }, statementVersion: COMPANY_STATEMENTS_STATEMENT_VERSION });
  });
});

describe("on the offer page", () => {
  it("sits apart from the offer form, from the page's own read, for a company with no offer yet", async () => {
    const { PILOT_OFFER_STATEMENT_4, PILOT_OFFER_STATEMENT_4_VERSION } = await import("@/lib/pilotOffers");
    const { default: PilotOfferSettings } = await import("@/pages/PilotOfferSettings");
    fetchMock.mockResolvedValueOnce(answer({ offer: null, offers: [], statement: { version: PILOT_OFFER_STATEMENT_4_VERSION, text: PILOT_OFFER_STATEMENT_4 },
      standsBehind: { riskAssessment: "own_staff" } }));
    render(<PilotOfferSettings />);
    const region = await screen.findByRole("region", { name: "Insurance, safety, repairs and cameras" });
    expect(region.closest("form")).toBeNull();
    expect(region).toHaveAttribute("id", "company-statements");
    expect(within(region).getByText("Done before the robot runs, by the company's own staff.")).toBeVisible();
    // One read for the whole page: the block asks for nothing more.
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("the company's final-terms form", () => {
  const data = (extra: Record<string, unknown> = {}) => ({ versions: [], ownFleet: [], statementVersion: "final-terms-company-2026-12-09.2",
    marks: [], ...extra }) as never;
  it("starts If it stops from the company's own statement when no terms were sent yet, and the company can change it", async () => {
    const { FinalTermsCompanySection } = await import("@/components/site/FinalTermsCompany");
    render(<FinalTermsCompanySection user={USER} jobId="j1" title="Fold towels" successRule="Folded" onChanged={vi.fn()}
      data={data({ ifItStopsDefault: { answer: "next_working_day", pay: "unchanged" } })} />);
    const answerSelect = screen.getByLabelText("A person answers") as HTMLSelectElement;
    expect(answerSelect.value).toBe("next_working_day");
    expect((screen.getByLabelText("Pay while stopped") as HTMLSelectElement).value).toBe("unchanged");
    fireEvent.change(answerSelect, { target: { value: "" } });
    expect(answerSelect.value).toBe("");
  });

  it("keeps the terms it sent as they were, with or without If it stops", async () => {
    const { FinalTermsCompanySection } = await import("@/components/site/FinalTermsCompany");
    const terms = { startDate: "2027-01-04", weeks: 4, robots: { count: 1, which: "Arm" }, work: "Fold towels", successRule: "Folded",
      siteProvides: [], sitePays: { kind: "nothing" }, afterPilot: "undecided" };
    render(<FinalTermsCompanySection user={USER} jobId="j1" title="Fold towels" successRule="Folded" onChanged={vi.fn()}
      data={data({ versions: [{ n: 1, status: "open", terms, sentAtIso: "2026-12-09T10:00:00.000Z" }],
        ifItStopsDefault: { answer: "next_working_day" } })} />);
    fireEvent.click(screen.getByRole("button", { name: "Send changed terms" }));
    expect((screen.getByLabelText("A person answers") as HTMLSelectElement).value).toBe("");
  });
});
