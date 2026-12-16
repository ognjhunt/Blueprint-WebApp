import { useState, type ReactNode } from "react";
import { PAST_WORK_SHOWN_FIRST, howLongWords, showAllLine } from "@/lib/pastDeployments";
import { CalendarDays, ExternalLink, MapPin } from "lucide-react";
import { DEPLOYMENTS_AGREED_HEADING, agreedMonthInWords, markWords, type DeploymentHistory } from "@/lib/finalTerms";
import { CompanyMark } from "@/components/site/CompanyMark";
import { RobotDrawing } from "@/components/site/RobotDrawing";
import { JobDrawing } from "@/components/site/TaskThumbnail";
import {
  ActionCard, HowToRead, IdentityBand, OwnStatementCard, RecordNumber, RecordPanel, SectionHeading, StatusChip, TermsSheet, countText,
  type BlockKind,
} from "@/components/site/RecordBlocks";
import { offerJobTypeDrawing } from "@/lib/jobDrawings";
import { websiteHost } from "@/lib/companyMark";
import { MIN_ANSWERS_SHOWN, type CountOf } from "@/lib/deploymentRecord";
import { STANDS_BEHIND_HEADING, STANDS_BEHIND_NOTE, standsBehindRows } from "@/lib/standsBehind";
import {
  APPROVED_LINE, COMPANY_RECORD_HEADING, COMPANY_RECORD_NOTE, DOMAIN_CHECKED_LINE, ON_BLUEPRINT_NOTE, PAST_WORK_LINK_LABEL, ROBOT_KIND_LABELS,
  ROBOT_MODELS_LABEL, robotKindsShown, STAT_JOBS_LABEL, STAT_ROBOTS_LABEL, STAT_WHERE_LABEL, THEIR_WORK_CLAIM, THEIR_WORK_HEADING,
  THEIR_WORK_NONE, WHAT_THEY_DO_HEADING, firstFew, jobKindLabel, statesShort,
  type CompanyProfileView, type CompanyRecord, type OnBlueprintCounts,
} from "@/lib/companyProfiles";
// Its styles come with it: the job page downloads it on its own when it first shows it (`jobPageLaterSections.ts`).
import "./jobListStyles";

export const NOT_STATED = "Not stated";

/* The page's own words (spec 2026-12-09, "Company profile"). */
export const COMPANY_RECORD_SUBTITLE = "What Fullshift recorded from what this company and sites pressed.";
export const STANDS_BEHIND_SUBTITLE = "What this company says about itself.";
export const WHAT_THEY_DO_SUBTITLE = "The jobs it takes and the robots it uses, as the company lists them.";
export const THEIR_WORK_SUBTITLE = "Work the company describes, in its own words.";
export const OFFER_HEADING = "Their deployment offer";
export const OFFER_SUBTITLE = "The terms it offers for a job like yours.";
export const RECORD_LABELS = { meetings: "Meetings agreed", visits: "Site visits", deployments: "Deployments agreed",
  reachedWorking: "Reached \"Doing the job\"", workingPast90: "Working past 90 days", finishedAsAgreed: "Finished as agreed",
  stoppedEarly: "Stopped early", successRuleMet: "Success rule met", wouldWorkAgain: "Sites would work with them again" } as const;
export const ANSWERS_PENDING = `Shown once ${MIN_ANSWERS_SHOWN} sites have answered.`;
export const typicalDaysLine = (days: number) => `Typically working ${days} ${days === 1 ? "day" : "days"} after terms are agreed`;

/** A count of sites' answers: "n of m", or the line that says when it will be shown. */
function AnswerCount({ count, label }: { count: CountOf | undefined; label: string }) {
  const text = countText(count);
  return text ? <RecordNumber value={text} label={label} size="small" />
    : <div className="rb-number rb-number-small rb-number-pending"><span className="rb-label">{label}</span><span className="rb-pending">{ANSWERS_PENDING}</span></div>;
}

/** One deployment agreed on Fullshift: today's line (kind, length, robots, month agreed, latest mark), its status and what each side recorded. */
function DeploymentItem({ item, company }: { item: DeploymentHistory["items"][number]; company: string }) {
  return <li>
    <div>
      <p className="rb-dep-title">{item.kind ? jobKindLabel(item.kind) : "A job"}</p>
      <p className="rb-dep-meta">{item.weeks} {item.weeks === 1 ? "week" : "weeks"} · {item.robots} {item.robots === 1 ? "robot" : "robots"}
{" · "}{agreedMonthInWords(item.agreedMonth)}</p>
      {item.latestMark && <p className="rb-dep-meta">{markWords(item.latestMark, company, "public")}</p>}
    </div>
    <StatusChip status={item.status} />
    {item.recorded.length > 0 && <ul className="rb-dep-recorded">{item.recorded.map(line => <li key={line}>{line}</li>)}</ul>}
  </li>;
}

/**
 * "Track record on Fullshift" (spec 2026-12-09): one block in place of "On Fullshift" and "Deployments agreed on
 * Fullshift". With the record the server counted, its nine numbers and the deployments; without it (a payload from before
 * it, or a read that failed), only the three numbers "On Fullshift" gave and the deployments when sent. Never a zero that
 * was not counted.
 */
