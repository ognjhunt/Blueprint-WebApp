import { StrictMode } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { PublicJobsList, liveJobDrawingKind } from "@/components/site/PublicJobsList";
import { jobIllustrationKind } from "@/components/site/TaskThumbnail";
import { OPEN_JOBS_DATA_ID, jobListSnippet, openJobsCountLine, publicJobsListRead } from "@/lib/publicJobs";

const SUMMARY = "I need the robot to move a capsule from one side of table and put it in a small container.\n\nWhat the robot handles: Less than 10 grams, glass containers.\n\nWhere it picks up and puts down: From the end of a table to a box.\n\nHow often, and for how long: 8 hour shifts.\n\nAnything unusual: Glass containers.";
const slug = (n: number) => `j-${String(n).padStart(32, "0")}`;
const job = (n: number, extra: Record<string, unknown> = {}) => ({ slug: slug(n), title: `Job number ${n}`, kind: "Palletize cartons", kindKey: "palletizing",
  robot: "Any kind of robot", robotKinds: [], state: "Maryland", stateCode: "MD", summary: "Stack cartons onto the pallet.", facts: [], postedOn: "2026-12-09", postedAgo: "Posted 1 day ago", ...extra });
const list = (jobs: unknown[], extra: Record<string, unknown> = {}) => ({ total: jobs.length, page: 1, pages: 1, jobs, moreForApprovedCompanies: 0,
  filters: { robots: [], states: [] }, ...extra });
const serve = (body: unknown, status = 200) => { const fetchMock = vi.fn(async (_url: string) => new Response(JSON.stringify(body), { status })); vi.stubGlobal("fetch", fetchMock); return fetchMock; };

