import { ChevronDown, FileText } from "lucide-react";
import {
  PILOT_SHEET_DONE_LABEL, PILOT_SHEET_FOOTER, PILOT_SHEET_HEADING, PILOT_SHEET_NOT_STATED, PILOT_SHEET_SENTENCE_LABEL,
  PILOT_SHEET_TERMS_LABEL, type PilotSheet as PilotSheetView,
} from "@/lib/pilotOffers";
import { PilotTerms } from "@/components/site/PilotTerms";

/**
 * The pilot sheet (owner, 2026-11-28), on both sides' pages after an introduction made from a pilot request: the site's
 * sentence for the job, its "what counts as done" (or "Not stated"), and the company's pilot terms as of the request, in
 * words both sides can read ("Site pays"). A summary only: no signature, no acceptance, no new statement. Folded, closed
 * until opened, under its heading (owner, 2026-11-28: fewer words on the page).
 */
export function PilotSheet({ sheet }: { sheet: PilotSheetView }) {
  return <details className="pilot-sheet" aria-label={PILOT_SHEET_HEADING}>
    <summary><FileText size={15} aria-hidden="true" />{PILOT_SHEET_HEADING}<ChevronDown size={14} aria-hidden="true" className="pilot-sheet-chevron" /></summary>
    <dl className="pilot-sheet-words">
      <div><dt>{PILOT_SHEET_SENTENCE_LABEL}</dt><dd>{sheet.sentence.trim() ? `“${sheet.sentence.trim()}”` : PILOT_SHEET_NOT_STATED}</dd></div>
      <div><dt>{PILOT_SHEET_DONE_LABEL}</dt><dd>{sheet.done ? `“${sheet.done}”` : PILOT_SHEET_NOT_STATED}</dd></div>
    </dl>
    <p className="pilot-sheet-terms-label">{PILOT_SHEET_TERMS_LABEL}</p>
    <PilotTerms terms={sheet.terms} reader="both" label={PILOT_SHEET_TERMS_LABEL} />
    <p className="pilot-sheet-footer">{PILOT_SHEET_FOOTER}</p>
  </details>;
}

export default PilotSheet;
