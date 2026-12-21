/**
 * The kind of robot a site wants (owner, 2026-12-01, "lets go with your recs"): the picture tiles ("Any kind of robot"
 * by default, any number of kinds, back to Any), Job settings' one Save, and the row the site sees under "What companies
 * read", only when it chose.
 */
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RobotPreferenceEditor, RobotPreferenceTiles, nextRobotPreference } from "@/components/site/RobotPreferenceTiles";
import { CompaniesReadYourWords } from "@/components/site/SiteAnswer";
import { ROBOT_KINDS, ROBOT_KINDS_SHOWN, ROBOT_KIND_LABELS, type RobotKind } from "@/lib/robotKinds";
import { ROBOT_PREFERENCE_ANY, ROBOT_PREFERENCE_LEGEND, ROBOT_PREFERENCE_NOT_SAVED, ROBOT_PREFERENCE_SAVED } from "@/lib/robotPreference";

vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "X-CSRF-Token": "t" }) }));

function Tiles({ initial = [] as RobotKind[], seen }: { initial?: RobotKind[]; seen?: (kinds: RobotKind[]) => void }) {
  const [kinds, setKinds] = useState<RobotKind[]>(initial);
  return <RobotPreferenceTiles id="robots" value={kinds} onChange={next => { setKinds(next); seen?.(next); }} />;
}
const group = () => screen.getByRole("group", { name: ROBOT_PREFERENCE_LEGEND });
const box = (name: string) => within(group()).getByRole("checkbox", { name });
const checked = () => within(group()).getAllByRole("checkbox").filter(item => (item as HTMLInputElement).checked)
  .map(item => item.closest("label")!.textContent);

afterEach(() => vi.unstubAllGlobals());

describe("the kind of robot tiles", () => {
  it("is a group of plain checkboxes named by their words, \"Any kind of robot\" first and chosen", () => {
    render(<Tiles />);
    expect(group().tagName).toBe("FIELDSET");
    const names = within(group()).getAllByRole("checkbox").map(item => item.closest("label")!.textContent);
    // Shown in the display order (an option for the owner, 2026-12-06), every kind once.
    expect(names).toEqual([ROBOT_PREFERENCE_ANY, ...ROBOT_KINDS_SHOWN.map(kind => ROBOT_KIND_LABELS[kind])]);
    expect(names.slice(1, 5)).toEqual(["Fixed robot arm", "Arm on a mobile base", "Humanoid", "Humanoid on wheels"]);
    expect([...ROBOT_KINDS_SHOWN].sort()).toEqual([...ROBOT_KINDS].sort());
    expect(box(ROBOT_PREFERENCE_ANY)).toBeChecked();
    expect(checked()).toEqual([ROBOT_PREFERENCE_ANY]);
    // Each tile shows its drawing, as decoration only.
    for (const label of within(group()).getAllByRole("checkbox").map(item => item.closest("label")!))
      expect(label.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    expect(group()).toHaveAccessibleDescription(/offers that use only other kinds of robot do not fit your job/);
  });

  it("picking a kind clears Any; several kinds may be picked; clearing the last one goes back to Any", () => {
    const seen = vi.fn();
    render(<Tiles seen={seen} />);
    fireEvent.click(box("Humanoid on wheels"));
    expect(box(ROBOT_PREFERENCE_ANY)).not.toBeChecked();
    expect(checked()).toEqual(["Humanoid on wheels"]);
    fireEvent.click(box("Fixed robot arm"));
    expect(checked()).toEqual(["Fixed robot arm", "Humanoid on wheels"]);
    expect(seen).toHaveBeenLastCalledWith(["arm", "humanoid_wheeled"]);
    fireEvent.click(box("Fixed robot arm"));
    fireEvent.click(box("Humanoid on wheels"));
    expect(checked()).toEqual([ROBOT_PREFERENCE_ANY]);
    expect(seen).toHaveBeenLastCalledWith([]);
  });

  it("pressing Any clears every kind, and Any cannot be cleared by itself", () => {
    render(<Tiles initial={["cobot", "forklift"]} />);
    expect(box(ROBOT_PREFERENCE_ANY)).not.toBeChecked();
    fireEvent.click(box(ROBOT_PREFERENCE_ANY));
    expect(checked()).toEqual([ROBOT_PREFERENCE_ANY]);
    fireEvent.click(box(ROBOT_PREFERENCE_ANY));
    expect(checked()).toEqual([ROBOT_PREFERENCE_ANY]);
  });

  it("each tile's checkbox takes the keyboard's focus itself, never hidden from it", () => {
    render(<Tiles />);
    for (const item of within(group()).getAllByRole("checkbox")) {
      expect(item).not.toHaveAttribute("tabindex", "-1");
      item.focus();
      expect(document.activeElement).toBe(item);
    }
  });

  it("keeps the kinds in the form's order", () => {
    expect(nextRobotPreference(["humanoid"], "arm")).toEqual(["arm", "humanoid"]);
    expect(nextRobotPreference(["arm", "humanoid"], "arm")).toEqual(["humanoid"]);
    expect(nextRobotPreference(["arm"], "any")).toEqual([]);
  });
});

describe("Job settings' Kind of robot", () => {
  it("shows the job's choice, saves a new one through the owner link and says it is saved", async () => {
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => ({ ok: true, status: 200,
      json: async () => ({ ok: true, robotKinds: JSON.parse(String(init.body)).robotKinds }) }));
    vi.stubGlobal("fetch", fetchMock);
    const saved = vi.fn();
    render(<RobotPreferenceEditor token="tok.en" initial={["humanoid_wheeled"]} onSaved={saved} />);
    expect(box("Humanoid on wheels")).toBeChecked();
    fireEvent.click(box("Collaborative arm (cobot)"));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save" })); });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/job-facts/tok.en/robot-kinds");
    expect(init).toMatchObject({ method: "POST", headers: { "Content-Type": "application/json", "X-CSRF-Token": "t" } });
    expect(JSON.parse(String(init.body))).toEqual({ robotKinds: ["cobot", "humanoid_wheeled"] });
    expect(await screen.findByRole("status")).toHaveTextContent(ROBOT_PREFERENCE_SAVED);
    expect(saved).toHaveBeenCalledWith(["cobot", "humanoid_wheeled"]);
  });

  it("says plainly when the choice was not saved, and keeps it on the screen", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 503, json: async () => ({ ok: false, error: ROBOT_PREFERENCE_NOT_SAVED }) })));
    render(<RobotPreferenceEditor token="tok.en" initial={[]} />);
    fireEvent.click(box("Fixed robot arm"));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Save" })); });
    expect(await screen.findByRole("alert")).toHaveTextContent(ROBOT_PREFERENCE_NOT_SAVED);
    expect(box("Fixed robot arm")).toBeChecked();
  });
});

