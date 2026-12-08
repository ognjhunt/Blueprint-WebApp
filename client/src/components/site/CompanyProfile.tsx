import type { ReactNode } from "react";
import { CalendarDays, ExternalLink, Footprints, Handshake, MapPin, ShieldCheck, Users } from "lucide-react";
import { DEPLOYMENTS_AGREED_HEADING, DEPLOYMENTS_NONE, DEPLOYMENTS_RECORD_NOTE, agreedMonthInWords, deploymentsAgreedCount, markWords, type DeploymentHistory } from "@/lib/finalTerms";
import { CompanyMark } from "@/components/site/CompanyMark";
import { RobotDrawing } from "@/components/site/RobotDrawing";
import { JobDrawing } from "@/components/site/TaskThumbnail";
import { offerJobTypeDrawing } from "@/lib/jobDrawings";
import { websiteHost } from "@/lib/companyMark";
import {
  APPROVED_LINE, DOMAIN_CHECKED_LINE, ON_BLUEPRINT_HEADING, ON_BLUEPRINT_NONE, ON_BLUEPRINT_NOTE, PAST_WORK_LINK_LABEL,
  ROBOT_KIND_LABELS, ROBOT_MODELS_LABEL, robotKindsShown, STAT_JOBS_LABEL, STAT_ROBOTS_LABEL, STAT_WHERE_LABEL, THEIR_WORK_CLAIM, THEIR_WORK_HEADING,
  THEIR_WORK_NONE, WHAT_THEY_DO_HEADING, deploymentsLine, firstFew, introductionsLine, jobKindLabel, statesShort, visitsLine,
  type CompanyProfileView,
} from "@/lib/companyProfiles";

export const NOT_STATED = "Not stated";

/** "On Blueprint": each line only when its number is at least one; none at all says so. Numbers only. */
function OnBlueprint({ counts, Sub }: { counts: NonNullable<CompanyProfileView["onBlueprint"]>; Sub: "h2" | "h3" }) {
  const lines = [
    counts.introductions > 0 ? { key: "introductions", Icon: Users, text: introductionsLine(counts.introductions) } : null,
    counts.visits > 0 ? { key: "visits", Icon: Footprints, text: visitsLine(counts.visits) } : null,
    counts.deployments > 0 ? { key: "deployments", Icon: Handshake, text: deploymentsLine(counts.deployments) } : null,
  ].filter((line): line is NonNullable<typeof line> => Boolean(line));
  return <section className="cp-section cp-on-blueprint" aria-labelledby="cp-on-blueprint">
    <Sub id="cp-on-blueprint">{ON_BLUEPRINT_HEADING}</Sub>
    {lines.length ? <ul>{lines.map(({ key, Icon, text }) => <li key={key}><Icon size={16} aria-hidden="true" />{text}</li>)}</ul>
      : <p className="cp-quiet">{ON_BLUEPRINT_NONE}</p>}
    <p className="cp-note">{ON_BLUEPRINT_NOTE}</p>
  </section>;
}

/**
 * "Deployments agreed on Blueprint" (owner, 2026-12-08): the count, and per deployment the kind of job, length, number of
 * robots, month and year agreed and the latest mark with whose it is. Never the site's name, place, contact or words.
 * Labelled as Blueprint's record of what both sides pressed.
 */
function DeploymentsAgreedSection({ history, company, Sub }: { history: DeploymentHistory; company: string; Sub: "h2" | "h3" }) {
  return <section className="cp-section cp-deployments" aria-labelledby="cp-deployments">
    <Sub id="cp-deployments">{DEPLOYMENTS_AGREED_HEADING}</Sub>
    <p className="cp-claim">{history.count > 0 ? deploymentsAgreedCount(history.count) : DEPLOYMENTS_NONE}</p>
    {history.items.length > 0 && <ul className="cp-work">{history.items.map((item, index) => <li key={`${item.agreedMonth}-${index}`}>
      <div className="cp-work-body">
        <p className="cp-work-meta"><strong>{item.kind ? jobKindLabel(item.kind) : "A job"}</strong>
          <span><CalendarDays size={13} aria-hidden="true" />{agreedMonthInWords(item.agreedMonth)}</span></p>
        <p className="cp-work-line">{item.weeks} {item.weeks === 1 ? "week" : "weeks"} · {item.robots} {item.robots === 1 ? "robot" : "robots"}</p>
        {item.latestMark && <p className="cp-work-robot">{markWords(item.latestMark, company, "public")}</p>}
      </div>
    </li>)}</ul>}
    <p className="cp-note">{DEPLOYMENTS_RECORD_NOTE}</p>
  </section>;
}

/**
 * A deployment company's page (spec 10), laid out as a marketplace profile people already know: the header (its mark,
 * name, website and the one checked line), a row of plain stats, what it does as pictures, what sites marked on
 * Blueprint, its own past work as small cards under the claim label, and one button that stays in view (`action`).
 *
 * `terms`: the offer's terms exactly as the site's card shows them, only on the page a site whose job fits opens. A
 * company not listed under the statement that says so (`profile.listed` false) has its header only, then the terms.
 */
