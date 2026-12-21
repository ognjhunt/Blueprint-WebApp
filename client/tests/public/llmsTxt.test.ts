/**
 * llms.txt and llms-full.txt say what the public pages say (stress test 2026-11-29, lane J: words against behaviour).
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { JOBS_JSON_QUERY_PARAMS } from "../../../server/utils/jobsJsonQueryParams";

const ROOT = path.resolve(import.meta.dirname, "../../..");

describe("llms.txt says what the pages say", () => {
  // Posting is off until both sides are ready (owner, 2026-12-21): the files say what a site can do now, and that posting
  // is not it. They are static, so opening posting again means writing them back
  // (docs/decisions/owner-decisions.md).
  it.each(["client/public/llms.txt", "client/public/llms-full.txt"])("%s says a job can be checked and not posted, and omits the unlisted directory", file => {
    const text = fs.readFileSync(path.join(ROOT, file), "utf8");
    expect(text).toContain("A site in the United States describes one repetitive job and checks privately whether a robot could do it.");
    expect(text).toContain("A site can ask for a private email when a company could help.");
    expect(text).toContain("Sites cannot post a job yet.");
    expect(text).not.toMatch(/\bPost a job\b|Fullshift posts jobs/);
    expect(text).not.toContain("](https://tryblueprint.io/companies)");
  });

  // Two runs of an agent task documented /jobs.json query handling the route does not do. The route reads its query only
  // through JOBS_JSON_QUERY_PARAMS; the "Query parameters" line names exactly that set.
  it.each(["client/public/llms.txt", "client/public/llms-full.txt"])("%s documents the /jobs.json query parameters the route reads", file => {
    const text = fs.readFileSync(path.join(ROOT, file), "utf8");
    const line = text.split("\n").find(row => row.startsWith("- Query parameters"));
    expect(line, `${file} has no "- Query parameters" line under "For AI agents".`).toBeDefined();
    const listed = line!.slice(0, line!.indexOf(". ") === -1 ? undefined : line!.indexOf(". "));
    const documented = [...listed.matchAll(/`([^`]+)`/g)].map(match => match[1]);
    expect(new Set(documented), `${file} documents /jobs.json query parameters that differ from JOBS_JSON_QUERY_PARAMS `
      + "(server/utils/jobsJsonQueryParams.ts). Document what the route reads, or change the route and the list together.")
      .toEqual(new Set(JOBS_JSON_QUERY_PARAMS));
  });

  it("the /jobs.json route reads its query only through JOBS_JSON_QUERY_PARAMS, and reads each of them", () => {
    const route = fs.readFileSync(path.join(ROOT, "server/routes/public-job-pages.ts"), "utf8");
    const start = route.indexOf('router.get("/jobs.json"');
    const handler = route.slice(start, route.indexOf("router.get(", start + 1));
    expect(start, "server/routes/public-job-pages.ts no longer has the /jobs.json route; update this test.").toBeGreaterThan(-1);
    expect(handler, "The /jobs.json route reads req.query outside JOBS_JSON_QUERY_PARAMS; add the name to the list and to llms.txt.")
      .not.toMatch(/req\.query\.|req\.query\[(?!name\])/);
    for (const name of JOBS_JSON_QUERY_PARAMS)
      expect(handler, `The /jobs.json route never reads \`${name}\`; take it off JOBS_JSON_QUERY_PARAMS and llms.txt, or read it.`)
        .toContain(`param.${name}`);
  });
});