describe("what companies read, on the site's page", () => {
  it("shows the kinds the site wants beside its words, as companies read them", () => {
    render(<CompaniesReadYourWords view={{ sentence: { text: "Stack cartons on the pallet." }, robotsWanted: ["humanoid_wheeled"] }} />);
    const read = screen.getByRole("region", { name: "What companies read" });
    expect(within(read).getByText("Robot wanted")).toBeVisible();
    expect(within(read).getByText("Humanoid on wheels")).toBeVisible();
  });

  it("shows nothing about robots for a site that wants any kind", () => {
    render(<CompaniesReadYourWords view={{ sentence: { text: "Stack cartons on the pallet." } }} />);
    const read = screen.getByRole("region", { name: "What companies read" });
    expect(within(read).queryByText(/Robots? wanted/)).toBeNull();
  });

  it("shows the row on its own while the words are not ready", async () => {
    render(<CompaniesReadYourWords view={{ robotsWanted: ["arm", "cobot"] }} />);
    await waitFor(() => expect(screen.getByText("Robots wanted")).toBeVisible());
    expect(screen.getByText("Fixed robot arm, Collaborative arm (cobot)")).toBeVisible();
  });
});

describe("a re-read of the job while the tiles are being changed", () => {
  it("keeps the unsaved choice, and still shows another tab's choice over untouched tiles", () => {
    const view = render(<RobotPreferenceEditor token="t" initial={[]} />);
    view.rerender(<RobotPreferenceEditor token="t" initial={[ROBOT_KINDS[1]]} />);
    expect(checked()).toEqual([ROBOT_KIND_LABELS[ROBOT_KINDS[1]]]);
    fireEvent.click(box(ROBOT_KIND_LABELS[ROBOT_KINDS[2]]));
    const chosen = checked();
    view.rerender(<RobotPreferenceEditor token="t" initial={[ROBOT_KINDS[3]]} />);
    expect(checked()).toEqual(chosen);
  });
});