export function CompanyProfile({ profile, terms, action, headingLevel = 1 }: { profile: CompanyProfileView; terms?: ReactNode;
  action: ReactNode; headingLevel?: 1 | 2 }) {
  const Heading = headingLevel === 1 ? "h1" : "h2";
  const Sub = headingLevel === 1 ? "h2" : "h3";
  const jobs = firstFew(profile.kinds ?? [], 3);
  const robots = profile.robots;
  return <article className={`cp${profile.listed ? "" : " cp-short"}`} aria-labelledby="cp-name">
    <div className="cp-main">
      <header className="cp-head">
        <CompanyMark name={profile.name} size={64} src={profile.markUrl ?? null} />
        <div className="cp-id">
          <Heading id="cp-name">{profile.name}</Heading>
          {profile.website && <a className="cp-website" href={profile.website} target="_blank" rel="noreferrer noopener">
            {websiteHost(profile.website)}<ExternalLink size={13} aria-hidden="true" /></a>}
          <p className="cp-checked"><ShieldCheck size={15} aria-hidden="true" /><span>{APPROVED_LINE}</span>
            {profile.domainChecked && <span className="cp-checked-more">{DOMAIN_CHECKED_LINE}</span>}</p>
        </div>
      </header>
      {profile.listed && <dl className="cp-stats">
        <div className="cp-stat">
          <dt>{STAT_JOBS_LABEL}</dt>
          <dd><ul className="cp-chips" aria-label={STAT_JOBS_LABEL}>{jobs.items.map(kind => <li key={kind}>{jobKindLabel(kind)}</li>)}
            {jobs.more > 0 && <li className="cp-chip-more">+{jobs.more}</li>}</ul></dd>
        </div>
        <div className="cp-stat">
          <dt>{STAT_WHERE_LABEL}</dt>
          <dd className="cp-where"><MapPin size={15} aria-hidden="true" />{statesShort(profile.states ?? "all_us")}</dd>
        </div>
        <div className="cp-stat cp-stat-robots">
          <dt>{STAT_ROBOTS_LABEL}</dt>
          <dd>{robots?.kinds.length ? <ul className="cp-robots" aria-label={STAT_ROBOTS_LABEL}>
            {robotKindsShown(robots.kinds).map(kind => <li key={kind}><RobotDrawing kind={kind} /></li>)}</ul> : <span className="cp-quiet">{NOT_STATED}</span>}</dd>
        </div>
      </dl>}
      {terms && <div className="cp-terms">{terms}</div>}
      {profile.listed && <section className="cp-section" aria-labelledby="cp-what">
        <Sub id="cp-what">{WHAT_THEY_DO_HEADING}</Sub>
        <ul className="cp-kinds">{(profile.kinds ?? []).map(kind => <li key={kind}><JobDrawing kind={offerJobTypeDrawing(kind)} /><span>{jobKindLabel(kind)}</span></li>)}</ul>
        {robots && robots.models.length > 0 && <p className="cp-models"><span>{ROBOT_MODELS_LABEL}</span>{robots.models.join(" · ")}</p>}
      </section>}
      {profile.listed && profile.onBlueprint && <OnBlueprint counts={profile.onBlueprint} Sub={Sub} />}
      {profile.listed && profile.deployments && <DeploymentsAgreedSection history={profile.deployments} company={profile.name} Sub={Sub} />}
      {profile.listed && <section className="cp-section" aria-labelledby="cp-work">
        <Sub id="cp-work">{THEIR_WORK_HEADING}</Sub>
        <p className="cp-claim">{THEIR_WORK_CLAIM}</p>
        {profile.pastWork?.length ? <ul className="cp-work">
          {profile.pastWork.map((entry, index) => <li key={`${entry.year}-${index}`}>
            <JobDrawing kind={offerJobTypeDrawing(entry.kind)} />
            <div className="cp-work-body">
              <p className="cp-work-meta"><strong>{jobKindLabel(entry.kind)}</strong>
                <span><CalendarDays size={13} aria-hidden="true" />{entry.year}</span></p>
              <p className="cp-work-line">{entry.line}</p>
              <p className="cp-work-robot"><RobotDrawing kind={entry.robot} label={false} />{ROBOT_KIND_LABELS[entry.robot]}</p>
              {entry.url && <a className="cp-work-link" href={entry.url} target="_blank" rel="noreferrer noopener">
                {PAST_WORK_LINK_LABEL}<ExternalLink size={12} aria-hidden="true" /></a>}
            </div>
          </li>)}
        </ul> : <p className="cp-quiet">{THEIR_WORK_NONE}</p>}
      </section>}
    </div>
    {/* Its own page: an aside at the top level. Inside the dialog over a job page (`headingLevel` 2) a group, since a
        complementary landmark belongs at the top level (stress test H-27, axe landmark-complementary-is-top-level). */}
    {headingLevel === 1 ? <aside className="cp-action" aria-label="Next step">{action}</aside>
      : <div className="cp-action" role="group" aria-label="Next step">{action}</div>}
  </article>;
}

export default CompanyProfile;
