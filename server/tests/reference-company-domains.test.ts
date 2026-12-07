// @vitest-environment node
/**
 * The reference-list domains the automatic company rule approves on (owner, 2026-12-07) stay tied to the doc they come
 * from: every domain is named in `docs/reference/ai-robot-deployment-companies.md`, under its company, in group A, B or C.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { getDomain } from "tldts";

import { onReferenceList, REFERENCE_COMPANIES } from "../utils/referenceCompanyDomains";
import { isPersonalEmailDomain } from "../utils/companyCheck";

const doc = fs.readFileSync(path.resolve(import.meta.dirname, "../../docs/reference/ai-robot-deployment-companies.md"), "utf8");
const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

describe("the reference-list domains", () => {
  it("names every domain in the doc, as the company's own website, under its company's name", () => {
    expect(REFERENCE_COMPANIES.length).toBeGreaterThan(20);
    for (const { name, domain } of REFERENCE_COMPANIES) {
      // The details section opens each company with its bold name, an em dash and its site: "**Dyna Robotics** — dyna.co."
      const entry = new RegExp(`\\*\\*${escape(name)}(?: \\([^)]*\\))?\\*\\*[^\\n]*?[—-] (?:www\\.)?${escape(domain)}(?![a-z0-9-])`, "i");
      expect(doc, `${name}: ${domain}`).toMatch(entry);
    }
  });
  it("lists only groups A, B and C, each domain once, each its own registrable domain, never a personal email provider", () => {
    const seen = new Set<string>();
    for (const { group, name, domain } of REFERENCE_COMPANIES) {
      expect(["A", "B", "C"], name).toContain(group);
      expect(domain, name).toBe(domain.toLowerCase());
      expect(getDomain(domain, { allowPrivateDomains: true }), name).toBe(domain);
      expect(isPersonalEmailDomain(domain), name).toBe(false);
      expect(seen.has(domain), `${domain} twice`).toBe(false);
      seen.add(domain);
    }
  });
  it("puts each company in the group's table the doc puts it in", () => {
    const sections = new Map(doc.split(/^## /m).slice(1).map(section => [section[0], section] as const));
    for (const { group, name } of REFERENCE_COMPANIES) expect(sections.get(group), name).toMatch(new RegExp(`\\n\\| ${escape(name)}[ |]`));
  });
  it("matches only the listed registrable domains", () => {
    expect(onReferenceList("dyna.co")).toBe(true);
    expect(onReferenceList("Dyna.co")).toBe(true);
    expect(onReferenceList("sales.dyna.co")).toBe(false);
    expect(onReferenceList("notdyna.co")).toBe(false);
    expect(onReferenceList("gmail.com")).toBe(false);
    expect(onReferenceList(null)).toBe(false);
  });
});
