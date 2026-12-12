import { describe, expect, it } from "vitest";
import { z } from "zod";
import {
  JOB_BRIEF_CHOICES_MAX, JOB_BRIEF_CHOICES_MIN, JOB_BRIEF_ESTIMATE_FIELDS, JOB_BRIEF_ID, JOB_BRIEF_LABEL_MAX, JOB_BRIEF_QUESTION_MAX,
  JOB_BRIEF_QUOTE_MAX, sanitizeJobBriefRow,
} from "../../src/lib/jobBrief";

/**
 * The row's shape was read with a zod schema until the plain checks replaced it (the library was a third of the site's
 * job page script). The schema as it was, kept here only to show the plain checks accept and fold the same rows.
 */
const oneLine = (max: number) => z.string().transform(text => text.replace(/\s+/g, " ").trim()).pipe(z.string().min(1).max(max));
const formerSchema = z.discriminatedUnion("evidence", [
  z.object({ evidence: z.literal("site_answer"), answer_key: z.string() }),
  z.object({ evidence: z.literal("video_estimate"), estimate_fields: z.array(z.string()).min(1).max(JOB_BRIEF_ESTIMATE_FIELDS.length * 2) }),
  z.object({ evidence: z.literal("site_sentence"), quote: oneLine(JOB_BRIEF_QUOTE_MAX) }),
  z.object({ evidence: z.literal("ask_site"), question: oneLine(JOB_BRIEF_QUESTION_MAX),
    choices: z.array(z.string()).min(JOB_BRIEF_CHOICES_MIN).max(JOB_BRIEF_CHOICES_MAX + 2), why: z.unknown().optional(),
    follow_up: z.unknown().optional() }),
]).and(z.object({ id: z.string().regex(JOB_BRIEF_ID), label: oneLine(JOB_BRIEF_LABEL_MAX) }));

const SENTENCE = "Move the lamp from the round bedside table to the glass shelf on the wall.";
const BASES: Record<string, unknown>[] = [
  { id: "hours", label: "Hours a day", evidence: "site_answer", answer_key: "hours" },
  { id: "lamp_size", label: "Lamp size", evidence: "video_estimate", estimate_fields: ["object_largest_side_m", "object_mass_kg_low"] },
  { id: "table_to_shelf", label: "From table to shelf", evidence: "site_sentence", quote: "the round bedside table" },
  { id: "how_often", label: "How often it is moved", evidence: "ask_site", question: "How often is the lamp moved?",
    choices: ["Once a day", "A few times a day", "Once a week or less"], why: "So a company can plan its runs." },
];
const padded = (length: number) => `  ${"a".repeat(length)} \n`;
const VALUES: unknown[] = [undefined, null, 0, 1, true, "", " ", "\n\t", "x", "Lamp\n  size", "a b", {}, [], ["x"], new Date(0),
  padded(JOB_BRIEF_LABEL_MAX), padded(JOB_BRIEF_LABEL_MAX + 1), "a".repeat(JOB_BRIEF_LABEL_MAX + 1),
  padded(JOB_BRIEF_QUESTION_MAX), padded(JOB_BRIEF_QUESTION_MAX + 1), padded(JOB_BRIEF_QUOTE_MAX), padded(JOB_BRIEF_QUOTE_MAX + 1),
  "site_answer", "video_estimate", "site_sentence", "ask_site", "other", "a".repeat(32), "a".repeat(33), "9lamp", "Lamp", "lamp-size",
  "lamp_size\n", "the  round\nbedside table", "How often\n is it moved?", "hours"];
const LISTS: unknown[] = [[], ["object_largest_side_m"], JOB_BRIEF_ESTIMATE_FIELDS.slice(),
  [...JOB_BRIEF_ESTIMATE_FIELDS, ...JOB_BRIEF_ESTIMATE_FIELDS], [...JOB_BRIEF_ESTIMATE_FIELDS, ...JOB_BRIEF_ESTIMATE_FIELDS, "x"],
  ["Yes", "No"], ["Yes"], ["Yes", 2], ["Yes", null], ["Yes", "No", "Maybe", "Often", "Rarely", "Never"],
  ["Yes", "No", "Maybe", "Often", "Rarely", "Never", "Always", "Sometimes", "Hourly"], [, "Yes", "No"], [, "object_largest_side_m"], "Yes", { 0: "Yes", 1: "No", length: 2 }];

/** Every base row, and every one with a single field set to another value, removed, or with a field it does not have. */
function* candidates(): Generator<unknown> {
  yield* [undefined, null, 0, "row", [], [BASES[0]], new Date(0)];
  for (const base of BASES) {
    yield base;
    yield { ...base, extra: "kept out" };
    for (const key of ["id", "label", "evidence", "answer_key", "estimate_fields", "quote", "question", "choices", "why", "follow_up"]) {
      const { [key]: _removed, ...without } = base;
      yield without;
      for (const value of [...VALUES, ...LISTS]) yield { ...base, [key]: value };
    }
  }
}

describe("a brief row's shape, read by plain checks", () => {
  it("accepts and folds exactly the rows the former schema did", () => {
    let accepted = 0, checked = 0;
    for (const raw of candidates()) {
      checked += 1;
      const former = formerSchema.safeParse(raw);
      for (const context of [{}, { sentence: SENTENCE }]) {
        const now = sanitizeJobBriefRow(raw, context);
        if (!former.success) expect(now, JSON.stringify(raw) ?? String(raw)).toBeNull();
        // What the schema read from the row, given again, is what the plain checks make of the raw row.
        else expect(now, JSON.stringify(raw)).toEqual(sanitizeJobBriefRow(former.data, context));
      }
      if (former.success && sanitizeJobBriefRow(raw)) accepted += 1;
    }
    // The comparison covers rows of every kind that pass, not only refusals.
    expect(checked).toBeGreaterThan(1000);
    expect(accepted).toBeGreaterThan(40);
  });

  it("refuses a row whose choices or estimate fields have a hole, as the schema did", () => {
    const holed = ["Yes", "No"];
    delete (holed as unknown[])[0];
    expect(formerSchema.safeParse({ ...BASES[3], choices: holed }).success).toBe(false);
    expect(sanitizeJobBriefRow({ ...BASES[3], choices: holed })).toBeNull();
    const fields = ["object_mass_kg_low", "object_largest_side_m"];
    delete (fields as unknown[])[0];
    expect(formerSchema.safeParse({ ...BASES[1], estimate_fields: fields }).success).toBe(false);
    expect(sanitizeJobBriefRow({ ...BASES[1], estimate_fields: fields })).toBeNull();
  });
});
