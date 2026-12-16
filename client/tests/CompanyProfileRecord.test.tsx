/**
 * Spec 2026-12-09, "Company profile": the company's page built from the block types. The record is shown only where the
 * server counted it; without it, the page shows the three numbers it showed before and nothing else new. Never a zero
 * that was not counted, never "pilot", never a "$".
 */
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CompanyProfile } from "@/components/site/CompanyProfile";
import { sanitizeCompanyProfile, type CompanyProfileView } from "@/lib/companyProfiles";

const PENDING = "Shown once 3 sites have answered.";
const BASE = { name: "Example Robotics Co.", website: "https://example-robotics.test", domainChecked: true, listed: true,
  kinds: ["palletizing", "transport"], states: ["OH", "MI"], robots: { kinds: ["arm"], models: [] },
  pastWork: [{ kind: "palletizing", robot: "arm", year: 2025, line: "Stacked cartons at a plant, two shifts.", url: null }],
  onBlueprint: { introductions: 14, visits: 9, deployments: 2 } };
const ITEM = { kind: "transport", weeks: 8, robots: 2, agreedMonth: "2026-10", recorded: [] };
const DEPLOYMENTS = { count: 3, items: [
  { ...ITEM, status: "doing_the_job" },
  { ...ITEM, kind: "palletizing", agreedMonth: "2026-05", status: "finished_as_agreed" },
  { ...ITEM, kind: "sorting", agreedMonth: "2026-04", status: "stopped_early",
    recorded: ["The site recorded: The robot could not do the job well enough.", "The company recorded: The job or the site's needs changed."] },
] };
const FULL_RECORD = { meetings: 14, visits: 9, deployments: 6, reachedWorking: 5, workingPast90: 3, finishedAsAgreed: 1, stoppedEarly: 1,
  typicalDaysToWorking: 12, successRuleMet: { n: 4, m: 5 }, wouldWorkAgain: { n: 2, m: 3 } };
const ALL_STATED = { insurance: { validTo: "2099-06" }, riskAssessment: "own_staff", ifItStops: { answer: "within_2_hours" },
  remoteOperation: "when_stuck", footage: "not_kept" };

const profileOf = (raw: Record<string, unknown>): CompanyProfileView => sanitizeCompanyProfile(raw)!;
const show = (profile: CompanyProfileView) => render(<CompanyProfile profile={profile} action={<a href="/post">Post a job</a>} />);
const recordSection = () => screen.getByRole("region", { name: "Track record on Fullshift" });
/** The value shown beside a number's label (a status chip may carry the same words; only a number's own label counts). */
const valueOf = (record: HTMLElement, label: string) =>
  within(record).getAllByText(label).map(node => node.closest(".rb-number")).find(Boolean)?.querySelector(".rb-value") ?? null;

