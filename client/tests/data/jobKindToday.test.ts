/**
 * "This kind of job today" is built only from the reference list (`docs/reference/ai-robot-deployment-companies.md`):
 * every example's company is on it, in group A, B or C, with the status its state needs; every source address is the
 * list's; every quoted phrase is the list's; and every kind of job an offer names has an entry, "Other" excepted.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  JOB_KIND_TODAY, JOB_KIND_TODAY_CHECKED, JOB_KIND_TODAY_EXAMPLES_MAX, JOB_KIND_TODAY_LIST, jobKindTodayOf, type JobKindTodayKind,
} from "@/data/jobKindToday";
import { PILOT_OFFER_JOB_TYPES } from "@/lib/pilotOffers";

const LIST = fs.readFileSync(path.resolve(import.meta.dirname, "../../..", JOB_KIND_TODAY_LIST), "utf8");

/** A group's table rows (`| Company | … | Status |`), by company name, with the status in the last cell. */
function groupRows(group: string): Map<string, string> {
  const start = LIST.indexOf(`\n## ${group}. `);
  if (start < 0) return new Map();
  const end = LIST.indexOf("\n## ", start + 1);
  const rows = new Map<string, string>();
  for (const line of LIST.slice(start, end).split("\n")) {
    if (!line.startsWith("| ") || line.startsWith("| Company") || line.startsWith("|---")) continue;
    const cells = line.split("|").slice(1, -1).map(cell => cell.trim());
    rows.set(cells[0], cells[cells.length - 1]);
  }
  return rows;
}
const DROPPED = LIST.slice(LIST.indexOf("## Dropped, and why"), LIST.indexOf("## Found on the way"));
const entries = Object.entries(JOB_KIND_TODAY) as Array<[JobKindTodayKind, (typeof JOB_KIND_TODAY)[JobKindTodayKind]]>;
const examples = entries.flatMap(([kind, entry]) => entry.examples.map(example => ({ kind, state: entry.state, ...example })));

describe("the kind-of-job data", () => {
  it("has an entry for every kind of job an offer names, and none for Other, which shows nothing", () => {
    for (const kind of PILOT_OFFER_JOB_TYPES) {
      if (kind === "other") { expect(kind in JOB_KIND_TODAY).toBe(false); expect(jobKindTodayOf(kind)).toBeNull(); continue; }
      expect(JOB_KIND_TODAY[kind], kind).toBeDefined();
    }
    expect(Object.keys(JOB_KIND_TODAY).sort()).toEqual(PILOT_OFFER_JOB_TYPES.filter(kind => kind !== "other").slice().sort());
    expect(jobKindTodayOf(null)).toBeNull();
  });

  it("takes every example from the list's groups A, B or C, never group D, E or a dropped company", () => {
    expect(examples.length).toBeGreaterThan(0);
    for (const example of examples) {
      expect(["A", "B", "C"], example.company).toContain(example.group);
      expect(groupRows(example.group).has(example.company), `${example.company} in group ${example.group}`).toBe(true);
      for (const other of ["D", "E"]) expect(groupRows(other).has(example.company), `${example.company} not in ${other}`).toBe(false);
      expect(DROPPED.includes(example.company), `${example.company} not dropped`).toBe(false);
    }
  });

  it("gives every example its source address as the list records it, and the day the list was checked", () => {
    expect(LIST).toContain(`Checked ${JOB_KIND_TODAY_CHECKED}.`);
    for (const example of examples) {
      expect(example.source.trim(), example.company).not.toBe("");
      expect(LIST.includes(example.source), `${example.company}: ${example.source}`).toBe(true);
      expect(example.checked).toBe(JOB_KIND_TODAY_CHECKED);
    }
  });

  it("quotes only the list's own words, and states no price and never says pilot", () => {
    for (const example of examples) {
      for (const [, quoted] of example.line.matchAll(/"([^"]+)"/g)) expect(LIST.includes(quoted), `${example.company}: "${quoted}"`).toBe(true);
      expect(example.line).not.toMatch(/[$€£]|\bpilots?\b/i);
    }
  });

  it("says a kind is at customer sites today only on a company's own site, Confirmed and not an offer alone", () => {
    for (const [kind, entry] of entries) {
      expect(entry.examples.length, kind).toBeLessThanOrEqual(JOB_KIND_TODAY_EXAMPLES_MAX);
      if (entry.state === "none_found") expect(entry.examples, kind).toEqual([]);
      if (entry.state === "reported") {
        expect(entry.examples.length, kind).toBeGreaterThan(0);
        expect(entry.examples.every(example => example.basis === "press_report"), kind).toBe(true);
      }
      if (entry.state === "at_sites_today") expect(entry.examples.some(example => example.basis === "own_site"), kind).toBe(true);
    }
    for (const example of examples.filter(example => example.basis === "own_site")) {
      const status = groupRows(example.group).get(example.company) ?? "";
      expect(status, example.company).toBe("Confirmed");
    }
  });
});
