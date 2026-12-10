import { useEffect, useState, type ReactNode } from "react";
import { Link } from "wouter";
import { ArrowRight, BellRing, CalendarDays, Building2, Check, CircleHelp, CircleX, ExternalLink, Eye, Handshake, History, Layers, MapPin, Pencil, Plus,
  Send, ShieldCheck, Sparkles, Video, type LucideIcon } from "lucide-react";
import { useOptionalAuth } from "@/contexts/AuthContext";
import { withFirebaseAuthHeaders } from "@/lib/firebaseAuthHeaders";
import { BROWSE_JOBS_LABEL, BROWSE_JOBS_PATH } from "@/lib/robotTeamAccess";
import { BOOKING_NUDGE, BOOKING_NUDGE_PRESS, PILOT_CONFIRM_LABEL, PILOT_OFFER_JOB_TYPE_LABELS, PILOT_OFFER_NONE_YET, pilotOfferStatementLists, type OfferJobType,
  type PilotOfferLine, type PilotOfferView } from "@/lib/pilotOffers";
import { SITE_SAW_APPLICATION_TAG } from "@/lib/companyJobActivity";
import { RESPONDED_TAGS, STANDING_FILTER_PARAM, type CompanyHomeCounts, type StandingFilter } from "@/lib/companyHome";
import { ROBOT_KIND_LABELS, companyPagePath, robotKindsOf, robotKindsShown, type RobotKind } from "@/lib/companyProfiles";
import { websiteHost } from "@/lib/companyMark";
import { STANDS_BEHIND_NUDGE, STANDS_BEHIND_NUDGE_PRESS, anyNotStated, sanitizeStandsBehind, type StandsBehind } from "@/lib/standsBehind";
import { jobTitleForDisplay, type TaskBrowseCard } from "@/types/taskBrowse";
import { CompanyMark } from "@/components/site/CompanyMark";
import { JobDrawing, TaskThumbnail } from "@/components/site/TaskThumbnail";
import { offerJobTypeDrawing } from "@/lib/jobDrawings";
import { RobotIcon } from "@/components/site/RobotDrawing";
import "./company-home.css";

/**
 * A deployment company's home (`/app`), rebuilt as the home of a deployment team (owner, 2026-12-01: "very bland - need more
 * visuals/icons, sections where needed/makes sense - needs to be a typical 'home page' for your deployment team"): its mark
 * and name, four counts that each open Find jobs filtered to them, what waits on its press, the new jobs that fit its
 * offers, its offers, what it did lately and what its public company page shows.
 *
 * Only the company's own data, read with its own sign-in: Find jobs' own cards and counts (`/api/site-worlds/tasks`, the
 * same cards and the same fields Find jobs shows it) and its own offers (`/api/site-worlds/pilot-offer`). Nothing about a
 * site beyond what Find jobs already shows the company.
 */

/* ------------------------------------------------------------------ words */

/** With no published offer, publishing it is the company's one primary action (C2-4, owner-approved 2026-11-30). */
export const PUBLISH_OFFER_LABEL = "Publish your offer";
export const PUBLISH_OFFER_WHY = "Once it is published, you see the jobs that fit it.";
export const PUBLISH_CALLOUT_HEADING = "Publish your first deployment offer";
export const NO_JOB_FITS_YET = "No live job fits your deployment offer yet.";
/** Jobs fit, and the company has answered or agreed to meet on every one of them. */
export const NO_NEW_JOB_FITS = "No new job fits your deployment offer.";
export const HOME_EYEBROW = "Your deployment team's home";
export const COMPANY_PAGE_LINK = "Your company page";
export const STATS_LABEL = "Your jobs at a glance";

export type StatKey = "new" | "waiting" | "responded" | "introduced";
export const STAT_LABELS: Readonly<Record<StatKey, string>> = {
  new: "New jobs that fit your offers", waiting: "Waiting on you", responded: "Responses you sent", introduced: "Agreed to meet",
};
export const STAT_NOTES: Readonly<Record<StatKey, string>> = {
  new: "Fit on paper, nothing sent yet", waiting: "Sites that asked for your offer", responded: "Applied or asked a question",
  introduced: "Sites you agreed to meet",
};
const STAT_ICONS: Readonly<Record<StatKey, LucideIcon>> = { new: Sparkles, waiting: BellRing, responded: Send, introduced: Handshake };
/** Each count opens Find jobs filtered to exactly the jobs it counts (`TaskBrowse`'s `standing=`; `companyHome.ts`). */
const STAT_FILTERS: Readonly<Record<StatKey, StandingFilter>> = { new: "new", waiting: "waiting", responded: "responded", introduced: "introduced" };

