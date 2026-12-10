import { CircleCheck } from "lucide-react";
import { VALIDATED_LABEL, type ValidatedAnswer, VALIDATED_VIDEO_WORDS, EMAIL_VERIFIED_WORDS, sanitizeValidatedFacts, validatedLineParts } from "@/lib/jobValidated";

/**
 * The "Validated" line (owner-approved, 2026-11-30): what makes the job real, one short line that wraps on a phone. The
 * one thing Blueprint checked (the poster's email) carries a check once verified ("Poster's email not verified yet"
 * carries none, owner 2026-12-02); every other part is the site's own answer or the job's
 * own fact, said as plainly as its page says it (`client/src/lib/jobValidated.ts`). Nothing when the server sent no facts.
 * `omitVideo`: where a label beside it already says "Video" (a Find jobs card), the line leaves it out, so it is said once.
 * `omitAnswers`: the site's answers (approved, who decides, when) the view already shows in its facts (`answersShownIn`); the line leaves them out.
 */
export function ValidatedLine({ validated, publishedAtIso, className = "", omitVideo = false, omitAnswers }: { validated: unknown;
  publishedAtIso: string | null | undefined; className?: string; omitVideo?: boolean; omitAnswers?: ReadonlySet<ValidatedAnswer> }) {
  const facts = sanitizeValidatedFacts(validated);
  const parts = (facts ? validatedLineParts(facts, publishedAtIso, Date.now(), omitAnswers) : [])
    .filter(part => !(omitVideo && part === VALIDATED_VIDEO_WORDS));
  if (!parts.length) return null;
  return <ul className={`job-validated ${className}`.trim()} aria-label={VALIDATED_LABEL}>
    {parts.map(part => <li key={part}>{part === EMAIL_VERIFIED_WORDS && <CircleCheck size={13} aria-hidden="true" />}{part}</li>)}
  </ul>;
}

export default ValidatedLine;
