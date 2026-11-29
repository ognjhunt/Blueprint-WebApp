import type { TaskListingDetails } from "@/types/taskBrowse";
/**
 * The approved card's facts, the same on the job library and the workspace opening page. An older record's first-stage
 * facts say "deployment", never "pilot" (owner, 2026-11-28); the stored field names keep their first names.
 */
export function TaskFacts({ details, className = "ms-task-facts", omitRegion = false }: { details: TaskListingDetails; className?: string; omitRegion?: boolean }) {
  const facts: [string, string | undefined][] = [["Objects", details.objects], ["Site", details.siteType], ["Region", omitRegion ? undefined : details.region],
    ["Cycle target", details.cycleTarget], ["Deployment timing", details.pilotTiming],
    [details.pilotPriceStatus === "site_offer" ? "Site's proposed deployment price" : "Target deployment budget", details.pilotBudget],
    ["Deployment conditions", details.pilotConditions], ["Ongoing price target", details.ongoingTarget]];
  return <dl className={className}>{facts.filter(([, value]) => value).map(([label, value]) =>
    <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>;
}
