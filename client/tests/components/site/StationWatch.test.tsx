import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SiteFleet } from "@/components/site/SiteFleet";
import { stationTime, worstFirst, type WatchFacts, type WatchView } from "@/lib/stationWatch";

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

const NOW = 1_000_000;
const ago = (seconds: number) => (NOW - seconds) * 1000;
const incident = (title: string, more: object = {}) => ({ title, level: "now" as const, opened: ago(600), step: "open" as const, held: false, again: 0, ...more });
const view = (more: Partial<WatchView> = {}): WatchView => ({ at: ago(20), until: ago(-3600), state: "running", held: 0, quiet: false, incidents: [],
  detail: { cameras: [{ view: "side", state: "fine" }], round: { at: ago(900), passed: 9, failed: 0, unknown: 1 } }, ...more });
const report = { day: "2026-12-24", hours: "08:00-16:00", minutes: 480, delivered: 80, failed: 1, pending: 0, causes: { grip: 1 }, operations: null,
  checks: null, checked: null };
const station = (more: object = {}) => ({ id: "a", name: "Austin / Pack", connected: true, pairing: false, alerts: false, reports: [], received: NOW - 20,
  live: { state: "running", current: report }, ...more });
function fleet(...stations: object[]) {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ now: NOW, stations })));
  render(<SiteFleet token="t" />);
}
// The heading says which station it is, for whoever hears the page and does not see it.
const card = async (title: string, name = "Austin / Pack") =>
  (await screen.findByRole("heading", { name: name + ": " + title })).closest<HTMLElement>(".camera-card")!;
const rows = () => [...document.querySelectorAll<HTMLElement>(".fleetTable details summary")];
const row = () => rows()[0];
const small = () => [...row().querySelectorAll("small")].map((part) => part.textContent);
const cards = () => [...document.querySelectorAll(".camera-card")].map((one) => one.getAttribute("aria-label"));
const open = () => [...document.querySelectorAll(".camera-card")].filter((one) => !one.closest("[hidden]")).map((one) => one.getAttribute("aria-label"));
const calm = { stage: "clear", state: "running", confirmed: null };
const camera = (more: object = {}) => ({ at: ago(20), observed: ago(20), opened: ago(900), state: "paused", confirmed: 5, stage: "response", ...more });

