import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { visibleTextOf } from "../../scripts/qa/visible-text";

/**
 * Owner, 2026-11-30: "we need to stop just asking for 1 sentence - the site should be able to be as descriptive as
 * possible". No text a site or a company reads asks for, or calls, the job's description one sentence or one line: the
 * site's pages, the public pages, the emails and route messages, and the text served to agents. Code names
 * (`siteSentence`, `site_sentence`) stay; they are not read. The Terms and the Privacy Policy are records and are not
 * scanned here: they change only with a new version and the owner.
 */
const ROOT = path.resolve(import.meta.dirname, "../..");
const SCANNED = ["client/src", "server/utils", "server/routes", "client/public/llms.txt", "client/public/llms-full.txt"];
const NOT_SCANNED = [/^client\/src\/pages\/(?:Terms|Privacy)/, /LegalVersionNotes/];
/** A company's own past-work line, which is one line by design (spec 10), not a job's description. */
// The past deployments page's field (owner, 2026-12-16) is the same past-work line, now on its own page.
const ONE_LINE_ALLOWED = new Set(["client/src/lib/companyProfiles.ts", "client/src/pages/PilotOfferSettings.tsx", "client/src/lib/pastDeployments.ts"]);
const SENTENCE = /\bone sentence\b|\ba sentence\b|\b(?:your|job's|its|own) sentence\b/i;
const ONE_LINE = /\bone line\b/i;

function files(entry: string): string[] {
  const full = path.join(ROOT, entry);
  if (fs.statSync(full).isFile()) return [entry];
  return fs.readdirSync(full, { withFileTypes: true }).flatMap(item => item.isDirectory() ? files(path.join(entry, item.name))
    : /\.(ts|tsx)$/.test(item.name) ? [path.join(entry, item.name)] : []);
}

describe("the job's description is never asked for as one sentence", () => {
  it("in any text a site or a company reads", () => {
    const found: string[] = [];
    for (const file of SCANNED.flatMap(files)) {
      if (NOT_SCANNED.some(pattern => pattern.test(file))) continue;
      const source = fs.readFileSync(path.join(ROOT, file), "utf8");
      for (const text of visibleTextOf(file, source)) {
        if (SENTENCE.test(text) || (ONE_LINE.test(text) && !ONE_LINE_ALLOWED.has(file))) found.push(`${file}: ${text.slice(0, 120)}`);
      }
    }
    expect(found).toEqual([]);
  });
});
