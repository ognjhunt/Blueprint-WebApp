import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PAST_WORK_NOT_CHECKED, PAST_WORK_REFUSED, ROBOT_KINDS_SHOWN, ROBOT_KIND_LABELS } from "@/lib/companyProfiles";
import { PAST_DEPLOYMENTS_PUBLISH_FIRST, PAST_DEPLOYMENTS_REASONS, PAST_WORK_MONTHS_REFUSED } from "@/lib/pastDeployments";

/**
 * "Past deployments" (owner, 2026-12-16): the company's own page. Before its company page starts, one line and the way to
 * its offer; then the reasons, each entry with its facts (how long it ran and still running among them), the save, and
 * "Your record" with its page's address, Copy link and Print.
 */
const auth = vi.hoisted(() => ({ loading: false, currentUser: { uid: "u1", email: "team@example.test" } as null | { uid: string; email: string } }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => auth, useAuth: () => auth }));
vi.mock("@/lib/firebaseAuthHeaders", () => ({ withFirebaseAuthHeaders: async (user: unknown, headers: Record<string, string> = {}) =>
  user ? { ...headers, Authorization: "Bearer test-token" } : headers }));
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "X-CSRF-Token": "local-test" }) }));
vi.mock("wouter", () => ({ useParams: () => ({}), Link: ({ href, children, className }: { href: string; children: unknown; className?: string }) =>
  <a href={href} className={className}>{children as never}</a> }));
vi.mock("@/components/blueprint/app/AppShell", () => ({ AppShell: ({ children }: { children: unknown }) => <main>{children as never}</main> }));

const { default: PastDeploymentsSettings } = await import("@/pages/PastDeploymentsSettings");
const SLUG = "c-0123456789abcdef0123";
const ENTRY = { kind: "palletizing", robot: "arm", year: 2025, line: "Palletized cartons at a beverage plant.", url: null, months: 14, running: true };
const answer = (body: unknown, ok = true) => ({ ok, status: ok ? 200 : 400, json: async () => body });
const fetchMock = vi.fn();
beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const sentBody = () => JSON.parse(String((fetchMock.mock.calls[1] as [string, RequestInit])[1].body));