describe("a station's card", () => {
  it("lists what is wrong, worst and oldest first, with since when, who has it and what is held", async () => {
    fleet(station({ watch: view({ state: "fault", held: 12, incidents: [incident("Somebody is hurt", { level: "danger", held: true }),
      incident("The robot has stopped with a fault", { step: "owned", held: true, again: 2, opened: ago(5000) }), incident("Two clocks do not agree", { level: "today", step: "checking" })],
      detail: { cameras: [{ view: "overhead", state: "fine" }, { view: "side", state: "trouble" }, { view: "side", state: "cannot tell" }],
        round: { at: ago(900), passed: 18, failed: 1, unknown: 2 } } }) }));
    const shown = await card("Danger reported");
    expect(shown).toHaveAttribute("data-tone", "hold");
    expect(shown).toHaveTextContent("Follow your local emergency procedures first.");
    const items = within(within(shown).getByRole("list", { name: "What is wrong" })).getAllByRole("listitem").map((li) => li.textContent);
    expect(items).toEqual([
      `DangerSomebody is hurtSince ${stationTime(ago(600))} · Nobody has it yet · Units finished since then wait for a check`,
      `NowThe robot has stopped with a faultSince ${stationTime(ago(5000))} · Somebody has it · Units finished since then wait for a check · Came back 2 times`,
      `TodayTwo clocks do not agreeSince ${stationTime(ago(600))} · Reported fixed, Station is checking`,
    ]);
    expect(shown).toHaveTextContent("12 finished units waiting for a person");
    expect(shown).toHaveTextContent("18 passed · 1 failed · 2 not known last check");
    expect(within(within(shown).getByRole("list", { name: "Cameras" })).getAllByRole("listitem").map((li) => li.textContent))
      .toEqual(["Overhead camera fine", "Side camera 1 trouble", "Side camera 2 cannot tell"]);
    expect(shown).toHaveTextContent("Operator view");
  });

  it("is green when nothing at all is wrong, and says what is not known as not known", async () => {
    fleet(station({ watch: view() }));
    expect(await card("Nothing wrong reported")).toHaveAttribute("data-tone", "quiet");
    cleanup();
    fleet(station({ live: null, received: null, watch: view({ held: null, state: "unknown", detail: { cameras: [], round: null } }) }));
    const shown = await card("No trouble reported, but not all is known");
    expect(shown).toHaveAttribute("data-tone", "waiting");
    expect(shown).toHaveTextContent("Not known finished units waiting for a person");
    expect(shown).toHaveTextContent("Not known robot");
    expect(shown).toHaveTextContent("Not known last check");
    expect(within(shown).queryByRole("list")).toBeNull();
  });

  const cameras = (...states: ("fine" | "trouble" | "cannot tell")[]) => ({ cameras: states.map((state) => ({ view: "side" as const, state })), round: null });
  it.each<[string, string, string, string, object]>([
    ["The robot reports a fault", "hold", "Fault", "Check controller", { watch: view({ state: "fault" }) }],
    ["The robot reports a fault", "hold", "Fault", "Check controller", { watch: view({ state: "unknown" }), live: { state: "fault", current: report } }],
    ["The robot reports a fault", "hold", "Fault", "Check controller", { watch: view(), live: { state: "fault", current: report } }],
    ["The robot needs an alignment check", "waiting", "Check calibration", "Check alignment", { watch: view(), live: { state: "calibration", current: report } }],
    ["12 finished units need a check", "waiting", "Review hold", "Check held units", { watch: view({ held: 12 }) }],
    ["1 finished unit needs a check", "waiting", "Review hold", "Check held units", { watch: view({ held: 1 }) }],
    ["Equipment is on hold for a camera review", "waiting", "Review hold", "Camera review", { watch: view(), camera: camera() }],
    ["A camera is in trouble", "waiting", "Running", "Check cameras", { watch: view({ detail: cameras("trouble", "cannot tell") }) }],
    ["2 cameras are in trouble", "waiting", "Running", "Check cameras", { watch: view({ detail: cameras("trouble", "trouble", "fine") }) }],
    ["15 checks failed", "waiting", "Running", "Look at the last check",
      { watch: view({ detail: { cameras: [], round: { at: ago(260000), passed: 3, failed: 15, unknown: 0 } } }) }],
    ["Nothing urgent, but look today", "waiting", "Running", "Look at it today", { watch: view({ incidents: [incident("x", { level: "today" })] }) }],
    ["No trouble reported, but not all is known", "waiting", "Running", "", { watch: view({ detail: cameras("cannot tell", "cannot tell") }) }],
    ["No trouble reported, but not all is known", "waiting", "Reporting", "", { watch: view({ state: "unknown" }), live: { state: "unknown", current: report } }],
  ])("is not green but says: %s (%s, %s, %s)", async (title, tone, label, action, more) => {
    // Beside a calm station, so that its place shows too.
    fleet(station({ id: "b", name: "Austin / Calm", watch: view() }), station(more));
    const shown = await card(title);
    expect(shown).toHaveAttribute("data-tone", tone);
    expect(shown).not.toHaveTextContent("Nothing wrong reported");
    const mine = rows().find((one) => one.textContent!.startsWith("Pack"))!;
    expect(mine.querySelector(".fleetStatus")!.textContent).toBe(label);
    if (!action) return expect(screen.getByText(/2 stations · 0 need attention/)).toBeVisible();
    expect(mine).toBe(row());
    expect(cards()[0]).toBe("Austin / Pack");
    expect(small()[0]).toBe(action);
    expect(screen.getByText(/2 stations · 1 needs attention/)).toBeVisible();
  });

  it("takes what the robot is doing from the live report when the watch report does not know", async () => {
    fleet(station({ watch: view({ state: "unknown" }), live: { state: "idle", current: report } }));
    expect(await card("Nothing wrong reported")).toHaveTextContent("Idle robot");
    expect(row().querySelector(".fleetStatus")).toHaveTextContent("Idle");
    cleanup();
    fleet(station({ watch: view({ state: "unknown" }), live: { state: "running", current: report }, received: NOW - 180 }));
    expect(await card("No trouble reported, but not all is known")).toHaveTextContent("Not known robot");
  });

  it.each([[false, "Check the connection and confirm equipment status locally.", "Status unavailable", "Check connection"],
    [true, "Station may be off, offline or unplugged. The robot may still be running. Is anybody there?", "Gone quiet", "Is anybody there?"]])(
    "shows an old report as unavailable, never as fine (quiet %s)", async (quiet, words, label, action) => {
      fleet(station({ watch: view({ at: ago(180), quiet }) }));
      const shown = await card("Status unavailable");
      expect(shown).toHaveTextContent(words);
      expect(shown).toHaveAttribute("data-tone", "waiting");
      expect(shown).not.toHaveTextContent(/fine|Nothing wrong|Running|passed/);
      expect(shown).toHaveTextContent("Last report · " + stationTime(ago(180)));
      expect(row().querySelector(".fleetStatus")).toHaveTextContent(label);
      expect(small()[0]).toBe(action);
      expect(row()).not.toHaveTextContent("Running");
    });

  it("keeps what was wrong, since when, who had it and what was held when the reports stop", async () => {
    const at = ago(300);
    fleet(station({ id: "b", name: "Austin / Stuck", watch: view({ incidents: [incident("Something is stuck")] }) }),
      station({ watch: view({ at, held: 7, incidents: [incident("Smoke, fire or a burning smell", { level: "danger", held: true })] }) }));
    const shown = await card("Status unavailable");
    expect(shown).toHaveAttribute("data-tone", "hold");
    const lines = [...shown.querySelector("h2")!.parentElement!.children].filter((line) => line.tagName === "P").map((line) => line.textContent);
    expect(lines).toEqual(["The last report showed danger. Follow your local emergency procedures first.",
      "Check the connection and confirm equipment status locally.", "In the last report, " + stationTime(at), "7 finished units waiting for a person"]);
    expect(within(within(shown).getByRole("list", { name: "What was wrong" })).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      `DangerSmoke, fire or a burning smellSince ${stationTime(ago(600))} · Nobody has it yet · Units finished since then wait for a check`]);
    expect(shown).not.toHaveTextContent(/fine|Nothing wrong|Running|passed/);
    // It comes before trouble that is only "now", and its row speaks of the danger and not of a cable.
    expect(cards()).toEqual(["Austin / Pack", "Austin / Stuck"]);
    expect(row().querySelector(".fleetStatus")).toHaveTextContent("Status unavailable");
    expect(small().slice(0, 2)).toEqual(["Danger in the last report", "Smoke, fire or a burning smell · since " + stationTime(ago(600))]);
    cleanup();
    fleet(station({ watch: view({ at, incidents: [incident("Something is stuck")] }) }));
    expect(await card("Status unavailable")).toHaveTextContent("Something is stuck");
    expect(small()[0]).toBe("Trouble in the last report");
  });

  it("keeps the danger on the page while the page cannot reach the server", async () => {
    let down = false;
    vi.stubGlobal("fetch", vi.fn(async (_: string, init: RequestInit) => {
      if (down) throw new Error("offline");
      if (JSON.parse(String(init.body)).action !== "list") { down = true; return new Response(null, { status: 500 }); }
      return Response.json({ now: NOW, stations: [station({ watch: view({ incidents: [incident("Somebody is hurt", { level: "danger" })] }) })] });
    }));
    render(<SiteFleet token="t" />);
    await card("Danger reported");
    fireEvent.click(screen.getByText(/Email off/));
    fireEvent.change(screen.getByLabelText(/Fleet sign-in email/), { target: { value: "alex@example.com" } });
    fireEvent.click(screen.getByText("Turn on email alerts"));
    const shown = await card("Status unavailable");
    expect(shown).toHaveAttribute("data-tone", "hold");
    expect(shown).toHaveTextContent("Somebody is hurt");
    expect(row().querySelector(".fleetStatus")).toHaveTextContent("Unknown");
    expect(screen.getByText(/1 station · Status unavailable/)).toBeVisible();
  });

  it("tells a viewer what is the site's to put right, and what the operator has", async () => {
    const reduced = { ...incident("Equipment issue under review"), again: undefined };
    const named = { ...incident("It has nothing to work on", { onSite: true }), again: undefined };
    fleet(station({ role: "viewer", watch: view({ detail: undefined, held: 1, incidents: [reduced, named, { ...reduced, step: "owned" }] }) }));
    const shown = await card("Something is wrong");
    expect(within(shown).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      `NowEquipment issue under reviewSince ${stationTime(ago(600))}`,
      `NowIt has nothing to work onSince ${stationTime(ago(600))} · Nobody has it yet · This needs somebody on site`,
      `NowEquipment issue under reviewSince ${stationTime(ago(600))} · Somebody has it`]);
    expect(shown).toHaveTextContent("Your operator has the details and the timing.");
    expect(shown).toHaveTextContent("1 finished unit waiting for a person");
    expect(shown).toHaveTextContent("Site view");
    expect(shown).not.toHaveTextContent(/last check|camera/);
    expect(small()[0]).toBe("Nobody has it yet");
    cleanup();
    fleet(station({ role: "viewer", watch: view({ detail: undefined, incidents: [named] }) }));
    expect(await card("Something is wrong")).not.toHaveTextContent("Your operator");
    cleanup();
    fleet(station({ role: "viewer", watch: view({ detail: undefined, incidents: [reduced] }) }));
    expect(await card("Something is wrong")).not.toHaveTextContent("Nobody has it yet");
    expect(small()[0]).toBe("Your operator has the details");
  });

  it("says which station it is to whoever only hears the page", async () => {
    fleet(station({ watch: view({ incidents: [incident("Somebody is hurt", { level: "danger" })] }) }), station({ id: "b", name: "Austin / Pick", camera: camera() }));
    await card("Danger reported");
    expect(screen.getByRole("region", { name: "Austin / Pack" })).toContainElement(screen.getByText("Somebody is hurt"));
    expect(screen.getByRole("region", { name: "Austin / Pick" })).toHaveTextContent("On hold affected shift reports");
    expect(screen.getAllByText(/Email off/).map((line) => line.textContent!.trim())).toEqual(["Alerts · Email off for Austin / Pack", "Alerts · Email off for Austin / Pick"]);
    // The one place that is read out by itself names the station of each line.
    expect(within(screen.getByRole("status")).getAllByText(/./).map((line) => line.textContent)).toEqual([
      "Austin / Pack: Danger. Somebody is hurt. Nobody has it yet.", "Austin / Pick: Review hold. Camera review."]);
  });

  it("reads out only what changed, as one whole line, wherever the filter is", async () => {
    vi.useFakeTimers();
    try {
      const calm = ["1", "2", "3"].map((n) => station({ id: n, name: "Boston / " + n, watch: view() }));
      let stations = [station({ watch: view({ held: 12 }) }), ...calm];
      vi.stubGlobal("fetch", vi.fn(async () => Response.json({ now: NOW, stations })));
      render(<SiteFleet token="t" />);
      const turn = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
      const lines = () => [...screen.getByRole("status").children];
      await turn(0);
      const [held] = lines();
      expect(lines().map((line) => line.textContent)).toEqual(["Austin / Pack: Review hold. Check held units."]);
      // One more unit is held, and the list is narrowed to another site: nothing to read out.
      stations = [station({ watch: view({ held: 13 }) }), ...calm];
      await turn(15_000);
      fireEvent.change(screen.getByLabelText("Filter by site"), { target: { value: "Boston" } });
      expect(lines()).toEqual([held]);
      // Its trouble gets worse, and another station goes quiet. Each is a new line, not a new word in an old one.
      stations = [station({ watch: view({ incidents: [incident("Something is stuck")] }) }), station({ id: "1", name: "Boston / 1", watch: view({ at: ago(1500), quiet: true }) }), ...calm.slice(1)];
      await turn(15_000);
      expect(lines().map((line) => line.textContent)).toEqual(["Boston / 1: Gone quiet. Is anybody there?", "Austin / Pack: Trouble. Something is stuck. Nobody has it yet."]);
      expect(lines()).not.toContain(held);
      const before = lines();
      stations = [station({ watch: view({ incidents: [incident("Something is stuck", { step: "owned" })] }) }), ...stations.slice(1)];
      await turn(15_000);
      expect(lines()[0]).toBe(before[0]);
      expect(lines()[1]).not.toBe(before[1]);
      expect(lines()[1].textContent).toBe("Austin / Pack: Trouble. Something is stuck. Somebody has it.");
    } finally { vi.useRealTimers(); }
  });

  it("does not show a viewer green when only the cameras or the last check are wrong", async () => {
    const seen = (more: Partial<WatchView>) => { cleanup(); fleet(station({ role: "viewer", watch: view({ detail: undefined, ...more }) })); };
    seen({ checks: "trouble" });
    expect(await card("Equipment issue under review")).toHaveAttribute("data-tone", "waiting");
    expect(small()[0]).toBe("Your operator has the details");
    expect(screen.getByText("Your operator has the details and the timing.")).toBeVisible();
    seen({ checks: "unknown" });
    expect(await card("No trouble reported, but not all is known")).toHaveAttribute("data-tone", "waiting");
    seen({});
    expect(await card("Nothing wrong reported")).toHaveAttribute("data-tone", "quiet");
  });

  it("turns email on and off for a station that has no camera report", async () => {
    let alerts = false;
    const asked: object[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      if (body.action !== "alerts") return Response.json({ now: NOW, stations: [station({ alerts, watch: view() })] });
      asked.push(body);
      alerts = body.enabled;
      return new Response(null, { status: 204 });
    }));
    render(<SiteFleet token="t" />);
    fireEvent.click(await screen.findByText(/Email off/));
    expect(screen.getByText(/when Station goes quiet during a shift/)).toBeVisible();
    fireEvent.change(screen.getByLabelText(/Fleet sign-in email/), { target: { value: "alex@example.com" } });
    fireEvent.click(screen.getByText("Turn on email alerts"));
    fireEvent.click(await screen.findByText(/Email on/));
    fireEvent.click(screen.getByText("Turn off email alerts"));
    expect(await screen.findByText(/Email off/)).toBeVisible();
    expect(asked).toEqual([{ action: "alerts", id: "a", enabled: true, email: "alex@example.com" }, { action: "alerts", id: "a", enabled: false }]);
  });

  it("puts the station that needs somebody most first, in the cards and in the table", async () => {
    const old = { at: ago(400) };
    fleet(station({ id: "1", name: "S / Fine", watch: view() }), station({ id: "2", name: "S / Held", watch: view({ held: 2 }) }),
      station({ id: "3", name: "S / Old", watch: view(old) }), station({ id: "4", name: "S / Fault", watch: view({ state: "fault" }) }),
      station({ id: "5", name: "S / Stuck", watch: view({ incidents: [incident("Something is stuck")] }) }),
      station({ id: "6", name: "S / Quiet", watch: view({ ...old, quiet: true }) }),
      station({ id: "7", name: "S / Danger before", watch: view({ ...old, incidents: [incident("Somebody is hurt", { level: "danger" })] }) }),
      station({ id: "8", name: "S / Danger", watch: view({ incidents: [incident("Somebody is hurt", { level: "danger" })] }) }));
    await card("Danger reported", "S / Danger");
    const order = ["Danger", "Danger before", "Quiet", "Stuck", "Fault", "Old", "Held", "Fine"];
    expect(cards()).toEqual(order.map((name) => "S / " + name));
    expect(rows().map((one) => one.querySelector("b")!.textContent)).toEqual(order);
  });

  it("tells a station that went silent in its shift from those that are simply off", async () => {
    // Two in the morning: the day shift's stations are off, and one fell silent while its shift was on.
    fleet(...[1, 2, 3, 4].map((n) => station({ id: "o" + n, name: "S / Off " + n, received: NOW - 40000, watch: view({ at: ago(40000), until: n % 2 ? null : ago(39000) }) })),
      station({ id: "q", name: "S / Silent", received: NOW - 1560, watch: view({ at: ago(1560), quiet: true }) }));
    expect(await card("Status unavailable", "S / Silent")).toHaveTextContent(/No report although a shift was on\..*Is anybody there\?/);
    expect(rows().map((one) => one.querySelector(".fleetStatus")!.textContent)).toEqual(["Gone quiet", ...Array(4).fill("Not in a shift")]);
    expect(small()[0]).toBe("Is anybody there?");
    expect(screen.getByText(/5 stations · 1 needs attention/)).toBeVisible();
    fireEvent.click(screen.getByText("4 stations · 4 not in a shift"));
    const off = await card("No shift is on", "S / Off 1");
    expect(off).toHaveAttribute("data-tone", "off");
    expect(off).toHaveTextContent("Station may simply be switched off");
    cleanup();
    // What it said last still counts, and so does a live report that comes from it now.
    fleet(station({ received: NOW - 40000, watch: view({ at: ago(40000), until: null, held: 3 }) }));
    expect(await card("No shift is on")).toHaveTextContent("3 finished units waiting for a person");
    expect(small()[0]).toBe("Check held units");
    cleanup();
    fleet(station({ watch: view({ at: ago(400), until: null }) }));
    await card("Status unavailable");
    expect(small()[0]).toBe("Check connection");
    cleanup();
    fleet(station({ watch: view({ at: ago(400), until: null }), live: { state: "fault", current: report } }));
    await card("The robot reports a fault");
    expect(small()[0]).toBe("Check controller");
    cleanup();
    // Station itself is on, even when it cannot say what the robot does.
    fleet(station({ watch: view({ at: ago(400), until: null }), live: { state: "unknown", current: report } }));
    await card("Status unavailable");
    expect(small()[0]).toBe("Check connection");
    cleanup();
    // The camera's own report still comes, and it is on hold.
    fleet(station({ received: NOW - 40000, watch: view({ at: ago(40000), until: null }), camera: camera() }));
    await card("Equipment is on hold for a camera review");
    expect(small()[0]).toBe("Camera review");
    expect(screen.getByLabelText("Recovery progress")).toBeVisible();
  });

  it("gives a card to who needs somebody and one line to the rest, under one filter", async () => {
    const stuck = (id: string, name: string) => station({ id, name, watch: view({ incidents: [incident("Something is stuck")] }) });
    fleet(...Array.from({ length: 27 }, (_, n) => station({ id: "c" + n, name: "Austin / Calm " + n, watch: view() })),
      stuck("1", "Austin / One"), stuck("2", "Boston / Two"), station({ id: "3", name: "Boston / Three", watch: view() }));
    await card("Something is wrong", "Austin / One");
    const line = screen.getByText("28 stations report nothing wrong");
    const folded = line.closest("details")!;
    expect(folded.open).toBe(false);
    expect(cards()).toHaveLength(30);
    expect(open()).toEqual(["Austin / One", "Boston / Two"]);
    fireEvent.click(line);
    await waitFor(() => expect(open()).toHaveLength(30));
    fireEvent.click(line);
    await waitFor(() => expect(open()).toHaveLength(2));
    // The count and the filter come before any card.
    const count = screen.getByText(/30 stations · 2 need attention/);
    expect(count.compareDocumentPosition(document.querySelector(".camera-card")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    fireEvent.click(screen.getByText("Needs attention only"));
    expect(cards()).toEqual(["Austin / One", "Boston / Two"]);
    expect(rows()).toHaveLength(2);
    expect(screen.queryByText(/report nothing wrong/)).toBeNull();
    fireEvent.click(screen.getByText("Show all"));
    expect(rows()).toHaveLength(30);
    // A few calm ones need no folding.
    fireEvent.change(screen.getByLabelText("Filter by site"), { target: { value: "Boston" } });
    expect(cards()).toEqual(["Boston / Two", "Boston / Three"]);
    expect(rows()).toHaveLength(2);
    expect(screen.getByText(/2 stations · 1 needs attention/)).toBeVisible();
  });
});

