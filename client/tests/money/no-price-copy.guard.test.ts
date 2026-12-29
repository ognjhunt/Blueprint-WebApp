/**
 * Jobs and introductions have no Fullshift price (owner, 2026-11-12).
 * The first-robot result now compares a separate managed service (owner, 2026-12-29).
 * Pin that wording here and the rendered dollar amounts in SetupVideo.test.tsx.
 *
 * The files are found, not listed: every source file under `client/src`, `server/routes` and `server/utils`, and the
 * public text files, less only what no site or company reads (Fullshift's own console, internal routes, Fullshift's
 * own provider spend tracking and model prompts), each with its reason. A new page, email or route is scanned the day
 * it is written. Only the text a reader sees is read (`scripts/qa/visible-text.ts`); what counts as a price is
 * `scripts/qa/price-statements.ts`.
 *
 * Only a named figure or phrase is allowed below, by file, rule and sentence, and each allowance must still
 * match something, so none outlives the sentence it was written for. The built emails are checked in
 * `server/tests/money-emails-no-price.test.ts`.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { OUR_NAMES_PATTERN } from "@/data/brand";

import { PRICE_RULES, priceFindings, sentencesOf } from "../../../scripts/qa/price-statements";
import { visibleTextOf } from "../../../scripts/qa/visible-text";

const ROOT = path.resolve(import.meta.dirname, "../../..");

const SCANNED_TREES = ["client/src", "server/routes", "server/utils"] as const;
const SCANNED_FILES = ["client/index.html", "client/public/llms.txt", "client/public/llms-full.txt"] as const;

/** What no site and no deployment company reads, and why. Internal spend tracking is Fullshift's control, not a price. */
const NOT_READ_BY_SITES_OR_COMPANIES: ReadonlyArray<[RegExp, string]> = [
  [/(?:^|\/)tests?\/|\.test\.tsx?$/, "tests"],
  [/^client\/src\/(?:components\/admin\/|pages\/Admin)/, "Fullshift's own console"],
  [/^server\/routes\/(?:admin|internal|operator)[-\w]*\.ts$/, "admin, operator and Pipeline-to-WebApp routes"],
  [/^server\/utils\/(?:agentCostTelemetry|anthropicPricing|openaiPromptCache)\.ts$/,
    "Fullshift's own provider spend tracking and the internal model prompts"],
];

interface Allowance { file: RegExp; rule: string; sentence: RegExp; reason: string }

