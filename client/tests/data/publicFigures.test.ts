// @vitest-environment node
/**
 * Public figures carry their source. The figures a site reads about robots and simulations
 * live in sourced files under `client/src/data/`: `simulationAccuracy.ts` (the published agreement between a
 * scanned-scene simulation and real tests), `jobKindToday.ts` (what companies that deploy AI robots say about each
 * kind of job) and `companiesNotJoined.ts` (companies not on Fullshift yet, with their published terms; owner,
 * 2026-12-16). This checks that every figure in them has a source a reader can open: a non-empty title or company, an
 * `https://` address and the day it was read. The type of `SIMULATION_ACCURACY.sources` takes at least one source, so
 * the compiler refuses a figure with none; `JobKindTodayExample.source` is a required field.
 *
 * Other files under `client/src/data/` hold form options, labels, limits and catalog rows, not figures about robots,
 * companies, costs or the market. A new file of public figures gives each entry a source field and is added here.
 */
import { describe, expect, it } from "vitest";
import { SIMULATION_ACCURACY, type SimulationAccuracySource } from "../../src/data/simulationAccuracy";
import { JOB_KIND_TODAY, type JobKindTodayExample } from "../../src/data/jobKindToday";
import { COMPANIES_NOT_JOINED, type NotJoinedCompany } from "../../src/data/companiesNotJoined";

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const THIS_FILE = "client/tests/data/publicFigures.test.ts";

type Problem = string;

/**
 * Problems found on the day this check was added, left as they are so they stay in sight. Each is the problem's text
 * exactly. Fix the source and take it off this list (the last test fails while a listed problem is gone).
 */
const KNOWN_TODAY: ReadonlyArray<{ problem: Problem; why: string }> = [
  // The reference list records Agility Robotics' source as a bare domain, and `jobKindToday.test.ts` checks that every
  // source address is written as the list writes it. Give the list (and this example) the full https:// address.
  { problem: "JOB_KIND_TODAY.transport example 2 has no https:// source address (agilityrobotics.com).", why: "a bare domain in the reference list" },
];
const isKnown = (problem: Problem) => KNOWN_TODAY.some(row => row.problem === problem);

const isPublicAddress = (value: unknown) => {
  if (typeof value !== "string" || !value.trim()) return false;
  try { return new URL(value).protocol === "https:"; } catch { return false; }
};

/** What is missing from the sources of a published figure. */
export function accuracySourceProblems(where: string, sources: ReadonlyArray<Partial<SimulationAccuracySource>>, retrievedOn: unknown): Problem[] {
  const problems: Problem[] = [];
  if (!sources.length) problems.push(`${where} has no source.`);
  sources.forEach((source, index) => {
    if (typeof source.title !== "string" || !source.title.trim()) problems.push(`${where} source ${index + 1} has no title.`);
    if (!isPublicAddress(source.url)) problems.push(`${where} source ${index + 1} has no https:// address (${String(source.url)}).`);
  });
  if (typeof retrievedOn !== "string" || !ISO_DAY.test(retrievedOn)) problems.push(`${where} has no day the sources were read (retrievedOn).`);
  return problems;
}

/** What is missing from the source of one example of "This kind of job today". */
export function exampleSourceProblems(where: string, example: Partial<JobKindTodayExample>): Problem[] {
  const problems: Problem[] = [];
  if (typeof example.company !== "string" || !example.company.trim()) problems.push(`${where} names no company.`);
  if (!isPublicAddress(example.source)) problems.push(`${where} has no https:// source address (${String(example.source)}).`);
  if (typeof example.checked !== "string" || !ISO_DAY.test(example.checked)) problems.push(`${where} has no day it was checked.`);
  return problems;
}

/** What is missing from the source of one company not on Fullshift yet. */
export function notJoinedSourceProblems(where: string, company: Partial<NotJoinedCompany>): Problem[] {
  const problems: Problem[] = [];
  if (typeof company.name !== "string" || !company.name.trim()) problems.push(`${where} names no company.`);
  if (!isPublicAddress(company.website)) problems.push(`${where} has no https:// source address (${String(company.website)}).`);
  if (typeof company.checked !== "string" || !ISO_DAY.test(company.checked)) problems.push(`${where} has no day it was checked.`);
  return problems;
}

export function instruction(problems: Problem[]): string {
  return [
    "Public figures carry their source. Found:",
    ...problems.map(problem => `  ${problem}`),
    `Add the source (a title or company, its https:// address and the day it was read), or drop the figure. See ${THIS_FILE}.`,
  ].join("\n");
}

describe("public figures carry their source", () => {
  it("every source of the published simulation-accuracy figures has a title, an https address and the day it was read", () => {
    const problems = accuracySourceProblems("SIMULATION_ACCURACY", SIMULATION_ACCURACY.sources, SIMULATION_ACCURACY.retrievedOn);
    expect(problems.length, instruction(problems)).toBe(0);
  });

  const exampleProblems = Object.entries(JOB_KIND_TODAY).flatMap(([kind, entry]) =>
    entry.examples.flatMap((example, index) => exampleSourceProblems(`JOB_KIND_TODAY.${kind} example ${index + 1}`, example)));

  it("every example of \"This kind of job today\" has its company, an https source address and the day it was checked", () => {
    const problems = exampleProblems.filter(problem => !isKnown(problem));
    expect(problems.length, instruction(problems)).toBe(0);
  });

  it("each problem on the known list is still there: once it is fixed, take it off KNOWN_TODAY", () => {
    for (const row of KNOWN_TODAY) {
      expect(exampleProblems.includes(row.problem), `"${row.problem}" is fixed; take it off KNOWN_TODAY in ${THIS_FILE}`).toBe(true);
    }
  });

  it("every company not on Fullshift yet has its name, an https source address and the day the list was checked", () => {
    const problems = COMPANIES_NOT_JOINED.flatMap((company, index) => notJoinedSourceProblems(`COMPANIES_NOT_JOINED[${index}]`, company));
    expect(COMPANIES_NOT_JOINED.length).toBeGreaterThan(0);
    expect(problems.length, instruction(problems)).toBe(0);
  });

  it("a kind that says companies do it, or that it was reported, shows at least one sourced example", () => {
    const bare = Object.entries(JOB_KIND_TODAY).filter(([, entry]) => entry.state !== "none_found" && entry.examples.length === 0)
      .map(([kind, entry]) => `JOB_KIND_TODAY.${kind} says ${entry.state} with no example to source it.`);
    expect(bare.length, instruction(bare)).toBe(0);
  });

  it("catches a figure with no source, an empty title, an address that is not https and a missing day, and says what to do", () => {
    expect(accuracySourceProblems("PROBE", [], "2026-11-11")).toEqual(["PROBE has no source."]);
    const problems = [
      ...accuracySourceProblems("PROBE", [{ title: " ", url: "http://example.org/paper" }], ""),
      ...exampleSourceProblems("PROBE example", { company: "Tutor Intelligence", source: "", checked: "2026-12-06" }),
    ];
    expect(problems).toEqual([
      "PROBE source 1 has no title.",
      "PROBE source 1 has no https:// address (http://example.org/paper).",
      "PROBE has no day the sources were read (retrievedOn).",
      "PROBE example has no https:// source address ().",
    ]);
    expect(instruction(problems)).toContain("Add the source");
  });
});