export const WAITING_HEADING = "Waiting on you";
export const WAITING_EMPTY = "Nothing waits on you.";
export const SITE_ASKED_LINE = "A site asked for your offer";
export const NEW_JOBS_HEADING = "New jobs that fit";
export const NEW_JOBS_NO_OFFER = "Publish an offer and the jobs that fit it show here.";
export const SEE_ALL = "See all";
export const OFFERS_HEADING = "Your offers";
export const ADD_ANOTHER_OFFER = "Add another offer";
export const NO_ROBOTS_SAID = "No robots said yet";
export const ACTIVITY_HEADING = "Recent activity";
export const ACTIVITY_EMPTY = "Nothing yet.";
export const PAGE_HEADING = "Your company page";
export const PAGE_WHAT_ANYONE_SEES = "Anyone can see it. Your terms are shown only to sites whose job fits.";
export const PAGE_NOT_LISTED = "Not listed yet. Publish an offer and anyone can see your company page.";
export const NOT_APPROVED_HEADING = "Not approved yet";
/** Where to look (the page's own Find jobs press), not how approval works (owner, 2026-12-01). */
export const NOT_APPROVED_LINE = "Find jobs says where your company stands.";

/* ------------------------------------------------------------------ paths */

/** Where the company's offer form is: one press from its home. */
export const DEPLOYMENT_OFFER_PATH = "/settings/deployment-offer";
export const offerPath = (index: number) => index === 1 ? DEPLOYMENT_OFFER_PATH : `${DEPLOYMENT_OFFER_PATH}?offer=${index}`;
/** Find jobs filtered to one of the home's counts (`TaskBrowse`'s `standing=`, and `fits=1` for the fit). */
export const standingJobsPath = (filter: StandingFilter, fits = false) =>
  `${BROWSE_JOBS_PATH}?${fits ? "fits=1&" : ""}${STANDING_FILTER_PARAM}=${filter}`;
/** The company's own page for a job, at its response, where Confirm is. */
export const jobResponsePath = (jobId: string) => `/jobs/${encodeURIComponent(jobId)}#your-response`;
const jobPath = (item: TaskBrowseCard) => item.jobUrl ?? `/jobs/${encodeURIComponent(item.id)}`;

/* ------------------------------------------------------------------ reading */

const NO_COUNTS: CompanyHomeCounts = { waiting: 0, firstWaitingJobId: null, newFits: 0, introduced: 0, fitsUnanswered: 0, fits: 0 };
const countOf = (value: unknown) => typeof value === "number" && Number.isInteger(value) && value > 0 ? value : 0;
function countsOf(home: unknown): CompanyHomeCounts {
  if (!home || typeof home !== "object") return NO_COUNTS;
  const read = home as Record<string, unknown>;
  return { waiting: countOf(read.waiting), newFits: countOf(read.newFits), introduced: countOf(read.introduced),
    fitsUnanswered: countOf(read.fitsUnanswered), fits: countOf(read.fits),
    firstWaitingJobId: typeof read.firstWaitingJobId === "string" && read.firstWaitingJobId ? read.firstWaitingJobId : null };
}
const isCard = (value: unknown): value is TaskBrowseCard => Boolean(value) && typeof value === "object"
  && typeof (value as { id?: unknown }).id === "string";

export type CompanyHomeState = { state: "reading" } | { state: "not_approved" }
  | { state: "ready"; offerPublished: boolean; counts: CompanyHomeCounts; items: TaskBrowseCard[] };

/**
 * Find jobs' own list with the company's sign-in, and the counts the server made from those same cards (`home`,
 * `companyHomeCounts`). Nothing for a company that is not approved (or not yet under the current Terms), or while the list
 * cannot be read.
 */
