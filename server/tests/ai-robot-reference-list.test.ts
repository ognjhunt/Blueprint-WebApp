// @vitest-environment node
/**
 * The AI-robot reference list as data (`client/src/data/aiRobotReferenceList.ts`) must say what the markdown list says
 * (`docs/reference/ai-robot-deployment-companies.md`): every "Details and sources" entry, `**Name** — domain.tld.` under
 * `### A` … `### E`, with its group and its website's host. Two entries have another shape: CloudChef has a note in
 * brackets before the dash, and Eden Robotics has no company site (its Y Combinator page, from its Source line, stands
 * for it). Change the list, then this data, or this test fails.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { AI_ROBOT_REFERENCE_GROUPS, AI_ROBOT_REFERENCE_LIST, aiRobotReferenceEntry } from "../../client/src/data/aiRobotReferenceList";

const MARKDOWN = readFileSync(path.resolve(import.meta.dirname, "../../docs/reference/ai-robot-deployment-companies.md"), "utf8");

/** Every entry of "Details and sources": its group, its bold name and its site (host, or host and path when no host). */
function parseReferenceList(markdown: string): Array<{ group: string; name: string; site: string | null }> {
  const lines = markdown.split("\n");
  const start = lines.indexOf("## Details and sources");
  if (start < 0) return [];
  const entries: Array<{ group: string; name: string; site: string | null }> = [];
  let group: string | null = null;
  for (const line of lines.slice(start + 1)) {
    if (line.startsWith("## ")) break;
    const heading = /^### ([A-E])\s*$/.exec(line);
    if (heading) { group = heading[1]; continue; }
    const entry = /^\*\*(.+?)\*\*(?: \([^)]*\))? — (.*)$/.exec(line);
    if (!entry || !group) continue;
    const host = /^([a-z0-9-]+(?:\.[a-z0-9-]+)+)(?:\/\S*)?[.\s]/i.exec(entry[2]);
    // No company site: the page its Source line names.
    const source = host ? null : /Source: https?:\/\/(?:www\.)?(\S+?)\/?$/.exec(entry[2]);
    entries.push({ group, name: entry[1], site: host ? host[1].toLowerCase() : source ? source[1].toLowerCase() : null });
  }
  return entries;
}

describe("the AI-robot reference list, as data", () => {
  const parsed = parseReferenceList(MARKDOWN);

  it("finds all 46 entries, as many in each group as the list's own counts line says", () => {
    expect(parsed).toHaveLength(46);
    const counts = /Counts: A (\d+), B (\d+), C (\d+), D (\d+), E (\d+)\. Total (\d+)\./.exec(MARKDOWN);
    expect(counts).not.toBeNull();
    const byGroup = (group: string) => parsed.filter(entry => entry.group === group).length;
    expect(["A", "B", "C", "D", "E"].map(byGroup)).toEqual(counts!.slice(1, 6).map(Number));
    expect(parsed).toHaveLength(Number(counts![6]));
    expect(parsed.every(entry => entry.site)).toBe(true);
  });

  it("finds the two entries of another shape", () => {
    expect(parsed.find(entry => entry.name === "CloudChef")).toEqual({ group: "A", name: "CloudChef", site: "cloudchef.co" });
    expect(parsed.find(entry => entry.name === "Eden Robotics"))
      .toEqual({ group: "A", name: "Eden Robotics", site: "ycombinator.com/companies/eden-robotics" });
  });

  it("matches the checked-in data exactly: the same companies, groups and sites, in the same order", () => {
    expect(AI_ROBOT_REFERENCE_LIST.map(entry => ({ ...entry }))).toEqual(parsed);
    expect(Object.keys(AI_ROBOT_REFERENCE_GROUPS)).toEqual(["A", "B", "C", "D", "E"]);
    for (const { word } of Object.values(AI_ROBOT_REFERENCE_GROUPS)) expect(word).toMatch(/^[A-Z][a-z]+$/);
  });

  it("tags a website on the list by its host, with or without www or a path, and nothing else", () => {
    expect(aiRobotReferenceEntry("https://www.mecka.ai/")?.group).toBe("B");
    expect(aiRobotReferenceEntry("tutorintelligence.com/pricing")?.group).toBe("A");
    expect(aiRobotReferenceEntry("https://robotics.hexagon.com")?.name).toBe("Hexagon Robotics");
    expect(aiRobotReferenceEntry("https://www.ycombinator.com/companies/eden-robotics")?.name).toBe("Eden Robotics");
    expect(aiRobotReferenceEntry("https://www.ycombinator.com/companies/other")).toBeNull();
    expect(aiRobotReferenceEntry("https://hexagon.com")).toBeNull();
    expect(aiRobotReferenceEntry("https://notmecka.ai")).toBeNull();
    expect(aiRobotReferenceEntry("https://www.universal-robots.com/")).toBeNull();
    expect(aiRobotReferenceEntry(null)).toBeNull();
    expect(aiRobotReferenceEntry("not a website")).toBeNull();
  });
});