describe("a form somebody is typing in", () => {
  it("stays open with its text when another station, or its own, needs somebody or is fine again", async () => {
    vi.useFakeTimers();
    try {
      const one = (id: string, held = 0) => station({ id, name: "Austin / " + id, watch: view({ held }) });
      let stations = ["1", "2", "3", "4"].map((id) => one(id));
      vi.stubGlobal("fetch", vi.fn(async () => Response.json({ now: NOW, stations })));
      render(<SiteFleet token="t" />);
      const turn = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
      await turn(0);
      const field = [...document.querySelectorAll<HTMLElement>(".camera-card")].find((shown) => shown.getAttribute("aria-label") === "Austin / 2")!
        .querySelector<HTMLInputElement>("input[type=email]")!;
      field.closest("details")!.open = true;
      field.focus();
      fireEvent.change(field, { target: { value: "ana@exam" } });
      for (const next of [["1"], [], ["2"], ["1", "2", "3"], []]) {
        stations = stations.map(({ id }) => one(id, next.includes(id) ? 3 : 0));
        await turn(15_000);
        expect(field).toBeInTheDocument();
        expect(field.value).toBe("ana@exam");
        expect(field.closest("details")!.open).toBe(true);
        expect(document.activeElement).toBe(field);
      }
    } finally { vi.useRealTimers(); }
  });
});

