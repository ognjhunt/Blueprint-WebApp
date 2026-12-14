/**
 * What the site would be open to if a company looks like a good fit (design 2026-12-14, 10): several answers, so not a
 * job fact (one answer each, `jobFacts.ts`). Stored the way the robot preference is (`robotPreference.ts`): its own field
 * on the job's record (`open_to`), a closed list of codes each once in the form's order, and its own save
 * (`POST /api/job-facts/:token/open-to`). "Just exploring for now" stands alone: choosing it clears the others, and
 * choosing any other clears it.
 *
 * Asked after posting on the quick questions' second screen, with where else the job is done, skippable like the rest, and
 * shown and changed on the job page. Approved companies read it with the site's business answers ("Open to: A
 * conversation, A visit to our site"). Never on a public page, never read from the description, never in the job's brief.
 */

/** The field on the job's record (`inboundRequests/{id}`). */
export const OPEN_TO_FIELD = "open_to";

export const OPEN_TO_QUESTION = "If a company looks like a good fit, what would you be open to?";
export const OPEN_TO_CHOICES = [
  { code: "conversation", label: "A conversation" },
  { code: "demonstration", label: "A demonstration" },
  { code: "site_visit", label: "A visit to our site" },
  { code: "trial", label: "Trying a robot here" },
  { code: "exploring", label: "Just exploring for now" },
] as const;
export type OpenToCode = (typeof OPEN_TO_CHOICES)[number]["code"];
const OPEN_TO_CODES: readonly string[] = OPEN_TO_CHOICES.map(choice => choice.code);
/** The answer that stands alone. */
export const OPEN_TO_ALONE: OpenToCode = "exploring";

/** How a company reads it, and the site's page says it. */
export const OPEN_TO_LABEL = "Open to";
export const OPEN_TO_SAVE = "Save";
export const OPEN_TO_SAVED = "Saved.";
export const OPEN_TO_NOT_SAVED = "Your answer could not be saved. Try again shortly.";

const isOpenToCode = (value: unknown): value is OpenToCode => typeof value === "string" && OPEN_TO_CODES.includes(value);
const inFormOrder = (codes: readonly OpenToCode[]): OpenToCode[] =>
  OPEN_TO_CHOICES.map(choice => choice.code).filter(code => codes.includes(code));

/**
 * An answer as a form or a route sends it: the codes in the form's order, or null for anything else (not a list, a code not
 * in the list, a code twice, "Just exploring for now" beside another), which the route refuses. An empty list is no answer.
 */
export function parseOpenTo(value: unknown): OpenToCode[] | null {
  if (!Array.isArray(value) || value.length > OPEN_TO_CODES.length || !value.every(isOpenToCode) || new Set(value).size !== value.length)
    return null;
  if (value.includes(OPEN_TO_ALONE) && value.length > 1) return null;
  return inFormOrder(value);
}

/** The answer a job's record holds: well-formed codes only; none, or a list the form could not have sent, is no answer. */
export function openToOf(record: Record<string, unknown> | null | undefined): OpenToCode[] {
  return parseOpenTo(record?.[OPEN_TO_FIELD]) ?? [];
}

/** The next answer after a press: "Just exploring for now" clears the others, any other clears it; pressed again, off. */
export function nextOpenTo(current: readonly OpenToCode[], pressed: OpenToCode): OpenToCode[] {
  if (current.includes(pressed)) return current.filter(code => code !== pressed);
  if (pressed === OPEN_TO_ALONE) return [OPEN_TO_ALONE];
  return inFormOrder([...current.filter(code => code !== OPEN_TO_ALONE), pressed]);
}

/** The answer as a company reads it: "Open to: A conversation, A visit to our site". Null when the site gave none. */
export function openToFact(value: unknown): { label: string; value: string } | null {
  const codes = Array.isArray(value) ? parseOpenTo(value) ?? [] : [];
  if (!codes.length) return null;
  return { label: OPEN_TO_LABEL, value: codes.map(code => OPEN_TO_CHOICES.find(choice => choice.code === code)!.label).join(", ") };
}
