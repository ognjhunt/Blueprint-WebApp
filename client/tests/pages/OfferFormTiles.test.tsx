/**
 * The offer form chooses by picture (owner, 2026-12-01: "we shouldn't include embodiment at all? like what if a site only
 * wants a bipedal humanoid? or a fixed arm - icons/visuals where possible when choosing"): the kinds of job and the robots
 * each offer uses are tiles with a drawing, still checkboxes underneath, named by their words; each offer saves its own
 * robots; an offer saved before offers had their own reads the company's robots as saved, which go back unchanged.
 */
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PILOT_OFFER_STATEMENT, PILOT_OFFER_STATEMENT_3, PILOT_OFFER_STATEMENT_3_VERSION, PILOT_OFFER_STATEMENT_VERSION,
  setAutoIntroduceOfferedForTests } from "@/lib/pilotOffers";
import { ROBOT_KINDS, ROBOT_KINDS_SHOWN, ROBOT_KIND_LABELS, offerRobotKinds, robotKindsOf, robotKindsShown } from "@/lib/companyProfiles";

const auth = vi.hoisted(() => ({ loading: false, currentUser: { uid: "u1", email: "team@example.test", emailVerified: true } }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => auth, useAuth: () => auth }));
vi.mock("@/lib/firebaseAuthHeaders", () => ({ withFirebaseAuthHeaders: async (user: unknown, headers: Record<string, string> = {}) =>
  user ? { ...headers, Authorization: "Bearer test-token" } : headers }));
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "X-CSRF-Token": "local-test" }) }));
vi.mock("@/components/blueprint/app/AppShell", () => ({ AppShell: ({ children }: { children: unknown }) => <main>{children as never}</main> }));
vi.mock("wouter", () => ({ Link: ({ href, children, className }: { href: string; children: unknown; className?: string }) =>
  <a href={href} className={className}>{children as never}</a> }));

const { default: PilotOfferSettings } = await import("@/pages/PilotOfferSettings");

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
    expect(palletizing.closest("label")!.querySelector("svg.job-drawing")).toHaveAttribute("data-kind", "palletizing");
    expect(palletizing.closest("label")!.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    // The seven kinds, and the four AI robots do for pay (owner brief, 2026-12-06), each drawn.
    expect(within(kinds).getAllByRole("checkbox")).toHaveLength(11);
    const folding = within(kinds).getByRole("checkbox", { name: "Folding laundry and linens" });
    expect(folding.closest("label")!.querySelector("svg.job-drawing")).toHaveAttribute("data-kind", "laundry_folding");
    const portioning = within(kinds).getByRole("checkbox", { name: "Food portioning" });
    expect(portioning.closest("label")!.querySelector("svg.job-drawing")).toHaveAttribute("data-kind", "food_handling");
    expect(within(kinds).getByRole("checkbox", { name: "Packing and kitting" }).closest("label")!.querySelector("svg.job-drawing"))
      .toHaveAttribute("data-kind", "case_packing");
    expect(within(kinds).getByRole("checkbox", { name: "Sorting" })).toBeInTheDocument();
    const robots = within(form).getByRole("group", { name: "Which robots do this job?" });
    expect(robots).toHaveAccessibleDescription(/Anyone can see them on your company page\./);
    const names = within(robots).getAllByRole("checkbox").map(box => box.closest("label")!.textContent);
    // The robots run by a learned policy first (an option for the owner, 2026-12-06); nothing removed, no label changed.
    expect(names).toEqual(["Fixed robot arm", "Arm on a mobile base", "Humanoid", "Humanoid on wheels", "Collaborative arm (cobot)",
      "Mobile robot (AMR)", "Autonomous forklift", "Four-legged robot", "Cleaning robot", "Gantry robot", "Other"]);
    for (const kind of ROBOT_KINDS) {
      const box = within(robots).getByRole("checkbox", { name: ROBOT_KIND_LABELS[kind] });
      expect(box.closest("label")!.querySelector(`svg[data-kind="${kind}"]`)).toHaveAttribute("aria-hidden", "true");
    }
  });

  it("ticks and unticks a tile, by its checkbox, as a keyboard or a press does", async () => {
    fetchMock.mockResolvedValueOnce(answer({ offer: null, statement, offers: [] }));
    render(<PilotOfferSettings />);
    const form = await screen.findByRole("form", { name: "Your deployment offer" });
    const humanoid = within(form).getByRole("checkbox", { name: "Humanoid on wheels" });
    expect(humanoid).not.toBeChecked();
    fireEvent.click(humanoid);
    expect(humanoid).toBeChecked();
    fireEvent.click(humanoid.closest("label")!.querySelector(".of-tile-label")!);
    expect(humanoid).not.toBeChecked();
  });
});

