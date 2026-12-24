// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { WaitlistEditor } from "@/components/site/WaitlistEditor";
import { measurementPage } from "@/lib/visitMetrics";

vi.mock("@/lib/appCheck", () => ({
  withAppCheckHeader: async (headers: object) => ({ ...headers, "X-Firebase-AppCheck": "test-app-check" }),
}));
vi.mock("@/lib/csrf", () => ({
  withCsrfHeader: async (headers: object) => ({ ...headers, "X-CSRF-Token": "test-csrf" }),
}));

const token = "a".repeat(40) + "." + "b".repeat(64);
const editToken = "a".repeat(40) + "." + "c".repeat(64);
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  delete window.__fullshiftEdit;
  delete window.__fullshiftPrivateEdit;
  history.replaceState(null, "", "/");
});

it("opens once on request, restores details, and saves without consent or measurement headers", async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(new Response(JSON.stringify({
      kind: "palletizing", task: "Stack plain cartons", city: "Bastrop", state: "TX", editToken,
      details: { people: 2, teamHours: 30, volume: { value: 25, unit: "cartons", period: "hour" },
        priority: "safety", followUp: { question: "How tall?", answer: "Four layers" } },
    })))
    .mockResolvedValueOnce(new Response('{"ok":true}'));
  vi.stubGlobal("fetch", fetch);
  render(<WaitlistEditor token={token} />);
  expect(fetch).not.toHaveBeenCalled();
  expect(screen.queryByText("Stack plain cartons")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Open saved answers" }));
  expect(await screen.findByText("Stack plain cartons")).toBeInTheDocument();
  expect(screen.getByRole("heading")).toHaveFocus();
  expect(screen.queryByText("Open saved answers")).not.toBeInTheDocument();
  expect(fetch).toHaveBeenNthCalledWith(1, "/api/task-updates/open-edit", expect.objectContaining({
    body: JSON.stringify({ token }),
    referrerPolicy: "no-referrer",
    headers: { "Content-Type": "application/json", "X-Firebase-AppCheck": "test-app-check", "X-CSRF-Token": "test-csrf" },
  }));

  expect(screen.getByLabelText("How tall?")).toHaveValue("Four layers");
  expect(screen.getByLabelText("Hours per week")).toHaveValue(30);
  expect(screen.getByLabelText("Top priority")).toHaveValue("safety");
  fireEvent.change(screen.getByLabelText("Job site city (optional)"), { target: { value: "" } });
  fireEvent.click(screen.getByRole("button", { name: "Save details" }));
  expect(await screen.findByText("Your answers were saved.")).toBeInTheDocument();
  const [url, options] = fetch.mock.calls[1];
  expect(url).toBe("/api/task-updates/details");
  expect(JSON.parse(options.body)).toEqual({ token: editToken, city: null, state: "TX",
    details: { people: 2, teamHours: 30, volume: { value: 25, unit: "cartons", period: "hour" },
      priority: "safety", followUp: { question: "How tall?", answer: "Four layers" } } });
});

it("opens the closed sections around a value that is not allowed, so the browser can show its message", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(
    { kind: "palletizing", task: "Stack plain cartons", city: "Bastrop", state: "TX", editToken }))));
  render(<WaitlistEditor token={token} />);
  fireEvent.click(screen.getByRole("button", { name: "Open saved answers" }));
  await screen.findByText("Stack plain cartons");
  const field = document.querySelector<HTMLInputElement>('[name="setupMaximum"]')!;
  const sections: HTMLDetailsElement[] = [];
  for (let section = field.closest("details"); section; section = section.parentElement?.closest("details") ?? null) sections.push(section);
  expect(sections.length).toBeGreaterThan(0);
  for (const section of sections) section.open = false;
  fireEvent.change(field, { target: { value: "-5" } });
  fireEvent.invalid(field);
  expect(sections.map(section => section.open)).toEqual(sections.map(() => true));
});

it("offers the stop-code page when a link has expired or already been used", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 409 })));
  render(<WaitlistEditor token={token} />);
  fireEvent.click(screen.getByRole("button", { name: "Open saved answers" }));
  expect(await screen.findByRole("link", { name: "Get a new edit link" })).toHaveAttribute("href", "/post#stop-updates");
  expect(screen.queryByText("Open saved answers")).not.toBeInTheDocument();
});

it("clears opened answers if editing expires before saving", async () => {
  vi.stubGlobal("fetch", vi.fn()
    .mockResolvedValueOnce(new Response(JSON.stringify({ kind: "palletizing", task: "Stack plain cartons", editToken })))
    .mockResolvedValueOnce(new Response(null, { status: 409 })));
  render(<WaitlistEditor token={token} />);
  fireEvent.click(screen.getByRole("button", { name: "Open saved answers" }));
  fireEvent.click(await screen.findByRole("button", { name: "Save details" }));
  expect(await screen.findByRole("link", { name: "Get a new edit link" })).toHaveAttribute("href", "/post#stop-updates");
  expect(screen.queryByText("Stack plain cartons")).not.toBeInTheDocument();
});

