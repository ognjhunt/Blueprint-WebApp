// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { shouldNoIndexPath } from "../utils/noIndexPaths";

describe("private addresses tell search engines to stay out", () => {
  it("covers a company's page for a job, not the public job pages or the list", () => {
    for (const path of ["/jobs/abc", "/jobs/l-04746a5344aff0df3a2db57151d895b3/"]) expect(shouldNoIndexPath(path), path).toBe(true);
    for (const path of ["/jobs", "/jobs/", "/jobs.json", `/jobs/j-${"a".repeat(32)}`, "/", "/post", "/companies/x"]) {
      expect(shouldNoIndexPath(path), path).toBe(false);
    }
  });

  it("is what the server's header asks", () => {
    expect(readFileSync("server/index.ts", "utf8")).toMatch(/if \(shouldNoIndexPath\(req\.path\)\) \{\s*res\.setHeader\("X-Robots-Tag"/);
  });

  it("and the company's page says so in its own head too", () => {
    expect(readFileSync("client/src/pages/CompanyJob.tsx", "utf8")).toContain("<SEO noIndex title={COMPANY_JOB_SEO_TITLE}");
  });
});
