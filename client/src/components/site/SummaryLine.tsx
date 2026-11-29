import { ArrowDownToLine, ArrowRight, ArrowUpFromLine, Hand, Package, Sparkles, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { SUMMARY_LINE_SLOTS, jobSummaryPlainText, type JobSummaryFields } from "@/lib/jobSummaryLine";

const SLOT_ICONS: Readonly<Record<keyof JobSummaryFields, LucideIcon>> = { action: Hand, item: Package, from: ArrowUpFromLine, to: ArrowDownToLine };

/**
 * The job's summary line as four chips with icons (owner, 2026-11-29: "NOT lots of text hard to follow - more
 * visuals/icons"; `client/src/lib/jobSummaryLine.ts`): what is done, to what, from where, to where, with an arrow between
 * the last two when both exist. A quiet label above says whose it is. A screen reader hears it as one sentence. It is
 * always shown beside the site's own words, never in their place: the caller shows them as before.
 */
export function SummaryLine({ fields, label, compact = false, children }: { fields: JobSummaryFields; label: string; compact?: boolean;
  children?: ReactNode }) {
  const plain = jobSummaryPlainText(fields);
  const chip = (slot: keyof JobSummaryFields) => {
    const value = fields[slot];
    if (!value) return null;
    const Icon = SLOT_ICONS[slot];
    return <span className={`summary-line-chip summary-line-chip-${slot}`} title={SUMMARY_LINE_SLOTS[slot]}>
      <Icon size={compact ? 14 : 16} aria-hidden="true" /><span>{value}</span></span>;
  };
  return <div className={`summary-line${compact ? " summary-line-compact" : ""}`} role="group" aria-label={label}>
    <p className="summary-line-label" aria-hidden="true"><Sparkles size={12} aria-hidden="true" />{label}</p>
    <p className="sr-only">{plain}</p>
    <ul className="summary-line-chips" aria-hidden="true">
      <li>{chip("action")}</li>
      <li>{chip("item")}</li>
      {/* Where from and where to stay together, so a narrow screen never starts a line with the arrow. */}
      {(fields.from || fields.to) && <li className="summary-line-route">
        {chip("from")}
        {fields.from && fields.to && <span className="summary-line-arrow"><ArrowRight size={compact ? 14 : 16} /></span>}
        {chip("to")}
      </li>}
    </ul>
    {children}
  </div>;
}