describe("each offer's robots", () => {
  it("saves offer 1's own robots, and sends the company's robots as saved back unchanged with its models", async () => {
    fetchMock.mockResolvedValueOnce(answer({ offer: view(1, { robots: { kinds: ["arm"], models: ["UR10e"] }, robotKinds: ["arm"], pastWork: [] }),
      statement, offers: [{ index: 1, published: true, kinds: ["palletizing"], robotKinds: ["arm"] }] }))
      .mockResolvedValue(answer({ ok: true, offer: view(1, { robots: { kinds: ["arm"], models: ["UR10e"] }, robotKinds: ["arm", "quadruped"] }) }));
    render(<PilotOfferSettings />);
    const form = await screen.findByRole("form", { name: "Your deployment offer" });
    const robots = within(form).getByRole("group", { name: "Which robots do this job?" });
    // Read back: the robots the offer uses are ticked.
    expect(within(robots).getByRole("checkbox", { name: "Fixed robot arm" })).toBeChecked();
    fireEvent.click(within(robots).getByRole("checkbox", { name: "Four-legged robot" }));
    fireEvent.click(within(form).getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const body = saved();
    expect(body.robotKinds).toEqual(["arm", "quadruped"]);
    expect(body.robots).toEqual({ kinds: ["arm"], models: ["UR10e"] });
    expect(body.statementVersion).toBe(PILOT_OFFER_STATEMENT_3_VERSION);
    expect(await screen.findByText("Saved.")).toBeVisible();
    expect(within(robots).getByRole("checkbox", { name: "Four-legged robot" })).toBeChecked();
  });

  it("saves offer 2's own robots, and none of the company's own fields", async () => {
    window.history.replaceState(null, "", "/settings/deployment-offer?offer=2");
    fetchMock.mockResolvedValueOnce(answer({ offer: view(2, { kinds: ["cleaning"], robots: { kinds: ["arm"], models: [] }, robotKinds: ["cleaning"] }),
      statement, offers: [{ index: 1, published: true, kinds: ["palletizing"] }, { index: 2, published: true, kinds: ["cleaning"] }] }))
      .mockResolvedValue(answer({ ok: true, offer: view(2, { kinds: ["cleaning"], robotKinds: ["mobile", "cleaning"] }) }));
    render(<PilotOfferSettings />);
    const form = await screen.findByRole("form", { name: "Your deployment offer" });
    const robots = within(form).getByRole("group", { name: "Which robots do this job?" });
    expect(within(robots).getByRole("checkbox", { name: "Cleaning robot" })).toBeChecked();
    expect(within(robots).getByRole("checkbox", { name: "Fixed robot arm" })).not.toBeChecked();
    fireEvent.click(within(robots).getByRole("checkbox", { name: "Mobile robot (AMR)" }));
    fireEvent.click(within(form).getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    const body = saved();
    expect(body).toMatchObject({ offerIndex: 2, robotKinds: ["mobile", "cleaning"] });
    expect(body).not.toHaveProperty("robots");
    expect(body).not.toHaveProperty("pastWork");
    expect(within(form).queryByRole("group", { name: "Robot models (optional)" })).toBeNull();
  });

  it("reads an offer saved before offers had their own robots from the company's, so nothing saved is lost", async () => {
    // A server that sent the company's robots only (no `robotKinds`): the form ticks them for the offer.
    fetchMock.mockResolvedValueOnce(answer({ offer: view(1, { robots: { kinds: ["arm", "humanoid"], models: [] }, pastWork: [] }),
      statement, offers: [{ index: 1, published: true, kinds: ["palletizing"] }] }));
    render(<PilotOfferSettings />);
    const form = await screen.findByRole("form", { name: "Your deployment offer" });
    const robots = within(form).getByRole("group", { name: "Which robots do this job?" });
    expect(within(robots).getAllByRole("checkbox").filter(box => (box as HTMLInputElement).checked)
      .map(box => box.closest("label")!.textContent)).toEqual(["Fixed robot arm", "Humanoid"]);
  });

  it("shows no robots step under the first statement, which lists nothing, and sends none", async () => {
    fetchMock.mockResolvedValueOnce(answer({ offer: null, statement: { version: PILOT_OFFER_STATEMENT_VERSION, text: PILOT_OFFER_STATEMENT } }))
      .mockResolvedValue(answer({ ok: true, offer: view(1, { statementVersion: PILOT_OFFER_STATEMENT_VERSION }) }));
    render(<PilotOfferSettings />);
    const form = await screen.findByRole("form", { name: "Your deployment offer" });
    expect(within(form).queryByRole("group", { name: "Which robots do this job?" })).toBeNull();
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

  it("lists the robots of past work in the shown order", async () => {
    window.history.replaceState(null, "", "/settings/deployment-offer#past-work");
    fetchMock.mockResolvedValueOnce(answer({ offer: view(1, { robots: { kinds: [], models: [] }, robotKinds: [],
      pastWork: [{ kind: "palletizing", robot: "arm", year: 2025, line: "Palletizing cases at a bakery.", url: null }] }), statement,
      offers: [{ index: 1, published: true, kinds: ["palletizing"] }] }));
    render(<PilotOfferSettings />);
    const form = await screen.findByRole("form", { name: "Your deployment offer" });
    const select = await waitFor(() => within(form).getByRole("combobox", { name: "Robot" }));
    expect(within(select).getAllByRole("option").map(option => option.textContent))
      .toEqual(ROBOT_KINDS_SHOWN.map(kind => ROBOT_KIND_LABELS[kind]));
  });
});

describe("how the robot does the job", () => {
  const runGroup = (form: HTMLElement) => within(form).getByRole("group", { name: "How does the robot do this job?" });

  it("asks beside the robots, one optional tap, and a second press on the chosen one clears it", async () => {
    fetchMock.mockResolvedValueOnce(answer({ offer: view(1, { robots: { kinds: [], models: [] }, robotKinds: [], pastWork: [] }), statement,
      offers: [{ index: 1, published: true, kinds: ["palletizing"] }] }))
      .mockResolvedValue(answer({ ok: true, offer: view(1, { robotRun: "remote_help" }) }));
    render(<PilotOfferSettings />);
    const form = await screen.findByRole("form", { name: "Your deployment offer" });
    const group = runGroup(form);
    expect(group).toHaveAccessibleDescription("Optional. Sites whose job fits see your choice with this offer.");
    const choices = within(group).getAllByRole("radio");
    expect(choices.map(choice => choice.closest("label")!.textContent!.trim())).toEqual(["On its own",
      "On its own, with a person helping remotely when it gets stuck", "A person operates it remotely"]);
    expect(choices.every(choice => !(choice as HTMLInputElement).checked)).toBe(true);
    const helped = within(group).getByRole("radio", { name: "On its own, with a person helping remotely when it gets stuck" });
    fireEvent.click(helped);
    expect(helped).toBeChecked();
    fireEvent.click(helped);
    expect(helped).not.toBeChecked();
    fireEvent.click(helped);
    fireEvent.click(within(form).getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(saved().robotRun).toBe("remote_help");
  });

  it("reads the saved answer back, and sends null once it is cleared", async () => {
    fetchMock.mockResolvedValueOnce(answer({ offer: view(1, { robotRun: "remote_operated", robots: { kinds: [], models: [] }, robotKinds: [],
      pastWork: [] }), statement, offers: [{ index: 1, published: true, kinds: ["palletizing"] }] }))
      .mockResolvedValue(answer({ ok: true, offer: view(1) }));
    render(<PilotOfferSettings />);
    const form = await screen.findByRole("form", { name: "Your deployment offer" });
    const operated = within(runGroup(form)).getByRole("radio", { name: "A person operates it remotely" });
    expect(operated).toBeChecked();
    fireEvent.click(operated);
    fireEvent.click(within(form).getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(saved()).toHaveProperty("robotRun", null);
  });
});

describe("the fold, opened from the company's home", () => {
  it("opens More about your offer (optional) when the address names a part inside it", async () => {
    window.history.replaceState(null, "", "/settings/deployment-offer#past-work");
    fetchMock.mockResolvedValueOnce(answer({ offer: view(1, { robots: { kinds: [], models: [] }, robotKinds: [], pastWork: [] }), statement,
      offers: [{ index: 1, published: true, kinds: ["palletizing"] }] }));
    render(<PilotOfferSettings />);
    const form = await screen.findByRole("form", { name: "Your deployment offer" });
    await waitFor(() => expect(form.querySelector("details")).toHaveAttribute("open"));
    expect(within(form).getByRole("group", { name: "Past work (optional)" })).toBeVisible();
    // The rest of the fold, in its three groups.
    for (const title of ["What this offer takes", "Your terms", "About your company"]) {
      expect(within(form).getByRole("heading", { name: title })).toBeVisible();
    }
  });
});
