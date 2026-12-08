/**
 * Lane A, stress test 2026-11-29: the posting matrix, part 1 (sentences by kind). Each case is one job posted as a guest
 * through the real start form (a typed US city, the country chosen), its quick taps, and what is saved: the sentence as
 * typed, statement 2026-12-08.v10, the kind the sentence is read as and the questions it is asked, the answers as chosen,
 * what the site is told, and the emails queued (dumped to `<evidence>/outbox/`). No company is approved in this run.
 *
 * Kinds: every keyword job type `anonymizedOpportunityDraft` can produce (client/src/types/taskBrowse.ts), "Other"
 * included, each with a plain sentence and a one-to-three-word one, plus the five seeds and sentences with numbers and
 * units. `expectFamily` is the kind a reader gives the sentence; the code's answer is recorded beside it.
 *
 * Run: /home/user/qa-tools/slot --emu -- 'npx playwright test --config playwright.qa-stress.config.ts --trace off --workers=1
 *   --output=/home/user/Blueprint-WebApp/qa-2026-11-29/a/pw-out e2e/qa-stress/qa-a-sentences.spec.ts'
 */
import { test, expect } from "@playwright/test";
import fs from "node:fs/promises";
import path from "node:path";
import { EVIDENCE, postJob, readResults, type JobCase } from "./qa-a-lib";

const RUN = "sentences";
let n = 100;
const guest = (id: string, task: string, expectFamily: string, extra: Partial<JobCase> = {}): JobCase => {
  n++;
  return { id, task, expectFamily, poster: { kind: "guest", email: `site-a-${n}@example.test` }, ip: `10.1.1.${n - 100}`,
    place: { kind: "typed", text: ["Austin, TX", "Columbus, OH", "Reno, NV", "Denver, CO"][n % 4], country: "us" },
    taps: (["first", "skip", "not-sure", "mixed"] as const)[n % 4], ...extra };
};

/** The five seeds the lead named. */
const SEEDS: JobCase[] = [
  guest("seed-palletize", "Stack each sealed carton from the conveyor onto the pallet", "Palletizing", { taps: "first" }),
  guest("seed-mop", "Mop the hard floors in the packing hall every night after the last shift", "Cleaning", { taps: "first" }),
  guest("seed-totes", "Pick up full totes from the returns cart and put them into rack bay 4, about 300 a day", "Material handling", { taps: "first" }),
  guest("seed-press", "Load blanks into the press and take finished parts out", "Machine tending", { taps: "first" }),
  guest("seed-depalletize", "Take each carton off the incoming pallet and put it on the conveyor", "Depalletizing", { taps: "first" }),
];

/** Every keyword type the reading can give, a plain sentence and a very short one. */
const KINDS: JobCase[] = [
  guest("palletizing-short", "Palletize cartons", "Palletizing"),
  guest("depalletizing-short", "Depalletize boxes", "Depalletizing"),
  guest("pallet-handling", "Move empty pallets from the dock to the wrapping station", "Pallet handling"),
  guest("pallet-handling-short", "Wrap pallets", "Pallet handling"),
  guest("material-handling-short", "Move bins", "Material handling"),
  guest("case-packing", "Pack 12 jars into each shipping case", "Case packing"),
  guest("case-packing-short", "Case packing", "Case packing"),
  guest("packaging", "Pack each order into a padded mailer", "Packaging"),
  guest("packaging-short", "Pack orders", "Packaging"),
  guest("machine-tending", "Unload finished parts from the CNC lathe and load the next blank", "Machine tending"),
  guest("machine-tending-short", "CNC tending", "Machine tending"),
  guest("inspection", "Inspect every bottle cap for cracks before it is sealed", "Quality inspection"),
  guest("inspection-short", "Inspect welds", "Quality inspection"),
  guest("cleaning", "Sweep the warehouse aisles every night", "Cleaning"),
  guest("cleaning-short", "Mop floors", "Cleaning"),
  guest("unloading", "Unload the cartons from the back of the truck at the loading bay", "Unloading"),
  guest("unloading-short", "Unload trucks", "Unloading"),
  guest("dishes", "Unload the dishwasher and stack the plates on the shelf", "Dish handling"),
  guest("dishes-short", "Wash dishes", "Dish handling"),
  guest("other", "Water the plants along the front windows every morning", "Other"),
  guest("other-short", "Fold towels", "Other"),
];

