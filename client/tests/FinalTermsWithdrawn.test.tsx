/** A company that withdraws its only terms gets its form back, filled with what it withdrew. */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/firebaseAuthHeaders", () => ({ withFirebaseAuthHeaders: async (_user: unknown, headers: Record<string, string> = {}) => headers }));
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => headers }));

const { FinalTermsCompanySection } = await import("@/components/site/FinalTermsCompany");
const fetchMock = vi.fn();
beforeEach(() => { fetchMock.mockReset(); fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => ({ ok: true }) });
  vi.stubGlobal("fetch", fetchMock); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const TERMS = { startDate: "2027-01-04", weeks: 4, robots: { count: 1, which: "Arm" }, work: "Fold the hotel towels", successRule: "Folded flat",
  siteProvides: [], sitePays: { kind: "nothing" }, afterPilot: "undecided" };
const open = { n: 1, status: "open", terms: TERMS, sentAtIso: "2026-12-09T10:00:00.000Z" };
const withdrawn = { ...open, status: "withdrawn" };
const section = (versions: unknown[], onChanged = vi.fn()) => <FinalTermsCompanySection user={{ uid: "u1" } as never} jobId="j1" title="Fold towels"
  successRule="Folded" onChanged={onChanged} data={{ versions, ownFleet: [], marks: [] } as never} />;
const form = () => document.querySelector("form.final-terms-form");

describe("withdrawing the only final terms", () => {
  it("opens the form again, filled with the withdrawn terms", async () => {
    const onChanged = vi.fn();
    const view = render(section([open], onChanged));
    fireEvent.click(screen.getByRole("button", { name: "Withdraw these terms" }));
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    view.rerender(section([withdrawn], onChanged));
    expect(form()).not.toBeNull();
    expect(screen.getByRole("button", { name: "Send final terms" })).toBeEnabled();
    expect(screen.getByLabelText("The work")).toHaveValue("Fold the hotel towels");
  });

  it("starts from the withdrawn words after a reload", () => {
    render(section([withdrawn]));
    expect(screen.getByLabelText("The work")).toHaveValue("Fold the hotel towels");
    expect(screen.getByLabelText("Success rule")).toHaveValue("Folded flat");
  });

  it("keeps the form closed after a first send, before the page has refreshed", async () => {
    const onChanged = vi.fn();
    render(section([], onChanged));
    fireEvent.change(document.querySelector("input[type=date]")!, { target: { value: "2027-01-04" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Length" }), { target: { value: "weeks" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Weeks" }), { target: { value: "4" } });
    fireEvent.change(screen.getByLabelText("Which robots"), { target: { value: "Arm" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Your figure" }), { target: { value: "nothing" } });
    fireEvent.submit(form()!);
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(form()).toBeNull();
  });
});
