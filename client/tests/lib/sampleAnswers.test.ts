import { describe, expect, it } from "vitest";
import { adLanding } from "@/lib/adLanding";
import type { AdExample } from "@/lib/campaignTags";
import { HOME_CLIPS } from "@/lib/exampleClips";
import { enoughToCheck, noContactShapes } from "@/lib/jobAdvice";
import { JOB_EXAMPLES, MORE_TYPED_STARTERS, fullerTypedExample, isUntouchedExample, parcelStarter, shelfStarter } from "@/lib/jobExamples";
import { SAMPLE_ANSWERS, sampleForClip, sampleForExample, sampleHeadline, sampleJob, sampleText } from "@/lib/sampleAnswers";
import { jobHeadline } from "@/lib/taskUpdates";

const ads: AdExample[] = ["pack", "pick", "sort", "totes", "fold", "palletize"];
const samples = Object.values(SAMPLE_ANSWERS);

describe("the example answers (owner, 2026-12-28)", () => {
  it("has one for every clip the home and ad pages show", () => {
    const slugs = [...HOME_CLIPS, ...ads.flatMap(ad => adLanding(ad).clips)].map(clip => clip.slug);
    for (const slug of slugs) expect(sampleForClip(slug), slug).toBeDefined();
    expect(sampleForClip("sort-parcels")).toBe(SAMPLE_ANSWERS.parcels);
    expect(sampleForClip("pick-shelves")).toBe(SAMPLE_ANSWERS.pick);
    expect(sampleForClip("pharmacy")).toBeUndefined();
  });

  it("has one for every untouched example, and none for anything else", () => {
    const old = "Pick bagged shirts from shelves and put them in order totes.";
    const expected: [string, keyof typeof SAMPLE_ANSWERS][] = [
      ...JOB_EXAMPLES.map(example => [example.starter, example.key as keyof typeof SAMPLE_ANSWERS] as [string, keyof typeof SAMPLE_ANSWERS]),
      [shelfStarter.starter, "pick"], [parcelStarter.starter, "parcels"],
    ];
    for (const [starter, key] of expected) for (const words of [starter, fullerTypedExample(starter)]) {
      expect(isUntouchedExample(words), words).toBe(true);
      expect(sampleForExample(` ${words} `), words).toBe(SAMPLE_ANSWERS[key]);
    }
    for (const words of [old, old + " We want fewer picking mistakes when sizes look alike."]) {
      expect(isUntouchedExample(words)).toBe(true);
      expect(sampleForExample(words)).toBe(SAMPLE_ANSWERS.pick);
    }
    // The Tab-only sentences keep their own heading and question, and a site's own words are never an example's.
    expect(sampleForExample(fullerTypedExample(MORE_TYPED_STARTERS.pharmacy))).toBeUndefined();
    expect(sampleForExample(shelfStarter.starter + " We do 300.")).toBeUndefined();
    expect(sampleForExample("")).toBeUndefined();
  });

  it("makes each headline the way a real result's is made", () => {
    for (const sample of samples) expect(sampleHeadline(sample)).toBe(jobHeadline({ ...sample.advice, question: null }));
    // The check's own verdicts of 2026-12-28: they differ, and one asks for more.
    expect(Object.fromEntries(Object.entries(SAMPLE_ANSWERS).map(([key, sample]) => [key, sampleHeadline(sample)]))).toEqual({
      pack: "Partly. Placing items in orders looks feasible.",
      fold: "Partly. Folding separated towels looks feasible.",
      palletize: "Yes, stacking sealed cases looks feasible.",
      portion: "Yes, portioning food into trays looks feasible.",
      totes: "We need more detail about your heaviest full totes.",
      sort: "Partly. Sorting clear-cut returns looks feasible.",
      pick: "Partly. Picking accessible boxes looks feasible.",
      parcels: "Partly. Feeding easy-to-separate parcels looks feasible.",
    });
  });

  // The limits our check is given for a scope (`server/agents/job-advice-instructions.ts`).
  it("keeps each headline's scope as short as the check must", () => {
    for (const { advice: { scope } } of samples) {
      expect(scope.split(" ").length, scope).toBeGreaterThanOrEqual(2);
      expect(scope.split(" ").length, scope).toBeLessThanOrEqual(5);
      expect(scope.length, scope).toBeLessThanOrEqual(48);
      expect(scope).toMatch(/^[A-Za-z -]+$/);
    }
  });

  it("holds no price, no company and no figure its own job did not give", () => {
    for (const sample of samples) {
      const answer = `${sampleHeadline(sample)} ${sampleText(sample)}`;
      // The names `server/utils/jobAdvice.ts` screens from a real answer, and the others we know.
      expect(answer).not.toMatch(/\$|Company [A-Z]\b|Fullshift|\b(?:Ultra|Tutor|Weave|Chef|Cobot|Dyna|Avatar|OpenAI)\b/);
      for (const figure of answer.match(/\d+/g) ?? []) expect(sampleJob(sample)).toContain(figure);
    }
  });

  it("describes each job in words the check would take", () => {
    for (const sample of samples) {
      expect(sampleJob(sample)).toBe(`${sample.work} ${sample.volume} ${sample.exceptions}`);
      expect(noContactShapes(sampleJob(sample))).toBe(true);
      expect(enoughToCheck(sampleJob(sample))).toBe(true);
    }
  });

  it("is where the ad pages read their three cards, so no sentence is written twice", () => {
    for (const ad of ads) {
      const sample = SAMPLE_ANSWERS[ad === "sort" ? "parcels" : ad];
      expect(adLanding(ad).cards.map(card => card.line)).toEqual([sample.work, sample.volume, sample.exceptions]);
    }
  });
});