describe("a station that also sends camera reports", () => {
  it("has one alerts switch, and the camera's own steps only while it is on hold", async () => {
    fleet(station({ watch: view({ incidents: [incident("A camera is no longer where it was approved")] }), camera: camera({}) }));
    await card("Something is wrong");
    expect(screen.getByLabelText("Recovery progress")).toBeVisible();
    expect(screen.getAllByText(/Alerts · Email/)).toHaveLength(1);
    cleanup();
    fleet(station({ watch: view(), camera: camera(calm) }));
    await card("Nothing wrong reported");
    expect(cards()).toHaveLength(1);
    expect(row()).toHaveTextContent("Running");
    expect(row()).toHaveTextContent("80");
  });

  it("goes by the watch report when the camera report is old or not finished", async () => {
    fleet(station({ watch: view(), camera: camera({ at: ago(90000), ...calm }) }));
    expect(await card("Nothing wrong reported")).not.toHaveTextContent("last camera report");
    expect(row()).toHaveTextContent("Running");
    expect(row()).toHaveTextContent("80");
    cleanup();
    fleet(station({ watch: view(), camera: camera({ stage: "pending" }) }));
    await card("Nothing wrong reported");
    expect(cards()).toHaveLength(1);
    expect(row().querySelector(".fleetStatus")).toHaveTextContent("Running");
    expect(row()).toHaveTextContent("80");
    cleanup();
    // A hold it once showed is not forgotten, but after a day it no longer decides anything.
    fleet(station({ watch: view(), camera: camera({ at: ago(5 * 86400) }) }));
    expect(await card("Nothing wrong reported")).toHaveTextContent(`The last camera report, from ${stationTime(ago(5 * 86400))}, showed a hold.`);
    expect(cards()).toHaveLength(1);
    expect(row().querySelector(".fleetStatus")).toHaveTextContent("Running");
    expect(row()).toHaveTextContent("80");
    cleanup();
    // One that is on now does, and says why the totals are gone.
    fleet(station({ watch: view(), camera: camera() }));
    await card("Equipment is on hold for a camera review");
    expect(cards()).toHaveLength(2);
    expect(row().querySelector(".fleetStatus")).toHaveTextContent("Review hold");
    expect(row()).not.toHaveTextContent("80");
  });

  it.each([["4 minutes", 240], ["23 hours", 23 * 3600]])("never shows green for a hold from %s ago that no later camera report cleared", async (_, old) => {
    fleet(station({ id: "b", name: "Austin / Calm", watch: view() }), station({ watch: view(), camera: camera({ at: ago(old) }) }));
    const shown = await card("Camera review not finished");
    expect(shown).toHaveAttribute("data-tone", "waiting");
    expect(shown).toHaveTextContent(`The last camera report, from ${stationTime(ago(old))}, showed a hold. No later report says that the review is over, so the shift totals are left out.`);
    // Its own steps are as old as the report, so the camera's card is not shown.
    expect(cards()).toEqual(["Austin / Pack", "Austin / Calm"]);
    expect(row().querySelector(".fleetStatus")).toHaveTextContent("Review hold");
    expect(row()).not.toHaveTextContent("80");
    expect(small()[0]).toBe("Check camera review");
    expect(screen.getByText(/2 stations · 1 needs attention/)).toBeVisible();
  });

  it("keeps an unfinished hold below worse trouble, and on a station that is off", async () => {
    const old = { camera: camera({ at: ago(3600) }) };
    fleet(station({ ...old, watch: view({ incidents: [incident("Something is stuck")] }) }));
    expect(await card("Something is wrong")).toHaveTextContent("No later report says that the review is over");
    expect(row()).not.toHaveTextContent("80");
    cleanup();
    fleet(station({ ...old, watch: view({ at: ago(400) }) }));
    await card("Status unavailable");
    expect(small()[0]).toBe("Check connection");
    cleanup();
    fleet(station({ ...old, received: NOW - 3000, watch: view({ at: ago(3000), until: null }) }));
    expect(await card("No shift is on")).toHaveAttribute("data-tone", "waiting");
    expect(small()[0]).toBe("Check camera review");
  });
});

