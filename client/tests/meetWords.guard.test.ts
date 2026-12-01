/**
 * Pages and emails say "meet", never "introduction" (owner, 2026-12-01): a site "Asks to meet" or presses Accept, and once
 * both sides said yes they have "Agreed to meet". Code names, records, routes and email kinds keep "introduction"
 * (`requestIntroduction`, `introduction_made_company`, `inboundRequests/{id}/introductions`).
 *
 * This reads every string a site or a deployment company could be shown, in `client/src` and `server` (string literals,
 * template text and JSX text, read with the TypeScript parser), and fails on a sentence with "introduc" in it, or a word
 * on its own such as "Introduced". A lower-case word on its own ("introduction") is a key, a kind or a path and is not
 * read. Left out on purpose, each for its own reason:
 * - every earlier version of the Terms and the Privacy Policy, kept word for word as people agreed to it (the current
 *   Terms and Privacy Policy say "meet" since 2026-12-01.1 and are read like any other page);
 * - recorded statements, whose words a site or a company agreed to under a version: a new version is the owner's call;
 * - the owner's own pages and Blueprint's internal alerts, which read the records by their names;
 * - lines written to the log, and the instructions given to a model.
 */
import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const ROOT = path.resolve(import.meta.dirname, "../..");
const WORD = /introduc/i;

/** Files no site or company reads, or whose words belong to someone else. */
const LEFT_OUT_FILES: ReadonlyArray<{ file: RegExp; why: string }> = [
  { file: /^client\/src\/pages\/(Terms|Privacy)[A-Za-z]+\.tsx$/, why: "every earlier version of the Terms and Privacy Policy" },
  { file: /^client\/src\/components\/site\/LegalVersionNotes\.tsx$/, why: "the legal pages' version notes" },
  { file: /^client\/src\/lib\/legalAcceptance\.ts$/, why: "the legal versions" },
  { file: /^client\/src\/components\/admin\//, why: "the owner's pages" },
  { file: /^client\/src\/pages\/Admin[A-Za-z]*\.tsx$/, why: "the owner's pages" },
  { file: /^server\/utils\/jobConsoleData\.ts$/, why: "the owner's job console" },
  { file: /^server\/utils\/(pilotOpsAlerts|betaOpsMonitor)\.ts$/, why: "Blueprint's internal alerts" },
  { file: /^server\/agents\//, why: "instructions to a model" },
  { file: /^client\/src\/lib\/cityDemandMessaging\.ts$/, why: "never shown; a referral \"intro\", not a site and a company meeting" },
];

/**
 * Recorded statements that still say "introduc", by the name they are declared under. Each keeps its words until the
 * owner approves a new version (`recordedStatements.guard.test.ts`).
 */
const RECORDED: ReadonlyArray<{ file: string; name: string }> = [
  // `.1` and `.2`, records of what was agreed; `.3` and `.4` say "agree to meet" (owner, 2026-12-01) and are read like any page.
  { file: "client/src/lib/pilotOffers.ts", name: "PILOT_OFFER_STATEMENT" },
  { file: "client/src/lib/pilotOffers.ts", name: "PILOT_OFFER_STATEMENT_2" },
  // The offer form's first switch label, a record under its `autoIntroduceStatementVersion`; `AUTO_MEET_LABEL` replaced it.
  { file: "client/src/lib/pilotOffers.ts", name: "AUTO_INTRODUCE_LABEL" },
  { file: "client/src/lib/companyResponses.ts", name: "COMPANY_RESPONSE_STATEMENT_2026_11_12" },
];

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const rel = `${dir}/${entry.name}`;
    if (entry.isDirectory()) {
      if (rel === "server/tests" || entry.name === "node_modules") continue;
      out.push(...sourceFiles(rel));
    } else if (/\.tsx?$/.test(entry.name) && !/\.(test|spec)\.tsx?$/.test(entry.name) && !entry.name.endsWith(".d.ts")) {
      out.push(rel);
    }
  }
  return out;
}

const declaredName = (node: ts.Node): string | null => {
  for (let at: ts.Node | undefined = node.parent; at; at = at.parent) {
    if (ts.isVariableDeclaration(at) && ts.isIdentifier(at.name)) return at.name.text;
    if (ts.isSourceFile(at)) return null;
  }
  return null;
};