const estimateFile = /^client\/src\/components\/site\/RobotEconomics\.tsx$/;
const ALLOWED: readonly Allowance[] = [
  // A private estimate for a customer-owned station. The old posting and
  // introduction flows still cannot quote Fullshift charges or take payment.
  { file: estimateFile, rule: "an amount of money",
    sentence: /^(?:Example \$300\.|Enter \$100–\$500, or zero if included\.)$/,
    reason: "proposed management range and editable midpoint in the private comparison" },
  { file: estimateFile, rule: "a rate", sentence: /^per month for management if a setup qualifies\.$/,
    reason: "monthly management is separate from active station time" },
  { file: estimateFile, rule: "a fee or a price",
    sentence: /^(?:To see what a future setup would need to save, compare your labor cost with Fullshift’s fees\.|covers the monthly fees and upkeep\.)$/,
    reason: "break-even explanations for managed work" },
  { file: estimateFile, rule: "a fee or a price",
    sentence: /^(?:We’ll confirm a full price before you order\.|We need a verified setup to price equipment and installation for this job\.|We still need to price the extras\.)$/,
    reason: "the installation estimate excludes unpriced items and requires confirmation" },
  { file: /^client\/src\/components\/site\/SetupVideo\.tsx$/, rule: "a fee or a price",
    sentence: /^A computer and camera stand still need prices\.$/,
    reason: "these supplier costs are missing from the paired tray setup" },
  { file: /^client\/src\/lib\/taskUpdates\.ts$/, rule: "a fee or a price",
    sentence: /^We’ll email you to review your job, check what might differ at your site and work out a full price\.$/,
    reason: "the deployment request starts a review without taking an order" },
  { file: /^client\/src\/components\/site\/TaskUpdates\.tsx$/, rule: "a fee or a price",
    sentence: /^(?:Maximum service price in dollars|Price unit)$/,
    reason: "optional ceiling the site sets privately for a deployment company's service" },
  { file: /^client\/src\/lib\/taskUpdates\.ts$/, rule: "a fee or a price", sentence: /^Lower price$/,
    reason: "a reason the site might reconsider a deployment company's offer" },
  { file: /^(?:client\/src\/data\/(?:siteTaskQualification|robotTeamQualification)|client\/src\/types\/inbound-request|client\/src\/lib\/structuredIntake|server\/routes\/inbound-request)\.ts$/,
    rule: "an amount of money", sentence: /^(?:Under |Over |[<>])?\$\d+[KM]?(?:\s?[-–]\s?\$\d+[KM])?$/,
    reason: "a budget band the site or the company is asked for: its own budget, not a Fullshift price" },
  // Owner, 2026-12-08 ("i dont want to charge at all yet ... money doesnt need to go through us"): the site's rough budget
  // to get started is one of its quick business questions, four fixed bands. They are the site's own figure for companies
  // to read ("Site's rough budget"), never a Fullshift price: Fullshift charges nothing and no money goes through it.
  { file: /^client\/src\/lib\/jobFacts\.ts$/, rule: "an amount of money",
    sentence: /^(?:Under \$10,000|\$10,000 to \$50,000|\$50,000 to \$250,000|Over \$250,000)$/,
    reason: "the four budget bands of the site's own rough-budget question (`JOB_FACT_CHOICES.budget`): the site's figure, not a Fullshift price" },
  { file: /^client\/src\/components\/site\/TaskFacts\.tsx$/, rule: "a fee or a price",
    sentence: /^Ongoing price target$/,
    reason: "the label for the ongoing figure the site itself typed on an older job, shown to companies; not a Fullshift price (its first-stage price row was dropped, owner-approved K-2)" },
  { file: /^client\/src\/pages\/Terms\w*\.tsx$/, rule: "a fee or a price",
    sentence: /the site and the deployment company agree the physical pilot.{0,30}\bprice\b/i,
    reason: "a pilot's price is agreed between the site and the company; Fullshift states none" },
  { file: /^client\/src\/pages\/Terms\w*\.tsx$/, rule: "an amount of money",
    // Our own name, current or earlier: the current Terms say Fullshift, the frozen ones the name they were agreed under.
    sentence: new RegExp(`^(?:${OUR_NAMES_PATTERN})'s total liability for all claims .* and \\$100\\.$`), reason: "the Terms' liability cap, not a price" },
  { file: /^client\/src\/pages\/Privacy\w*\.tsx$/, rule: "a payment element", sentence: /^Stripe$/,
    reason: "the processor the privacy policy names for payment records made before the free beta" },
  // Owner, 2026-11-23 ("yes build it this way"): an application says how the company charges for its own work, with an
  // optional estimate before a site visit. Its options name the company's way of charging, never a Fullshift price; an
  // estimate's amounts are the company's own numbers, shown only on the site's job page and labelled "not a quote".
  { file: /^client\/src\/lib\/companyResponses\.ts$/, rule: "a rate", sentence: /^Monthly subscription$/,
    reason: "how a deployment company charges for its own work, chosen by the company; not a Fullshift price" },
  { file: /^client\/src\/lib\/companyResponses\.ts$/, rule: "a payment element", sentence: /^Monthly subscription$/,
    reason: "how a deployment company charges for its own work, chosen by the company; not a Fullshift price (payment word)" },
];

function filesUnder(dir: string): string[] {
  return fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap(entry => {
    const relative = `${dir}/${entry.name}`;
    if (entry.isDirectory()) return filesUnder(relative);
    return /\.tsx?$/.test(entry.name) ? [relative] : [];
  });
}

function scannedFiles(): string[] {
  return [...SCANNED_TREES.flatMap(filesUnder), ...SCANNED_FILES]
    .filter(file => !NOT_READ_BY_SITES_OR_COMPANIES.some(([pattern]) => pattern.test(file))).sort();
}

interface Finding { file: string; rule: string; sentence: string }

function findingsIn(files: readonly string[], read: (file: string) => string): Finding[] {
  const findings: Finding[] = [];
  for (const file of files)
    for (const text of visibleTextOf(file, read(file)))
      for (const sentence of sentencesOf(text))
        for (const rule of PRICE_RULES) if (rule.test(sentence)) findings.push({ file, rule: rule.name, sentence });
  return findings;
}

const allowanceFor = (finding: Finding) => ALLOWED.find(allowed => allowed.file.test(finding.file)
  && (allowed.rule === "*" || allowed.rule === finding.rule) && allowed.sentence.test(finding.sentence));

const readFile = (file: string) => fs.readFileSync(path.join(ROOT, file), "utf8");

