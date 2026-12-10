import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { TaskBrowseCard } from "@/types/taskBrowse";
import { CompaniesReadYourWords } from "@/components/site/SiteAnswer";
import { JobDescriptionDetails } from "@/components/site/JobDescriptionDetails";

/**
 * The site's labelled answers under its words (`jobDescriptionParts`): on a Find jobs card one row each, on a job page and
 * on the site's own view of what companies read a list under the words, never inside the site's quotes.
 */
const auth = vi.hoisted(() => ({ currentUser: { uid: "u1", email: "team@example.test" } }));
vi.mock("@/contexts/AuthContext", () => ({ useOptionalAuth: () => auth }));
vi.mock("@/lib/firebaseAuthHeaders", () => ({ withFirebaseAuthHeaders: async (_user: unknown, headers: Record<string, string> = {}) => headers }));
const { TaskBrowse } = await import("@/components/site/TaskBrowse");

const WORDS = "I need the robot to move a capsule from one side of table and put it in a small container.";
const OWNERS = `${WORDS}\n\nWhat the robot handles: Less than 10 grams, glass containers.\n\nWhere it picks up and puts down: From the end of a table to a box.\n\nHow often, and for how long: 8 hour shifts.\n\nAnything unusual: Glass containers.`;
const card = (sentence: string): TaskBrowseCard => ({ id: "job-1", title: "Move a capsule", taskFamily: "Other", siteType: "", region: "Columbus, OH, United States",
  objects: "", cycleTarget: "", pilotTiming: "", pilotBudget: "", opportunity: "open", stage: "capture", evaluationAvailable: false,
  publishedAtIso: new Date().toISOString(), thumbnailUrl: null, headline: "Move a capsule into a container", sentence });
const access = { status: "approved", signedIn: true, emailVerified: true, allowed: true, staff: false };
const fetchMock = vi.fn();
beforeEach(() => { fetchMock.mockReset(); vi.stubGlobal("fetch", fetchMock); });
const cardFor = async (sentence: string) => {
  fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ access, offerPublished: true, items: [card(sentence)] }) });
  render(<TaskBrowse />);
  return (await screen.findByRole("heading", { name: "Move a capsule into a container" })).closest("li") as HTMLElement;
};

describe("a Find jobs card's description", () => {
  it("shows the site's words alone in the sentence and each answer as a row with its label", async () => {
    const li = await cardFor(OWNERS);
    expect(li.querySelector(".opportunity-sentence")).toHaveTextContent(WORDS);
    expect(li.querySelector(".opportunity-sentence")!.textContent).not.toContain("What the robot handles");
    const rows = Array.from(li.querySelectorAll(".job-description-details-compact > div")).map(row => [row.querySelector("dt")!.textContent, row.querySelector("dd")!.textContent]);
    expect(rows).toEqual([["What the robot handles", "Less than 10 grams, glass containers"], ["Where it picks up and puts down", "From the end of a table to a box"],
      ["How often, and for how long", "8 hour shifts"], ["Anything unusual", "Glass containers"]]);
  });

  it("shows only the rows when the site wrote no words, and only the sentence when it gave no details", async () => {
    const li = await cardFor("Anything unusual: Wet floor.");
    expect(li.querySelector(".opportunity-sentence")).toBeNull();
    expect(within(li).getByText("Anything unusual")).toBeInTheDocument();
  });

  it("shows an old description as it was, in one sentence", async () => {
    const li = await cardFor("Stack the cartons.\n\nNote: glass.");
    expect(li.querySelector(".opportunity-sentence")).toHaveTextContent("Stack the cartons. Note: glass.");
    expect(li.querySelector(".job-description-details")).toBeNull();
  });
});

describe("a card's key facts", () => {
  it("leaves out a key fact that quotes the same words as a labelled answer, and keeps the others", async () => {
    fetchMock.mockResolvedValueOnce({ ok: true, json: async () => ({ access, offerPublished: true, items: [{ ...card(OWNERS), keyFacts: [
      { label: "From the table to the container", value: "“From the end of a table to a box.”" }, { label: "Hours", value: "One shift" }] }] }) });
    render(<TaskBrowse />);
    const li = (await screen.findByRole("heading", { name: "Move a capsule into a container" })).closest("li") as HTMLElement;
    const facts = li.querySelector(".opportunity-facts") as HTMLElement;
    expect(within(facts).queryByText("From the table to the container")).toBeNull();
    expect(within(facts).getByText("One shift")).toBeInTheDocument();
    expect(within(li).getByText("From the end of a table to a box")).toBeInTheDocument();
  });
});

describe("the site's view of what companies read", () => {
  it("quotes only the words and lists the answers after them", () => {
    render(<CompaniesReadYourWords view={{ sentence: { text: OWNERS } }} />);
    expect(screen.getByText(`“${WORDS}”`)).toBeInTheDocument();
    const list = document.querySelector(".job-description-details") as HTMLElement;
    expect(within(list).getByText("Where it picks up and puts down").nextElementSibling).toHaveTextContent("From the end of a table to a box");
    expect(screen.queryByText(/Glass containers.*”/)).toBeNull();
  });
});

describe("JobDescriptionDetails", () => {
  it("draws nothing for no answers", () => {
    const { container } = render(<JobDescriptionDetails details={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
