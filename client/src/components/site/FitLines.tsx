import { CircleCheck, CircleHelp } from "lucide-react";
import { OwnStatementCard } from "@/components/site/RecordBlocks";
import { VISIT_CHECKS_HEADING, WHY_IT_FITS_HEADING, sanitizeFitLines, type FitLines } from "@/lib/offerFitLines";

/**
 * "Why it fits" and "What to check on the visit" under an offer's terms (spec 2026-12-09, part D): short plain lists, built
 * by plain code on the server from the fit rule's own checks, nothing that opens or folds and no button. The company's own
 * past-work line, for the site only, sits between them in the "Their own statement" block. Nothing at all when the
 * payload carries no lines (an offer from a server from before, or nothing to show).
 */
export function FitLinesBlock({ lines: raw, pastWork = true }: { lines: FitLines | undefined;
  /** False on the company's own page: a company is never shown a past-work line, whatever a payload carries. */
  pastWork?: boolean }) {
  const lines = sanitizeFitLines(raw);
  if (!lines) return null;
  return <div className="pilot-fit-lines">
    {lines.why.length > 0 && <div className="pilot-fit-group">
      <p className="pilot-fit-heading" aria-hidden="true">{WHY_IT_FITS_HEADING}</p>
      <ul className="pilot-fit-why" aria-label={WHY_IT_FITS_HEADING}>
        {lines.why.map(line => <li key={line}><CircleCheck size={13} aria-hidden="true" />{line}</li>)}
      </ul>
    </div>}
    {pastWork && lines.pastWork && <OwnStatementCard><p className="pilot-fit-claim">{lines.pastWork}</p></OwnStatementCard>}
    {lines.checks.length > 0 && <div className="pilot-fit-group">
      <p className="pilot-fit-heading" aria-hidden="true">{VISIT_CHECKS_HEADING}</p>
      <ul className="pilot-fit-checks" aria-label={VISIT_CHECKS_HEADING}>
        {lines.checks.map(line => <li key={line}><CircleHelp size={13} aria-hidden="true" />{line}</li>)}
      </ul>
    </div>}
  </div>;
}