describe("the company's past deployments page", () => {
  it("says to publish the offer first, and nothing else, before the company page starts", async () => {
    fetchMock.mockResolvedValueOnce(answer({ page: false }));
    render(<PastDeploymentsSettings />);
    expect(await screen.findByText(PAST_DEPLOYMENTS_PUBLISH_FIRST)).toBeVisible();
    expect(screen.getByRole("link", { name: "Open your deployment offer" })).toHaveAttribute("href", "/settings/deployment-offer");
    expect(screen.queryByRole("form")).toBeNull();
    expect(screen.queryByText("Your record")).toBeNull();
  });

  it("shows the reasons, the saved entries with their facts, and the record block", async () => {
    fetchMock.mockResolvedValueOnce(answer({ page: true, slug: SLUG, entries: [ENTRY] }));
    render(<PastDeploymentsSettings />);
    const form = await screen.findByRole("form", { name: "Past deployments" });
    for (const reason of PAST_DEPLOYMENTS_REASONS) expect(screen.getByText(reason.split(". ").slice(1).join(". "))).toBeVisible();
    expect(screen.queryByText(/confirm/i)).toBeNull();
    const entry = within(form).getByRole("group", { name: "Past deployment 1" });
    expect(within(entry).getByRole("textbox", { name: "Year it started" })).toHaveValue("2025");
    expect(within(entry).getByRole("textbox", { name: "How long it ran, in months (optional)" })).toHaveValue("14");
    expect(within(entry).getByRole("checkbox", { name: "Still running" })).toBeChecked();
    expect(within(entry).getByText("Do not name your customer.")).toBeVisible();
    expect(within(within(entry).getByRole("combobox", { name: "Robot" })).getAllByRole("option").map(option => option.textContent))
      .toEqual(ROBOT_KINDS_SHOWN.map(kind => ROBOT_KIND_LABELS[kind]));
    const record = screen.getByRole("region", { name: "Your record" });
    expect(record).toHaveTextContent(`${window.location.origin}/companies/${SLUG}`);
    expect(within(record).getByRole("link", { name: "Print or save as PDF" })).toHaveAttribute("href", `/companies/${SLUG}?print=1`);
    expect(within(record).getByRole("button", { name: "Copy link" })).toBeVisible();
  });

  it("saves every entry with the new facts only when set, and says when a line is not shown yet", async () => {
    fetchMock.mockResolvedValueOnce(answer({ page: true, slug: SLUG, entries: [ENTRY] }));
    render(<PastDeploymentsSettings />);
    const form = await screen.findByRole("form", { name: "Past deployments" });
    fireEvent.click(within(form).getByRole("button", { name: "Add a past deployment" }));
    const added = within(form).getByRole("group", { name: "Past deployment 2" });
    fireEvent.change(within(added).getByRole("textbox", { name: "Year it started" }), { target: { value: "2023" } });
    fireEvent.change(within(added).getByRole("textbox", { name: "One line about the work" }), { target: { value: "Moved totes between two lines." } });
    fetchMock.mockResolvedValueOnce(answer({ ok: true, view: { page: true, slug: SLUG, entries: [ENTRY] }, fieldError: PAST_WORK_NOT_CHECKED }));
    fireEvent.click(within(form).getByRole("button", { name: "Save" }));
    expect(await screen.findByText(PAST_WORK_NOT_CHECKED)).toBeVisible();
    expect(fetchMock.mock.calls[1][0]).toBe("/api/past-deployments");
    expect(sentBody()).toEqual({ entries: [ENTRY, { kind: "pick_and_place", robot: "arm", year: 2023, line: "Moved totes between two lines.", url: null }] });
  });

  it("refuses a length that is not whole months before sending", async () => {
    fetchMock.mockResolvedValueOnce(answer({ page: true, slug: SLUG, entries: [ENTRY] }));
    render(<PastDeploymentsSettings />);
    const form = await screen.findByRole("form", { name: "Past deployments" });
    fireEvent.change(within(form).getByRole("textbox", { name: "How long it ran, in months (optional)" }), { target: { value: "0" } });
    fireEvent.click(within(form).getByRole("button", { name: "Save" }));
    expect(await screen.findByText(PAST_WORK_MONTHS_REFUSED)).toBeVisible();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
  });

  it("keeps an entry typed while the save runs", async () => {
    fetchMock.mockResolvedValueOnce(answer({ page: true, slug: SLUG, entries: [ENTRY] }));
    render(<PastDeploymentsSettings />);
    const form = await screen.findByRole("form", { name: "Past deployments" });
    let reply!: (value: unknown) => void;
    fetchMock.mockImplementationOnce(() => new Promise(resolve => { reply = resolve; }));
    fireEvent.click(within(form).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    fireEvent.click(within(form).getByRole("button", { name: "Add a past deployment" }));
    const added = within(form).getByRole("group", { name: "Past deployment 2" });
    fireEvent.change(within(added).getByRole("textbox", { name: "One line about the work" }), { target: { value: "Moved totes." } });
    reply(answer({ ok: true, view: { page: true, slug: SLUG, entries: [ENTRY] } }));
    expect(await screen.findByText("Saved.")).toBeVisible();
    expect(within(within(form).getByRole("group", { name: "Past deployment 2" }))
      .getByRole("textbox", { name: "One line about the work" })).toHaveValue("Moved totes.");
  });

  it("asks for the line of a row that has only a length or still running, and leaves an untouched row out", async () => {
    fetchMock.mockResolvedValueOnce(answer({ page: true, slug: SLUG, entries: [ENTRY] }));
    render(<PastDeploymentsSettings />);
    const form = await screen.findByRole("form", { name: "Past deployments" });
    fireEvent.click(within(form).getByRole("button", { name: "Add a past deployment" }));
    const added = within(form).getByRole("group", { name: "Past deployment 2" });
    fireEvent.click(within(added).getByRole("checkbox", { name: "Still running" }));
    fireEvent.click(within(form).getByRole("button", { name: "Save" }));
    expect(await screen.findByText(PAST_WORK_REFUSED)).toBeVisible();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fireEvent.click(within(added).getByRole("checkbox", { name: "Still running" }));
    fetchMock.mockResolvedValueOnce(answer({ ok: true, view: { page: true, slug: SLUG, entries: [ENTRY] } }));
    fireEvent.click(within(form).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(sentBody()).toEqual({ entries: [ENTRY] });
  });

  it.each([["adds a line", "Moved totes."], ["leaves it blank over the new year", ""]])(
    "takes the year the form filled in just after a local new year: %s", async (_label, line) => {
      const zone = process.env.TZ;
      process.env.TZ = "Europe/Berlin";
      vi.useFakeTimers({ toFake: ["Date"], now: new Date(line ? "2026-12-31T23:30:00.000Z" : "2026-12-31T22:30:00.000Z") });
      try {
        fetchMock.mockResolvedValueOnce(answer({ page: true, slug: SLUG, entries: [ENTRY] }));
        render(<PastDeploymentsSettings />);
        const form = await screen.findByRole("form", { name: "Past deployments" });
        fireEvent.click(within(form).getByRole("button", { name: "Add a past deployment" }));
        const added = within(form).getByRole("group", { name: "Past deployment 2" });
        if (line) fireEvent.change(within(added).getByRole("textbox", { name: "One line about the work" }), { target: { value: line } });
        // The blank row was added at 23:30 on 31 December and is saved after midnight.
        else vi.setSystemTime(new Date("2026-12-31T23:30:00.000Z"));
        fetchMock.mockResolvedValueOnce(answer({ ok: true, view: { page: true, slug: SLUG, entries: [ENTRY] } }));
        fireEvent.click(within(form).getByRole("button", { name: "Save" }));
        await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
        expect(sentBody().entries.map((entry: { year: number }) => entry.year)).toEqual(line ? [2025, 2027] : [2025]);
        if (line) expect(Object.keys(sentBody().entries[1])).not.toContain("addedYear");
      } finally { vi.useRealTimers(); process.env.TZ = zone; if (zone === undefined) delete process.env.TZ; }
    });
});