it("strips edit fragments before app initialization and keeps the whole document private", () => {
  const bootstrap = readFileSync("client/index.html", "utf8").match(/<script>(.*?)<\/script>/s)![1];
  history.replaceState(null, "", `/post?utm_source=fb#edit-updates=${token}`);
  runInNewContext(bootstrap, { window, location, history });
  expect(location.href).toBe(location.origin + "/post");
  expect(window.__fullshiftEdit).toBe(token);
  expect(history.state).toBeNull();
  delete window.__fullshiftEdit;
  expect(measurementPage()).toBeUndefined();
});

it("waits for a separate explicit introduction press after opening the inbox link", async () => {
  const fetch = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({
    kind:"packing_kitting",task:"Pack mixed orders",editToken,reference:"FS-ABC",
    offer:{company:"Test Robotics",slug:"example",version:"reviewed",summary:"Public trial terms"},
  }))).mockResolvedValueOnce(new Response('{"ok":true}'));
  vi.stubGlobal("fetch",fetch);
  render(<WaitlistEditor token={token} />);
  fireEvent.click(screen.getByText("Open saved answers"));
  const button=await screen.findByText("Ask to meet");
  expect(fetch).toHaveBeenCalledTimes(1);
  fireEvent.click(button);
  expect(await screen.findByText("Meeting requested")).toBeVisible();
  expect(fetch).toHaveBeenLastCalledWith("/api/task-updates/introduction",expect.objectContaining({
    body:JSON.stringify({token:editToken,version:"reviewed",requestIntroduction:true}),
  }));
  expect(screen.getByText("write to Fullshift").getAttribute("href")).toContain("FS-ABC");
  expect(screen.queryByText("Ask to meet")).toBeNull();
});

it.each([false, true])("keeps the offer on the page unless saving changed the answers (changed: %s)", async changed => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({
    kind: "packing_kitting", task: "Pack mixed orders", editToken,
    offer: { company: "Test Robotics", slug: "example", version: "reviewed", summary: "Public trial terms" },
  }))).mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, changed }))));
  render(<WaitlistEditor token={token} />);
  fireEvent.click(screen.getByText("Open saved answers"));
  fireEvent.click(await screen.findByRole("button", { name: "Save details" }));
  expect(await screen.findByText(/Your answers were saved\./)).toBeInTheDocument();
  expect(screen.queryByText("Ask to meet") === null).toBe(changed);
  expect(screen.queryByText(/earlier offer no longer applies/) !== null).toBe(changed);
});

it("shows every current offer and asks to meet only one of them", async () => {
  const offer = (company: string) => ({ company, slug: company[0], version: "v-" + company, summary: "Public trial terms" });
  const fetch = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({
    kind: "packing_kitting", task: "Pack mixed orders", editToken, reference: "FS-ABC",
    offer: offer("Second Robotics"), offers: [offer("Test Robotics"), offer("Second Robotics")],
  }))).mockResolvedValueOnce(new Response('{"ok":true}'));
  vi.stubGlobal("fetch", fetch);
  render(<WaitlistEditor token={token} />);
  fireEvent.click(screen.getByText("Open saved answers"));
  const buttons = await screen.findAllByRole("button", { name: "Ask to meet" });
  expect(buttons).toHaveLength(2);
  // Said before the first press, since that press takes the other button away.
  expect(screen.getByText("You can ask to meet one company for this job.")).toBeInTheDocument();
  fireEvent.click(buttons[0]);
  expect(await screen.findByText("Meeting requested")).toBeVisible();
  expect(screen.getByRole("heading", { name: "Second Robotics" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Ask to meet" })).toBeNull();
  expect(JSON.parse(fetch.mock.calls[1][1].body).version).toBe("v-Test Robotics");
});

it("says every earlier offer ended when a change to the answers ends more than one", async () => {
  const offer = (company: string) => ({ company, slug: company[0], version: "v-" + company, summary: "Public trial terms" });
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({
    kind: "packing_kitting", task: "Pack mixed orders", editToken, offers: [offer("Test Robotics"), offer("Second Robotics")],
  }))).mockResolvedValueOnce(new Response(JSON.stringify({ ok: true, changed: true }))));
  render(<WaitlistEditor token={token} />);
  fireEvent.click(screen.getByText("Open saved answers"));
  fireEvent.click(await screen.findByRole("button", { name: "Save details" }));
  expect(await screen.findByText("Your answers were saved. The earlier offers no longer apply to them.")).toBeInTheDocument();
  expect(screen.queryByText("You can ask to meet one company for this job.")).toBeNull();
});
