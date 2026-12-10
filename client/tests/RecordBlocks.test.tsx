/**
 * Spec 2026-12-09, "Pages": the six block types the new pages share, each with its own look and, where it carries one,
 * its tag as text (colour is never the only signal).
 */
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
  ActionCard, AlertPanel, HowToRead, IdentityBand, OwnStatementCard, RecordNumber, RecordPanel, SectionHeading, StandsBehindLine, StatusChip,
  TermsSheet, countText,
} from "@/components/site/RecordBlocks";
import { DEPLOYMENT_STATUSES, DEPLOYMENT_STATUS_LABELS } from "@/lib/companyProfiles";

describe("the block types", () => {
  it("the identity band carries the title as a heading, its lines and its badges as text", () => {
    render(<IdentityBand title="Example Robotics Co." lines={<span>example.test</span>} badges={["Approved by Blueprint"]}>
      <p>Every US state</p></IdentityBand>);
    expect(screen.getByRole("heading", { level: 1, name: "Example Robotics Co." })).toBeInTheDocument();
    expect(screen.getByText("example.test")).toBeInTheDocument();
    expect(screen.getByRole("list")).toHaveTextContent("Approved by Blueprint");
    expect(screen.getByText("Every US state")).toBeInTheDocument();
  });

  it("the legend names each block type as text, one line each", () => {
    render(<HowToRead />);
    const legend = screen.getByRole("list", { name: "How to read this page" });
    expect(legend.querySelectorAll("li")).toHaveLength(5);
    for (const tag of ["Recorded on Blueprint", "Their own statement", "Terms", "Next step", "Problem reported"]) expect(legend).toHaveTextContent(tag);
  });

  it("the legend can name only the block types a page shows", () => {
    render(<HowToRead kinds={["record", "claim"]} />);
    const legend = screen.getByRole("list", { name: "How to read this page" });
    expect(legend.querySelectorAll("li")).toHaveLength(2);
    expect(legend).not.toHaveTextContent("Terms");
  });

  it("a section heading has its title and one-line subtitle", () => {
    render(<SectionHeading title="Track record on Blueprint" subtitle="What Blueprint recorded." />);
    expect(screen.getByRole("heading", { name: "Track record on Blueprint" })).toBeInTheDocument();
    expect(screen.getByText("What Blueprint recorded.")).toBeInTheDocument();
  });

  it("the record panel carries the seal \"Recorded on Blueprint\" and its note", () => {
    render(<RecordPanel note="Blueprint's record."><RecordNumber value="14" label="Meetings agreed" /></RecordPanel>);
    expect(screen.getByText("Recorded on Blueprint")).toBeInTheDocument();
    expect(screen.getByText("Blueprint's record.")).toBeInTheDocument();
    expect(screen.getByText("14")).toBeInTheDocument();
    expect(screen.getByText("Meetings agreed")).toBeInTheDocument();
  });

  it("a record number is headline or small", () => {
    const { container } = render(<><RecordNumber value="6" label="Deployments agreed" /><RecordNumber value="1" label="Stopped early" size="small" /></>);
    expect(container.querySelector(".rb-number-headline")).toHaveTextContent("6Deployments agreed");
    expect(container.querySelector(".rb-number-small")).toHaveTextContent("1Stopped early");
  });

  it("a status chip shows its label as text for each of the six statuses, each with its own class", () => {
    const { container } = render(<>{DEPLOYMENT_STATUSES.map(status => <StatusChip key={status} status={status} />)}</>);
    for (const status of DEPLOYMENT_STATUSES) expect(screen.getByText(DEPLOYMENT_STATUS_LABELS[status])).toBeInTheDocument();
    const classes = [...container.querySelectorAll(".rb-status")].map(chip => chip.className);
    expect(new Set(classes).size).toBe(6);
  });

  it("an own-statement card carries the tag \"Their own statement\" and its note", () => {
    render(<OwnStatementCard note="Blueprint has not checked them."><p>Says it is insured.</p></OwnStatementCard>);
    expect(screen.getByText("Their own statement")).toBeInTheDocument();
    expect(screen.getByText("Blueprint has not checked them.")).toBeInTheDocument();
    expect(screen.getByText("Says it is insured.")).toBeInTheDocument();
  });

  it("a terms sheet, an action card and an alert panel hold what they are given", () => {
    const { container } = render(<>
      <TermsSheet title="Moving totes"><p>8 weeks</p></TermsSheet>
      <ActionCard><button type="button">Ask to meet</button></ActionCard>
      <AlertPanel><p>The robot stopped.</p></AlertPanel>
    </>);
    expect(container.querySelector(".rb-terms")).toHaveTextContent("Moving totes8 weeks");
    expect(container.querySelector(".rb-action")).toContainElement(screen.getByRole("button", { name: "Ask to meet" }));
    expect(container.querySelector(".rb-alert")).toHaveTextContent("The robot stopped.");
  });

  it("countText reads a count as \"n of m\", and nothing when it is absent", () => {
    expect(countText({ n: 4, m: 5 })).toBe("4 of 5");
    expect(countText(undefined)).toBeNull();
  });

  it("the card line says what the company states, and nothing when the payload carries no statements", () => {
    const { container, rerender } = render(<StandsBehindLine standsBehind={{ insurance: { validTo: "2027-06" } }} />);
    expect(container).toHaveTextContent("Stated: insurance (to Jun 2027) · Not stated: risk assessment, if a robot stops, remote operation, camera footage");
    rerender(<StandsBehindLine standsBehind={undefined} />);
    expect(container).toBeEmptyDOMElement();
  });
});
