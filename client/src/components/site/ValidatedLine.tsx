import { CircleCheck } from "lucide-react";
import { VALIDATED_LABEL, EMAIL_VERIFIED_WORDS, sanitizeValidatedFacts, validatedLineParts } from "@/lib/jobValidated";

/**
 * The "Validated" line (owner-approved, 2026-11-30): what makes the job real, one short line that wraps on a phone. The
 * one thing Blueprint checked (the poster's email) carries a check; every other part is the site's own answer or the job's
 * own fact, said as plainly as its page says it (`client/src/lib/jobValidated.ts`). Nothing when the server sent no facts.
 */
export function ValidatedLine({ validated, publishedAtIso, className = "" }: { validated: unknown; publishedAtIso: string | null | undefined;
  className?: string }) {
  const facts = sanitizeValidatedFacts(validated);
  const parts = facts ? validatedLineParts(facts, publishedAtIso, Date.now()) : [];
  if (!parts.length) return null;
  return <ul className={`job-validated ${className}`.trim()} aria-label={VALIDATED_LABEL}>
    {parts.map(part => <li key={part}>{part === EMAIL_VERIFIED_WORDS && <CircleCheck size={13} aria-hidden="true" />}{part}</li>)}
  </ul>;
}

export default ValidatedLine;
