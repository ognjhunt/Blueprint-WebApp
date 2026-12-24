import { render, screen, within } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TaskBrowseCard } from "@/types/taskBrowse";
import { setSimulationOnForTests } from "@/lib/simulationRequest";

/**
 * A Find jobs card (owner, 2026-12-01: "for the UI - its nearly there - why is the bottom spacing/sizing off? its not best
 * practices here"; "make the card do the work with key facts beside the picture (heaviest item, rate, shifts)"): its labels
 * one line each, "Video" said once, and the job's key facts as small labels above values only when it has some.
 */
const auth = vi.hoisted(() => ({ currentUser: { uid: "u1", email: "team@example.test" } as null | { uid: string; email: string } }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => auth }));
vi.mock("@/lib/firebaseAuthHeaders", () => ({ withFirebaseAuthHeaders: async (_user: unknown, headers: Record<string, string> = {}) => headers }));

const { TaskBrowse } = await import("@/components/site/TaskBrowse");

const card = (overrides: Partial<TaskBrowseCard> = {}): TaskBrowseCard => ({
  id: "job-1", title: "Carton palletizing opportunity", taskFamily: "Palletizing", siteType: "", region: "Columbus, OH, United States",
  objects: "", cycleTarget: "", pilotTiming: "", pilotBudget: "", opportunity: "open", stage: "capture", evaluationAvailable: false,
  publishedAtIso: new Date().toISOString(), thumbnailUrl: null, ...overrides });
const access = { status: "approved", signedIn: true, emailVerified: true, allowed: true, staff: false };
const fetchMock = vi.fn();
beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); setSimulationOnForTests(null); });
const row = async (name: string) => (await screen.findByRole("heading", { name })).closest("li")! as HTMLElement;

const css = readFileSync(path.resolve(__dirname, "../../../src/components/site/marketplace-jobs.css"), "utf8");
/** Every declaration block whose selector list names `selector` exactly. */
const blocks = (selector: string) => [...css.matchAll(/(^|\n|\})\s*([^{}]+)\{([^}]*)\}/g)]
  .filter(match => match[2].split(",").map(part => part.trim()).includes(selector)).map(match => match[3]);

describe("a Find jobs card's labels", () => {
  it("are each one element: its icon beside its word, nothing else in it", async () => {
    setSimulationOnForTests(true);
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ access, offerPublished: true, items: [
      card({ id: "v", headline: "Pick up sealed cartons", hasVideo: true, simulationStage: "simulation_on_request", offerFit: "fits",
        siteRef: `s-${"a".repeat(32)}`, siteJobs: 2 }),
    ] }) });
    render(<TaskBrowse />);
    const labels = (await row("Pick up sealed cartons")).querySelector(".opportunity-labels")!;
    const chips = Array.from(labels.children) as HTMLElement[];
    expect(chips.map(chip => chip.textContent)).toEqual(["Video", "Simulation on request", "Fits your offer", "1 of 2 from one site"]);
    for (const chip of chips) {
      expect(["SPAN", "BUTTON"]).toContain(chip.tagName);
      // At most one icon, and it comes first, beside the word: no block inside a label to push the word to a line of its own.
      expect(chip.querySelectorAll("svg").length).toBeLessThanOrEqual(1);
      expect(Array.from(chip.children).every(child => child.tagName.toLowerCase() === "svg")).toBe(true);
    }
  });

  it("are drawn one line, one height, one padding, the icon beside the word, whatever kind of label", () => {
    const [chip] = blocks(".opportunity-labels > span");
    expect(blocks(".opportunity-labels > button")).toEqual([chip]);
    expect(chip).toMatch(/display:\s*inline-flex;/);
    expect(chip).toMatch(/align-items:\s*center;/);
    expect(chip).toMatch(/white-space:\s*nowrap;/);
    expect(chip).toMatch(/height:\s*28px;/);
    expect(chip).toMatch(/padding:\s*0 10px;/);
    // The icon never sits on a line of its own.
    expect(blocks(".opportunity-labels > span svg").join("")).toMatch(/flex:\s*none;/);
    // No kind of label sets its own size: only its colours.
    for (const selector of [".opportunity-labels > .dj-video-tag", ".opportunity-labels > .dj-video-tag-none", ".opportunity-labels .opportunity-label-offer",
      ".opportunity-labels > .opportunity-label-site", ".opportunity-labels .opportunity-label-ready"])
      for (const body of blocks(selector)) expect(body).not.toMatch(/padding|height|font-size|line-height|display/);
  });
});

