/**
 * Optional text alerts (owner, 2026-11-28) on the pages: nothing is shown while the server says the feature is off (no
 * view, or a 404); the row shows the consent sentence beside the field, then the code, then "Texts on · number ending
 * 34" with Turn off; a STOP says so with a way back; the number typed is sent once and only its last two digits come
 * back. The way back in answers the same sentence whatever the number.
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FIND_BY_PHONE_ANSWER, SITE_TEXT_ALERTS_STATEMENT, SITE_TEXT_ALERTS_STATEMENT_VERSION, TEXT_ALERTS_STOPPED } from "@/lib/textAlerts";

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ currentUser: { uid: "u1", getIdToken: async () => "t" } }) }));
vi.mock("@/lib/firebaseAuthHeaders", () => ({ withFirebaseAuthHeaders: async (_user: unknown, headers: Record<string, string> = {}) =>
  ({ ...headers, Authorization: "Bearer test-token" }) }));
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "X-CSRF-Token": "local-test" }) }));

const { SiteTextAlerts, CompanyTextAlerts } = await import("@/components/site/TextAlertsRow");
const { LostLinkByPhone } = await import("@/components/site/LostLinkByPhone");

const fetchMock = vi.fn();
const json = (value: unknown, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => value });
beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); });

describe("off", () => {
  it("renders nothing without a view, and nothing when the server answers 404", async () => {
    const { container: site } = render(<SiteTextAlerts token="tok" view={null} />);
    expect(site.innerHTML).toBe("");
    fetchMock.mockResolvedValue(json({ error: "Not found." }, 404));
    const { container: company } = render(<CompanyTextAlerts />);
    const { container: lost } = render(<LostLinkByPhone compact />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(company.innerHTML).toBe("");
    expect(lost.innerHTML).toBe("");
    // The expired page already knows: no request at all.
    fetchMock.mockClear();
    const { container: expired } = render(<LostLinkByPhone available={false} />);
    expect(expired.innerHTML).toBe("");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("the site's row", () => {
  it("asks for the number beside the consent sentence, then the code, then shows only the last two digits", async () => {
    render(<SiteTextAlerts token="tok" view={{ available: true, state: "off" }} />);
    expect(screen.getByText("Get a text when a company answers")).toBeInTheDocument();
    expect(screen.getByText(SITE_TEXT_ALERTS_STATEMENT)).toBeInTheDocument();
    const field = screen.getByLabelText("Mobile number (US)");
    expect(field).toHaveAttribute("aria-describedby");
    fireEvent.change(field, { target: { value: "(512) 555-0134" } });
    fetchMock.mockResolvedValueOnce(json({ ok: true, textAlerts: { available: true, state: "code_sent", ending: "34" } }));
    fireEvent.click(screen.getByRole("button", { name: "Text me a code" }));
    expect(await screen.findByText("We texted a code to the number ending 34.")).toBeInTheDocument();
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/site-task-brief/tok/text-alerts");
    expect(url).not.toMatch(/555|512/);
    expect(JSON.parse(String(init.body))).toEqual({ phone: "+15125550134", statementVersion: SITE_TEXT_ALERTS_STATEMENT_VERSION });
    fireEvent.change(screen.getByLabelText("6-digit code"), { target: { value: "123456" } });
    fetchMock.mockResolvedValueOnce(json({ ok: true, textAlerts: { available: true, state: "on", ending: "34" } }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect(await screen.findByText("Texts on · number ending 34")).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/555-0134|5125550134/);
    fetchMock.mockResolvedValueOnce(json({ ok: true, textAlerts: { available: true, state: "off" } }));
    fireEvent.click(screen.getByRole("button", { name: "Turn off" }));
    expect(await screen.findByRole("button", { name: "Text me a code" })).toBeInTheDocument();
    expect((fetchMock.mock.calls[2] as [string, RequestInit])[1].method).toBe("DELETE");
  });

  it("refuses a number that is not a US mobile before sending anything", () => {
    render(<SiteTextAlerts token="tok" view={{ available: true, state: "off" }} />);
    fireEvent.change(screen.getByLabelText("Mobile number (US)"), { target: { value: "+44 20 7946 0958" } });
    fireEvent.click(screen.getByRole("button", { name: "Text me a code" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Enter a US mobile number");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("says a STOP plainly, and turning texts on again starts over", () => {
    render(<SiteTextAlerts token="tok" view={{ available: true, state: "stopped", stopReason: "replied_stop" }} />);
    expect(screen.getByText(TEXT_ALERTS_STOPPED)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Turn texts on again" }));
    expect(screen.getByLabelText("Mobile number (US)")).toBeInTheDocument();
  });
});

describe("the way back in", () => {
  it("answers the one sentence after the ask", async () => {
    render(<LostLinkByPhone available />);
    fireEvent.change(screen.getByLabelText("Mobile number (US)"), { target: { value: "512-555-0134" } });
    fetchMock.mockResolvedValueOnce(json({ ok: true, message: FIND_BY_PHONE_ANSWER }, 202));
    fireEvent.click(screen.getByRole("button", { name: "Text me my link" }));
    expect(await screen.findByText(FIND_BY_PHONE_ANSWER)).toBeInTheDocument();
    expect(fetchMock.mock.calls[0][0]).toBe("/api/site-task-brief/find-by-phone");
  });
});
