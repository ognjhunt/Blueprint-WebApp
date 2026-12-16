/**
 * "Not on Fullshift yet" is built only from the reference list (`docs/reference/ai-robot-deployment-companies.md`) and
 * the own-site examples of `jobKindToday.ts` (owner, 2026-12-16): every company is on the list by its exact name in group
 * A, B or C; every kind is backed by an own-site example; every rate number is the list's; no string states a price.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  COMPANIES_NOT_JOINED, COMPANIES_NOT_JOINED_CHECKED, notJoinedForKind,
} from "@/data/companiesNotJoined";
import { JOB_KIND_TODAY, JOB_KIND_TODAY_CHECKED, JOB_KIND_TODAY_LIST, type JobKindTodayKind } from "@/data/jobKindToday";
import { isRobotKind } from "@/lib/robotKinds";
import { priceFindings } from "../../../scripts/qa/price-statements";
import { visibleTextOf } from "../../../scripts/qa/visible-text";

const LIST = fs.readFileSync(path.resolve(import.meta.dirname, "../../..", JOB_KIND_TODAY_LIST), "utf8");

/** A group's table rows, by company name, with the whole row's text. */
function groupRows(group: string): Map<string, string> {
  const start = LIST.indexOf(`\n## ${group}. `);
  if (start < 0) return new Map();
  const end = LIST.indexOf("\n## ", start + 1);
  const rows = new Map<string, string>();
  for (const line of LIST.slice(start, end).split("\n")) {
    if (!line.startsWith("| ") || line.startsWith("| Company") || line.startsWith("|---")) continue;
    rows.set(line.split("|")[1].trim(), line);
  }
  return rows;
}
const ROWS = new Map(["A", "B", "C"].flatMap(group => [...groupRows(group)]));
/** The company's paragraph under "Details and sources". */
const details = (name: string) => LIST.split("\n").find(line => line.startsWith(`**${name}**`)) ?? "";

/** The ways the list may write a number: 14, 10,000, 10K. */
function writtenForms(value: number): string[] {
  const forms = [String(value), value.toLocaleString("en-US")];
  if (value >= 1000 && value % 1000 === 0) forms.push(`${value / 1000}K`);
  return forms;
}
const mentions = (text: string, value: number) =>
  writtenForms(value).some(form => new RegExp(`(?<![\\d.,])${form.replace(/[.,]/g, "\\$&")}(?![\\d])`).test(text));

const ownSite = (Object.entries(JOB_KIND_TODAY) as Array<[JobKindTodayKind, (typeof JOB_KIND_TODAY)[JobKindTodayKind]]>)
  .flatMap(([kind, entry]) => entry.examples.filter(example => example.basis === "own_site").map(example => ({ kind, ...example })));

describe("companies not on Fullshift yet", () => {
  // The planner's review, 2026-12-16: a list filtered to a kind shows the company's line for that kind.
  it("keeps the own-site line for each of a company's kinds, the first kind's as its one line", () => {
    for (const company of COMPANIES_NOT_JOINED) {
      expect(Object.keys(company.saysByKind).sort(), company.name).toEqual(company.kinds.slice().sort());
      for (const kind of company.kinds) {
        expect(company.saysByKind[kind], `${company.name}: ${kind}`)
          .toBe(ownSite.find(example => example.kind === kind && example.company === company.name)!.line);
      }
      expect(company.says).toBe(company.saysByKind[company.kinds[0]]);
    }
  });

  it("lists every company with an own-site example, each by its exact name in group A, B or C of the list", () => {
    expect(COMPANIES_NOT_JOINED.map(company => company.name).sort()).toEqual([...new Set(ownSite.map(example => example.company))].sort());
    for (const company of COMPANIES_NOT_JOINED) expect(ROWS.has(company.name), company.name).toBe(true);
  });

  it("backs every kind with an own-site example, and takes its address, line and date from it", () => {
    expect(COMPANIES_NOT_JOINED_CHECKED).toBe(JOB_KIND_TODAY_CHECKED);
    expect(LIST).toContain(`Checked ${COMPANIES_NOT_JOINED_CHECKED}.`);
    for (const company of COMPANIES_NOT_JOINED) {
      expect(company.kinds.length, company.name).toBeGreaterThan(0);
      const examples = company.kinds.map(kind => ownSite.find(example => example.kind === kind && example.company === company.name));
      for (const [index, example] of examples.entries()) expect(example, `${company.name}: ${company.kinds[index]}`).toBeDefined();
      expect(company.kinds.slice().sort()).toEqual(ownSite.filter(example => example.company === company.name).map(example => example.kind).sort());
      const first = examples[0]!;
      const address = first.source.startsWith("https://") ? first.source : `https://${first.source}`;
      expect([address, new URL(address).origin], company.name).toContain(company.website);
      expect(company.says).toBe(first.line);
      expect(company.checked).toBe(COMPANIES_NOT_JOINED_CHECKED);
      if (company.robotKind !== undefined) expect(isRobotKind(company.robotKind), company.name).toBe(true);
      expect(company.robot.trim(), company.name).not.toBe("");
    }
  });

  it("takes every rate number from the company's row or details in the list, and says the rate is not published otherwise", () => {
    for (const company of COMPANIES_NOT_JOINED) {
      const text = `${ROWS.get(company.name)}\n${details(company.name)}`;
      if (!company.rate) { expect(company.terms, company.name).toMatch(/^Rate not published\./); continue; }
      expect(company.terms, company.name).not.toMatch(/not published/i);
      const { low, high, minHoursAMonth, setUp } = company.rate;
      expect(low, company.name).toBeLessThanOrEqual(high);
      for (const value of [low, high, minHoursAMonth, setUp]) {
        if (value === undefined) continue;
        expect(mentions(text, value), `${company.name}: ${value} in the list`).toBe(true);
      }
    }
  });

  it("states no price in any of its words", () => {
    const strings = COMPANIES_NOT_JOINED.flatMap(company => [company.name, company.website, company.robot, company.says, company.terms]);
    for (const text of strings) expect(priceFindings(text), text).toEqual([]);
    const file = "client/src/data/companiesNotJoined.ts";
    const source = fs.readFileSync(path.resolve(import.meta.dirname, "../../..", file), "utf8");
    for (const text of visibleTextOf(file, source)) expect(priceFindings(text), text).toEqual([]);
  });

  it("finds the companies for a kind of job, alphabetical, all of them with no kind and none for Other", () => {
    expect(notJoinedForKind("palletizing").map(company => company.name)).toEqual(["Standard Bots", "Tutor Intelligence"]);
    expect(notJoinedForKind("packing_kitting").map(company => company.name)).toEqual(["Dyna Robotics", "Robot.com", "Ultra"]);
    expect(notJoinedForKind("unloading")).toEqual([]);
    expect(notJoinedForKind("other")).toEqual([]);
    expect(notJoinedForKind(null)).toBe(COMPANIES_NOT_JOINED);
    const names = COMPANIES_NOT_JOINED.map(company => company.name);
    expect(names).toEqual(names.slice().sort((a, b) => a.localeCompare(b, "en")));
  });
});
