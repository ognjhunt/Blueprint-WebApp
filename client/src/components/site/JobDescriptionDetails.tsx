import type { JobDescriptionDetail } from "@/lib/jobDescriptionParts";

/**
 * The labelled answers a site gave under its description (`jobDescriptionParts`), as a list of label and answer, so a
 * label never reads as part of the site's own words. Whole on a job page; `compact` is one line per answer, cut with an
 * ellipsis, for a card in a list. Nothing is drawn when there are no answers.
 */
export function JobDescriptionDetails({ details, compact = false, className }: { details: readonly JobDescriptionDetail[]; compact?: boolean;
  className?: string }) {
  if (!details.length) return null;
  return <dl className={["job-description-details", compact ? "job-description-details-compact" : "", className ?? ""].filter(Boolean).join(" ")}>
    {details.map(({ label, answer }, index) => <div key={`${index}-${label}`}><dt>{label}</dt><dd title={compact ? answer : undefined}>{answer}</dd></div>)}
  </dl>;
}
