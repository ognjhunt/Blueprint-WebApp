/**
 * Three things pages and emails never say (docs/decisions/owner-decisions.md: 2026-11-14, 2026-11-28, 2026-11-29):
 * - an offer of Blueprint's own test of robot software, or of the "early trial": the owner dropped it on 2026-11-14 and
 *   Blueprint runs no robot software in the simulation. A sentence that says the early trial stopped, finished or is no
 *   longer run (for an older job that had one) is a report, not an offer, and is let through;
 * - that a video is required to post a job: a video is optional since 2026-11-29. "No video is needed" is let through;
 * - that a simulation is built for every job, or built with no condition: it is built when a deployment company asks
 *   for one and the job has a video. A sentence that names the asking is let through.
 * Each rule is a few phrases taken from what the code and its tests said before (`A video is required to post your
 * job.`, `required video`, `video of the job is the next step`) and from the guides; a sentence the phrases do not
 * catch is not judged here.
 *
 * It reads the same strings as `pageWords.guard.test.ts`, with the same reader (`scripts/qa/source-strings.ts`): every
 * string literal, template text and JSX text in `client/src` and `server` that has a space in it, plus the public
 * summaries for search engines and assistants and `client/index.html`, and leaves out the same files for the same
 * reasons (LEFT_OUT_FILES). Sentences that break a rule today are listed by name in KNOWN_TODAY, so they stay in sight
 * until someone rewords them.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ROOT, isClassNames, sourceFiles, sourceStrings } from "../../scripts/qa/source-strings";

const THIS_FILE = "client/tests/pagePhrases.guard.test.ts";

interface Rule { name: string; says: string; test: (sentence: string) => boolean }

/** A sentence that names a company asking, or a request: a simulation built on request, which is what happens. */
const onRequest = (sentence: string) => /\b(asks?|asked|asking|requests?|requested)\b/i.test(sentence);

