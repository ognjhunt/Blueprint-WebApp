/**
 * llms.txt and llms-full.txt say what the public pages say (stress test 2026-11-29, lane J: words against behaviour).
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "../../..");

describe("llms.txt says what the pages say", () => {
  // The Questions page says "We post jobs from sites in the United States."; a site elsewhere is saved, never listed
  // (`server/utils/describedJob.ts`). The sitemap lists /companies; llms.txt did not.
  it.each(["client/public/llms.txt", "client/public/llms-full.txt"])("%s names where jobs are posted from and the companies page", file => {
    const text = fs.readFileSync(path.join(ROOT, file), "utf8");
    expect(text).toContain("Blueprint posts jobs from sites in the United States.");
    expect(text).toContain("](https://tryblueprint.io/companies)");
  });
});
