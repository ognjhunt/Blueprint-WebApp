/**
 * "This kind of job today" (owner, 2026-12-06: "a first look for every job"): on the site's own page of a described job
 * whose kind is known, what is publicly known today about companies that deploy AI robots doing that kind of job at a
 * customer's site. Static, sourced data (`client/src/data/jobKindToday.ts`) and fixed sentences: no model call, no email,
 * nothing written. It stays with the site: no company page, job packet, PDF summary or Pipeline payload carries it.
 *
 * Two variants behind `JOB_KIND_TODAY_VARIANT`, for the owner to choose between: `count_only` (the default) names no
 * company, only the sentence and the count; `named` lists the examples by company name with what each says and "own site"
 * or "press report" beside it, as plain text with no link out. Naming outside companies on a site's page is the owner's
 * call, and a named company can simply be contacted directly.
 */
import { JobSection } from "@/components/site/JobPage";
import { JOB_KIND_TODAY_CHECKED, jobKindTodayOf, type JobKindTodayBasis, type JobKindTodayState } from "@/data/jobKindToday";
import type { OfferJobType } from "@/lib/pilotOffers";

export type JobKindTodayVariant = "count_only" | "named";
/** Which variant the site's page shows. `count_only`: no company named; `named`: the examples by company name. */
export const JOB_KIND_TODAY_VARIANT: JobKindTodayVariant = "count_only";

export const JOB_KIND_TODAY_HEADING = "This kind of job today";
// One is written as a word ("We found one."), which reads better than "We found 1."; other counts stay as digits.
export const jobKindTodayAtSites = (count: number) => "Companies that deploy AI robots say on their own websites that their "
  + `robots do this kind of job at customer sites today. We found ${count === 1 ? "one" : count}.`;
export const JOB_KIND_TODAY_REPORTED = "Robots doing this kind of job at a customer site have been reported, but we found no "
  + "company saying so on its own website.";
// The brief's words were "a company that deploys AI robots"; the wording guard allows "AI robot" only inside "companies
// that deploy AI robots" (`publicClaims.guard.test.ts`), so it says "companies".
export const JOB_KIND_TODAY_NONE = "We have not found companies that deploy AI robots doing this kind of job at a customer "
  + "site yet.";
export const jobKindTodaySource = (date: string) => `From public sources, checked ${date}. These are not companies on `
  + "Blueprint, and this is not a promise that one will take your job.";
export const JOB_KIND_TODAY_BASIS_LABELS: Readonly<Record<JobKindTodayBasis, string>> = {
  own_site: "own site", press_report: "press report",
};

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November",
  "December"];
/** "2026-12-06" as "December 6, 2026", the same in every browser. */
export function checkedDateInWords(iso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return iso;
  return `${MONTHS[Number(match[2]) - 1]} ${Number(match[3])}, ${match[1]}`;
}

function stateSentence(state: JobKindTodayState, count: number): string {
  return state === "at_sites_today" ? jobKindTodayAtSites(count) : state === "reported" ? JOB_KIND_TODAY_REPORTED : JOB_KIND_TODAY_NONE;
}

/** The block, or nothing when the job's kind is unknown or "Other". */
export function JobKindToday({ kind, variant = JOB_KIND_TODAY_VARIANT }: { kind: OfferJobType | null | undefined;
  variant?: JobKindTodayVariant }) {
  const entry = jobKindTodayOf(kind);
  if (!entry) return null;
  const count = entry.examples.filter(example => example.basis === "own_site").length;
  const named = variant === "named" && entry.examples.length > 0;
  return <JobSection id="site-job-kind-today" title={JOB_KIND_TODAY_HEADING} className="site-kind-today">
    <div className="jp-card" data-testid="job-kind-today" data-variant={variant}>
      <p className="site-kind-today-line">{stateSentence(entry.state, count)}</p>
      {named && <ul className="site-kind-today-examples">
        {entry.examples.map(example => <li key={`${example.company}|${example.source}`}>
          <strong>{example.company}</strong>
          <span className="site-kind-today-basis">{JOB_KIND_TODAY_BASIS_LABELS[example.basis]}</span>
          <span className="site-kind-today-says">{example.line}</span>
        </li>)}
      </ul>}
    </div>
    <p className="bare-helper jp-section-note">{jobKindTodaySource(checkedDateInWords(JOB_KIND_TODAY_CHECKED))}</p>
  </JobSection>;
}
