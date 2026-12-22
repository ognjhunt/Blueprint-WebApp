/**
 * The offer form chooses by picture (owner, 2026-12-01: "we shouldn't include embodiment at all? like what if a site only
 * wants a bipedal humanoid? or a fixed arm - icons/visuals where possible when choosing"): the kinds of job are tiles with
 * a drawing, still checkboxes underneath, named by their words. The robots each offer uses are cards (an option for the
 * owner, 2026-12-06: "we dont need to reinvent the wheel here - just copy the ui/ux of how robowork does it"), each with
 * its drawing; an offer saved before reads its robots and model names as cards, which go back unchanged.
 */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PILOT_OFFER_STATEMENT, PILOT_OFFER_STATEMENT_3, PILOT_OFFER_STATEMENT_3_VERSION, PILOT_OFFER_STATEMENT_VERSION,
  COMPANY_OWN_FIGURE, setAutoIntroduceOfferedForTests } from "@/lib/pilotOffers";
import { ROBOT_SUGGESTIONS } from "@/lib/robotSuggestions";
import { ROBOT_KINDS, ROBOT_KINDS_SHOWN, ROBOT_KIND_LABELS, offerRobotKinds, robotKindsOf, robotKindsShown } from "@/lib/companyProfiles";

const auth = vi.hoisted(() => ({ loading: false, currentUser: { uid: "u1", email: "team@example.test", emailVerified: true } }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => auth, useAuth: () => auth }));
vi.mock("@/lib/firebaseAuthHeaders", () => ({ withFirebaseAuthHeaders: async (user: unknown, headers: Record<string, string> = {}) =>
  user ? { ...headers, Authorization: "Bearer test-token" } : headers }));
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "X-CSRF-Token": "local-test" }) }));
vi.mock("@/components/blueprint/app/AppShell", () => ({ AppShell: ({ children }: { children: unknown }) => <main>{children as never}</main> }));
vi.mock("wouter", () => ({ Link: ({ href, children, className }: { href: string; children: unknown; className?: string }) =>
  <a href={href} className={className}>{children as never}</a> }));

const { default: PilotOfferSettings, ROBOTS_HINT, ROBOT_KIND_REQUIRED, ROBOT_RATE_INVALID, ROBOT_MIN_DAYS_INVALID, RATES_SET_ELSEWHERE,
  OFFER_PREVIEW_TITLE, OFFER_PREVIEW_ROBOTS_LATER } = await import("@/pages/PilotOfferSettings");

const TERMS = { weeks: 4, sitePays: { kind: "nothing" }, siteProvides: [], earliestStart: "within_month", afterPilot: "undecided" };
const statement = { version: PILOT_OFFER_STATEMENT_3_VERSION, text: PILOT_OFFER_STATEMENT_3 };
const view = (index: number, extra: Record<string, unknown> = {}) => ({ offerIndex: index, kinds: ["palletizing"],
  limits: { maxKg: null, maxSide: null, minHours: null, states: "all_us" }, terms: TERMS, published: true, revision: "r",
  statementVersion: PILOT_OFFER_STATEMENT_3_VERSION, updatedAtIso: "2026-11-28T10:00:00.000Z", ...extra });
const fetchMock = vi.fn();
beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); setAutoIntroduceOfferedForTests(true); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); window.history.replaceState(null, "", "/"); });
const answer = (body: unknown) => ({ ok: true, status: 200, json: async () => body });
const saved = () => JSON.parse(String((fetchMock.mock.calls[1] as [string, RequestInit])[1].body));