describe("the one list of open jobs on Find jobs", () => {
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.history.replaceState(null, "", "/"); });

  it("makes each job a card: its kind's drawing, the real title as the one link, the meta line, the site's words only, See job", async () => {
    serve(list([job(1, { title: "Move a capsule into a container", kind: "Move materials", kindKey: "pick_and_place", summary: SUMMARY })]));
    render(<PublicJobsList />);
    const link = await screen.findByRole("link", { name: "Move a capsule into a container" });
    expect(link).toHaveAttribute("href", `/jobs/${slug(1)}`);
    const card = link.closest("li")!;
    expect(card.closest("ul")).not.toBeNull();
    // One link only, stretched over the card by CSS: no nested link.
    expect(within(card).getAllByRole("link")).toHaveLength(1);
    // Bench's rows (2026-12-11): the kind's drawn icon in its own square, the line drawing where the kind has no icon.
    expect(card.querySelector(".pj-card-picture")).toHaveAttribute("data-kind", "pick_and_place");
    expect(card.querySelector(".pj-card-picture svg")).not.toBeNull();
    expect(card.querySelector("img")).toBeNull();
    expect(card.querySelector(".pj-meta")).toHaveTextContent("Any kind of robot, Maryland, posted 1 day ago");
    const snippet = card.querySelector(".pj-snippet")!;
    expect(snippet.textContent).toBe("I need the robot to move a capsule from one side of table and put it in a small container.");
    // The labelled details are never run into the words.
    expect(card.textContent).not.toMatch(/What the robot handles|Where it picks up/);
    expect(card).toHaveTextContent("See job");
  });

  it("shows the details as one line when the site wrote no words", async () => {
    serve(list([job(2, { summary: "What the robot handles: Less than 10 grams.\n\nWhere it picks up and puts down: From the end of a table to a box." })]));
    render(<PublicJobsList />);
    const card = (await screen.findByRole("link", { name: "Job number 2" })).closest("li")!;
    expect(card.querySelector(".pj-snippet")!.textContent).toBe("Less than 10 grams · From the end of a table to a box");
    expect(jobListSnippet("")).toBe("");
  });

  it("draws the kind from its fixed words, as the cards do, and falls back to the key", () => {
    expect(liveJobDrawingKind({ kind: "Palletize cartons", kindKey: "other" })).toBe(jobIllustrationKind("Palletize cartons", "Palletizing"));
    expect(liveJobDrawingKind({ kind: "A job nobody named", kindKey: "transport" })).toBe("transport");
    expect(liveJobDrawingKind({ kind: "A job nobody named" })).toBe(jobIllustrationKind("A job nobody named", ""));
  });

  it("says '1 open job' and 'N open jobs', with the more shown only to approved companies when there are some", async () => {
    expect(openJobsCountLine(1)).toBe("1 open job");
    expect(openJobsCountLine(6)).toBe("6 open jobs");
    expect(openJobsCountLine(1, 3)).toBe("1 open job, plus 3 more shown only to approved companies");
    expect(openJobsCountLine(0, 1)).toBe("1 open job, shown only to approved companies");
    expect(openJobsCountLine(0, 2)).toBe("2 open jobs, shown only to approved companies");
    serve(list([job(1)]));
    const first = render(<PublicJobsList />);
    expect(await screen.findByText("1 open job")).toBeVisible();
    first.unmount();
    serve(list([job(1), job(2)], { moreForApprovedCompanies: 3 }));
    render(<PublicJobsList />);
    expect(await screen.findByText("2 open jobs, plus 3 more shown only to approved companies")).toBeVisible();
  });

  it("never reads a negative or odd 'more' count", () => {
    for (const bad of [-2, 1.5, "3", null, undefined]) expect(publicJobsListRead({ ...list([]), moreForApprovedCompanies: bad })!.moreForApprovedCompanies).toBe(0);
    expect(publicJobsListRead({ ...list([]), moreForApprovedCompanies: 4 })!.moreForApprovedCompanies).toBe(4);
  });

  it("shows a filter only when it has two or more options", async () => {
    serve(list([job(1)], { filters: { robots: [{ value: "arm", label: "Fixed arm", count: 1 }], states: [{ code: "MD", name: "Maryland", count: 1 }] } }));
    render(<PublicJobsList />);
    await screen.findByText("1 open job");
    expect(screen.queryByLabelText("Kind of robot")).toBeNull();
    expect(screen.queryByLabelText("State")).toBeNull();
  });

  it("shows a filter with two options, in the site's form style, and keeps the address's query on a change", async () => {
    const fetchMock = serve(list([job(1), job(2)], { filters: { robots: [{ value: "arm", label: "Fixed arm", count: 1 }, { value: "humanoid", label: "Humanoid", count: 1 }],
      states: [{ code: "MD", name: "Maryland", count: 1 }] } }));
    render(<PublicJobsList />);
    const robot = await screen.findByLabelText("Kind of robot");
    expect(robot).toHaveClass("bare-select");
    expect(screen.queryByLabelText("State")).toBeNull();
    fireEvent.change(robot, { target: { value: "arm" } });
    await waitFor(() => expect(fetchMock).toHaveBeenLastCalledWith(expect.stringContaining("robot=arm")));
    expect(window.location.search).toBe("?robot=arm");
  });

  it("always shows a filter that the address sets, so it can be cleared", async () => {
    window.history.replaceState(null, "", "/jobs?state=MD");
    const fetchMock = serve(list([job(1)], { filters: { robots: [], states: [{ code: "MD", name: "Maryland", count: 1 }] } }));
    render(<PublicJobsList />);
    const state = await screen.findByLabelText("State");
    expect(state).toHaveValue("MD");
    expect(screen.queryByLabelText("Kind of robot")).toBeNull();
    expect(fetchMock.mock.calls[0]![0]).toContain("state=MD");
    fireEvent.change(state, { target: { value: "" } });
    await waitFor(() => expect(window.location.search).toBe(""));
  });

  it("leaves the jobs shown only to approved companies out of a filtered count", async () => {
    window.history.replaceState(null, "", "/jobs?state=MD");
    serve(list([job(1)], { moreForApprovedCompanies: 3, filters: { robots: [], states: [{ code: "MD", name: "Maryland", count: 1 }] } }));
    render(<PublicJobsList />);
    expect(await screen.findByText("1 open job")).toBeVisible();
  });

  it("says when no job is open and none is shown only to approved companies, and shows nothing then", async () => {
    serve(list([]));
    const onEmptyChange = vi.fn();
    const { container } = render(<PublicJobsList onEmptyChange={onEmptyChange} />);
    await waitFor(() => expect(onEmptyChange).toHaveBeenCalledWith(true));
    expect(container.innerHTML).toBe("");
  });

  it("holds the list's space, with only the heading's words, while it is read, and lets it go for the cards, for none open, and when it cannot be read", async () => {
    let answer: (response: Response) => void = () => undefined;
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(resolve => { answer = resolve; })));
    const { container } = render(<PublicJobsList />);
    const held = container.querySelector("[data-pj-pending]")!;
    expect(held).not.toBeNull();
    // Only the heading's words (no counter, no count line), so the held height is the loaded one's.
    expect(held.textContent).toBe("Open jobs");
    expect(held).toHaveAttribute("aria-hidden", "true");
    expect(container.querySelector("#open-jobs")).toBeNull();
    answer(new Response(JSON.stringify(list([job(1)]))));
    expect(await screen.findByRole("link", { name: "Job number 1" })).toBeVisible();
    expect(container.querySelector("[data-pj-pending]")).toBeNull();
  });

  it("lets the held space go when the read comes back unusable", async () => {
    serve({}, 503);
    const { container } = render(<PublicJobsList />);
    expect(container.querySelector("[data-pj-pending]")).not.toBeNull();
    await waitFor(() => expect(container.innerHTML).toBe(""));
  });

  it("is not empty when jobs are shown only to approved companies", async () => {
    serve(list([], { moreForApprovedCompanies: 2 }));
    const onEmptyChange = vi.fn();
    render(<PublicJobsList onEmptyChange={onEmptyChange} />);
    expect(await screen.findByText("2 open jobs, shown only to approved companies")).toBeVisible();
    // The count line says where the jobs are; no "none match" under it without a filter.
    expect(screen.queryByText("No open jobs match right now.")).toBeNull();
    expect(onEmptyChange).toHaveBeenLastCalledWith(false);
  });

  it("shows nothing and does not call it empty when the list cannot be read", async () => {
    serve({}, 503);
    const onEmptyChange = vi.fn();
    const { container } = render(<PublicJobsList onEmptyChange={onEmptyChange} />);
    // The space held while the list is read goes once the read has failed.
    await waitFor(() => expect(container.innerHTML).toBe(""));
    expect(onEmptyChange).not.toHaveBeenCalled();
  });

  it("shows no site name, address or contact detail: only what /jobs.json sent, as text", async () => {
    serve(list([job(1, { summary: "Stack sealed cartons from [removed] onto the pallet." })]));
    const { container } = render(<PublicJobsList />);
    await screen.findByText("1 open job");
    expect(container.textContent).toContain("Stack sealed cartons from [removed] onto the pallet.");
    expect(container.querySelector("img")).toBeNull();
    expect(container.innerHTML).not.toMatch(/@|tel:|mailto:/);
  });
});