export function useCompanyHome(enabled: boolean): CompanyHomeState {
  const currentUser = useOptionalAuth()?.currentUser ?? null;
  const [home, setHome] = useState<CompanyHomeState>({ state: "reading" });
  useEffect(() => {
    if (!enabled || !currentUser) return;
    let active = true;
    (async () => {
      const response = await fetch("/api/site-worlds/tasks", { headers: await withFirebaseAuthHeaders(currentUser) });
      const body = response.ok ? await response.json().catch(() => null) : null;
      if (!active) return;
      if (!body || body.access?.allowed !== true || !Array.isArray(body.items)) { setHome({ state: "not_approved" }); return; }
      setHome({ state: "ready", offerPublished: body.offerPublished === true, counts: countsOf(body.home),
        items: body.items.filter(isCard) });
    })().catch(() => { if (active) setHome({ state: "not_approved" }); });
    return () => { active = false; };
  }, [enabled, currentUser?.uid]);
  return home;
}

export type CompanyOffersState = { state: "reading" } | { state: "ready"; offer: PilotOfferView | null; lines: PilotOfferLine[];
  company: { name: string; website: string | null } | null; markSrc: string | null; hasMark: boolean;
  /** The company's own standing statements as sites see them (spec 2026-12-09); absent when the read did not say. */
  standsBehind?: StandsBehind };

const isLine = (value: unknown): value is PilotOfferLine => Boolean(value) && typeof value === "object"
  && [1, 2, 3].includes((value as { index?: unknown }).index as number) && Array.isArray((value as { kinds?: unknown }).kinds);

/**
 * The company's own offers, as its offer form reads them (`/api/site-worlds/pilot-offer`, its own sign-in): offer 1 with the
 * company's own fields, each offer in one line, its name and website as a site sees them, and its website icon, loaded with
 * the sign-in and shown from memory (never the company's server). A company that may not offer reads as having none.
 */
export function useCompanyOffers(enabled: boolean): CompanyOffersState {
  const currentUser = useOptionalAuth()?.currentUser ?? null;
  const [read, setRead] = useState<CompanyOffersState>({ state: "reading" });
  useEffect(() => {
    if (!enabled || !currentUser) return;
    let active = true;
    let objectUrl: string | null = null;
    (async () => {
      const response = await fetch("/api/site-worlds/pilot-offer", { headers: await withFirebaseAuthHeaders(currentUser) });
      const body = response.ok ? await response.json().catch(() => null) : null;
      if (!active) return;
      const offer: PilotOfferView | null = body?.offer && typeof body.offer === "object" ? body.offer : null;
      const lines: PilotOfferLine[] = Array.isArray(body?.offers) ? body.offers.filter(isLine)
        : offer ? [{ index: 1, published: offer.published === true, kinds: offer.kinds }] : [];
      const company = typeof body?.company?.name === "string" && body.company.name.trim()
        ? { name: body.company.name as string, website: typeof body.company.website === "string" ? body.company.website as string : null } : null;
      const digest = typeof body?.mark?.digest === "string" && /^[a-f0-9]{64}$/.test(body.mark.digest) ? body.mark.digest as string : null;
      setRead({ state: "ready", offer, lines, company, markSrc: null, hasMark: Boolean(digest),
        ...(body && "standsBehind" in body ? { standsBehind: sanitizeStandsBehind(body.standsBehind) } : {}) });
      if (digest && typeof URL.createObjectURL === "function") {
        // Any failure leaves the initials.
        const image = await withFirebaseAuthHeaders(currentUser)
          .then(headers => fetch(`/api/site-worlds/pilot-offer/mark?v=${digest}`, { headers }))
          .then(reply => reply.ok && (reply.headers.get("content-type") ?? "").startsWith("image/png") ? reply.blob() : null).catch(() => null);
        if (active && image) {
          objectUrl = URL.createObjectURL(image);
          const src = objectUrl;
          setRead(current => current.state === "ready" ? { ...current, markSrc: src } : current);
        }
      }
    })().catch(() => { if (active) setRead({ state: "ready", offer: null, lines: [], company: null, markSrc: null, hasMark: false }); });
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [enabled, currentUser?.uid]);
  return read;
}

/* ------------------------------------------------------------------ helpers */

const dayMs = 24 * 60 * 60 * 1000;
/** "today", "yesterday", "3 days ago", else the date ("Nov 12", with the year when it is not this year). */
export function whenWords(iso: string | null | undefined, now: Date = new Date()): string | null {
  const at = Date.parse(String(iso ?? ""));
  if (!Number.isFinite(at)) return null;
  const startOfDay = (ms: number) => { const day = new Date(ms); return Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate()); };
  const days = Math.round((startOfDay(now.getTime()) - startOfDay(at)) / dayMs);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 7) return `${days} days ago`;
  const date = new Date(at);
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC",
    ...(date.getUTCFullYear() !== now.getUTCFullYear() ? { year: "numeric" } : {}) });
}
const publishedMs = (item: TaskBrowseCard) => Date.parse(String(item.publishedAtIso ?? "")) || 0;
const cardTitle = (item: TaskBrowseCard) => item.headline || jobTitleForDisplay(item.title);
/** The card's place without the country every listed job shares ("Charlotte, NC"). */
const placeOf = (item: TaskBrowseCard) => String(item.region ?? "").replace(/,\s*United States$/, "").trim();
const kindsInWords = (kinds: readonly OfferJobType[]) => kinds.map(kind => PILOT_OFFER_JOB_TYPE_LABELS[kind] ?? kind).join(", ");