describe("the table", () => {
  it.each<[string, Partial<WatchView>, string]>([
    ["Danger", { incidents: [incident("x", { level: "danger" })] }, "Nobody has it yet"],
    ["Trouble", { incidents: [incident("x", { step: "owned" })] }, "Somebody has it"],
    ["Trouble", { incidents: [incident("x", { step: "release" })] }, "A person must decide"],
    ["Review hold", { held: 4 }, "Check held units"],
    ["Running", { incidents: [incident("x", { level: "today" })] }, "Look at it today"],
    ["Paused", { state: "paused" }, ""],
    ["By hand", { state: "by hand" }, ""],
    ["Fault", { state: "fault" }, "Check controller"],
    ["Reporting", { state: "unknown" }, ""],
  ])("says %s for %j", async (label, more, action) => {
    // No shift totals ever came: the watch report is enough.
    fleet(station({ live: null, received: null, watch: view(more) }));
    await waitFor(() => expect(row()).toBeTruthy());
    expect(row().querySelector(".fleetStatus")).toHaveTextContent(label);
    expect(small()).toEqual([...(action ? [action] : []), ...(more.incidents ? ["x · since " + stationTime(ago(600))] : []), "Austin"]);
    expect(screen.getByText(action ? /1 station · 1 needs attention/ : /1 station · 0 need attention/)).toBeVisible();
  });

  it.each<[string, Partial<WatchView>["incidents"]]>([
    ["1 of 2 has nobody", [incident("Something is stuck"), incident("The robot has stopped with a fault", { step: "owned", opened: ago(3600) })]],
    ["2 of 3 have nobody", [incident("a", { level: "danger" }), incident("b"), incident("c", { step: "checking" })]],
    ["A person must decide", [incident("a", { step: "owned" }), incident("b", { step: "release" })]],
    ["Somebody has it", [incident("a", { step: "owned" }), incident("b", { step: "checking" }), incident("c", { level: "today" })]],
  ])("says %s for all that is urgent, not only for the first", async (action, incidents) => {
    fleet(station({ watch: view({ incidents }) }));
    await waitFor(() => expect(row()).toBeTruthy());
    expect(small()[0]).toBe(action);
  });

  it("lists what nobody has before what is in hand, within a level", () => {
    const list = [incident("spill", { level: "danger", step: "release", opened: ago(12000) }), incident("fault", { step: "owned", opened: ago(3600) }),
      incident("stuck", { opened: ago(300) }), incident("hurt", { level: "danger", opened: ago(120) }), incident("stuck before", { opened: ago(400) })];
    expect(worstFirst(list).map((i) => i.title)).toEqual(["hurt", "spill", "stuck before", "stuck", "fault"]);
  });

  it("never shows totals that stopped coming as the numbers of now", async () => {
    fleet(station({ received: NOW - 5 * 3600, watch: view() }));
    await card("Nothing wrong reported");
    expect(row().querySelector(".fleetStatus")).toHaveTextContent("Running");
    expect(small()).toEqual(["Totals are old", "Austin · 5h ago"]);
    expect(["Delivered", "Failed", "Pending", "Downtime"].map((unit) => row().querySelector(`[data-unit=${unit}]`)!.textContent)).toEqual(["—", "—", "—", "—"]);
    expect(screen.getByText(/1 station · 1 needs attention/)).toBeVisible();
    fireEvent.click(row());
    expect(screen.getByText(`Trouble reports still come, but the shift totals stopped. These are as of ${stationTime(ago(5 * 3600))}.`)).toBeVisible();
  });

  const facts: WatchFacts = { needed: 480, alone: 391, by_person: 14, held: 12, help: { here: 5, afar: 3, unsaid: 1, seconds: 1860 },
    time: { working: 20880, site: 1500, idle: 0, stopped: 2400, by_hand: 720, planned: 1800, unknown: 600 }, back: { middle: 240, longest: 1140, times: 6 } };
  const said = () => Object.fromEntries([...document.querySelectorAll(".robotAI dl > div")].map((div) =>
    [div.querySelector("dt")!.textContent, [...div.querySelectorAll("dd, small")].map((part) => part.textContent).join(" | ")]));

  it("puts the shift's facts in plain words, for this shift and for earlier ones", async () => {
    fleet(station({ live: { state: "running", current: { ...report, watch: facts } }, reports: [{ ...report, day: "2026-12-23", watch: facts }, report] }));
    await waitFor(() => expect(document.querySelectorAll(".robotAI")).toHaveLength(2));
    expect(said()).toEqual({
      "Good without help": "391 | of 480 the site wanted",
      "Finished by a person": "14",
      "Times somebody stepped in": "9 | 5 at the robot · 3 from afar · 1 not said where · 31m in all",
      "Held for a person": "12 | units, because of trouble",
      "Back to work after a stop": "usually 4m | longest 19m · 6 stops",
      "Time working": "at least 5h 48m | 25m waiting for the site · 40m stopped · 12m by hand · 30m planned stop · 10m not known",
    });
  });

  it("says not known, never 0, for what nobody recorded", async () => {
    fleet(station({ live: { state: "running", current: { ...report, watch: { needed: null, alone: null, by_person: 0, held: 0, help: null, time: null, back: null } } } }));
    await waitFor(() => expect(document.querySelectorAll(".robotAI")).toHaveLength(1));
    expect(said()).toEqual({ "Good without help": "not known | Wanted by the site: not known", "Finished by a person": "0", "Times somebody stepped in": "not known",
      "Held for a person": "0 | units, because of trouble", "Back to work after a stop": "not known", "Time working": "not known" });
    cleanup();
    fleet(station({ live: { state: "running", current: { ...report, watch: { ...facts, help: { here: 0, afar: 0, unsaid: 0, seconds: 0 }, back: { middle: 0, longest: 0, times: 0 } } } } }));
    await waitFor(() => expect(document.querySelectorAll(".robotAI")).toHaveLength(1));
    expect(said()).toMatchObject({ "Times somebody stepped in": "0", "Back to work after a stop": "no stops" });
  });

  it.each([
    [{ unknown: 28800 }, "not known | 8h not known"],
    [{ working: 3600, stopped: 600, unknown: 20000 }, "not known | 1h working · 10m stopped · 5h 33m not known"],
    [{ working: 3600, stopped: 600, unknown: 60 }, "at least 1h | 10m stopped · 1m not known"],
    [{ working: 3600 }, "1h"],
    [{ stopped: 3600 }, "0s | 1h stopped"],
  ])("says how long it worked, for %j", async (more, words) => {
    const time = { working: 0, site: 0, idle: 0, stopped: 0, by_hand: 0, planned: 0, unknown: 0, ...more };
    fleet(station({ live: { state: "running", current: { ...report, watch: { ...facts, time } } } }));
    await waitFor(() => expect(document.querySelectorAll(".robotAI")).toHaveLength(1));
    expect(said()["Time working"]).toBe(words);
  });
});

it("links Station's own guides from the connect step and speaks of more than cameras", async () => {
  fleet();
  await screen.findByText(/Add your first station/);
  const guide = (file: string) => `https://github.com/ognjhunt/fullshift-station/blob/main/${file}.md`;
  expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(["MONITOR", "FLEET", "CAMERAS"].map(guide));
  expect(screen.getByText(/the robot, the cameras, supplies, power and the computer itself/)).toBeInTheDocument();
});

it("tells the owner what a viewer sees before giving access", async () => {
  fleet(station());
  fireEvent.click(await screen.findByText("Team access"));
  expect(screen.getByText(/Viewers see any danger and anything the site can help with by name, such as supplies, spills or tampering\. The rest shows as Equipment issue under review\. Technicians see all of it by name/)).toBeVisible();
});