export const RULES: ReadonlyArray<Rule> = [
  {
    name: "early trial",
    says: "Blueprint dropped the early trial on 2026-11-14 and runs no robot software; say only that an older job's trial stopped",
    test: sentence => /\bearly[- ]trials?\b/i.test(sentence)
      && !/\b(stopped|finished|ended|did not|didn['’]t|no longer|retired|dropped|was|were)\b/i.test(sentence),
  },
  {
    name: "Blueprint tests robot software",
    says: "Blueprint runs no robot software in the simulation; a company tests the simulation in its own tools",
    test: sentence => /\b(we|Blueprint|you)\s+(can|will|could|would|may)\s+(run|test|try|evaluate|score)\b[^.;]{0,40}\b(robots?|polic(y|ies)|software|controllers?|checkpoints?)\b/i.test(sentence)
      || /\blets? you\s+(run|test|try)\s+(your\s+)?(robots?|polic(y|ies)|software)\b/i.test(sentence),
  },
  {
    name: "video required",
    says: "a video is optional (owner, 2026-11-29); a job is posted from its description",
    test: sentence => {
      const plain = sentence.replace(/\bno (short )?videos? (is|are) (required|needed|necessary)\b/gi, "");
      return /\bvideos?\b[^.;]{0,30}\b(is|are)\s+(required|needed|necessary|mandatory)\b/i.test(plain)
        || /\b(required|mandatory)\s+videos?\b/i.test(plain)
        || /\brequired to (post|start|send)\b/i.test(plain)
        || /\b(need|needs|must|have to|has to)\s+(to\s+)?(add|send|upload|film|record|attach)\s+(a|one|your|the)\s+(short\s+)?(phone\s+)?video\b/i.test(plain)
        || /\b(video|recording|filming)\b[^.;]{0,30}\bis the next step\b/i.test(plain)
        || /\b(start|post|begin)\b[^.;]{0,25}\bby (filming|recording|uploading)\b/i.test(plain);
    },
  },
  {
    name: "a simulation for every job",
    says: "a simulation is built when a deployment company asks for one and the job has a video; say so where it is named",
    test: sentence => !onRequest(sentence) && (
      /\b(every|each|all)\s+(posted\s+)?jobs?\b[^.;]{0,40}\bsimulations?\b|\bsimulations?\b[^.;]{0,40}\b(for|of)\s+(every|each|all)\s+(posted\s+)?jobs?\b/i.test(sentence)
      || /\b(we|Blueprint)\s+(will\s+)?(build|builds|make|makes|create|creates)\s+(a|the|your)\s+simulation\b/i.test(sentence)),
  },
];

/** Files no site or company reads, or whose words belong to someone else: the same as `pageWords.guard.test.ts`. */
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
  { file: /^client\/src\/data\/aiRobotReferenceList\.ts$/, why: "the owner's AI-robot reference list, read by the owner only" },
];

/**
 * Recorded statements that break a rule, by the name they are declared under and the version they record. Each keeps
 * its words until the owner approves a new version (`recordedStatements.guard.test.ts`). None does today.
 */
const RECORDED: ReadonlyArray<{ file: string; name: string; version: string }> = [];

/**
 * Sentences on live pages, emails and route messages that break a rule today. They are not reworded here: each is
 * listed so it stays in sight. Reword it and take it off this list (the second test fails while a listed one is gone).
 */
const KNOWN_TODAY: ReadonlyArray<{ file: string; rule: string; sentence: string }> = [
  // The job link email's middle for a row queued before 2026-11-29 (`videoAskedBefore`), still read when it goes.
  { file: "server/utils/taskLifecycleNotifications.ts", rule: "video required", sentence: "A video is required to post your job." },
  // The structured job brief's next step once a scene is ready, shown on the brief review (`TaskBriefReview.tsx`).
  { file: "client/src/lib/siteTaskReadiness.ts", rule: "Blueprint tests robot software", sentence: "Blueprint can run candidate robots and policies against this scene." },
];

type Finding = { file: string; line: number; rule: string; sentence: string };

const sentencesOf = (text: string) => text.replace(/\s+/g, " ").trim().split(/(?<=[.!?])\s+(?=[A-Z"“(])/);
const ruleFindings = (file: string, line: number, text: string): Finding[] =>
  sentencesOf(text).flatMap(sentence => RULES.filter(rule => rule.test(sentence)).map(rule => ({ file, line, rule: rule.name, sentence })));

/** A cheap first look: a string that cannot break any rule is not parsed further. */
const MAYBE = /trial|polic|software|controller|checkpoint|robot|video|required|filming|recording|uploading|simulation/i;

export function pagePhraseFindings(file: string, text = fs.readFileSync(path.join(ROOT, file), "utf8"),
  recorded: ReadonlyArray<{ file: string; name: string }> = RECORDED): Finding[] {
  if (!MAYBE.test(text)) return [];
  return sourceStrings(file, text, value => /\s/.test(value) && MAYBE.test(value) && !isClassNames(value))
    .filter(entry => !recorded.some(row => row.file === file && row.name === entry.name))
    .flatMap(entry => ruleFindings(file, entry.line, entry.value));
}

/** A plain-text file, line by line. */
const textFileFindings = (file: string): Finding[] => fs.readFileSync(path.join(ROOT, file), "utf8").split("\n")
  .flatMap((line, index) => ruleFindings(file, index + 1, line));

/** An HTML page: the text between tags and the attribute values a reader or a search engine shows; not scripts or links. */
function htmlFindings(file: string): Finding[] {
  const source = fs.readFileSync(path.join(ROOT, file), "utf8");
  const body = source.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, match => match.replace(/[^\n]/g, " "));
  return [...body.matchAll(/\b(?:content|title|alt|aria-label|placeholder)="([^"]*)"|>([^<]+)</g)]
    .flatMap(match => ruleFindings(file, source.slice(0, match.index).split("\n").length, match[1] ?? match[2]));
}

const knownBy = (row: { file: string; rule: string; sentence: string }, finding: Finding) =>
  row.file === finding.file && row.rule === finding.rule && finding.sentence.includes(row.sentence);
const isKnown = (finding: Finding) => KNOWN_TODAY.some(row => knownBy(row, finding));

/** What a reader of a failing run needs: the rule, what was found and what to do. */
export function instruction(found: Finding[]): string {
  return [
    "Pages and emails offer no early trial or robot-software test, never say a video is required, and never say a simulation is built for every job. Found:",
    ...found.map(row => `  ${row.file}:${row.line} "${row.sentence}" (${row.rule}: ${RULES.find(rule => rule.name === row.rule)?.says})`),
    `Reword the sentence. If it is a recorded statement that must stay word for word, add it to RECORDED in ${THIS_FILE} with its version; the owner approves new statement wording.`,
  ].join("\n");
}

const PUBLIC_FILES = ["client/public/llms.txt", "client/public/llms-full.txt"];

function allFindings(): Finding[] {
  const files = [...sourceFiles("client/src"), ...sourceFiles("server")].filter(file => !LEFT_OUT_FILES.some(entry => entry.file.test(file)));
  return [...files.flatMap(file => pagePhraseFindings(file)), ...PUBLIC_FILES.flatMap(textFileFindings), ...htmlFindings("client/index.html")];
}

describe("pages and emails offer no early trial, never require a video and never promise a simulation for every job", () => {
  const findings = allFindings();

  it("no string a site or a company reads breaks one of the rules, outside the listed exceptions", () => {
    const found = findings.filter(finding => !isKnown(finding));
    expect(found.length, instruction(found)).toBe(0);
  });

  it("each sentence on the known list is still there: once it is reworded, take it off KNOWN_TODAY", () => {
    for (const row of KNOWN_TODAY) {
      expect(RULES.some(rule => rule.name === row.rule && rule.test(row.sentence)), `${row.file}: "${row.sentence}" breaks ${row.rule}`).toBe(true);
      expect(findings.some(finding => knownBy(row, finding)),
        `${row.file}: "${row.sentence}" is no longer said; take it off KNOWN_TODAY in ${THIS_FILE}`).toBe(true);
    }
  });

  it("catches each rule in a page string, an email string and JSX text, and says what to do", () => {
    const planted: Record<string, string[]> = {
      "early trial": ["Try our early trial with your robot.", "Join the early-trial list."],
      "Blueprint tests robot software": ["Blueprint can test your robot's software in the simulation.", "We will run your policy against the scene.", "This lets you test your robots before a visit."],
      "video required": ["A video is required to post your job.", "You must upload a video of the work area.", "Recording the job is the next step.", "Start your job by filming the work area.", "Send the required video."],
      "a simulation for every job": ["Every job gets a simulation of the site.", "We build a simulation of your site.", "A simulation for every posted job."],
    };
    for (const [rule, sentences] of Object.entries(planted)) {
      for (const sentence of sentences) {
        const probe = [
          `const page = ${JSON.stringify(sentence)};`,
          `const email = (site: string) => \`<p>\${site}: ${sentence}</p>\`;`,
          `export const Card = () => <p>${sentence}</p>;`,
        ].join("\n");
        const found = pagePhraseFindings("client/src/components/site/Probe.tsx", probe);
        expect(found.map(row => [row.line, row.rule]), sentence).toEqual([[1, rule], [2, rule], [3, rule]]);
        expect(instruction(found)).toContain("Reword the sentence.");
      }
    }
  });

  it("lets through a report of an older job's trial, a negation and a simulation built on request", () => {
    for (const sentence of [
      "Our early trial stopped before it finished. We no longer run it.",
      "Early trial (retired)",
      "Blueprint runs no robot software in the simulation; a company can test the downloaded simulation in its own tools.",
      "Blueprint does not test any robot in the simulation.",
      "No video is needed to post a job.",
      "A video is optional.",
      "Blueprint builds a simulation of the site from the video when a deployment company asks for one and the job has a video.",
      "You get this email once for each job whose simulation you asked for.",
    ]) expect(pagePhraseFindings("client/src/components/site/Probe.tsx", `const s = ${JSON.stringify(sentence)};`), sentence).toEqual([]);
  });

  it("does not read code names, keys or log lines", () => {
    const probe = [
      'const key = "early_trial"; const route = "/api/video-required"; const kind = "simulation_for_every_job";',
      'logger.info({}, "A video is required to post your job");',
      "// We build a simulation of your site.",
    ].join("\n");
    expect(pagePhraseFindings("client/src/components/site/Probe.tsx", probe)).toEqual([]);
  });

  it("keeps a recorded statement's words, and only under its declared name", () => {
    const probe = 'export const PLANTED_STATEMENT = "A video is required to post your job.";\nconst other = "A video is required to post your job.";';
    const recorded = [{ file: "client/src/lib/probe.ts", name: "PLANTED_STATEMENT" }];
    expect(pagePhraseFindings("client/src/lib/probe.ts", probe, recorded).map(row => row.line)).toEqual([2]);
  });

  it("each recorded statement it leaves out is still where it says", () => {
    for (const entry of RECORDED) {
      expect(fs.readFileSync(path.join(ROOT, entry.file), "utf8"), `${entry.file} ${entry.name}`).toMatch(new RegExp(`export const ${entry.name}\\b`));
    }
  });
});