describe("the list a cold load of /jobs came with", () => {
  /** The element the server writes after the page (`jobsListDataScript`): `/jobs.json`'s answer, with the robot and state it is for. */
  const putInPage = (text: string, applied: { robot?: string; state?: string } = {}) => {
    const element = document.createElement("script");
    element.type = "application/json";
    element.id = OPEN_JOBS_DATA_ID;
    element.setAttribute("data-robot", applied.robot ?? "");
    element.setAttribute("data-state", applied.state ?? "");
    element.textContent = text;
    document.body.appendChild(element);
  };
  const inPage = () => document.getElementById(OPEN_JOBS_DATA_ID);
  afterEach(() => { cleanup(); inPage()?.remove(); vi.unstubAllGlobals(); vi.restoreAllMocks(); window.history.replaceState(null, "", "/"); });

  it("shows it on the first read without asking /jobs.json, once: a later visit within the page asks as before", async () => {
    putInPage(JSON.stringify(list([job(1)])));
    const fetchMock = serve(list([job(2)]));
    const first = render(<PublicJobsList />);
    expect(await screen.findByRole("link", { name: "Job number 1" })).toBeVisible();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(inPage()).toBeNull();
    first.unmount();
    render(<PublicJobsList />);
    expect(await screen.findByRole("link", { name: "Job number 2" })).toBeVisible();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]![0]).toBe("/jobs.json?limit=20&page=1");
  });

  it("uses a filtered page's own list when the address asks for that same robot, state and page", async () => {
    window.history.replaceState(null, "", "/jobs?robot=arm&state=MD&page=2");
    putInPage(JSON.stringify(list([job(21)], { total: 21, page: 2, pages: 2 })), { robot: "arm", state: "MD" });
    const fetchMock = serve(list([job(2)]));
    render(<PublicJobsList />);
    expect(await screen.findByRole("link", { name: "Job number 21" })).toBeVisible();
    expect(screen.getByText(/Page 2 of 2/)).toBeVisible();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("asks /jobs.json as before when the page's list is for another query, unreadable or missing", async () => {
    const cases: Array<{ name: string; address?: string; text?: string; applied?: { robot?: string; state?: string } }> = [
      { name: "another robot", text: JSON.stringify(list([job(1)])), applied: { robot: "arm" } },
      { name: "another state", address: "/jobs?state=MD", text: JSON.stringify(list([job(1)])), applied: { state: "TX" } },
      { name: "a state written otherwise", address: "/jobs?state=md", text: JSON.stringify(list([job(1)])), applied: { state: "MD" } },
      { name: "another page", address: "/jobs?page=3", text: JSON.stringify(list([job(1)], { page: 1, pages: 1 })) },
      { name: "not JSON", text: "{\"total\": 1, \"jobs\": [" },
      { name: "not a list", text: JSON.stringify({ error: "x" }) },
      { name: "missing" },
    ];
    for (const item of cases) {
      window.history.replaceState(null, "", item.address ?? "/jobs");
      if (item.text !== undefined) putInPage(item.text, item.applied);
      const fetchMock = serve(list([job(2)]));
      const view = render(<PublicJobsList />);
      expect(await screen.findByRole("link", { name: "Job number 2" }), item.name).toBeVisible();
      expect(fetchMock, item.name).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole("link", { name: "Job number 1" }), item.name).toBeNull();
      // Read once whatever it held: nothing is left for a later visit to /jobs within the page.
      expect(inPage(), item.name).toBeNull();
      view.unmount();
    }
  });

  it("asks /jobs.json for a later filter or page", async () => {
    putInPage(JSON.stringify(list([job(1), job(2)], { total: 25, pages: 2,
      filters: { robots: [{ value: "arm", label: "Fixed arm", count: 1 }, { value: "humanoid", label: "Humanoid", count: 1 }], states: [] } })));
    const fetchMock = serve(list([job(3)], { total: 25, pages: 2 }));
    render(<PublicJobsList />);
    const robot = await screen.findByLabelText("Kind of robot");
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.change(robot, { target: { value: "arm" } });
    await waitFor(() => expect(fetchMock).toHaveBeenLastCalledWith("/jobs.json?limit=20&page=1&robot=arm"));
    expect(await screen.findByRole("link", { name: "Job number 3" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Older jobs" }));
    await waitFor(() => expect(fetchMock).toHaveBeenLastCalledWith("/jobs.json?limit=20&page=2&robot=arm"));
  });

  it("asks nothing in React's development double run either", async () => {
    putInPage(JSON.stringify(list([job(1)])));
    const fetchMock = serve(list([job(2)]));
    render(<StrictMode><PublicJobsList /></StrictMode>);
    expect(await screen.findByRole("link", { name: "Job number 1" })).toBeVisible();
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.queryByRole("link", { name: "Job number 2" })).toBeNull();
  });

  it("hydrates the prerendered space without a warning, then shows the page's list", async () => {
    // The prerendered /jobs holds the empty space (no list yet); the server adds the list's element after the page.
    const markup = renderToString(<PublicJobsList />);
    expect(markup).toContain("data-pj-pending");
    putInPage(JSON.stringify(list([job(1)])));
    const fetchMock = serve(list([job(2)]));
    const container = document.createElement("div");
    container.innerHTML = markup;
    document.body.appendChild(container);
    const errors = vi.spyOn(console, "error");
    const recoverable = vi.fn();
    let root: ReturnType<typeof hydrateRoot> | undefined;
    try {
      await act(async () => { root = hydrateRoot(container, <PublicJobsList />, { onRecoverableError: recoverable }); });
      expect(await within(container).findByRole("link", { name: "Job number 1" })).toBeVisible();
      expect(container.querySelector("[data-pj-pending]")).toBeNull();
      expect(recoverable).not.toHaveBeenCalled();
      expect(errors).not.toHaveBeenCalled();
      expect(fetchMock).not.toHaveBeenCalled();
    } finally {
      act(() => root?.unmount());
      container.remove();
    }
  });
});
