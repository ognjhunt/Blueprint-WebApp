import type { ReactNode } from "react";
import { Building2, CalendarDays, Check, CircleHelp, Clock, Lock, X } from "lucide-react";
import { HowToRead, IdentityBand, OwnStatementCard, RecordNumber, RecordPanel, SectionHeading, countText, type BlockKind } from "@/components/site/RecordBlocks";
import { siteAgreedCount } from "@/lib/finalTerms";
import { JOB_FACT_SHORT_LABELS, SPACE_JOB_FACT_KEYS, type JobFactKey } from "@/lib/jobFacts";
import { NOT_SURE, SITE_IDENTITY_RULE, SITE_PERMISSION_HINT, fitRowMarks, type FitSummaryRow } from "@/lib/companyJobPage";
import { EMAIL_VERIFIED_WORDS } from "@/lib/jobValidated";
import type { SiteHas } from "@/lib/siteFactsForOffer";
import { SITE_IDENTITY_NOTE, SITE_LOOKS_LINES, SITE_RECORD_HEADING, SITE_RECORD_NOTE, sanitizeSiteRecord, type SiteRecord } from "@/lib/siteRecord";
import "./site-profile.css";

/* The screen's words (spec 2026-12-09, "The site profile comes back", "Wording"; the plan's task 12). */
export const SITE_RECORD_SUBTITLE = "What Blueprint recorded from what this site and companies pressed.";
export const SITE_ANSWERS_HEADING = "The site";
export const SITE_ANSWERS_SUBTITLE = "The site's own answers.";
export const DECISION_HEADING = "How a decision gets made here";
export const DECISION_SUBTITLE = "What the site says about who decides and when.";
export const OTHER_JOBS_HEADING = "This site's other jobs";
export const OTHER_JOBS_SUBTITLE = "Other jobs the same site has listed.";
export const NOT_ANSWERED = "Not answered";
export const FOR_YOUR_OFFER = "For your offer:";
export const SITE_RECORD_LABELS = { jobsPosted: "Jobs posted", companiesMet: "Companies met", visits: "Site visits",
  deployments: "Deployments agreed", wouldWorkAgain: "Companies would work with them again" } as const;
const SITE_HAS_WORDS: Readonly<Record<SiteHas, string>> = { has: "has it", has_not: "does not have it", not_sure: "not sure" };

/** The site's answers the card names: the four about the space, then those about the place that At a glance showed. */
const ANSWER_KEYS = [...SPACE_JOB_FACT_KEYS, "peopleNear", "recording", "siteKind"] as const satisfies readonly JobFactKey[];
/** Who decides and when, which At a glance showed. */
const DECISION_KEYS = ["funding", "deciderRole", "timing"] as const satisfies readonly JobFactKey[];
/** The At a glance rows the profile's two cards show instead, so the page says each once. */
const PROFILE_ROW_KEYS: readonly string[] = [...ANSWER_KEYS, ...DECISION_KEYS];

/**
 * The "At a glance" rows beside the profile: the job's own facts, without the rows the profile's cards show. On an older
 * job listed as its card only the profile shows no cards, so At a glance stays as it was.
 */
export function glanceRowsBesideProfile<Row extends { key: string }>(rows: readonly Row[], card: boolean): Row[] {
  return card ? [...rows] : rows.filter(row => !PROFILE_ROW_KEYS.includes(row.key));
}

/** The profile's card shows the site's recording answer, with the sentence that it is not a permission as its note. */
export function siteProfileCarriesPermissionHint(rows: readonly FitSummaryRow[], card: boolean): boolean {
  return !card && rows.some(row => row.key === "recording" && (Boolean(row.value) || row.state === "unsure"));
}

export interface SiteProfileProps {
  /** The place as the page shows it today (`country`: the country, or the state or city and state before it). */
  place: string | null;
  /** The poster proved its email (the "Validated" line's `emailVerified`). */
  emailVerified: boolean;
  fitSummary: readonly FitSummaryRow[];
  /** Today's lines about the site (`aboutTheSite`): the identity rule, how quickly it answers, its answers about the space. */
  aboutSite: readonly string[];
  /** Today's count of deployments the site agreed; shown as today's line only where there is no record. */
  siteAgreed?: number;
  /** As the server sent it; read through `sanitizeSiteRecord`. */
  siteRecord: unknown;
  siteHas?: ReadonlyArray<{ item: string; label: string; has: SiteHas }>;
  /** An older job listed as its card only: the site's answers were not shared, so none is named as not answered. */
  card?: boolean;
  /** "More from this site", as the page builds it. */
  otherJobs?: ReactNode;
}