/** Numbers and units; the first two put things onto a pallet (palletizing), the last two move things. */
const NUMBERS: JobCase[] = [
  guest("numbers-lb", "Lift 50 lb sacks from the conveyor onto a pallet, 300 a day", "Palletizing", { taps: "first",
    numberAnswer: { value: "50", unit: "lb" } }),
  guest("numbers-kg", "Put each 25 kg bag of flour onto the pallet", "Palletizing", { taps: "first", numberAnswer: { value: "25", unit: "kg" } }),
  guest("numbers-m", "Move 2.5 m steel bars from the rack to the saw", "Material handling", { taps: "first" }),
  guest("numbers-mm", "Place 600 mm panels on the cart, about 300 a day", "Material handling", { taps: "mixed" }),
];

const ALL = [...SEEDS, ...KINDS, ...NUMBERS];

const groups = [SEEDS, KINDS.slice(0, 11), KINDS.slice(11), NUMBERS];
for (const [index, group] of groups.entries()) {
  test(`posting matrix: sentences ${index + 1} (${group.length} jobs)`, async ({ browser, request }) => {
    const missing: string[] = [];
    for (const job of group) {
      const { result, context } = await postJob(browser, request, job, RUN, missing);
      await context.close();
      expect.soft(result.posted, `${job.id}: posted`).toBe(true);
      expect.soft(result.sentenceStoredAsTyped, `${job.id}: sentence stored as typed`).toBe(true);
      expect.soft(result.stored?.statementVersion, `${job.id}: statement`).toBe("2026-12-08.v10");
      expect.soft(result.stored?.region, `${job.id}: region`).toBe("us");
      expect.soft(result.stored?.listingRecord, `${job.id}: listing record`).toBe(true);
      expect.soft(result.family, `${job.id}: kind of "${job.task}"`).toBe(job.expectFamily);
      expect.soft(result.statusFamily, `${job.id}: the page's kind`).toBe(result.family);
      expect.soft(result.tapsOk, `${job.id}: the questions asked are the kind's (${result.tapsAsked?.join(",")})`).toBe(true);
      if (result.answered) expect.soft(result.answersStoredAsChosen, `${job.id}: answers stored as chosen`).toBe(true);
      expect.soft(result.copyProblems, `${job.id}: what the site is told`).toEqual([]);
      // A guest is not proven until it opens the emailed link, and its job is listed all the same (owner, 2026-12-02:
      // "post and done"): posted at the end of the taps.
      expect.soft(result.access, `${job.id}: listing`).toEqual({ listed: true, reason: "no_video_yet" });
      expect.soft(result.postedTitle, `${job.id}: end of the taps`).toBe("Your job is posted.");
      expect.soft(result.outboxKinds, `${job.id}: emails queued`).toContain("task_received");
      expect.soft(result.emailLink, `${job.id}: the emailed link`).toBeTruthy();
      expect.soft(result.pageErrors, `${job.id}: page errors`).toEqual([]);
      if (job.numberAnswer) {
        const facts = result.stored?.jobFacts ?? {};
        expect.soft(facts.maxLoadedWeightKg, `${job.id}: typed weight stored as typed`)
          .toBe(job.numberAnswer.unit === "lb" ? `${job.numberAnswer.value}lb` : job.numberAnswer.value);
      }
    }
    expect(missing, "routes outside the harness").toEqual([]);
  });
}

test.afterAll(async () => {
  const results = await readResults(RUN);
  await fs.writeFile(path.join(EVIDENCE, `matrix-${RUN}.json`), JSON.stringify({ planned: ALL.length, posted: results.filter(r => r.posted).length,
    results: results.map(r => ({ id: r.id, task: r.task, expectFamily: r.expectFamily, family: r.family, statusFamily: r.statusFamily,
      tapsAsked: r.tapsAsked, tapsExpected: r.tapsExpected, answered: r.answered, stored: r.stored, access: r.access,
      postedTitle: r.postedTitle, postedLine: r.postedLine, pageStatus: r.pageStatus, noCompanyCanSee: r.noCompanyCanSee,
      copyProblems: r.copyProblems, outboxKinds: r.outboxKinds, sentenceStoredAsTyped: r.sentenceStoredAsTyped,
      answersStoredAsChosen: r.answersStoredAsChosen, pageErrors: r.pageErrors })) }, null, 2));
});
