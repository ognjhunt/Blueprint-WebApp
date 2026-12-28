import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { JobEmailLinks } from "@/components/admin/JobEmailLinks";

afterEach(() => vi.restoreAllMocks());

const at = Date.parse("2027-01-12T18:00:00Z");
const row = (id: string, more: object) => ({ id, recipient: id + "@example.test", label: "Batch A", createdAt: at, ...more });
const rows = [
  row("none", {}), row("scan", { opened: at, lastAt: at, cloudOpen: true }), row("open", { opened: at, lastAt: at }),
  row("type", { opened: at, typed: at, lastAt: at }), row("press", { opened: at, pressed: at, lastAt: at }),
  row("result", { opened: at, pressed: at, result: at, lastAt: at }), row("join", { opened: at, joined: at, lastAt: at, label: "Batch B" }),
  { id: "sealed", createdAt: at },
  row("ours", { label: "Batch B", ours: { opened: at, pressed: at, lastAt: at } }),
  row("both", { label: "Batch B", opened: at, lastAt: at, ours: { opened: at, result: at, lastAt: at } }),
];

async function open(post: ReturnType<typeof vi.fn>) {
  const view = render(<JobEmailLinks post={post as never} />);
  expect(post).not.toHaveBeenCalled();
  const details = view.container.querySelector("details")!;
  await act(async () => { details.open = true; fireEvent(details, new Event("toggle")); });
  return view;
}

const steps = (row: HTMLElement) => ["Opened", "Typed", "Pressed", "Saw a result", "Signed up"]
  .filter(name => within(row.querySelector<HTMLElement>(`[data-label="${name}"]`)!).queryByRole("img", { name: "Yes" }));

it("loads when opened, ticks each step seen and totals each message", async () => {
  const post = vi.fn(async () => ({ rows, next: null, on: true }));
  await open(post);
  expect(post).toHaveBeenCalledWith("links", {});
  const table = screen.getByRole("table", { name: "Outreach links by message, newest first" });
  const find = (name: string) => within(table).getByRole("row", { name: new RegExp("^" + name) });
  expect(Object.fromEntries(["none", "scan", "open", "type", "press", "result", "join", "ours", "both"].map(name => [name, steps(find(name))]))).toEqual({
    none: [], scan: [], open: ["Opened"], type: ["Opened", "Typed"], press: ["Opened", "Pressed"], result: ["Opened", "Pressed", "Saw a result"],
    join: ["Opened", "Signed up"], ours: ["Opened", "Pressed"], both: ["Opened"] });
  // What a tick cannot say is written under the recipient.
  expect(within(find("none")).getByRole("rowheader")).toHaveTextContent("Nothing seen yet");
  expect(within(find("scan")).getByRole("rowheader")).toHaveTextContent("Opened, maybe by an email scanner");
  expect(within(find("ours")).getByRole("rowheader")).toHaveTextContent("Our own test");
  expect(within(find("both")).getByRole("rowheader")).not.toHaveTextContent("Our own test");
  expect(find("ours")).toHaveTextContent("Jan 12");
  // A scanner's open and our own test are never counted.
  const totals = (name: string) => [...find(name).querySelectorAll("[data-label]")].map(cell => cell.textContent);
  expect(find("Batch A")).toHaveTextContent("6 links");
  expect(totals("Batch A")).toEqual(["4", "1", "2", "1", "0"]);
  expect(find("Batch B")).toHaveTextContent("3 links");
  expect(totals("Batch B")).toEqual(["2", "0", "0", "0", "1"]);
  expect(within(table).getAllByRole("rowheader", { name: /^Unreadable/ })).toHaveLength(2);
  expect(screen.getByText(/“Nothing seen yet” doesn’t mean the link wasn’t opened\. The person may have turned tracking off\. A forwarded link shows its first recipient\. Your own visits show as “Our own test” and are never counted\./)).toBeInTheDocument();
  expect(screen.queryByText(/Recording is off/)).toBeNull();
  expect(screen.queryByRole("button", { name: "Show older links" })).toBeNull();
});

it("says when recording is off, pages to older links and deletes only after a yes", async () => {
  const post = vi.fn(async (action: string, body: { cursor?: object }) => action === "link-delete" ? { ok: true }
    : body.cursor ? { rows: [row("old", {})], next: null, on: false } : { rows: [row("new", {})], next: { id: "new", createdAt: at }, on: false });
  await open(post);
  expect(screen.getByText("Recording is off: website analytics is switched off.")).toBeInTheDocument();
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Show older links" })); });
  expect(post).toHaveBeenLastCalledWith("links", { cursor: { id: "new", createdAt: at } });
  expect(screen.getByRole("rowheader", { name: /^old@example\.test/ })).toBeInTheDocument();
  const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
  const remove = () => act(async () => { fireEvent.click(screen.getByRole("button", { name: "Delete the link for new@example.test" })); });
  await remove();
  expect(confirm.mock.calls[0][0]).toContain("A finished check will no longer show who it came from.");
  expect(post).toHaveBeenCalledTimes(2);
  confirm.mockReturnValue(true);
  await remove();
  expect(post).toHaveBeenLastCalledWith("link-delete", { id: "new" });
  expect(screen.queryByRole("rowheader", { name: /^new@example\.test/ })).toBeNull();
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Refresh list" })); });
  expect(post).toHaveBeenLastCalledWith("links", {});
});
