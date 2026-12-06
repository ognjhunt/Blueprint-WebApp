import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AdminOutreach from "../src/pages/AdminOutreach";

vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ currentUser: { uid: "staff" } }) }));
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: unknown) => headers }));
vi.mock("@/lib/firebaseAuthHeaders", () => ({ withFirebaseAuthHeaders: async (_user: unknown, headers: unknown) => headers ?? {} }));
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const row = (teamId: string, name: string, referenceGroup: string | null) => ({ teamId, name, website: `https://${teamId}.test`,
  status: "prospect", outreach: null, flags: [], referenceGroup });
const list = { ok: true, contacted: 0, doNotContact: 0,
  rows: [row("alpha", "Alpha Arms", null), row("beta", "Beta Bots", "C"), row("gamma", "Gamma Grip", "A"), row("delta", "Delta Drive", null)] };
const counts = { applicationsBySource: { none: 3, "ref=meetup": 2 }, approvedBySource: { none: 2 }, siteJobsBySource: { "utm_source=linkedin": 1 } };

function stubFetch(onPost?: (url: string, body: unknown) => { ok: boolean; status?: number; json: unknown }) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method === "POST") {
      const answer = onPost?.(url, JSON.parse(String(init.body))) ?? { ok: true, json: { ok: true } };
      return { ok: answer.ok, status: answer.status ?? 200, json: async () => answer.json };
    }
    return { ok: true, json: async () => url.endsWith("/outreach/sources") ? { ok: true, counts } : list };
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}
const names = () => screen.getAllByRole("heading", { level: 2 }).map(heading => heading.textContent)
  .filter(text => list.rows.some(entry => entry.name === text));

it("tags a row on the AI-robot list with its group and word, hides nothing by default, and can show those rows first or only", async () => {
  stubFetch();
  render(<QueryClientProvider client={new QueryClient()}><AdminOutreach /></QueryClientProvider>);
  const beta = await screen.findByLabelText("Outreach for Beta Bots");
  expect(within(beta).getByText("AI-robot list C · Maker")).toBeInTheDocument();
  expect(within(screen.getByLabelText("Outreach for Gamma Grip")).getByText("AI-robot list A · Direct")).toBeInTheDocument();
  expect(within(screen.getByLabelText("Outreach for Alpha Arms")).queryByText(/AI-robot list/)).toBeNull();
  expect(names()).toEqual(["Alpha Arms", "Beta Bots", "Gamma Grip", "Delta Drive"]);
  fireEvent.change(screen.getByLabelText("Order"), { target: { value: "list_first" } });
  expect(names()).toEqual(["Gamma Grip", "Beta Bots", "Alpha Arms", "Delta Drive"]);
  fireEvent.change(screen.getByLabelText("Show"), { target: { value: "on_list" } });
  expect(names()).toEqual(["Gamma Grip", "Beta Bots"]);
  fireEvent.change(screen.getByLabelText("Show"), { target: { value: "all" } });
  expect(names()).toHaveLength(4);
});

it("offers Web form as a channel and Would look between Replied and Applied", async () => {
  const fetchMock = stubFetch();
  render(<QueryClientProvider client={new QueryClient()}><AdminOutreach /></QueryClientProvider>);
  const alpha = await screen.findByLabelText("Outreach for Alpha Arms");
  const answers = within(within(alpha).getByLabelText("Answer")).getAllByRole("option").map(option => option.textContent);
  expect(answers.slice(answers.indexOf("Replied"), answers.indexOf("Applied") + 1)).toEqual(["Replied", "Would look", "Applied"]);
  expect(within(within(alpha).getByLabelText("Channel")).getByRole("option", { name: "Web form" })).toBeInTheDocument();
  fireEvent.change(within(alpha).getByLabelText("Channel"), { target: { value: "web_form" } });
  fireEvent.change(within(alpha).getByLabelText("Answer"), { target: { value: "would_look" } });
  fireEvent.click(within(alpha).getByRole("button", { name: "Save" }));
  await within(alpha).findByText("Saved.");
  const [, init] = fetchMock.mock.calls.find(([, call]) => call?.method === "POST")!;
  expect(JSON.parse(String(init!.body))).toEqual({ channel: "web_form", answer: "would_look" });
});

it("adds a company with a name and a website, and shows the refusal when its website is already on the list", async () => {
  const posts: Array<{ url: string; body: unknown }> = [];
  stubFetch((url, body) => {
    posts.push({ url, body });
    return posts.length === 1 ? { ok: true, status: 201, json: { ok: true } }
      : { ok: false, status: 409, json: { error: "A record for mecka.ai is already on the list: Mecka AI." } };
  });
  render(<QueryClientProvider client={new QueryClient()}><AdminOutreach /></QueryClientProvider>);
  const form = await screen.findByRole("form", { name: "Add a company" });
  fireEvent.change(within(form).getByLabelText("Name"), { target: { value: "Mecka AI" } });
  fireEvent.change(within(form).getByLabelText("Website"), { target: { value: "mecka.ai" } });
  fireEvent.click(within(form).getByRole("button", { name: "Add company" }));
  await within(form).findByText("Added.");
  expect(posts[0]).toEqual({ url: "/api/admin/robot-teams/outreach/companies", body: { name: "Mecka AI", website: "mecka.ai" } });
  fireEvent.change(within(form).getByLabelText("Name"), { target: { value: "Mecka again" } });
  fireEvent.change(within(form).getByLabelText("Website"), { target: { value: "https://www.mecka.ai" } });
  fireEvent.click(within(form).getByRole("button", { name: "Add company" }));
  expect(await within(form).findByRole("alert")).toHaveTextContent("already on the list");
});

it("shows the counts by source tag, read-only, with no names or emails", async () => {
  stubFetch();
  render(<QueryClientProvider client={new QueryClient()}><AdminOutreach /></QueryClientProvider>);
  const block = await screen.findByLabelText("Counts by source");
  const applications = await within(block).findByRole("table", { name: "Applications by source" });
  expect(within(applications).getAllByRole("row").map(tr => tr.textContent)).toEqual(["none3", "ref=meetup2"]);
  expect(within(within(block).getByRole("table", { name: "Approved by source" })).getByText("none")).toBeInTheDocument();
  expect(within(within(block).getByRole("table", { name: "Site jobs by source" })).getByText("utm_source=linkedin")).toBeInTheDocument();
  expect(within(block).queryAllByRole("textbox")).toHaveLength(0);
  expect(within(block).queryAllByRole("button")).toHaveLength(0);
  expect(block.textContent).not.toMatch(/@/);
});