describe("the company's record on its page", () => {
  it("a full record shows all nine numbers with their labels, the typical days, and both counts as \"n of m\"", () => {
    show(profileOf({ ...BASE, record: FULL_RECORD, deployments: DEPLOYMENTS, standsBehind: ALL_STATED }));
    const record = recordSection();
    for (const [value, label] of [["14", "Meetings agreed"], ["9", "Site visits"], ["6", "Deployments agreed"], ["5", "Reached \"Doing the job\""],
      ["3", "Working past 90 days"], ["1", "Finished as agreed"], ["1", "Stopped early"], ["4 of 5", "Success rule met"],
      ["2 of 3", "Sites would work with them again"]]) {
      expect(valueOf(record, label), label).toHaveTextContent(value);
    }
    expect(record).toHaveTextContent("Typically working 12 days after terms are agreed");
    expect(record).toHaveTextContent("Recorded on Fullshift");
    expect(record).toHaveTextContent("What Fullshift recorded from what this company and sites pressed.");
    expect(record).toHaveTextContent("Fullshift's record of what both sides pressed. Fullshift has not checked how any deployment went.");
    expect(record).not.toHaveTextContent(PENDING);
  });

  it("a profile with no record (today's payload) shows the three numbers from \"On Fullshift\" and none of the new ones", () => {
    show(profileOf({ ...BASE, standsBehind: {} }));
    const record = recordSection();
    for (const [value, label] of [["14", "Meetings agreed"], ["9", "Site visits"], ["2", "Deployments agreed"]]) {
      expect(valueOf(record, label), label).toHaveTextContent(value);
    }
    for (const label of ["Reached \"Doing the job\"", "Working past 90 days", "Finished as agreed", "Stopped early", "Success rule met",
      "Sites would work with them again"]) expect(record).not.toHaveTextContent(label);
    expect(record).not.toHaveTextContent(PENDING);
    expect(record).not.toHaveTextContent("Typically working");
    expect(record).not.toHaveTextContent("undefined");
  });

  it("a listed profile with no record and no \"On Fullshift\" (or a malformed one) shows no track record and no zero", () => {
    const { onBlueprint: _omit, ...withoutCounts } = BASE;
    void _omit;
    for (const raw of [withoutCounts, { ...withoutCounts, onBlueprint: "3" }, { ...withoutCounts, onBlueprint: { introductions: -1, visits: 0, deployments: 0 } }]) {
      const { container, unmount } = show(profileOf({ ...raw, standsBehind: {} }));
      expect(screen.queryByRole("region", { name: "Track record on Fullshift" })).toBeNull();
      expect(screen.queryByText("Recorded on Fullshift", { selector: ".rb-seal" })).toBeNull();
      expect(container.querySelector(".rb-value")).toBeNull();
      expect(container.textContent).not.toMatch(/\b0\b/);
      unmount();
    }
  });

  it("a record without typicalDaysToWorking shows no typical-days line, and the rest as before", () => {
    const { typicalDaysToWorking: _omit, ...record } = FULL_RECORD;
    void _omit;
    show(profileOf({ ...BASE, record, deployments: DEPLOYMENTS, standsBehind: {} }));
    const section = recordSection();
    expect(section).not.toHaveTextContent("Typically working");
    expect(valueOf(section, "Meetings agreed")).toHaveTextContent("14");
    expect(valueOf(section, "Stopped early")).toHaveTextContent("1");
    expect(valueOf(section, "Success rule met")).toHaveTextContent("4 of 5");
    expect(within(section).getByRole("list", { name: "Deployments agreed on Fullshift" }).querySelectorAll(":scope > li")).toHaveLength(3);
  });

  it("a record of zeros shows the zeros, and \"Shown once 3 sites have answered.\" under each of the two counts", () => {
    show(profileOf({ ...BASE, onBlueprint: { introductions: 0, visits: 0, deployments: 0 }, record: { meetings: 0, visits: 0, deployments: 0,
      reachedWorking: 0, workingPast90: 0, finishedAsAgreed: 0, stoppedEarly: 0 }, deployments: { count: 0, items: [] }, standsBehind: {} }));
    const record = recordSection();
    for (const label of ["Meetings agreed", "Site visits", "Deployments agreed", "Reached \"Doing the job\"", "Working past 90 days",
      "Finished as agreed", "Stopped early"]) {
      expect(valueOf(record, label), label).toHaveTextContent("0");
    }
    expect(within(record).getAllByText(PENDING)).toHaveLength(2);
    expect(within(record).getByText("Success rule met")).toBeInTheDocument();
    expect(within(record).getByText("Sites would work with them again")).toBeInTheDocument();
  });

  it("each deployment keeps its line and gets its status; a stopped-early one shows both recorded lines", () => {
    show(profileOf({ ...BASE, record: FULL_RECORD, deployments: DEPLOYMENTS, standsBehind: {} }));
    const items = within(recordSection()).getByRole("list", { name: "Deployments agreed on Fullshift" }).querySelectorAll(":scope > li");
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent("Doing the job");
    expect(items[0]).toHaveTextContent("October 2026");
    expect(items[0]).toHaveTextContent("8 weeks · 2 robots");
    expect(items[1]).toHaveTextContent("Finished as agreed");
    expect(items[2]).toHaveTextContent("Stopped early");
    expect(items[2]).toHaveTextContent("The site recorded: The robot could not do the job well enough.");
    expect(items[2]).toHaveTextContent("The company recorded: The job or the site's needs changed.");
  });

  it("an empty standsBehind shows \"Not stated\" five times, under the company's own statement", () => {
    show(profileOf({ ...BASE, standsBehind: {} }));
    const section = screen.getByRole("region", { name: "Insurance, safety, repairs and cameras" });
    expect(within(section).getAllByText("Not stated")).toHaveLength(5);
    expect(section).toHaveTextContent("Their own statement");
    expect(section).toHaveTextContent("What this company says about itself.");
    expect(section).toHaveTextContent("The company's own statements. Fullshift has not checked them.");
  });

  it("the statements a company made are shown as its own, in the five rows", () => {
    show(profileOf({ ...BASE, standsBehind: ALL_STATED }));
    const section = screen.getByRole("region", { name: "Insurance, safety, repairs and cameras" });
    expect(within(section).queryByText("Not stated")).toBeNull();
    expect(section).toHaveTextContent("Says it carries general liability insurance, valid to June 2099.");
  });

  it("keeps the band's facts, the robots and the past work with its own-claim note", () => {
    show(profileOf({ ...BASE, standsBehind: {} }));
    expect(screen.getByRole("heading", { level: 1, name: "Example Robotics Co." })).toBeInTheDocument();
    expect(screen.getByText("Approved by Fullshift")).toBeInTheDocument();
    expect(screen.getByText("Work email on this website's domain")).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Jobs it takes" })).toHaveTextContent("Palletizing");
    expect(screen.getByText("Ohio and Michigan")).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Robots it uses" })).toBeInTheDocument();
    const work = screen.getByRole("region", { name: "Their own work" });
    expect(work).toHaveTextContent("Their own statement");
    expect(work).toHaveTextContent("The company's own claim. Fullshift has not checked it.");
    expect(work).toHaveTextContent("Stacked cartons at a plant, two shifts.");
  });

  // Up to 20 past deployments (owner, 2026-12-16): six, then "Show all N"; each still the company's own claim.
  it("shows six past deployments, then all of them on \"Show all\", with how long each ran when said", () => {
    const work = Array.from({ length: 8 }, (_, at) => ({ kind: "palletizing", robot: "arm", year: 2010 + at, line: `Line ${at + 1}.`, url: null,
      ...(at === 0 ? { months: 14, running: true } : {}) }));
    show(profileOf({ ...BASE, pastWork: work, standsBehind: {} }));
    const section = screen.getByRole("region", { name: "Their own work" });
    // The stylesheet hides an extra card unless its list shows all (`company-profiles.css`).
    const visible = () => within(section).getAllByRole("listitem")
      .filter(item => !item.classList.contains("cp-work-extra") || item.parentElement!.classList.contains("is-all"));
    expect(visible()).toHaveLength(6);
    expect(section).toHaveTextContent("14 months, still running");
    expect(section).toHaveTextContent("The company's own claim. Fullshift has not checked it.");
    fireEvent.click(within(section).getByRole("button", { name: "Show all 8" }));
    expect(visible()).toHaveLength(8);
    expect(within(section).queryByRole("button", { name: /Show all/ })).toBeNull();
  });

  it("shows no \"Show all\" with six or fewer", () => {
    show(profileOf({ ...BASE, standsBehind: {} }));
    expect(screen.queryByRole("button", { name: /Show all/ })).toBeNull();
  });

  it("the page text never says \"pilot\" and never carries a \"$\"", () => {
    const { container } = show(profileOf({ ...BASE, record: FULL_RECORD, deployments: DEPLOYMENTS, standsBehind: ALL_STATED }));
    expect(container.textContent).not.toMatch(/pilot/i);
    expect(container.textContent).not.toContain("$");
  });
});