/** A string passed straight to `logger.*` or `console.*`: a log line, read by no site or company. */
const isLogLine = (node: ts.Node): boolean => {
  let at: ts.Node = node;
  while (at.parent && (ts.isBinaryExpression(at.parent) || ts.isParenthesizedExpression(at.parent)
    || ts.isTemplateSpan(at.parent) || ts.isTemplateExpression(at.parent))) at = at.parent;
  const call = at.parent;
  return Boolean(call && ts.isCallExpression(call) && /^(logger|console)\.\w+$/.test(call.expression.getText()));
};

/** CSS class names ("pilot-offer-introduced", "company-response-status company-response-introduced"): never read. */
const isClassNames = (text: string) => text.trim().split(/\s+/).every(token => /^[a-z0-9]+(?:[-_][a-z0-9]+)+$/.test(token));
/**
 * Words a person reads: text with a space in it (a sentence, or a piece of one between `${…}`), or one word on its own
 * that starts with a capital; never a run of class names.
 */
const isWords = (text: string) => !isClassNames(text) && (/\s/.test(text) || /^Introduc[a-z]*[.:!?]?$/.test(text.trim()));

function introductionWords(file: string, text = fs.readFileSync(path.join(ROOT, file), "utf8")): string[] {
  if (!WORD.test(text)) return [];
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    let value: string | null = null;
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateHead(node)
      || ts.isTemplateMiddle(node) || ts.isTemplateTail(node) || ts.isJsxText(node)) value = node.text;
    if (value !== null && WORD.test(value) && isWords(value) && !isLogLine(node)) {
      const name = declaredName(node);
      if (!RECORDED.some(entry => entry.file === file && entry.name === name)) {
        found.push(`${file}:${source.getLineAndCharacterOfPosition(node.getStart()).line + 1} ${JSON.stringify(value.trim())}`);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

describe("pages and emails say meet, never introduction", () => {
  it("no string a site or a company reads says introduc, outside the legal pages, recorded statements and identifiers", () => {
    const files = [...sourceFiles("client/src"), ...sourceFiles("server")]
      .filter(file => !LEFT_OUT_FILES.some(entry => entry.file.test(file)));
    expect(files.length).toBeGreaterThan(100);
    expect(files.flatMap(file => introductionWords(file))).toEqual([]);
  });

  it("the public summaries for search engines and assistants say meet too", () => {
    for (const file of ["client/public/llms.txt", "client/public/llms-full.txt"]) {
      expect(fs.readFileSync(path.join(ROOT, file), "utf8"), file).not.toMatch(WORD);
    }
  });

  it("still finds the words it guards against, and passes keys, log lines and recorded statements", () => {
    const probe = [
      'const a = "You and the site are being introduced.";',
      'const b = (n: number) => `${n} introductions`;',
      'export const C = () => <p>Introduced</p>;',
      'const kind = "introduction_made_site"; const plural = "introductions";',
      'logger.info({}, "The introduction was not made");',
      'const css = (on: boolean) => `pilot-offer${on ? " pilot-offer-introduced" : ""}`; const cls = "a-b company-response-introduced";',
      'export const AUTO_INTRODUCE_LABEL = "Introduce me as soon as a site asks";',
    ].join("\n");
    expect(introductionWords("client/src/lib/pilotOffers.tsx", probe).map(line => line.replace(/^[^ ]+ /, ""))).toEqual([
      '"You and the site are being introduced."', '"introductions"', '"Introduced"', '"Introduce me as soon as a site asks"']);
    expect(introductionWords("client/src/lib/pilotOffers.ts", probe.replace("<p>Introduced</p>", "null")).map(line => line.replace(/^[^ ]+ /, "")))
      .toEqual(['"You and the site are being introduced."', '"introductions"']);
  });

  it("the current offer statement, switch label and answer line say meet", async () => {
    const offers = await import("@/lib/pilotOffers");
    expect(offers.PILOT_OFFER_CURRENT_STATEMENT).not.toMatch(WORD);
    expect(offers.AUTO_INTRODUCE_CURRENT_LABEL).not.toMatch(WORD);
    // The shorter versions (owner, 2026-12-01): the offer statement `.4` and the answer line 2026-12-01.1.
    expect(offers.PILOT_OFFER_STATEMENT_4).not.toMatch(WORD);
    expect((await import("@/lib/companyResponses")).COMPANY_RESPONSE_STATEMENT).not.toMatch(WORD);
  });

  it("each recorded statement it leaves out is still where it says", () => {
    for (const entry of RECORDED) {
      expect(fs.readFileSync(path.join(ROOT, entry.file), "utf8"), `${entry.file} ${entry.name}`)
        .toMatch(new RegExp(`export const ${entry.name}\\b`));
    }
  });
});