describe("the kinds of job and the robots, as tiles", () => {
  it("draws each kind of job and each robot beside its name, and each tile is a checkbox named by its words", async () => {
    fetchMock.mockResolvedValueOnce(answer({ offer: null, statement, offers: [] }));
    render(<PilotOfferSettings />);
    const form = await screen.findByRole("form", { name: "Your deployment offer" });
    const kinds = within(form).getByRole("group", { name: "Jobs you take" });
    expect(kinds).toHaveAccessibleDescription("Choose at least one.");
    const palletizing = within(kinds).getByRole("checkbox", { name: "Palletizing" });
    // Bench (2026-12-11): each tile draws its kind with Bench's task icon, named by its picture.
    expect(palletizing.closest("label")!.querySelector("svg.bench-task")).toHaveClass("bench-task-stack-cases");
    expect(palletizing.closest("label")!.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    // The seven kinds, and the four AI robots do for pay (owner brief, 2026-12-06), each drawn.
    expect(within(kinds).getAllByRole("checkbox")).toHaveLength(11);
    const folding = within(kinds).getByRole("checkbox", { name: "Folding laundry and linens" });
    expect(folding.closest("label")!.querySelector("svg.bench-task")).toHaveClass("bench-task-fold-towels");
    const portioning = within(kinds).getByRole("checkbox", { name: "Food portioning" });
    expect(portioning.closest("label")!.querySelector("svg.bench-task")).toHaveClass("bench-task-portion-food");
    expect(within(kinds).getByRole("checkbox", { name: "Packing and kitting" }).closest("label")!.querySelector("svg.bench-task"))
      .toHaveClass("bench-task-pack-orders");
    expect(within(kinds).getByRole("checkbox", { name: "Sorting" })).toBeInTheDocument();
    // The robots are cards now, none to start with.
    const robots = within(form).getByRole("group", { name: "Your robots" });
    expect(robots).toHaveAccessibleDescription(ROBOTS_HINT);
    expect(within(robots).queryAllByRole("listitem")).toHaveLength(0);
  });

  it("ticks and unticks a tile, by its checkbox, as a keyboard or a press does", async () => {
    fetchMock.mockResolvedValueOnce(answer({ offer: null, statement, offers: [] }));
    render(<PilotOfferSettings />);
    const form = await screen.findByRole("form", { name: "Your deployment offer" });
    const humanoid = within(form).getByRole("checkbox", { name: "Sorting" });
    expect(humanoid).not.toBeChecked();
    fireEvent.click(humanoid);
    expect(humanoid).toBeChecked();
    fireEvent.click(humanoid.closest("label")!.querySelector(".of-tile-label")!);
    expect(humanoid).not.toBeChecked();
  });
});

describe("each offer's robots, a card each", () => {
  const cards = (form: HTMLElement) => within(within(form).getByRole("group", { name: "Your robots" })).queryAllByRole("listitem")
    .filter(item => item.classList.contains("of-robot-card"));
  const nameField = (card: HTMLElement) => within(card).getByRole("combobox", { name: "Robot name" });

  it("adds a robot from the suggestions, which fill its maker and kind, and a typed one with its own; saves both as terms and as the public robots", async () => {
    fetchMock.mockResolvedValueOnce(answer({ offer: null, statement, offers: [] }))
      .mockImplementation(async (_url: string, init: RequestInit) => answer({ ok: true, offer: { ...view(1), ...JSON.parse(String(init.body)) } }));
    render(<PilotOfferSettings />);
    const form = await screen.findByRole("form", { name: "Your deployment offer" });
    fireEvent.click(within(form).getByRole("checkbox", { name: "Palletizing" }));
    fireEvent.click(within(form).getByRole("button", { name: "Add a robot" }));
    const [first] = cards(form);
    const name = nameField(first);
    fireEvent.focus(name);
    fireEvent.change(name, { target: { value: "dig" } });
    expect(name).toHaveAttribute("aria-expanded", "true");
    const list = within(first).getByRole("listbox");
    expect(within(list).getAllByRole("option").map(option => option.querySelector("strong")!.textContent)).toContain("Digit");
    // A keyboard picks as a press does.
    fireEvent.keyDown(name, { key: "ArrowDown" });
    fireEvent.keyDown(name, { key: "Enter" });
    expect(name).toHaveValue("Digit");
    expect(first).toHaveTextContent("Agility Robotics · Humanoid");
    expect(within(first).queryByRole("textbox", { name: "Maker (optional)" })).toBeNull();
    fireEvent.change(within(first).getByRole("textbox", { name: "Daily" }), { target: { value: "120" } });
    fireEvent.change(within(first).getByRole("textbox", { name: "Weekly" }), { target: { value: "700" } });
    fireEvent.change(within(first).getByRole("textbox", { name: "Monthly" }), { target: { value: "2,500" } });
    fireEvent.change(within(first).getByRole("textbox", { name: "Minimum booking, in days (optional)" }), { target: { value: "5" } });
    fireEvent.click(within(first).getByRole("button", { name: "With an operator on site" }));
    fireEvent.click(within(first).getByRole("button", { name: "Remote help when stuck" }));
    expect(within(first).getByRole("button", { name: "With an operator on site" })).toHaveAttribute("aria-pressed", "true");
    // A typed name asks for its maker and kind, the kinds in their shown order.
    fireEvent.click(within(form).getByRole("button", { name: "Add a robot" }));
    const second = cards(form)[1];
    fireEvent.change(nameField(second), { target: { value: "Tote runner" } });
    fireEvent.change(within(second).getByRole("textbox", { name: "Maker (optional)" }), { target: { value: "Our own build" } });
    const kind = within(second).getByRole("combobox", { name: "Kind of robot" });
    expect(within(kind).getAllByRole("option").slice(1).map(option => option.textContent)).toEqual(ROBOT_KINDS_SHOWN.map(key => ROBOT_KIND_LABELS[key]));
    fireEvent.change(kind, { target: { value: "mobile_arm" } });
    fireEvent.change(within(second).getByRole("textbox", { name: "Hourly" }), { target: { value: "18.50" } });
    fireEvent.click(within(second).getByRole("button", { name: "On its own" }));
    fireEvent.click(within(form).getByRole("button", { name: "Publish" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const body = saved();
    expect(body.terms.sitePays).toEqual({ kind: "by_robot" });
    expect(body.terms.fleet).toEqual([
      { name: "Digit", maker: "Agility Robotics", kind: "humanoid", rates: { day: 120, week: 700, month: 2500 }, minDays: 5, runs: ["operator", "remote_help"] },
      { name: "Tote runner", maker: "Our own build", kind: "mobile_arm", rates: { hour: 18.5 }, runs: ["on_its_own"] },
    ]);
    // The public robots, as the tiles and model boxes saved them: the kinds, and on offer 1 the names.
    expect(body.robotKinds).toEqual(["mobile_arm", "humanoid"]);
    expect(body.robots).toEqual({ kinds: [], models: ["Digit", "Tote runner"] });
    expect(body).not.toHaveProperty("robotRun");
    // Read back from what the server saved: the same two cards.
    expect(await screen.findByText("Your deployment offer is published.")).toBeVisible();
    expect(cards(form).map(card => nameField(card).getAttribute("value"))).toEqual(["Digit", "Tote runner"]);
    expect(within(cards(form)[0]).getByRole("textbox", { name: "Monthly" })).toHaveValue("2500");
  });

  it("charges another way instead: the cards' rates stay in the form, unsent and unseen, and the fold says the price", async () => {
    fetchMock.mockResolvedValueOnce(answer({ offer: view(1, { robots: { kinds: [], models: [] }, robotKinds: [], pastWork: [],
      terms: { ...TERMS, sitePays: { kind: "by_robot" }, fleet: [{ name: "Digit", maker: "Agility Robotics", kind: "humanoid", rates: { day: 120 } }] } }),
      statement, offers: [{ index: 1, published: true, kinds: ["palletizing"] }] }))
      .mockResolvedValue(answer({ ok: true, offer: view(1) }));
    render(<PilotOfferSettings />);
    const form = await screen.findByRole("form", { name: "Your deployment offer" });
    const fold = form.querySelector("details#charge-another-way")!;
    expect(fold).not.toHaveAttribute("open");
    expect(within(cards(form)[0]).getByRole("textbox", { name: "Daily" })).toHaveValue("120");
    fireEvent.click(within(form).getByRole("radio", { name: "An amount each month" }));
    expect(within(cards(form)[0]).queryByRole("textbox", { name: "Daily" })).toBeNull();
    expect(cards(form)[0]).toHaveTextContent(RATES_SET_ELSEWHERE);
    fireEvent.change(within(form).getByRole("textbox", { name: "From, in US dollars" }), { target: { value: "900" } });
    fireEvent.change(within(form).getByRole("textbox", { name: "To, in US dollars" }), { target: { value: "900" } });
    fireEvent.click(within(form).getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(saved().terms.sitePays).toEqual({ kind: "monthly", low: 900, high: 900 });
    expect(saved().terms.fleet).toEqual([{ name: "Digit", maker: "Agility Robotics", kind: "humanoid" }]);
  });

  it("says what to fix, and sends nothing, for a named robot with no kind, a rate or a minimum the rule does not take", async () => {
    fetchMock.mockResolvedValueOnce(answer({ offer: null, statement, offers: [] }));
    render(<PilotOfferSettings />);
    const form = await screen.findByRole("form", { name: "Your deployment offer" });
    fireEvent.click(within(form).getByRole("checkbox", { name: "Palletizing" }));
    fireEvent.click(within(form).getByRole("button", { name: "Add a robot" }));
    const [card] = cards(form);
    fireEvent.change(nameField(card), { target: { value: "Tote runner" } });
    fireEvent.click(within(form).getByRole("button", { name: "Publish" }));
    expect(await screen.findByText(ROBOT_KIND_REQUIRED)).toBeVisible();
    fireEvent.change(within(card).getByRole("combobox", { name: "Kind of robot" }), { target: { value: "arm" } });
    for (const typed of ["0", "10,000.01", "12.345", "abc"]) {
      fireEvent.change(within(card).getByRole("textbox", { name: "Hourly" }), { target: { value: typed } });
      fireEvent.click(within(form).getByRole("button", { name: "Publish" }));
      expect(await screen.findByText(ROBOT_RATE_INVALID)).toBeVisible();
    }
    fireEvent.change(within(card).getByRole("textbox", { name: "Hourly" }), { target: { value: "20" } });
    for (const typed of ["0", "366", "2.5"]) {
      fireEvent.change(within(card).getByRole("textbox", { name: "Minimum booking, in days (optional)" }), { target: { value: typed } });
      fireEvent.click(within(form).getByRole("button", { name: "Publish" }));
      expect(await screen.findByText(ROBOT_MIN_DAYS_INVALID)).toBeVisible();
    }
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("adds up to five robots, and removes one", async () => {
    fetchMock.mockResolvedValueOnce(answer({ offer: null, statement, offers: [] }));
    render(<PilotOfferSettings />);
    const form = await screen.findByRole("form", { name: "Your deployment offer" });
    for (let at = 0; at < 5; at += 1) fireEvent.click(within(form).getByRole("button", { name: "Add a robot" }));
    expect(cards(form)).toHaveLength(5);
    expect(within(form).queryByRole("button", { name: "Add a robot" })).toBeNull();
    fireEvent.click(within(form).getByRole("button", { name: "Remove Robot 2" }));
    expect(cards(form)).toHaveLength(4);
  });

  it("saves offer 2's own robots as its terms and kinds, and none of the company's own fields", async () => {
    window.history.replaceState(null, "", "/settings/deployment-offer?offer=2");
    fetchMock.mockResolvedValueOnce(answer({ offer: view(2, { kinds: ["cleaning"], robots: { kinds: ["arm"], models: [] }, robotKinds: ["cleaning"] }),
      statement, offers: [{ index: 1, published: true, kinds: ["palletizing"] }, { index: 2, published: true, kinds: ["cleaning"] }] }))
      .mockResolvedValue(answer({ ok: true, offer: view(2, { kinds: ["cleaning"], robotKinds: ["mobile", "cleaning"] }) }));
    render(<PilotOfferSettings />);
    const form = await screen.findByRole("form", { name: "Your deployment offer" });
    expect(cards(form)).toHaveLength(1);
    expect(within(cards(form)[0]).getByRole("combobox", { name: "Kind of robot" })).toHaveValue("cleaning");
    fireEvent.click(within(form).getByRole("button", { name: "Add a robot" }));
    fireEvent.change(within(cards(form)[1]).getByRole("combobox", { name: "Kind of robot" }), { target: { value: "mobile" } });
    fireEvent.click(within(form).getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const body = saved();
    expect(body).toMatchObject({ offerIndex: 2, robotKinds: ["mobile", "cleaning"] });
    expect(body.terms.fleet).toEqual([{ kind: "cleaning" }, { kind: "mobile" }]);
    expect(body.terms.sitePays).toEqual({ kind: "nothing" });
    expect(body).not.toHaveProperty("robots");
    expect(body).not.toHaveProperty("pastWork");
  });

  it("reads an offer saved before as cards, its model names paired with their kinds, and saves it again unchanged", async () => {
    // A server that sent the company's robots only (no `robotKinds`) and two model names, one of them a suggestion's.
    const before = view(1, { robots: { kinds: ["arm", "humanoid"], models: ["Digit", "Line arm 7"] }, pastWork: [] });
    fetchMock.mockResolvedValueOnce(answer({ offer: before, statement, offers: [{ index: 1, published: true, kinds: ["palletizing"] }],
      company: { name: "North Robotics", website: null } }))
      .mockResolvedValue(answer({ ok: true, offer: before }));
    render(<PilotOfferSettings />);
    const form = await screen.findByRole("form", { name: "Your deployment offer" });
    expect(cards(form).map(card => nameField(card).getAttribute("value"))).toEqual(["Digit", "Line arm 7"]);
    expect(cards(form)[0]).toHaveTextContent("Agility Robotics · Humanoid");
    expect(within(cards(form)[1]).getByRole("combobox", { name: "Kind of robot" })).toHaveValue("arm");
    // Saved again with no change: the same terms (no robots in them), the same public robots, so the same revision.
    expect(screen.getByText(OFFER_PREVIEW_ROBOTS_LATER)).toBeVisible();
    fireEvent.click(within(form).getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(saved().terms).toEqual(TERMS);
    expect(saved().robots).toEqual({ kinds: ["arm", "humanoid"], models: ["Digit", "Line arm 7"] });
    expect(saved().robotKinds).toEqual(["arm", "humanoid"]);
  });

  it("shows no robots step under the first statement, which lists nothing, and sends none", async () => {
    fetchMock.mockResolvedValueOnce(answer({ offer: null, statement: { version: PILOT_OFFER_STATEMENT_VERSION, text: PILOT_OFFER_STATEMENT } }))
      .mockResolvedValue(answer({ ok: true, offer: view(1, { statementVersion: PILOT_OFFER_STATEMENT_VERSION }) }));
    render(<PilotOfferSettings />);
    const form = await screen.findByRole("form", { name: "Your deployment offer" });
    expect(within(form).queryByRole("group", { name: "Your robots" })).toBeNull();
    fireEvent.click(within(form).getByRole("checkbox", { name: "Palletizing" }));
    fireEvent.click(within(form).getByRole("button", { name: "Publish" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(saved()).not.toHaveProperty("robotKinds");
  });

  it("keeps the robots in one place a site's preference could be matched against later", () => {
    expect(offerRobotKinds({ robotKinds: ["gantry", "arm", "arm", "dragon"] }, { kinds: ["cleaning"] })).toEqual(["arm", "gantry"]);
    expect(offerRobotKinds({ robotKinds: [] }, { kinds: ["cleaning"] })).toEqual([]);
    expect(offerRobotKinds({}, { kinds: ["cleaning", "arm"] })).toEqual(["arm", "cleaning"]);
    expect(offerRobotKinds(null, undefined)).toEqual([]);
    expect(robotKindsOf("arm")).toEqual([]);
  });
});

describe("the robots' shown order and their stored order (an option for the owner, 2026-12-06)", () => {
  it("shows the robots run by a learned policy first, and keeps the stored order every saved list is sorted by", () => {
    // The stored order is exactly as before: a saved offer's list, its revision and its agreement read as they did.
    expect(ROBOT_KINDS).toEqual(["arm", "cobot", "mobile_arm", "mobile", "forklift", "humanoid", "humanoid_wheeled", "quadruped",
      "cleaning", "gantry", "other"]);
    expect(robotKindsOf(["other", "humanoid", "arm", "cobot", "mobile_arm"])).toEqual(["arm", "cobot", "mobile_arm", "humanoid", "other"]);
    expect(ROBOT_KINDS_SHOWN).toEqual(["arm", "mobile_arm", "humanoid", "humanoid_wheeled", "cobot", "mobile", "forklift", "quadruped",
      "cleaning", "gantry", "other"]);
    expect(robotKindsShown(["other", "humanoid", "arm", "cobot", "mobile_arm", "dragon"])).toEqual(["arm", "mobile_arm", "humanoid", "cobot", "other"]);
  });

  // Past deployments have their own page (owner, 2026-12-16): one row on offer 1, and the save sends no past work.
  it("shows past work as one row linking to its own page, and saves none", async () => {
    window.history.replaceState(null, "", "/settings/deployment-offer#past-work");
    fetchMock.mockResolvedValueOnce(answer({ offer: view(1, { robots: { kinds: [], models: [] }, robotKinds: [],
      pastWork: [{ kind: "palletizing", robot: "arm", year: 2025, line: "Palletizing cases at a bakery.", url: null }] }), statement,
      offers: [{ index: 1, published: true, kinds: ["palletizing"] }] }));
    render(<PilotOfferSettings />);
    const form = await screen.findByRole("form", { name: "Your deployment offer" });
    const row = await waitFor(() => form.querySelector("#past-work") as HTMLElement);
    expect(row).toHaveTextContent("Past deployments1 addedAdd or edit");
    expect(within(row).getByRole("link", { name: "Add or edit" })).toHaveAttribute("href", "/settings/past-deployments");
    expect(within(form).queryByRole("textbox", { name: /one line/i })).toBeNull();
    fetchMock.mockResolvedValueOnce(answer({ ok: true, offer: view(1, { pastWork: [] }) }));
    fireEvent.click(within(form).getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(JSON.parse(String((fetchMock.mock.calls[1] as [string, RequestInit])[1].body))).not.toHaveProperty("pastWork");
  });
});

describe("the robot suggestions", () => {
  it("come from the catalog the first look uses and the deployment companies' own robots, each once, with a known kind", async () => {
    const catalog = (await import("../../../contracts/pipeline/robot-spec-catalog.v1.json")).default as
      { models: { name: string; manufacturer: string }[] };
    const names = new Set(ROBOT_SUGGESTIONS.map(robot => robot.name));
    // Each robot once; two makers name a robot G1 (Unitree's humanoid, Galbot's on wheels), so a robot is its name and maker.
    expect(new Set(ROBOT_SUGGESTIONS.map(robot => `${robot.name} ${robot.maker}`)).size).toBe(ROBOT_SUGGESTIONS.length);
    expect(ROBOT_SUGGESTIONS).toHaveLength(51);
    expect(catalog.models).toHaveLength(33);
    for (const model of catalog.models)
      expect(ROBOT_SUGGESTIONS.some(robot => robot.name === model.name && robot.maker === model.manufacturer), model.name).toBe(true);
    for (const name of ["Digit", "Figure 03", "Apollo", "Proxie", "Moxi", "Theo"]) expect(names).toContain(name);
    for (const robot of ROBOT_SUGGESTIONS) expect(ROBOT_KINDS).toContain(robot.kind);
  });
});

describe("the preview", () => {
  it("draws the site's own card from the form as it stands, the rates on one line with the note that they are the company's own", async () => {
    fetchMock.mockResolvedValueOnce(answer({ offer: null, statement, offers: [], company: { name: "North Robotics", website: "https://north.example" } }));
    render(<PilotOfferSettings />);
    const form = await screen.findByRole("form", { name: "Your deployment offer" });
    const preview = within(form).getByRole("region", { name: OFFER_PREVIEW_TITLE });
    expect(within(preview).getByRole("heading", { name: "North Robotics" })).toBeVisible();
    // Nothing assumed (first-yes design, 2026-12-14): each unstated term reads as a site reads it, never Free.
    expect(within(preview).getByRole("group", { name: "North Robotics's terms" })).toHaveTextContent(
      "First stageTo be discussedCost to youDetermined after reviewing the jobEarliest startTo be confirmedAfter thatNot decided yet");
    expect(within(preview).getByText("Where it works: Unspecified.")).toBeVisible();
    fireEvent.click(within(form).getByRole("button", { name: "Add a robot" }));
    const card = within(within(form).getByRole("group", { name: "Your robots" })).getAllByRole("listitem")[0];
    const name = within(card).getByRole("combobox", { name: "Robot name" });
    fireEvent.focus(name);
    fireEvent.change(name, { target: { value: "Digit" } });
    await act(async () => { fireEvent.click(within(card).getAllByRole("option")[0]); });
    fireEvent.change(within(card).getByRole("textbox", { name: "Daily" }), { target: { value: "120" } });
    const robots = within(preview).getByRole("list", { name: "Robots" });
    expect(robots).toHaveTextContent("DigitAgility Robotics · Humanoid$120 a day");
    expect(within(preview).getByText(COMPANY_OWN_FIGURE)).toBeVisible();
  });
});

describe("an offer's unstated terms (first-yes design, 2026-12-14)", () => {
  const terms = () => within(within(screen.getByRole("region", { name: OFFER_PREVIEW_TITLE })).getByRole("group", { name: "North Robotics's terms" }));
  const company = { name: "North Robotics", website: "https://north.example" };

  it("starts a new offer with nothing assumed, and the preview reads each term once the company states it", async () => {
    fetchMock.mockResolvedValueOnce(answer({ offer: null, statement, offers: [], company }));
    render(<PilotOfferSettings />);
    const form = await screen.findByRole("form", { name: "Your deployment offer" });
    expect(within(form).getByRole("spinbutton", { name: "First stage, in weeks" })).toHaveValue(null);
    expect(within(form).getByRole("combobox", { name: "Earliest start" })).toHaveValue("");
    expect(within(form).getByRole("option", { name: "Not chosen" })).toBeInTheDocument();
    expect(within(form).getByRole("checkbox", { name: "Every US state" })).not.toBeChecked();
    expect(within(form).getByRole("checkbox", { name: "Texas" })).not.toBeChecked();
    for (const way of within(within(form).getByRole("group", { name: "What the site pays for the first stage" })).getAllByRole("radio"))
      expect(way).not.toBeChecked();
    fireEvent.change(within(form).getByRole("spinbutton", { name: "First stage, in weeks" }), { target: { value: "6" } });
    fireEvent.change(within(form).getByRole("combobox", { name: "Earliest start" }), { target: { value: "within_month" } });
    fireEvent.click(within(form).getByRole("checkbox", { name: "Texas" }));
    fireEvent.click(within(form).getByRole("radio", { name: "Nothing" }));
    expect(terms().getByText("6 weeks")).toBeVisible();
    expect(terms().getByText("Within a month")).toBeVisible();
    expect(terms().getByText("Free")).toBeVisible();
    expect(screen.queryByText("Where it works: Unspecified.")).toBeNull();
    fireEvent.click(within(form).getByRole("checkbox", { name: "Palletizing" }));
    fetchMock.mockImplementationOnce(async (_url: string, init: RequestInit) => answer({ ok: true,
      offer: { ...JSON.parse(String(init.body)), revision: "r", updatedAtIso: "2026-11-28T10:00:00.000Z" } }));
    fireEvent.click(within(form).getByRole("button", { name: "Publish" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(saved()).toMatchObject({ limits: { states: ["TX"] }, terms: { weeks: 6, sitePays: { kind: "nothing" }, earliestStart: "within_month" } });
  });

  it("saves and publishes an offer with every term left unstated", async () => {
    fetchMock.mockResolvedValueOnce(answer({ offer: null, statement, offers: [], company }))
      .mockImplementationOnce(async (_url: string, init: RequestInit) => answer({ ok: true,
        offer: { ...JSON.parse(String(init.body)), revision: "r", updatedAtIso: "2026-11-28T10:00:00.000Z" } }));
    render(<PilotOfferSettings />);
    const form = await screen.findByRole("form", { name: "Your deployment offer" });
    fireEvent.click(within(form).getByRole("checkbox", { name: "Palletizing" }));
    fireEvent.click(within(form).getByRole("button", { name: "Publish" }));
    expect(await screen.findByText("Your deployment offer is published.")).toBeVisible();
    const sent = saved();
    expect(sent.limits.states).toBe("not_stated");
    expect(sent.terms).toEqual({ sitePays: { kind: "after_review" }, siteProvides: [], afterPilot: "undecided" });
  });

  it("shows what was stored when editing: Nothing picked, not stated as no pick, and no state ticked", async () => {
    fetchMock.mockResolvedValueOnce(answer({ offer: view(1), statement, offers: [{ index: 1, published: true, kinds: ["palletizing"] }], company }));
    render(<PilotOfferSettings />);
    let form = await screen.findByRole("form", { name: "Your deployment offer" });
    expect(within(form).getByRole("radio", { name: "Nothing" })).toBeChecked();
    expect(within(form).getByRole("checkbox", { name: "Every US state" })).toBeChecked();
    expect(within(form).getByRole("spinbutton", { name: "First stage, in weeks" })).toHaveValue(4);
    expect(terms().getByText("Free")).toBeVisible();
    cleanup();
    fetchMock.mockResolvedValueOnce(answer({ offer: view(1, { limits: { maxKg: null, maxSide: null, minHours: null, states: "not_stated" },
      terms: { sitePays: { kind: "after_review" }, siteProvides: [], afterPilot: "undecided" } }), statement,
      offers: [{ index: 1, published: true, kinds: ["palletizing"] }], company }));
    render(<PilotOfferSettings />);
    form = await screen.findByRole("form", { name: "Your deployment offer" });
    for (const way of within(within(form).getByRole("group", { name: "What the site pays for the first stage" })).getAllByRole("radio"))
      expect(way).not.toBeChecked();
    expect(within(form).getByRole("checkbox", { name: "Every US state" })).not.toBeChecked();
    expect(within(form).getByRole("spinbutton", { name: "First stage, in weeks" })).toHaveValue(null);
    expect(within(form).getByRole("combobox", { name: "Earliest start" })).toHaveValue("");
    expect(terms().getByText("Determined after reviewing the job")).toBeVisible();
  });
});

describe("the fold, opened from the company's home", () => {
  it("opens More about your offer (optional) when the address names a part inside it", async () => {
    window.history.replaceState(null, "", "/settings/deployment-offer#past-work");
    fetchMock.mockResolvedValueOnce(answer({ offer: view(1, { robots: { kinds: [], models: [] }, robotKinds: [], pastWork: [] }), statement,
      offers: [{ index: 1, published: true, kinds: ["palletizing"] }] }));
    render(<PilotOfferSettings />);
    const form = await screen.findByRole("form", { name: "Your deployment offer" });
    await waitFor(() => expect(form.querySelector("details#more")).toHaveAttribute("open"));
    expect(form.querySelector("#past-work")).toBeVisible();
    // The rest of the fold, in its three groups.
    for (const title of ["What this offer takes", "Your terms", "About your company"]) {
      expect(within(form).getByRole("heading", { name: title })).toBeVisible();
    }
  });
});

// Measured layout shift (2026-12-12): from Settings, the footer sat under the short "Loading…" line on a phone and was
// pushed out of view when the form arrived. The line now holds the screen's height until the form takes its place.
describe("the page while the offer loads", () => {
  function heldRead() {
    let respond: (response: unknown) => void = () => undefined;
    fetchMock.mockReturnValueOnce(new Promise(resolve => { respond = resolve; }));
    return (response: unknown) => act(async () => { respond(response); });
  }

  it("holds the screen's height under Loading…, then draws the form in its place", async () => {
    const respond = heldRead();
    render(<PilotOfferSettings />);
    const loading = screen.getByRole("status");
    expect(loading).toHaveTextContent("Loading…");
    expect([...loading.classList]).toEqual(["bare-site-loading"]);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    await respond(answer({ offer: null, statement, offers: [] }));
    expect(await screen.findByRole("form", { name: "Your deployment offer" })).toBeInTheDocument();
    expect(screen.queryByText("Loading…")).toBeNull();
    expect(document.querySelector(".bare-site-loading")).toBeNull();
  });

  it("says a refusal as before, in the held line's place", async () => {
    const respond = heldRead();
    render(<PilotOfferSettings />);
    expect(screen.getByRole("status")).toHaveClass("bare-site-loading");
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    await respond({ ok: false, status: 403, json: async () => ({ error: "Only an approved deployment company can publish a deployment offer." }) });
    const refusal = await screen.findByRole("alert");
    expect(refusal).toHaveTextContent("Only an approved deployment company can publish a deployment offer.");
    expect(refusal.className).toBe("");
    expect(screen.queryByText("Loading…")).toBeNull();
    expect(document.querySelector(".bare-site-loading")).toBeNull();
  });
});

// The robot's pace (owner, 2026-12-16): one optional whole number on the offer form, sent only when stated, last in the
// terms; an offer saved before, saved again unchanged, keeps its exact terms.
describe("how many an hour the robot does", () => {
  const company = { name: "North Robotics", website: "https://north.example" };
  const echo = async (_url: string, init: RequestInit) => answer({ ok: true,
    offer: { ...JSON.parse(String(init.body)), revision: "r", updatedAtIso: "2026-11-28T10:00:00.000Z" } });

  it("sends the number, last in the terms, and shows it in the preview", async () => {
    fetchMock.mockResolvedValueOnce(answer({ offer: null, statement, offers: [], company })).mockImplementationOnce(echo);
    render(<PilotOfferSettings />);
    const form = await screen.findByRole("form", { name: "Your deployment offer" });
    fireEvent.click(within(form).getByRole("checkbox", { name: "Packing and kitting" }));
    const pace = within(form).getByRole("textbox", { name: "How many an hour your robot does" });
    expect(pace).toHaveAccessibleDescription("Optional. A site sees this beside its own pace, so it can tell if one robot keeps up. "
      + "It is your own figure. Fullshift does not check it.");
    expect(within(form).queryByText("New")).toBeNull();
    fireEvent.change(pace, { target: { value: "45" } });
    expect(await screen.findByText("Up to 45 an hour")).toBeVisible();
    fireEvent.click(within(form).getByRole("button", { name: "Publish" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(saved().terms).toEqual({ sitePays: { kind: "after_review" }, siteProvides: [], afterPilot: "undecided", itemsPerHour: 45 });
    expect(Object.keys(saved().terms).at(-1)).toBe("itemsPerHour");
  });

  it("sends no pace when the box is empty", async () => {
    fetchMock.mockResolvedValueOnce(answer({ offer: null, statement, offers: [], company })).mockImplementationOnce(echo);
    render(<PilotOfferSettings />);
    const form = await screen.findByRole("form", { name: "Your deployment offer" });
    fireEvent.click(within(form).getByRole("checkbox", { name: "Packing and kitting" }));
    fireEvent.click(within(form).getByRole("button", { name: "Publish" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(saved().terms).toEqual({ sitePays: { kind: "after_review" }, siteProvides: [], afterPilot: "undecided" });
  });

  it("refuses a number that is not whole, and sends nothing", async () => {
    fetchMock.mockResolvedValueOnce(answer({ offer: null, statement, offers: [], company }));
    render(<PilotOfferSettings />);
    const form = await screen.findByRole("form", { name: "Your deployment offer" });
    fireEvent.click(within(form).getByRole("checkbox", { name: "Packing and kitting" }));
    fireEvent.change(within(form).getByRole("textbox", { name: "How many an hour your robot does" }), { target: { value: "4.5" } });
    fireEvent.click(within(form).getByRole("button", { name: "Publish" }));
    expect(await screen.findByText(/Enter how many items an hour your robot does as a whole number/)).toBeVisible();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reads a saved pace back and saves it again unchanged", async () => {
    const before = view(1, { terms: { ...TERMS, itemsPerHour: 30 }, pastWork: [] });
    fetchMock.mockResolvedValueOnce(answer({ offer: before, statement, offers: [{ index: 1, published: true, kinds: ["palletizing"] }], company }))
      .mockResolvedValue(answer({ ok: true, offer: before }));
    render(<PilotOfferSettings />);
    const form = await screen.findByRole("form", { name: "Your deployment offer" });
    expect(within(form).getByRole("textbox", { name: "How many an hour your robot does" })).toHaveValue("30");
    fireEvent.click(within(form).getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(saved().terms).toEqual({ ...TERMS, itemsPerHour: 30 });
  });
});

/**
 * The heaviest item is stored as "no limit" only when the box was left empty: what is typed is read as kilograms, or
 * refused with what to type, and the box then shows what was saved.
 */
describe("the heaviest item, as typed", () => {
  const open = async () => {
    fetchMock.mockResolvedValueOnce(answer({ offer: view(1), statement, offers: [{ index: 1, published: true, kinds: ["palletizing"] }] }))
      .mockImplementation(async (_url: string, init: RequestInit) => answer({ ok: true, offer: { ...view(1), ...JSON.parse(String(init.body)) } }));
    render(<PilotOfferSettings />);
    const form = await screen.findByRole("form", { name: "Your deployment offer" });
    return { form, box: within(form).getByRole("textbox", { name: /^Heaviest item you handle, in kg/ }),
      fold: form.querySelector("details#more") as HTMLDetailsElement,
      press: () => fireEvent.click(within(form).getByRole("button", { name: "Save changes" })) };
  };

  it.each([["25 kg", 25], ["25kg", 25], [" 12.5 Kilograms ", 12.5], ["1,000", 1000], ["1,000.5 kgs", 1000.5], ["25", 25]])(
    "saves %j as %d and shows that number", async (typed, kg) => {
      const { box, press } = await open();
      fireEvent.change(box, { target: { value: typed } });
      press();
      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
      expect(saved().limits.maxKg).toBe(kg);
      await waitFor(() => expect(box).toHaveValue(String(kg)));
    });

  it("saves an empty box as no limit", async () => {
    const { box, press } = await open();
    fireEvent.change(box, { target: { value: "  " } });
    press();
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(saved().limits.maxKg).toBeNull();
  });

  it.each(["50 lb", "heavy", "10-20", "10 to 20", "25 30", "1,5", "1,00", "0", "200000", "about 25", "kg"])(
    "refuses %j at the box, in the folded part, and sends nothing", async typed => {
      const { form, box, fold, press } = await open();
      fireEvent.change(box, { target: { value: typed } });
      fold.open = false;
      press();
      expect(within(form).getByRole("alert")).toHaveTextContent("Enter the heaviest item in kg, from 0.1 to 100,000, or leave it empty.");
      expect(fold.open).toBe(true);
      expect(box).toHaveFocus();
      expect(box).toHaveAccessibleDescription("Enter the heaviest item in kg, from 0.1 to 100,000, or leave it empty.");
      expect(box).toHaveAttribute("aria-invalid", "true");
      expect(box).toHaveValue(typed);
      expect(fetchMock).toHaveBeenCalledTimes(1);
      fireEvent.change(box, { target: { value: "25" } });
      expect(within(form).queryByRole("alert")).toBeNull();
    });
});

describe("typing while a save runs", () => {
  it("keeps what was typed when the save answers", async () => {
    fetchMock.mockResolvedValueOnce(answer({ offer: view(1), statement, offers: [] }));
    render(<PilotOfferSettings />);
    const form = await screen.findByRole("form", { name: "Your deployment offer" });
    let reply!: (value: unknown) => void;
    fetchMock.mockImplementationOnce(() => new Promise(resolve => { reply = resolve; }));
    fireEvent.click(within(form).getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const sorting = within(form).getByRole("checkbox", { name: "Sorting" });
    fireEvent.click(sorting);
    await act(async () => reply(answer({ ok: true, offer: view(1) })));
    expect(sorting).toBeChecked();
  });
});