function TrackRecord({ record, counts, history, company, Sub }: { record?: CompanyRecord; counts?: OnBlueprintCounts;
  history?: DeploymentHistory; company: string; Sub: "h2" | "h3" }) {
  const headline = record ? [record.meetings, record.visits, record.deployments]
    : counts ? [counts.introductions, counts.visits, counts.deployments] : null;
  // Nothing counted and no deployment to list: no panel at all.
  if (!headline && !history?.items.length) return null;
  // Without the record, the meetings and visits are "On Fullshift"'s, and the deployments as sites marked them.
  const note = record ? COMPANY_RECORD_NOTE : history ? `${ON_BLUEPRINT_NOTE} ${COMPANY_RECORD_NOTE}` : ON_BLUEPRINT_NOTE;
  return <section className="cp-section" aria-labelledby="cp-record">
    <SectionHeading id="cp-record" as={Sub} title={COMPANY_RECORD_HEADING} subtitle={COMPANY_RECORD_SUBTITLE} />
    <RecordPanel note={note}>
      {headline && <ul className="rb-numbers">
        {([RECORD_LABELS.meetings, RECORD_LABELS.visits, RECORD_LABELS.deployments] as const).map((label, index) =>
          <li key={label}><RecordNumber value={String(headline[index])} label={label} /></li>)}
      </ul>}
      {record && <ul className="rb-numbers rb-numbers-small">
        {(["reachedWorking", "workingPast90", "finishedAsAgreed", "stoppedEarly"] as const).map(key =>
          <li key={key}><RecordNumber value={String(record[key])} label={RECORD_LABELS[key]} size="small" /></li>)}
      </ul>}
      {record?.typicalDaysToWorking !== undefined && <p className="rb-typical">{typicalDaysLine(record.typicalDaysToWorking)}</p>}
      {record && <ul className="rb-numbers rb-numbers-answers">
        <li><AnswerCount count={record.successRuleMet} label={RECORD_LABELS.successRuleMet} /></li>
        <li><AnswerCount count={record.wouldWorkAgain} label={RECORD_LABELS.wouldWorkAgain} /></li>
      </ul>}
      {history && history.items.length > 0 && <ul className="rb-deployments" aria-label={DEPLOYMENTS_AGREED_HEADING}>
        {history.items.map((item, index) => <DeploymentItem key={`${item.agreedMonth}-${index}`} item={item} company={company} />)}
      </ul>}
    </RecordPanel>
  </section>;
}

/**
 * A deployment company's page (spec 10; rebuilt from the block types, spec 2026-12-09 "Company profile"), top to bottom:
 * the identity band (mark, name, website, the checked lines, the jobs it takes and where it works), how to read the page,
 * the track record Fullshift recorded, the company's own statements on insurance, safety, repairs and cameras, what it does
 * and the robots it uses, its own past work, and its deployment offer (a site's view only); one button in its own card
 * that stays in view (`action`).
 *
 * `terms`: the offer's terms exactly as the site's card shows them, only on the page a site whose job fits opens. A
 * company not listed under the statement that says so (`profile.listed` false) has its band only, then the terms.
 */