/** "December 2026" from `YYYY-MM`. */
function monthInWords(iso: string): string {
  return new Date(`${iso}-01T00:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
}

/**
 * "A warehouse or distribution center in Columbus, Ohio, United States", from the kind of place the site gave and the place;
 * "... in the United States" for the country alone.
 */
function siteTitle(kind: string | null, place: string | null): string {
  const what = kind ? `A ${kind.toLowerCase()}` : "A site";
  return place ? `${what} in ${place === "United States" ? "the United States" : place}` : what;
}

type AnswerRow = { label: string; text: string; answered: boolean; marks: string[] };

/**
 * A row of the site's answers from the row the server sent: the site's answer with the row's marks ("Not a permission"),
 * "Not sure", or "Not answered" only where the server named it not stated. No row sent, no row shown: the server leaves
 * some out on purpose (no "When" beside a start date, a row whose words were screened out), so the page cannot know.
 */
function answerRowOf(key: JobFactKey, row: FitSummaryRow | undefined): AnswerRow[] {
  if (!row) return [];
  const label = JOB_FACT_SHORT_LABELS[key];
  if (row.value) return [{ label, text: row.value, answered: true, marks: fitRowMarks(row) }];
  if (row.state === "unsure") return [{ label, text: NOT_SURE, answered: true, marks: fitRowMarks(row) }];
  return row.state === "not_stated" ? [{ label, text: NOT_ANSWERED, answered: false, marks: [] }] : [];
}

/** The site's answers about the space are today's lines "Label: answer"; any other line but the identity rule is kept for the band. */
function readAboutSite(lines: readonly string[]) {
  const space = new Map<JobFactKey, string>();
  const band: string[] = [];
  for (const line of lines) {
    if (line === SITE_IDENTITY_RULE) continue;
    const key = SPACE_JOB_FACT_KEYS.find(each => line.startsWith(`${JOB_FACT_SHORT_LABELS[each]}: `));
    if (key) space.set(key, line.slice(JOB_FACT_SHORT_LABELS[key].length + 2));
    else band.push(line);
  }
  return { space, band };
}

function AnswerRows({ rows }: { rows: AnswerRow[] }) {
  return <dl className="rb-claim-rows">{rows.map(row => <div key={row.label}>
    <dt>{row.label}</dt><dd className={row.answered ? undefined : "rb-not-stated"}>{row.text}
      {row.marks.map(mark => <span key={mark} className="sp-row-mark">{mark}</span>)}</dd></div>)}</dl>;
}

function RecordSection({ record }: { record: SiteRecord }) {
  const again = countText(record.wouldWorkAgain);
  return <section className="sp-section" aria-labelledby="sp-record">
    <SectionHeading id="sp-record" as="h3" title={SITE_RECORD_HEADING} subtitle={SITE_RECORD_SUBTITLE} />
    <RecordPanel note={SITE_RECORD_NOTE}>
      <ul className="rb-numbers sp-numbers">
        {(["jobsPosted", "companiesMet", "visits", "deployments"] as const).map(key =>
          <li key={key}><RecordNumber value={String(record[key])} label={SITE_RECORD_LABELS[key]} /></li>)}
      </ul>
      {/* Only with a count the server sent; without one, no row and no promise of one (this build's server sends none). */}
      {again && <div className="sp-again"><RecordNumber value={again} label={SITE_RECORD_LABELS.wouldWorkAgain} size="small" /></div>}
    </RecordPanel>
  </section>;
}

/**
 * The site profile (spec 2026-12-09, "Site profile" and "The site profile comes back"): what a deployment company sees about
 * the site at the top of the site block of its job page, never the site's name, street address or contact details. The band
 * says who (the kind of place and where, the checked email, since when and how quickly it looks); the record is what
 * Blueprint counted, only where the server counted one; the site's own answers sit apart in their own card, with the line
 * for the reading company's own offer; then who decides, and the site's other jobs.
 */
export function SiteProfile({ place, emailVerified, fitSummary, aboutSite, siteAgreed, siteRecord, siteHas, card = false, otherJobs }: SiteProfileProps) {
  const record = sanitizeSiteRecord(siteRecord);
  const rowOf = (key: JobFactKey) => fitSummary.find(row => row.key === key);
  const { space, band } = readAboutSite(aboutSite);
  const kindRow = rowOf("siteKind");
  const kind = kindRow?.state === "stated" && kindRow.value && kindRow.value !== "Other" ? kindRow.value : null;
  // On an older job listed as its card only the site's answers were not shared: no card, and nothing named as not answered.
  // On a job listed in full, the four space facts were asked of it: one not in today's lines was not answered.
  const answers: AnswerRow[] = card ? [] : ANSWER_KEYS.flatMap((key): AnswerRow[] => {
    const label = JOB_FACT_SHORT_LABELS[key];
    if (!(SPACE_JOB_FACT_KEYS as readonly JobFactKey[]).includes(key)) return answerRowOf(key, rowOf(key));
    const spoken = space.get(key);
    return [spoken ? { label, text: spoken, answered: true, marks: [] } : { label, text: NOT_ANSWERED, answered: false, marks: [] }];
  });
  const recordingAnswered = siteProfileCarriesPermissionHint(fitSummary, card);
  const decision = card ? [] : DECISION_KEYS.flatMap(key => answerRowOf(key, rowOf(key)));
  const offer = (Array.isArray(siteHas) ? siteHas : [])
    .filter(entry => typeof entry?.label === "string" && Object.hasOwn(SITE_HAS_WORDS, entry.has));
  const legend: BlockKind[] = record ? ["record", "claim"] : ["claim"];
  const lines = [
    ...(record?.sinceIso ? [{ icon: <CalendarDays size={15} aria-hidden="true" />, text: `On Blueprint since ${monthInWords(record.sinceIso)}` }] : []),
    ...(record?.looksWithin ? [{ icon: <Clock size={15} aria-hidden="true" />, text: SITE_LOOKS_LINES[record.looksWithin] }] : []),
    ...band.map(text => ({ icon: null, text })),
    // Without a record, today's line about deployments agreed stays here; with one, the record says it once.
    ...(!record && (siteAgreed ?? 0) > 0 ? [{ icon: null, text: siteAgreedCount(siteAgreed!) }] : []),
  ];
  return <div className="sp">
    <IdentityBand as="h2" titleId="sp-title" title={siteTitle(kind, place)}
      mark={<span className="sp-mark"><Building2 size={30} aria-hidden="true" /></span>}
      badges={emailVerified ? [EMAIL_VERIFIED_WORDS] : []}
      lines={lines.length > 0 ? <>{lines.map((line, index) => <span key={`${index}-${line.text}`} className="sp-band-line">{line.icon}{line.text}</span>)}</> : undefined}>
      <p className="sp-identity-note"><Lock size={14} aria-hidden="true" />{SITE_IDENTITY_NOTE}</p>
    </IdentityBand>
    {(record || answers.length > 0 || decision.length > 0) && <HowToRead kinds={legend} />}
    {record && <RecordSection record={record} />}
    {(answers.length > 0 || offer.length > 0) && <section className="sp-section" aria-labelledby="sp-site">
      <SectionHeading id="sp-site" as="h3" title={SITE_ANSWERS_HEADING} subtitle={SITE_ANSWERS_SUBTITLE} />
      <OwnStatementCard note={recordingAnswered ? SITE_PERMISSION_HINT : undefined}>
        {answers.length > 0 && <AnswerRows rows={answers} />}
        {offer.length > 0 && <div className="sp-offer">
          <p className="sp-offer-title" aria-hidden="true">{FOR_YOUR_OFFER}</p>
          <ul aria-label={FOR_YOUR_OFFER}>{offer.map((entry, index) => <li key={`${index}-${entry.item}`} className={`sp-has-${entry.has}`}>
            {entry.has === "has" ? <Check size={14} aria-hidden="true" /> : entry.has === "has_not" ? <X size={14} aria-hidden="true" />
              : <CircleHelp size={14} aria-hidden="true" />}{`${entry.label}: ${SITE_HAS_WORDS[entry.has]}`}</li>)}</ul>
        </div>}
      </OwnStatementCard>
    </section>}
    {decision.length > 0 && <section className="sp-section" aria-labelledby="sp-decision">
      <SectionHeading id="sp-decision" as="h3" title={DECISION_HEADING} subtitle={DECISION_SUBTITLE} />
      <OwnStatementCard><AnswerRows rows={decision} /></OwnStatementCard>
    </section>}
    {otherJobs && <section className="sp-section" aria-labelledby="sp-jobs">
      <SectionHeading id="sp-jobs" as="h3" title={OTHER_JOBS_HEADING} subtitle={OTHER_JOBS_SUBTITLE} />
      {otherJobs}
    </section>}
  </div>;
}