describe("only approved managed estimates and named allowances on customer surfaces", () => {
  const files = scannedFiles();
  const findings = findingsIn(files, readFile);

  it("finds no price, rate, fee or payment element outside the named allowances", () => {
    const unallowed = findings.filter(finding => !allowanceFor(finding))
      .map(({ file, rule, sentence }) => `${file}: ${rule}: “${sentence}”`);
    expect(unallowed).toEqual([]);
  });

  it("keeps every allowance in use, so none outlives the sentence it was written for", () => {
    const unused = ALLOWED.filter(allowed => !findings.some(finding => allowanceFor(finding) === allowed)).map(({ reason }) => reason);
    expect(unused).toEqual([]);
  });

  it("reads the pages, the job page, every email to a site or a company, and the routes that answer them", () => {
    for (const file of [
      "client/src/components/site/RobotEconomics.tsx", "client/src/components/site/RobotOffer.tsx",
      "client/src/components/site/SetupVideo.tsx", "client/src/lib/taskUpdates.ts",
      "client/src/pages/Home.tsx", "client/src/pages/Partners.tsx", "client/src/pages/Beta.tsx", "client/src/pages/Terms.tsx",
      // The refunds page left with Terms 2026-11-21.1 (/refunds redirects to /terms).
      "client/src/pages/CompanyJob.tsx", "client/src/pages/SelfCaptureUpload.tsx",
      "client/src/components/site/TaskBrowse.tsx",
      "client/src/lib/siteIntroductions.ts", "client/src/lib/companyResponses.ts", "client/src/lib/evaluationPricing.ts",
      // The emails the hand-kept list of `publicClaims.guard.test.ts` did not read (2026-11-19).
      "server/utils/introductionSiteEmail.ts", "server/utils/jobIntroductions.ts", "server/utils/jobAutoSend.ts",
      "server/utils/jobOutcomes.ts", "server/utils/withdrawalCompanyNotice.ts", "server/utils/passwordResetEmail.ts",
      "server/utils/emailLayout.ts", "server/utils/robotTeamAccessEmails.ts", "server/utils/taskLifecycleNotifications.ts",
      "server/routes/site-task-brief.ts", "server/routes/site-worlds.ts", "server/routes/site-content.ts",
      "server/routes/robot-team-access.ts", "server/routes/job-outcomes.ts", "client/public/llms.txt",
    ]) expect(files, file).toContain(file);
  });

  it("still rejects changed prices, charges for introductions and payment fields in the calculator", () => {
    const file = "client/src/components/site/RobotEconomics.tsx";
    for (const copy of ["Example $600.", "Each introduction is $250.", "Pay with your credit card at checkout."]) {
      const found = findingsIn([file], () => `export const LINE = "${copy}";`);
      expect(found.length).toBeGreaterThan(0);
      for (const finding of found) expect(allowanceFor(finding)).toBeUndefined();
    }
    const home = findingsIn(["client/src/pages/Home.tsx"], () => 'export const LINE = "Example $300.";');
    expect(home.length).toBeGreaterThan(0);
    expect(allowanceFor(home[0])).toBeUndefined();
  });

  it("finds a price planted in a file it had not been told about", () => {
    const planted = "export const SUBJECT = \"Meet the company\"; export const BODY = \"Each introduction is $250, billed per month.\";";
    const found = findingsIn(["server/utils/introductionSiteEmail.ts"], () => planted).map(({ rule }) => rule);
    expect(found).toEqual(["an amount of money", "a rate"]);
  });
});

describe("what the detector counts as a price", () => {
  it.each([
    { sentence: "$49/month", rules: ["an amount of money", "a rate"] },
    { sentence: "Each introduction costs USD 30.", rules: ["an amount of money"] },
    { sentence: "Introductions are 20 dollars each.", rules: ["an amount of money"] },
    { sentence: "€5 per lead.", rules: ["an amount of money", "a rate"] },
    { sentence: "Pay with your credit card at checkout.", rules: ["a payment element"] },
    { sentence: "Start your subscription today.", rules: ["a payment element"] },
    { sentence: "Upgrade to the Pro plan for more jobs.", rules: ["a payment element"] },
    { sentence: "Fullshift charges a small fee for each introduction.", rules: ["a fee or a price"] },
    { sentence: "See pricing.", rules: ["a payment element"] },
    { sentence: "It is free: $0.", rules: ["an amount of money"] },
  ])("finds $sentence", ({ sentence, rules }) => {
    expect(priceFindings(sentence).map(finding => finding.split(": ")[0])).toEqual(rules);
  });

  it.each([
    "Free for everyone. Nothing is charged today.",
    "There is no Fullshift fee, invoice or payment step for the site.",
    "The beta has no paid private evaluations, balances, top-ups or checkout.",
    "Blueprint charges no fee for and takes no percentage of any pilot or deployment.",
    "Change your preferences in Settings or unsubscribe below.",
    "One introduction per company; the site presses once for each company it wants to meet.",
    "The robot reaches 1.3 m and lifts 5 kg.",
  ])("leaves %s alone", sentence => {
    expect(priceFindings(sentence)).toEqual([]);
  });
});