export function CompanyProfile({ profile, terms, action, headingLevel = 1 }: { profile: CompanyProfileView; terms?: ReactNode;
  action: ReactNode; headingLevel?: 1 | 2 }) {
  const Heading = headingLevel === 1 ? "h1" : "h2";
  const Sub = headingLevel === 1 ? "h2" : "h3";
  const jobs = firstFew(profile.kinds ?? [], 3);
  const robots = profile.robots;
  const legend: BlockKind[] = terms ? ["record", "claim", "terms"] : ["record", "claim"];
  const offer = terms ? <TermsSheet><div className="cp-terms-body">{terms}</div></TermsSheet> : null;
  // Up to 20 past deployments (owner, 2026-12-16): the first six, then "Show all N". A printed page shows them all.
  const [allWork, setAllWork] = useState(false);
  const pastWork = profile.pastWork ?? [];
  return <article className={`cp${profile.listed ? "" : " cp-short"}`} aria-labelledby="cp-name">
    <div className="cp-main">
      <IdentityBand as={Heading} titleId="cp-name" title={profile.name}
        mark={<CompanyMark name={profile.name} size={64} src={profile.markUrl ?? null} />}
        lines={profile.website ? <a className="cp-website" href={profile.website} target="_blank" rel="noreferrer noopener">
          {websiteHost(profile.website)}<ExternalLink size={13} aria-hidden="true" /></a> : undefined}
        badges={[APPROVED_LINE, ...(profile.domainChecked ? [DOMAIN_CHECKED_LINE] : [])]}>
        {profile.listed && <dl className="rb-band-facts">
          <div>
            <dt>{STAT_JOBS_LABEL}</dt>
            <dd><ul className="cp-chips" aria-label={STAT_JOBS_LABEL}>{jobs.items.map(kind => <li key={kind}>{jobKindLabel(kind)}</li>)}
              {jobs.more > 0 && <li className="cp-chip-more">+{jobs.more}</li>}</ul></dd>
          </div>
          <div>
            <dt>{STAT_WHERE_LABEL}</dt>
            <dd className="cp-where"><MapPin size={15} aria-hidden="true" />{statesShort(profile.states ?? "all_us")}</dd>
          </div>
        </dl>}
      </IdentityBand>
      {!profile.listed && offer}
      {profile.listed && <>
        <HowToRead kinds={legend} />
        <TrackRecord record={profile.record} counts={profile.onBlueprint} history={profile.deployments} company={profile.name} Sub={Sub} />
        <section className="cp-section" aria-labelledby="cp-stands">
          <SectionHeading id="cp-stands" as={Sub} title={STANDS_BEHIND_HEADING} subtitle={STANDS_BEHIND_SUBTITLE} />
          <OwnStatementCard note={STANDS_BEHIND_NOTE}>
            <dl className="rb-claim-rows">{standsBehindRows(profile.standsBehind).map(row => <div key={row.label}>
              <dt>{row.label}</dt><dd className={row.stated ? undefined : "rb-not-stated"}>{row.value}</dd></div>)}</dl>
          </OwnStatementCard>
        </section>
        <section className="cp-section" aria-labelledby="cp-what">
          <SectionHeading id="cp-what" as={Sub} title={WHAT_THEY_DO_HEADING} subtitle={WHAT_THEY_DO_SUBTITLE} />
          <ul className="cp-kinds">{(profile.kinds ?? []).map(kind => <li key={kind}><JobDrawing kind={offerJobTypeDrawing(kind)} /><span>{jobKindLabel(kind)}</span></li>)}</ul>
          <div className="cp-robots-row">
            <p className="cp-robots-label">{STAT_ROBOTS_LABEL}</p>
            {robots?.kinds.length ? <ul className="cp-robots" aria-label={STAT_ROBOTS_LABEL}>
              {robotKindsShown(robots.kinds).map(kind => <li key={kind}><RobotDrawing kind={kind} /></li>)}</ul> : <p className="cp-quiet">{NOT_STATED}</p>}
          </div>
          {robots && robots.models.length > 0 && <p className="cp-models"><span>{ROBOT_MODELS_LABEL}</span>{robots.models.join(" · ")}</p>}
        </section>
        <section className="cp-section" aria-labelledby="cp-work">
          <SectionHeading id="cp-work" as={Sub} title={THEIR_WORK_HEADING} subtitle={THEIR_WORK_SUBTITLE} />
          <OwnStatementCard note={THEIR_WORK_CLAIM}>
            {pastWork.length ? <ul id="cp-work-list" className={`cp-work${allWork ? " is-all" : ""}`}>
              {pastWork.map((entry, index) => <li key={`${entry.year}-${index}`}
                className={index >= PAST_WORK_SHOWN_FIRST ? "cp-work-extra" : undefined}>
                <JobDrawing kind={offerJobTypeDrawing(entry.kind)} />
                <div className="cp-work-body">
                  <p className="cp-work-meta"><strong>{jobKindLabel(entry.kind)}</strong>
                    <span><CalendarDays size={13} aria-hidden="true" />{entry.year}</span></p>
                  {howLongWords(entry) && <p className="cp-work-how-long">{howLongWords(entry)}</p>}
                  <p className="cp-work-line">{entry.line}</p>
                  <p className="cp-work-robot"><RobotDrawing kind={entry.robot} label={false} />{ROBOT_KIND_LABELS[entry.robot]}</p>
                  {entry.url && <a className="cp-work-link" href={entry.url} target="_blank" rel="noreferrer noopener">
                    {PAST_WORK_LINK_LABEL}<ExternalLink size={12} aria-hidden="true" /></a>}
                </div>
              </li>)}
            </ul> : <p className="cp-quiet cp-work-none">{THEIR_WORK_NONE}</p>}
            {pastWork.length > PAST_WORK_SHOWN_FIRST && !allWork && <button type="button" className="cp-work-all" aria-controls="cp-work-list"
              aria-expanded={false} onClick={() => setAllWork(true)}>{showAllLine(pastWork.length)}</button>}
          </OwnStatementCard>
        </section>
        {offer && <section className="cp-section" aria-labelledby="cp-offer">
          <SectionHeading id="cp-offer" as={Sub} title={OFFER_HEADING} subtitle={OFFER_SUBTITLE} />
          {offer}
        </section>}
      </>}
    </div>
    {/* Its own page: an aside at the top level. Inside the dialog over a job page (`headingLevel` 2) a group, since a
        complementary landmark belongs at the top level (stress test H-27, axe landmark-complementary-is-top-level). */}
    {headingLevel === 1 ? <aside className="cp-action" aria-label="Next step"><ActionCard>{action}</ActionCard></aside>
      : <div className="cp-action" role="group" aria-label="Next step"><ActionCard>{action}</ActionCard></div>}
  </article>;
}

export default CompanyProfile;
