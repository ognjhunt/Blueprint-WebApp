/**
 * Pages and emails say "deployment", never "pilot"; they say "deployment company", not "vendor", "integrator" or "OEM".
 * Code names keep their words (`pilotOffers`, `pilot_requested_company`, `/pilot-requests`, `pilot-offer` class names).
 *
 * This reads every string a site or a deployment company could be shown, in `client/src` and `server` (string literals,
 * template text and JSX text, read with the TypeScript parser by `scripts/qa/source-strings.ts`, the reader the meet guard
 * uses too), plus the public summaries for search engines and assistants and `client/index.html`, and fails on a sentence
 * that says one of those words. Left out on purpose, each for its own reason (see LEFT_OUT_FILES, OWNER_ONLY, RECORDED):
 * - every earlier version of the Terms and the Privacy Policy, and the legal version notes, kept word for word as people
 *   agreed to them (the Terms and Privacy Policy in force are read like any page);
 * - recorded statements, whose words a site or a company agreed to under a version: a new version is the owner's call;
 * - the owner's own pages and routes, and Blueprint's internal alerts;
 * - instructions to a model under `server/agents/`, and lines written to the log;
 * - one-token keys, kinds, paths, route segments, ids and class names, which are code names and are never read;
 * - test files.
 * Sentences on live pages that break the rule today are listed by name in KNOWN_TODAY, so they stay in sight until
 * someone rewords them.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ROOT, isClassNames, sourceFiles, sourceStrings } from "../../scripts/qa/source-strings";

const WORD = /\b(pilots?|vendors?|integrators?|oems?)\b/i;
const THIS_FILE = "client/tests/pageWords.guard.test.ts";

/** Files no site or company reads, or whose words belong to someone else. */
const LEFT_OUT_FILES: ReadonlyArray<{ file: RegExp; why: string }> = [
  { file: /^client\/src\/pages\/(Terms|Privacy)[A-Za-z]+\.tsx$/, why: "every earlier version of the Terms and Privacy Policy, kept word for word" },
  { file: /^client\/src\/components\/site\/LegalVersionNotes\.tsx$/, why: "the legal pages' version notes" },
  { file: /^client\/src\/lib\/legalAcceptance\.ts$/, why: "the legal versions" },
  { file: /^client\/src\/components\/admin\//, why: "the owner's pages" },
  { file: /^client\/src\/pages\/Admin[A-Za-z]*\.tsx$/, why: "the owner's pages" },
  { file: /^server\/routes\/admin[-A-Za-z]*\.ts$/, why: "the owner's routes" },
  { file: /^server\/utils\/jobConsoleData\.ts$/, why: "the owner's job console" },
  { file: /^server\/utils\/betaOpsMonitor\.ts$/, why: "Blueprint's internal alerts" },
  { file: /^server\/agents\//, why: "instructions to a model" },
  { file: /^client\/src\/data\/aiRobotReferenceList\.ts$/, why: "the owner's AI-robot reference list, read by the owner only (`robotTeamOutreach.ts`, `referenceGroup`)" },
];

/**
 * Strings declared under a name that only the owner's routes read. The last test checks that nothing else imports them.
 */
const OWNER_ONLY: ReadonlyArray<{ file: string; name: string; why: string }> = [
  { file: "server/utils/robotTeamSupply.ts", name: "SUPPLY_AGREEMENT_TERM_LABELS", why: "labels on the owner's robot-team page (`server/routes/admin-robot-teams.ts`)" },
];

/**
 * Recorded statements that say one of the words, by the name they are declared under and the version they record. Each
 * keeps its words until the owner approves a new version (`recordedStatements.guard.test.ts`). None says one today.
 */
const RECORDED: ReadonlyArray<{ file: string; name: string; version: string }> = [];

/**
 * Sentences on live pages, emails and route messages that say one of the words today. They are not reworded here: each
 * is listed so it stays in sight. Reword it and take it off this list (the last tests fail while a listed sentence is gone).
 * The Terms and Privacy Policy in force change only with a new version that the owner approves.
 */
const KNOWN_TODAY: ReadonlyArray<{ file: string; sentence: string }> = [
  // The robot-team application's answer to "Where is the hardware today?".
  { file: "client/src/data/robotTeamQualification.ts", sentence: "Running pilots, not yet in production" },
  // Copy for the site assessment and the final round.
  { file: "client/src/lib/evaluationPricing.ts", sentence: "You choose and approve any pilot terms." },
  { file: "client/src/lib/evaluationPricing.ts", sentence: "Physical pilot costs are quoted by the deployment company and agreed directly with the site." },
  { file: "client/src/lib/evaluationPricing.ts", sentence: "Blueprint takes no cut of the pilot." },
  { file: "client/src/lib/evaluationPricing.ts", sentence: "Separate the shortlist and produce the pilot recommendation." },
  // The structured intake's field label and button.
  { file: "client/src/lib/structuredIntake.ts", sentence: "Internal owner, pilot timing, and rollout scale" },
  { file: "client/src/lib/structuredIntake.ts", sentence: "Submit pilot opportunity dossier" },
  // A route's answer to a bad request, and a check on a deployment-evidence row.
  { file: "server/routes/inbound-request.ts", sentence: "Invalid pilot opportunity visibility" },
  { file: "server/utils/deploymentEvidence.ts", sentence: "a pilot needs a named end customer" },
  // The limit printed beside a simulation result (`SIMULATION_EVIDENCE_BOUNDARY`).
  { file: "server/utils/pilotRecommendationEvidence.ts", sentence: "It does not certify physical performance or safety; the physical pilot measures the real result." },
  // The Terms and Privacy Policy in force: a change needs a new version the owner approves. A long legal sentence is
  // named by the part of it that says the word.
  { file: "client/src/pages/Terms.tsx", sentence: "Any physical pilot is agreed directly between the site and the deployment company." },
  { file: "client/src/pages/Terms.tsx", sentence: "Blueprint charges no fee for and takes no percentage of any pilot or deployment." },
  { file: "client/src/pages/Terms.tsx", sentence: "agree the physical pilot's dates, scope and any price directly, and the deployment company or its integrator contracts for the physical work." },
  { file: "client/src/pages/Privacy.tsx", sentence: "If a site and a deployment company agree to share a physical pilot's outcomes with Blueprint," },
  { file: "client/src/pages/Privacy.tsx", sentence: "to record a physical pilot's outcomes only under the parties' agreed permissions;" },
  { file: "client/src/pages/Privacy.tsx", sentence: "If the site and the company also agree to share a pilot's records with us," },
  { file: "client/src/pages/Privacy.tsx", sentence: "Physical pilot records are included only under a separate agreement," },
];

/**
 * Words a person reads: text with a space in it (a sentence, or a piece of one between `${…}`), or one of the words on
 * its own with a capital ("Pilot", "Integrators", "OEM"). A lower-case word on its own ("pilot") is a key, a kind or a
 * path, and a run of class names is never read, including the piece of one before a `${…}` ("pilot-status pilot-status-").
 */
const isClassNamePiece = (text: string) => text.trim().split(/\s+/).every(token => /^[a-z0-9]+(?:[-_][a-z0-9]*)+$/.test(token));
const isWords = (text: string) => !isClassNames(text) && !isClassNamePiece(text)
  && (/\s/.test(text) || /^(Pilots?|Vendors?|Integrators?|OEMs?)[.:!?]?$/i.test(text.trim()) && /^[A-Z]/.test(text.trim()));

/** The sentences of a text that say one of the words, with whitespace collapsed. */
const sentencesWithWord = (text: string) => text.replace(/\s+/g, " ").trim().split(/(?<=[.!?])\s+(?=[A-Z"“(])/).filter(sentence => WORD.test(sentence));

type Finding = { file: string; line: number; sentence: string };

export function pageWordFindings(file: string, text = fs.readFileSync(path.join(ROOT, file), "utf8"),
  recorded: ReadonlyArray<{ file: string; name: string }> = [...RECORDED, ...OWNER_ONLY]): Finding[] {
  if (!WORD.test(text)) return [];
  return sourceStrings(file, text, value => WORD.test(value) && isWords(value))
    .filter(entry => !recorded.some(row => row.file === file && row.name === entry.name))
    .flatMap(entry => sentencesWithWord(entry.value).map(sentence => ({ file, line: entry.line, sentence })));
}

/** A plain-text file, line by line. */
function textFileFindings(file: string): Finding[] {
  return fs.readFileSync(path.join(ROOT, file), "utf8").split("\n")
    .flatMap((line, index) => sentencesWithWord(line).map(sentence => ({ file, line: index + 1, sentence })));
}

/** An HTML page: the text between tags and the attribute values a reader or a search engine shows; not scripts or links. */
function htmlFindings(file: string, source = fs.readFileSync(path.join(ROOT, file), "utf8")): Finding[] {
  const lineAt = (index: number) => source.slice(0, index).split("\n").length;
  const out: Finding[] = [];
  const body = source.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, match => match.replace(/[^\n]/g, " "));
  for (const match of body.matchAll(/\b(?:content|title|alt|aria-label|placeholder)="([^"]*)"|>([^<]+)</g)) {
    for (const sentence of sentencesWithWord(match[1] ?? match[2])) out.push({ file, line: lineAt(match.index), sentence });
  }
  return out;
}

/** A known sentence is named whole, or, in a long legal sentence, by the part of it that says the word. */
const knownBy = (row: { file: string; sentence: string }, finding: Finding) => row.file === finding.file && finding.sentence.includes(row.sentence);
const isKnown = (finding: Finding) => KNOWN_TODAY.some(row => knownBy(row, finding));

/** What a reader of a failing run needs: the rule, what was found and what to do. */
export function instruction(found: Finding[]): string {
  return [
    "Pages and emails say \"deployment\", never \"pilot\"; say \"deployment company\", not vendor, integrator or OEM. Code names keep their words.",
    "Found:",
    ...found.map(row => `  ${row.file}:${row.line} "${row.sentence}" (${row.sentence.match(WORD)?.[0]})`),
    `Reword the sentence. If it is a recorded statement that must stay word for word, add it to RECORDED in ${THIS_FILE} with its version; the owner approves new statement wording.`,
  ].join("\n");
}

const PUBLIC_FILES = ["client/public/llms.txt", "client/public/llms-full.txt"];

function allFindings(): Finding[] {
  const files = [...sourceFiles("client/src"), ...sourceFiles("server")].filter(file => !LEFT_OUT_FILES.some(entry => entry.file.test(file)));
  return [...files.flatMap(file => pageWordFindings(file)), ...PUBLIC_FILES.flatMap(textFileFindings), ...htmlFindings("client/index.html")];
}

describe("pages and emails say deployment, never pilot, and deployment company, not vendor, integrator or OEM", () => {
  const findings = allFindings();

  it("no string a site or a company reads says pilot, vendor, integrator or OEM, outside the listed exceptions", () => {
    const found = findings.filter(finding => !isKnown(finding));
    expect(found.length, instruction(found)).toBe(0);
  });

  it("each sentence on the known list is still there: once it is reworded, take it off KNOWN_TODAY", () => {
    for (const row of KNOWN_TODAY) {
      expect(row.sentence, `${row.file}: a known sentence names the word it says`).toMatch(WORD);
      expect(findings.some(finding => knownBy(row, finding)),
        `${row.file}: "${row.sentence}" is no longer said; take it off KNOWN_TODAY in ${THIS_FILE}`).toBe(true);
    }
  });

  it("catches each word in a page string, an email string and JSX text, and says what to do", () => {
    for (const word of ["pilot", "Pilots", "vendor", "vendors", "integrator", "Integrators", "OEM", "OEMs"]) {
      const probe = [
        `const page = "Start a ${word} with a deployment company.";`,
        `const email = (site: string) => \`<p>Your ${word} for \${site} is ready.</p>\`;`,
        `export const Card = () => <p>Ask a ${word} to look at the job</p>;`,
      ].join("\n");
      const found = pageWordFindings("client/src/components/site/Probe.tsx", probe);
      expect(found.map(row => row.line), word).toEqual([1, 2, 3]);
      expect(instruction(found)).toContain("Reword the sentence.");
    }
    expect(pageWordFindings("client/src/components/site/Probe.tsx", "export const A = () => <b>Pilot</b>;")).toHaveLength(1);
  });

  it("does not read code names, keys, routes, class names or log lines", () => {
    const probe = [
      'import { pilotOffers } from "@/lib/pilotOffers";',
      'const kind = "pilot_requested_company"; const key = "pilot"; const route = "/pilot-requests"; const api = "/api/vendors/oem";',
      'export const A = (on: boolean) => <div className="pilot-offer pilot-offer-open" id="pilot-terms">{pilotOffers.length}</div>;',
      'const css = (status: string) => `pilot-status pilot-status-${status}`;',
      'logger.info({}, "The pilot offer was saved for the vendor");',
      'const pilotCount = pilotOffers.length;',
    ].join("\n");
    expect(pageWordFindings("client/src/components/site/Probe.tsx", probe)).toEqual([]);
  });

  it("keeps a recorded statement's words, and only under its declared name", () => {
    const probe = 'export const PLANTED_STATEMENT = "We share your job with integrators we approve.";\nconst other = "We share your job with integrators we approve.";';
    const recorded = [{ file: "client/src/lib/probe.ts", name: "PLANTED_STATEMENT" }];
    expect(pageWordFindings("client/src/lib/probe.ts", probe, recorded).map(row => row.line)).toEqual([2]);
    expect(pageWordFindings("client/src/lib/probe.ts", probe, []).map(row => row.line)).toEqual([1, 2]);
  });

  it("reads the public HTML page's text and meta content, not its scripts or links", () => {
    const html = '<meta name="description" content="Find a pilot for your site.">\n<a href="/pilot-requests">Go</a>\n<script>const pilot = "a pilot";</script>\n<p>Meet an integrator.</p>';
    expect(htmlFindings("client/index.html", html).map(row => [row.line, row.sentence]))
      .toEqual([[1, "Find a pilot for your site."], [4, "Meet an integrator."]]);
  });

  it("each recorded statement and owner-only string it leaves out is still where it says, and only the owner reads the latter", () => {
    for (const entry of [...RECORDED, ...OWNER_ONLY]) {
      expect(fs.readFileSync(path.join(ROOT, entry.file), "utf8"), `${entry.file} ${entry.name}`).toMatch(new RegExp(`export const ${entry.name}\\b`));
    }
    const readers = [...sourceFiles("client/src"), ...sourceFiles("server")];
    for (const entry of OWNER_ONLY) {
      const users = readers.filter(file => file !== entry.file && new RegExp(`\\b${entry.name}\\b`).test(fs.readFileSync(path.join(ROOT, file), "utf8")));
      expect(users.filter(file => !LEFT_OUT_FILES.some(row => row.file.test(file)) || !/admin/i.test(file)), entry.name).toEqual([]);
    }
  });
});