describe("\"Video\" on a Find jobs card", () => {
  it("is said once on a job with a video: by its label, not again in the Validated line", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ access, items: [
      card({ id: "v", headline: "Pick up sealed cartons", hasVideo: true, validated: { emailVerified: true, answered: 0, video: true } }),
      card({ id: "d", headline: "Stack sealed cartons", hasVideo: false, validated: { emailVerified: true, answered: 0, video: false } }),
    ] }) });
    render(<TaskBrowse />);
    const video = await row("Pick up sealed cartons");
    expect(within(video).getAllByText("Video")).toHaveLength(1);
    expect(within(video).getByRole("list", { name: "Validated" })).toHaveTextContent("Poster's email verified");
    expect(within(video).getByRole("list", { name: "Validated" })).not.toHaveTextContent("Video");
    const described = await row("Stack sealed cartons");
    expect(within(described).getByText("No video yet")).toBeVisible();
    expect(within(described).queryByText("Video")).toBeNull();
  });
});

describe("a Find jobs card's key facts", () => {
  it("shows each as a small label above its value beside the picture, and no row at all for a job with none", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ access, items: [
      card({ id: "a", headline: "Stack sealed cartons", headlineFacts: ["Two shifts"], keyFacts: [
        { label: "Heaviest carton", value: "35 lb (about 16 kg)" }, { label: "Peak incoming rate", value: "8 items/min" },
        { label: "Hours a day", value: "Two shifts" }] }),
      card({ id: "b", headline: "Move full totes" }),
    ] }) });
    render(<TaskBrowse />);
    const withFacts = await row("Stack sealed cartons");
    const facts = withFacts.querySelector("dl")!;
    expect(facts).toHaveAttribute("aria-label", "Key facts");
    expect(Array.from(facts.querySelectorAll("div")).map(fact => [fact.querySelector("dt")!.textContent, fact.querySelector("dd")!.textContent]))
      .toEqual([["Heaviest carton", "35 lb (about 16 kg)"], ["Peak incoming rate", "8 items/min"], ["Hours a day", "Two shifts"]]);
    // Beside the picture: in the words' column, right under the title's lines.
    expect(facts.previousElementSibling).toHaveClass("opportunity-head");
    // How often it runs is said once, by the facts, not again under the title.
    expect(within(withFacts).getAllByText("Two shifts")).toHaveLength(1);
    const without = await row("Move full totes");
    expect(without.querySelector("dl")).toBeNull();
    expect(without.querySelectorAll("dt")).toHaveLength(0);
  });
});

describe("the Find jobs filter bar", () => {
  it("has equal padding all round, and its filters are 8 px chips beside a search that fills the row", () => {
    expect(blocks(".opportunities-toolbar").join("")).toMatch(/padding:\s*12px;/);
    const filters = blocks(".opportunities-filters").join("");
    expect(filters).toMatch(/display:\s*flex;/);
    expect(filters).toMatch(/flex-wrap:\s*wrap;/);
    expect(filters).not.toMatch(/grid-template-columns/);
    expect(blocks(".opportunities-search").join("")).toMatch(/flex:\s*1 1 220px;/);
    expect(blocks(".opportunities-ready").join("")).toMatch(/border-radius:\s*var\(--site-radius\);/);
  });

  it("keeps each filter a real checkbox in its label, with a tick for the on state", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ access, offerPublished: false, items: [card({ id: "a", headline: "Stack cartons" })] }) });
    render(<TaskBrowse />);
    await row("Stack cartons");
    const boxes = screen.getAllByRole("checkbox");
    expect(boxes.map(box => box.closest("label")?.textContent)).toEqual(["Has a video"]);
    for (const box of boxes) expect(box.closest("label")!.querySelector("svg.opportunities-tick")).not.toBeNull();
    expect(blocks(".opportunities-ready input").join("")).toMatch(/opacity:\s*0;/);
    expect(blocks(".opportunities-views").length).toBe(0);
  });
});
