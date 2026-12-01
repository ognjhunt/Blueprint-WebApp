import type { TaskListingDetails } from "@/types/taskBrowse";
/**
 * The approved card's facts, the same on the job library and the workspace opening page. An older record's first-stage
 * facts say "deployment", never "pilot" (owner, 2026-11-28); the stored field names keep their first names. The site's own
 * first-stage price or budget (`pilotBudget`) is stored but not shown: no price is stated anywhere (owner-approved, stress
 * test 2026-11-29, K-2).
 */
export function taskFactEntries(details: TaskListingDetails, omitRegion = false): Array<[label: string, value: string]> {
  const facts: [string, string | undefined][] = [["Objects", details.objects], ["Site", details.siteType], ["Region", omitRegion ? undefined : details.region],
    ["Cycle target", details.cycleTarget], ["Deployment timing", details.pilotTiming],
    ["Deployment conditions", details.pilotConditions], ["Ongoing price target", details.ongoingTarget]];
  return facts.filter((fact): fact is [string, string] => Boolean(fact[1]));
}

export function TaskFacts({ details, className = "ms-task-facts", omitRegion = false }: { details: TaskListingDetails; className?: string; omitRegion?: boolean }) {
  return <dl className={className}>{taskFactEntries(details, omitRegion).map(([label, value]) =>
    <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}
