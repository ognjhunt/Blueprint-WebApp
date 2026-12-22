import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AdminRobotTeamAccess, { approvalLinkLine } from "../src/pages/AdminRobotTeamAccess";

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ currentUser: { uid: "staff" } }) }));
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: unknown) => headers }));
vi.mock("@/lib/firebaseAuthHeaders", () => ({ withFirebaseAuthHeaders: async (_user: unknown, headers: unknown) => headers ?? {} }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const id = "b".repeat(64);
const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
const waiting = {
  id, name: "Fixture applicant", email: "fixture@example.invalid", company: "Fixture company", website: null, status: "approved",
  appliedAtIso: "2026-11-20T00:00:00.000Z", decidedAtIso: "2026-11-21T00:00:00.000Z", decidedBy: "owner", decisionNote: null,
  approvalLink: { notYetIn: true, lastLinkAtIso: "2026-11-21T00:00:00.000Z", lapsesAtIso: "2026-11-28T00:00:00.000Z", lapsed: true },
};

/** Audit, 2026-12-06: two approved companies had not got in, their links lapsed, and the owner could not see it or act. */
it("shows Approved, not in yet with when the link lapsed, and Send a new link posts once and shows the recorded send", async () => {
  let sent = false;
  const after = { ...waiting, approvalLink: { ...waiting.approvalLink, lastLinkAtIso: "2026-12-06T09:00:00.000Z",
    lapsesAtIso: "2026-12-13T09:00:00.000Z", lapsed: false },
  linkSends: [{ atIso: "2026-12-06T09:00:00.000Z", by: "owner", actor: "owner@example.test" }] };
  const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
    if (init?.method === "POST") sent = true;
    return { ok: true, json: async () => init?.method === "POST" ? { sent: true } : { applications: [sent ? after : waiting], count: 1 } };
  });
  vi.stubGlobal("fetch", fetchMock);
  render(<QueryClientProvider client={new QueryClient()}><AdminRobotTeamAccess /></QueryClientProvider>);
  const card = (await screen.findByText("Fixture applicant · Fixture company")).closest(`#application-${id}`) as HTMLElement;
  expect(within(card).getByText("Approved, not in yet")).toBeVisible();
  expect(within(card).getByLabelText("Set-up link")).toHaveTextContent(
    `Set-up link emailed ${when("2026-11-21T00:00:00.000Z")}. It lapsed ${when("2026-11-28T00:00:00.000Z")}.`);
  fireEvent.click(within(card).getByRole("button", { name: "Send a new link" }));
  await within(card).findByText("New link queued. The send is recorded below.");
  const posts = fetchMock.mock.calls.filter(([, init]) => init?.method === "POST");
  expect(posts.map(([url]) => url)).toEqual([`/api/admin/robot-team-access/${id}/new-link`]);
  await waitFor(() => expect(within(card).getByLabelText("Link sends"))
    .toHaveTextContent(`${when("2026-12-06T09:00:00.000Z")}: new link sent by owner@example.test`));
  expect(within(card).getByLabelText("Set-up link")).toHaveTextContent(`It lapses ${when("2026-12-13T09:00:00.000Z")}.`);
});

it("shows neither the status nor the button for an approved company that is in, and says plainly when the lapse is not on record", async () => {
  const inAlready = { ...waiting, id: "c".repeat(64), name: "In applicant", approvalLink: null };
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ applications: [inAlready], count: 1 }) })));
  render(<QueryClientProvider client={new QueryClient()}><AdminRobotTeamAccess /></QueryClientProvider>);
  await screen.findByText("In applicant · Fixture company");
  expect(screen.queryByText("Approved, not in yet")).toBeNull();
  expect(screen.queryByRole("button", { name: "Send a new link" })).toBeNull();
  expect(approvalLinkLine({ notYetIn: true, lastLinkAtIso: null, lapsesAtIso: null, lapsed: null }))
    .toBe("When its set-up link lapses is not on record.");
});

it("shows an invitation link on its own company's card, and none after a failed press for another", async () => {
  const approved = (key: string, company: string) => ({ ...waiting, id: key.repeat(64), company, status: "approved",
    approvalLink: { queuedAtIso: "2026-11-01T00:00:00.000Z" } });
  const [first, second] = [approved("b", "First company"), approved("c", "Second company")];
  vi.stubGlobal("fetch", vi.fn(async (url: string) => url.includes(`${second.id}/invitation`)
    ? { ok: false, json: async () => ({ error: "Could not refresh the invitation." }) }
    : { ok: true, json: async () => url.includes("/invitation") ? { invitationUrl: "https://example.invalid/first" }
      : { applications: [first, second], count: 2 } }));
  render(<QueryClientProvider client={new QueryClient()}><AdminRobotTeamAccess /></QueryClientProvider>);
  const cardOf = async (company: string) => (await screen.findByText(`Fixture applicant · ${company}`)).closest<HTMLElement>("[id^='application-']")!;
  const firstCard = await cardOf("First company");
  fireEvent.click(within(firstCard).getByRole("button", { name: "Get invitation link" }));
  expect(await within(firstCard).findByRole("link", { name: "Open approved account invitation" })).toHaveAttribute("href", "https://example.invalid/first");
  fireEvent.click(within(await cardOf("Second company")).getByRole("button", { name: "Get invitation link" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Could not refresh the invitation.");
  expect(screen.queryByRole("link", { name: "Open approved account invitation" })).toBeNull();
});