/** The four counts, from the server's (`home`) where it has them, else from the cards themselves. */
export function statCounts(home: Extract<CompanyHomeState, { state: "ready" }>): Record<StatKey, number> {
  return { new: home.counts.newFits, waiting: home.counts.waiting, introduced: home.counts.introduced,
    responded: home.items.filter(item => (RESPONDED_TAGS as readonly string[]).includes(String(item.tag ?? ""))).length };
}

/** One entry of the timeline: the company's own step, when it happened, and where it opens. */
/** `seen`: the site opened its job page and saw the application (owner, 2026-12-07). */
export interface ActivityEntry { key: string; atIso: string; text: string; detail: string; href: string; icon: LucideIcon; seen?: true }
const ACTIVITY_WORDS: Readonly<Partial<Record<NonNullable<TaskBrowseCard["tag"]>, { text: string; icon: LucideIcon }>>> = {
  applied: { text: "You applied", icon: Send }, sent: { text: "You sent your offer", icon: Send },
  asked_question: { text: "You asked the site a question", icon: CircleHelp }, not_a_fit: { text: "You said not a fit", icon: CircleX },
  asked_video: { text: "You asked for a video", icon: Video }, introduced: { text: "You agreed to meet the site", icon: Handshake },
  asked: { text: SITE_ASKED_LINE, icon: BellRing },
};

/**
 * What the company did lately, newest first, from its own records: each job card's latest step and when (`tag`,
 * `tagAtIso`), and each offer's publishing and last save.
 */
export function recentActivity(items: readonly TaskBrowseCard[], lines: readonly PilotOfferLine[], limit = 6): ActivityEntry[] {
  const entries: ActivityEntry[] = [];
  for (const item of items) {
    const words = item.tag ? ACTIVITY_WORDS[item.tag] : undefined;
    if (!words || !item.tagAtIso || !Number.isFinite(Date.parse(item.tagAtIso))) continue;
    entries.push({ key: `job-${item.id}`, atIso: item.tagAtIso, text: words.text, detail: cardTitle(item),
      href: item.tag === "asked" ? jobResponsePath(item.id) : jobPath(item), icon: words.icon,
      ...(item.siteSeen && (item.tag === "applied" || item.tag === "sent") ? { seen: true as const } : {}) });
  }
  for (const line of lines) {
    const detail = `Offer ${line.index} · ${kindsInWords(line.kinds)}`;
    const published = line.publishedAtIso && Number.isFinite(Date.parse(line.publishedAtIso)) ? line.publishedAtIso : null;
    const saved = line.updatedAtIso && Number.isFinite(Date.parse(line.updatedAtIso)) ? line.updatedAtIso : null;
    if (published) entries.push({ key: `offer-${line.index}-published`, atIso: published, text: `You published offer ${line.index}`,
      detail, href: offerPath(line.index), icon: Layers });
    if (saved && saved !== published) entries.push({ key: `offer-${line.index}-saved`, atIso: saved,
      text: line.published ? `You edited offer ${line.index}` : published ? `You paused offer ${line.index}` : `You saved offer ${line.index}`,
      detail, href: offerPath(line.index), icon: Pencil });
  }
  return entries.sort((a, b) => Date.parse(b.atIso) - Date.parse(a.atIso) || a.key.localeCompare(b.key)).slice(0, limit);
}

/* ------------------------------------------------------------------ pieces */

function Section({ id, icon: Icon, title, action, children, className = "" }: { id: string; icon: LucideIcon; title: string;
  action?: ReactNode; children: ReactNode; className?: string }) {
  return <section className={`ch-section ${className}`} aria-labelledby={id}>
    <div className="ch-section-head">
      <span className="ch-section-icon" aria-hidden="true"><Icon size={18} /></span>
      <h2 id={id}>{title}</h2>
      {action && <div className="ch-section-action">{action}</div>}
    </div>
    {children}
  </section>;
}

function Empty({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return <div className="ch-empty"><p>{children}</p>{action}</div>;
}

function SeeAll({ href, label }: { href: string; label: string }) {
  return <Link className="ch-see-all" href={href}>{SEE_ALL}<span className="sr-only"> {label}</span><ArrowRight size={15} aria-hidden="true" /></Link>;
}

function RobotIcons({ kinds }: { kinds: readonly RobotKind[] }) {
  if (!kinds.length) return <p className="ch-muted ch-small">{NO_ROBOTS_SAID}</p>;
  return <ul className="ch-robot-icons" aria-label="Robots this offer uses">
    {kinds.map(kind => <li key={kind}><RobotIcon kind={kind} /><span>{ROBOT_KIND_LABELS[kind]}</span></li>)}
  </ul>;
}

function StatTiles({ home }: { home: CompanyHomeState }) {
  const counts = home.state === "ready" ? statCounts(home) : null;
  return <ul className="ch-stats" aria-label={STATS_LABEL} aria-busy={home.state === "reading" || undefined}>
    {(Object.keys(STAT_LABELS) as StatKey[]).map(key => {
      const Icon = STAT_ICONS[key];
      const count = counts?.[key];
      return <li key={key}>
        <Link className={`ch-stat ch-stat-${key}${count ? " ch-stat-some" : ""}`} href={standingJobsPath(STAT_FILTERS[key])}
          aria-label={counts ? `${STAT_LABELS[key]}: ${count}` : STAT_LABELS[key]}>
          <span className="ch-stat-icon" aria-hidden="true"><Icon size={18} /></span>
          <span className="ch-stat-value" aria-hidden="true">{counts ? count : "–"}</span>
          <span className="ch-stat-label" aria-hidden="true">{STAT_LABELS[key]}</span>
          <span className="ch-stat-note" aria-hidden="true">{STAT_NOTES[key]}</span>
        </Link>
      </li>;
    })}
  </ul>;
}

function WaitingOnYou({ home }: { home: Extract<CompanyHomeState, { state: "ready" }> }) {
  const waiting = home.items.filter(item => item.standing === "waiting").sort((a, b) =>
    (Date.parse(String(b.tag === "asked" ? b.tagAtIso : "")) || publishedMs(b)) - (Date.parse(String(a.tag === "asked" ? a.tagAtIso : "")) || publishedMs(a)));
  const shown = waiting.slice(0, 5);
  return <Section id="ch-waiting" icon={BellRing} title={WAITING_HEADING} className="ch-waiting"
    action={waiting.length > shown.length ? <SeeAll href={standingJobsPath("waiting")} label="waiting on you" /> : undefined}>
    {!shown.length ? <Empty>{WAITING_EMPTY}</Empty> : <ul className="ch-list">
      {shown.map(item => {
        const title = cardTitle(item), when = item.tag === "asked" ? whenWords(item.tagAtIso) : null, place = placeOf(item);
        return <li key={item.id} className="ch-row">
          <span className="ch-row-icon" aria-hidden="true"><BellRing size={16} /></span>
          <div className="ch-row-text">
            <p className="ch-row-kicker">{SITE_ASKED_LINE}{when ? ` ${when}` : ""}</p>
            <p className="ch-row-title"><Link href={jobPath(item)}>{title}</Link></p>
            {place && <p className="ch-row-meta"><MapPin size={13} aria-hidden="true" />{place}</p>}
          </div>
          <Link className="ws-secondary ch-row-press" href={jobResponsePath(item.id)}>{PILOT_CONFIRM_LABEL}
            <span className="sr-only"> on {title}</span></Link>
        </li>;
      })}
    </ul>}
  </Section>;
}

function NewJobs({ home }: { home: Extract<CompanyHomeState, { state: "ready" }> }) {
  const fresh = home.items.filter(item => item.standing === "new").sort((a, b) => publishedMs(b) - publishedMs(a));
  const shown = fresh.slice(0, 3);
  return <Section id="ch-new-jobs" icon={Sparkles} title={NEW_JOBS_HEADING}
    action={fresh.length ? <SeeAll href={standingJobsPath("new")} label="new jobs that fit" /> : undefined}>
    {!home.offerPublished ? <Empty>{NEW_JOBS_NO_OFFER}</Empty>
      : !shown.length ? <Empty action={<Link className="ws-link" href={BROWSE_JOBS_PATH}>{BROWSE_JOBS_LABEL}<ArrowRight size={16} aria-hidden="true" /></Link>}>
        {home.counts.fits > 0 ? NO_NEW_JOB_FITS : NO_JOB_FITS_YET}</Empty>
      : <ul className="ch-jobs">
        {shown.map(item => {
          const title = cardTitle(item), place = placeOf(item), posted = whenWords(item.publishedAtIso);
          return <li key={item.id} className="ch-job">
            <TaskThumbnail src={item.thumbnailUrl} title={title} taskFamily={item.taskFamily} source={item.thumbnailSource} />
            <div className="ch-job-text">
              <h3><Link href={jobPath(item)}>{title}</Link></h3>
              <p className="ch-job-meta">
                {place && <span><MapPin size={13} aria-hidden="true" />{place}</span>}
                {posted && <span>Posted {posted}</span>}
              </p>
            </div>
          </li>;
        })}
      </ul>}
  </Section>;
}

function YourOffers({ offers, publishFirst }: { offers: CompanyOffersState; publishFirst: boolean }) {
  const lines = offers.state === "ready" ? [...offers.lines].sort((a, b) => a.index - b.index).slice(0, 3) : [];
  return <Section id="ch-offers" icon={Layers} title={OFFERS_HEADING}>
    {offers.state === "reading" ? <p className="ch-muted" role="status">Loading…</p>
      : !lines.length ? <Empty action={publishFirst ? undefined : <Link className="ws-link" href={DEPLOYMENT_OFFER_PATH}>{PUBLISH_OFFER_LABEL}
        <ArrowRight size={16} aria-hidden="true" /></Link>}>{PILOT_OFFER_NONE_YET}</Empty>
      : <ul className="ch-offers">
        {lines.map(line => {
          const kind = line.kinds[0] ?? "other";
          return <li key={line.index} className="ch-offer">
            <div className="ch-offer-picture"><JobDrawing kind={offerJobTypeDrawing(kind)} /></div>
            <div className="ch-offer-text">
              <div className="ch-offer-top">
                <h3>Offer {line.index}</h3>
                <span className={`ch-pill ${line.published ? "ch-pill-on" : ""}`}>{line.published ? "Published" : "Paused"}</span>
              </div>
              <p className="ch-offer-kinds">{kindsInWords(line.kinds)}</p>
              <RobotIcons kinds={robotKindsShown(line.robotKinds)} />
              <Link className="ch-offer-edit" href={offerPath(line.index)}><Pencil size={14} aria-hidden="true" />Edit
                <span className="sr-only"> offer {line.index}</span></Link>
            </div>
          </li>;
        })}
        {lines.length < 3 && <li className="ch-offer ch-offer-add">
          <Link href={offerPath(lines.length + 1)}><Plus size={18} aria-hidden="true" />{ADD_ANOTHER_OFFER}</Link>
          <p className="ch-muted ch-small">One offer per kind of job, up to three.</p>
        </li>}
      </ul>}
  </Section>;
}

function RecentActivity({ home, offers }: { home: CompanyHomeState; offers: CompanyOffersState }) {
  const entries = recentActivity(home.state === "ready" ? home.items : [], offers.state === "ready" ? offers.lines : []);
  return <Section id="ch-activity" icon={History} title={ACTIVITY_HEADING}>
    {!entries.length ? <Empty>{ACTIVITY_EMPTY}</Empty> : <ol className="ch-timeline">
      {entries.map(entry => {
        const Icon = entry.icon;
        return <li key={entry.key}>
          <span className="ch-timeline-icon" aria-hidden="true"><Icon size={14} /></span>
          <div>
            <p className="ch-timeline-text">{entry.text}<time dateTime={entry.atIso}> · {whenWords(entry.atIso)}</time></p>
            <p className="ch-timeline-detail"><Link href={entry.href}>{entry.detail}</Link>
              {entry.seen && <span className="ch-seen"><Eye size={13} aria-hidden="true" />{SITE_SAW_APPLICATION_TAG}</span>}</p>
          </div>
        </li>;
      })}
    </ol>}
  </Section>;
}

type CheckItem = { key: string; done: boolean; title: string; line: string; href?: string; press?: string };

/** What the company's public page has and lacks, from its own offer record, each missing part with a way into the form. */
export function companyPageChecklist(offers: Extract<CompanyOffersState, { state: "ready" }>): CheckItem[] {
  const offer = offers.offer;
  // The robots its page shows: those of its published offers together (each offer's own, or the company's as saved).
  const published = offers.lines.filter(line => line.published);
  const robots = robotKindsOf((published.length ? published : offers.lines).flatMap(line => line.robotKinds ?? []));
  const pastWork = offer?.pastWork?.length ?? 0;
  return [
    { key: "icon", done: offers.hasMark, title: "Website icon",
      line: offers.hasMark ? "Shown beside your name." : "Not found yet. Sites see your initials." },
    { key: "robots", done: robots.length > 0, title: "Robots",
      line: robots.length ? robotKindsShown(robots).map(kind => ROBOT_KIND_LABELS[kind]).join(", ") : "Say which robots each offer uses.",
      ...(robots.length ? {} : { href: `${DEPLOYMENT_OFFER_PATH}#offer-robots`, press: "Add robots" }) },
    { key: "past-work", done: pastWork > 0, title: "Past work",
      line: pastWork ? `${pastWork} ${pastWork === 1 ? "job" : "jobs"} you have done.` : "Jobs you have done, on Blueprint or on your own.",
      ...(pastWork ? {} : { href: `${DEPLOYMENT_OFFER_PATH}#past-work`, press: "Add past work" }) },
    { key: "booking", done: Boolean(offer?.bookingUrl), title: "Booking link",
      line: offer?.bookingUrl ? "Sites get it once you both agree to meet." : "Your calendar page. Sites get it once you both agree to meet.",
      // The callout above already carries this press while it shows; the row keeps its line only.
      ...(offer?.bookingUrl || bookingNudgeShown(offers) ? {} : { href: `${DEPLOYMENT_OFFER_PATH}#booking-link`, press: "Add a booking link" }) },
  ];
}

/** A published offer and no booking link: the one nudge on the home and the offer form (`BOOKING_NUDGE`). */
export function bookingNudgeShown(offers: CompanyOffersState): boolean {
  return offers.state === "ready" && offers.lines.some(line => line.published) && !offers.offer?.bookingUrl;
}

/** Any of the company's five standing statements not stated, from a read that said them: the one nudge to its block. */
export function statementsNudgeShown(offers: CompanyOffersState): boolean {
  return offers.state === "ready" && offers.standsBehind !== undefined && anyNotStated(offers.standsBehind);
}

/** The company's public page, when anyone can see it: its address, or null. */
export function listedPagePath(offers: CompanyOffersState): string | null {
  if (offers.state !== "ready" || !offers.offer?.publicSlug) return null;
  const listed = offers.lines.some(line => line.published) && pilotOfferStatementLists(offers.offer.statementVersion);
  return listed ? companyPagePath(offers.offer.publicSlug) : null;
}

function CompanyPage({ offers }: { offers: CompanyOffersState }) {
  const page = listedPagePath(offers);
  return <Section id="ch-page" icon={Building2} title={PAGE_HEADING}
    action={page ? <a className="ch-see-all" href={page} target="_blank" rel="noreferrer">See it<span className="sr-only"> (opens in a new tab)</span>
      <ExternalLink size={14} aria-hidden="true" /></a> : undefined}>
    {offers.state === "reading" ? <p className="ch-muted" role="status">Loading…</p> : <>
      <p className="ch-note">{page ? PAGE_WHAT_ANYONE_SEES : PAGE_NOT_LISTED}</p>
      <ul className="ch-checklist">
        {companyPageChecklist(offers).map(item => <li key={item.key} className={item.done ? "is-done" : undefined}>
          <span className="ch-check" aria-hidden="true">{item.done ? <Check size={14} /> : null}</span>
          <div>
            <p className="ch-check-title">{item.title}<span className="sr-only">{item.done ? ": done" : ": missing"}</span></p>
            <p className="ch-check-line">{item.line}</p>
          </div>
          {item.href && item.press && <Link className="ch-check-press" href={item.href}>{item.press}</Link>}
        </li>)}
      </ul>
    </>}
  </Section>;
}

/* ------------------------------------------------------------------ the page */

/** The header: the company's mark and name, Find jobs, and its public page. */
export function CompanyHomeHeading({ offers, organization, primaryFindJobs }: { offers: CompanyOffersState; organization: string;
  primaryFindJobs: boolean }) {
  const company = offers.state === "ready" ? offers.company : null;
  const name = company?.name || organization || "Your company";
  const page = listedPagePath(offers);
  return <header className="ch-hero">
    <CompanyMark name={name} src={offers.state === "ready" ? offers.markSrc : null} size={56} />
    <div className="ch-hero-text">
      <p className="ch-eyebrow">{HOME_EYEBROW}</p>
      <h1>{name}</h1>
      <p className="ch-hero-meta">
        {company?.website && <span>{websiteHost(company.website)}</span>}
        {page && <a className="ch-hero-link" href={page} target="_blank" rel="noreferrer">{COMPANY_PAGE_LINK}
          <span className="sr-only"> (opens in a new tab)</span><ExternalLink size={13} aria-hidden="true" /></a>}
      </p>
    </div>
    <div className="ch-hero-actions">
      <Link className={primaryFindJobs ? "ws-primary" : "ws-secondary"} href={BROWSE_JOBS_PATH}>{BROWSE_JOBS_LABEL}
        <ArrowRight size={17} aria-hidden="true" /></Link>
    </div>
  </header>;
}

export function CompanyHome({ home, offers }: { home: CompanyHomeState; offers: CompanyOffersState }) {
  if (home.state === "not_approved") return <div className="ch-home">
    <section className="ch-section ch-callout" aria-labelledby="ch-not-approved">
      <h2 id="ch-not-approved">{NOT_APPROVED_HEADING}</h2>
      <p>{NOT_APPROVED_LINE}</p>
    </section>
  </div>;
  const publishFirst = home.state === "ready" && !home.offerPublished;
  return <div className="ch-home">
    {publishFirst && <section className="ch-callout ch-publish" aria-labelledby="ch-publish">
      <span className="ch-callout-icon" aria-hidden="true"><Layers size={20} /></span>
      <div>
        <h2 id="ch-publish">{PUBLISH_CALLOUT_HEADING}</h2>
        <p id="publish-offer-why">{PUBLISH_OFFER_WHY}</p>
      </div>
      <Link className="ws-primary" href={DEPLOYMENT_OFFER_PATH} aria-describedby="publish-offer-why">{PUBLISH_OFFER_LABEL}
        <ArrowRight size={17} aria-hidden="true" /></Link>
    </section>}
    <StatTiles home={home} />
    {home.state === "reading" ? <p className="ch-muted" role="status">Loading…</p> : <>
      <WaitingOnYou home={home} />
      <NewJobs home={home} />
    </>}
    <YourOffers offers={offers} publishFirst={publishFirst} />
    {bookingNudgeShown(offers) && <section className="ch-callout ch-booking-nudge" aria-labelledby="ch-booking-nudge">
      <span className="ch-callout-icon" aria-hidden="true"><CalendarDays size={20} /></span>
      <p id="ch-booking-nudge">{BOOKING_NUDGE}</p>
      <Link className="ws-secondary" href={`${DEPLOYMENT_OFFER_PATH}#booking-link`} aria-describedby="ch-booking-nudge">{BOOKING_NUDGE_PRESS}
        <ArrowRight size={17} aria-hidden="true" /></Link>
    </section>}
    {statementsNudgeShown(offers) && <section className="ch-callout ch-booking-nudge" aria-labelledby="ch-statements-nudge">
      <span className="ch-callout-icon" aria-hidden="true"><ShieldCheck size={20} /></span>
      <p id="ch-statements-nudge">{STANDS_BEHIND_NUDGE}</p>
      <Link className="ws-secondary" href={`${DEPLOYMENT_OFFER_PATH}#company-statements`} aria-describedby="ch-statements-nudge">{STANDS_BEHIND_NUDGE_PRESS}
        <ArrowRight size={17} aria-hidden="true" /></Link>
    </section>}
    <div className="ch-columns">
      <RecentActivity home={home} offers={offers} />
      <CompanyPage offers={offers} />
    </div>
  </div>;
}

export default CompanyHome;
