import { useEffect, useState, useRef } from "react";
import { MapPin, Users } from "lucide-react";
import { SEO } from "@/components/SEO";
import { TaskUpdates } from "@/components/site/TaskUpdates";
import { CompanyMark } from "@/components/site/CompanyMark";
import { RobotDrawing } from "@/components/site/RobotDrawing";
import { SITE_ACTION, POST_PATH } from "@/lib/publicCopy";
import { PAYS_NOT_STATED, PILOT_OFFER_JOB_TYPES, US_STATE_CODES, US_STATE_NAMES, type OfferJobType } from "@/lib/pilotOffers";
import {
  COMPANIES_APPLY_HREF, COMPANIES_APPLY_LEAD, COMPANIES_APPLY_LINK, COMPANIES_CLEAR_FILTERS, COMPANIES_EMPTY, COMPANIES_LEAD, COMPANIES_LOAD_FAILED, COMPANIES_MORE, COMPANIES_PATH,
  COMPANIES_RATES_NOTE, COMPANIES_SEO_DESCRIPTION, COMPANIES_TITLE, COMPANY_CARD_OPEN, FILTER_ANY, FILTER_KIND_LABEL, FILTER_MORE, FILTER_ROBOT_LABEL, FILTER_STATE_LABEL,
  FOR_YOUR_JOB, FOR_YOUR_JOB_CHANGE, FOR_YOUR_JOB_DESCRIBE, FOR_YOUR_JOB_EXAMPLE, FOR_YOUR_JOB_NONE, FOR_YOUR_JOB_PRIVATE, FOR_YOUR_JOB_TODAY,
  NOT_JOINED_CLAIM, NOT_JOINED_NONE, NOT_JOINED_TITLE, NOT_JOINED_WEBSITE, notJoinedFoot, notJoinedIntro, notJoinedStateLine,
  ROBOT_KINDS, ROBOT_KINDS_SHOWN, ROBOT_KIND_LABELS, cardOnBlueprintLine, companiesOnFullshift, companyPagePath, filterMoreOn, notJoinedCount, firstFew, jobKindLabel, robotKindsShown, sanitizeCompanyList,
  statesShort, type CompanyCard, type RobotKind,
} from "@/lib/companyProfiles";
import {
  cardRateLines, describedNumbersLine, notJoinedMonthly, notJoinedRateWords, notJoinedSays, notJoinedShownRate, numbersAreExample, todayLine,
  type CardRateLines,
} from "@/lib/companyListRates";
import { useOptionalAuth } from "@/contexts/AuthContext";
import { directoryCheck } from "@/lib/checkedDraft";
import { useDescribedJob, type DescribedJob } from "@/lib/describedJob";
import { jobOffersUrl, sanitizeJobOfferRows, type JobOfferRow } from "@/lib/jobOffers";
import { COMPANIES_NOT_JOINED_CHECKED, notJoinedForKind, type NotJoinedCompany } from "@/data/companiesNotJoined";
import { applicationHref, claimKeyOf } from "@/lib/claimListing";
import "@/components/site/jobListStyles";

type Filters = { kind: OfferJobType | ""; robot: RobotKind | ""; state: string };
const NO_FILTERS: Filters = { kind: "", robot: "", state: "" };

/** The filters as the page's own address keeps them (`?kind=&robot=&state=`), so a filtered list can be shared. */
function filtersFromLocation(): Filters {
  if (typeof window === "undefined") return NO_FILTERS;
  const query = new URLSearchParams(window.location.search);
  const kind = query.get("kind") ?? "", robot = query.get("robot") ?? "", state = (query.get("state") ?? "").toUpperCase();
  return { kind: (PILOT_OFFER_JOB_TYPES as readonly string[]).includes(kind) ? kind as OfferJobType : "",
    robot: (ROBOT_KINDS as readonly string[]).includes(robot) ? robot as RobotKind : "", state: US_STATE_CODES.includes(state) ? state : "" };
}
const queryOf = (filters: Filters, page = 0) => {
  const query = new URLSearchParams();
  if (filters.kind) query.set("kind", filters.kind);
  if (filters.robot) query.set("robot", filters.robot);
  if (filters.state) query.set("state", filters.state);
  if (page) query.set("page", String(page));
  return query.toString();
};

/**
 * One company in the list: its mark, its name, three facts and one link (spec 10, as a directory card). With `rates`
 * (only for a described job of a kind its offer takes: owner, 2026-12-16) its rate, its pace and what it comes to for
 * the job; never otherwise.
 */
function Card({ company, rates }: { company: CompanyCard; rates?: CardRateLines }) {
  const jobs = firstFew(company.kinds, 3);
  return <li className="cd-card">
    <a className="cd-card-link" href={companyPagePath(company.slug)}>
      <div className="cd-card-head">
        <CompanyMark name={company.name} size={48} src={company.markUrl ?? null} />
        <h2>{company.name}</h2>
      </div>
      <ul className="cp-chips" aria-label="Jobs it takes">{jobs.items.map(kind => <li key={kind}>{jobKindLabel(kind)}</li>)}
        {jobs.more > 0 && <li className="cp-chip-more">+{jobs.more}</li>}</ul>
      {company.robots.length > 0 && <ul className="cd-robots" aria-label="Robots it uses">
        {robotKindsShown(company.robots).map(kind => <li key={kind}><RobotDrawing kind={kind} /></li>)}</ul>}
      <p className="cd-fact"><MapPin size={15} aria-hidden="true" />{statesShort(company.states)}</p>
      {company.introductions && <p className="cd-fact"><Users size={15} aria-hidden="true" />{cardOnBlueprintLine(company.introductions)}</p>}
      {rates && <div className="cd-rate">
        {/* "Determined after reviewing the job" is said once, by "No rate yet" below. */}
        {rates.rate !== PAYS_NOT_STATED && <p className="cd-rate-terms">{rates.rate}</p>}
        {rates.pace && <p className="cd-fact">{rates.pace}</p>}
        <p className={`cd-rate-figure${rates.tone === "costs" ? " cd-rate-costs" : ""}`}>{rates.figure}</p>
        {rates.past && <p className="cd-fact">{rates.past}</p>}
      </div>}
      <span className="cd-open">{COMPANY_CARD_OPEN}</span>
    </a>
  </li>;
}

/** A row of filter chips: one choice at a time, "Any" clears it. */
function Chips<T extends string>({ label, value, options, onChange }: { label: string; value: T | ""; options: Array<{ value: T; label: string }>;
  onChange: (value: T | "") => void }) {
  return <div className="cd-filter" role="group" aria-label={label}>
    <span className="cd-filter-label">{label}</span>
    <div className="cd-chips">
      <button type="button" aria-pressed={value === ""} onClick={() => onChange("")}>{FILTER_ANY}</button>
      {options.map(option => <button key={option.value} type="button" aria-pressed={value === option.value}
        onClick={() => onChange(value === option.value ? "" : option.value)}>{option.label}</button>)}
    </div>
  </div>;
}

/**
 * "For your job" (owner, 2026-12-16): the described job's numbers and what it costs today, with a way back to change
 * them; with none described, one quiet line asking for them.
 */
function ForYourJob({ job }: { job: DescribedJob | null }) {
  // With none described: the same bar, the sentence on the left and the link on the right (stacked on a phone).
  if (!job?.kind) return <div className="cd-job cd-job-none">
    <p>{FOR_YOUR_JOB_NONE}</p>
    <a className="b-link" href={POST_PATH}>{FOR_YOUR_JOB_DESCRIBE}</a>
  </div>;
  const numbers = describedNumbersLine(job);
  const today = todayLine(job.numbers);
  return <>
    <div className="cd-job" role="group" aria-label={FOR_YOUR_JOB}>
      <div className="cd-job-what">
        <span className="cd-job-label">{FOR_YOUR_JOB}</span>
        {numbers && <span>{numbers}</span>}
        {numbersAreExample(job) && <span className="cd-job-example">{FOR_YOUR_JOB_EXAMPLE}</span>}
        <a className="b-link" href={POST_PATH}>{FOR_YOUR_JOB_CHANGE}</a>
      </div>
      {today && <p>{FOR_YOUR_JOB_TODAY} <strong>{today}</strong></p>}
    </div>
    <p className="cd-job-private">{FOR_YOUR_JOB_PRIVATE}</p>
  </>;
}

/** The text with its date on one line: a phone broke "2026-12-06" at its hyphen. */
function DateKeptWhole({ text, date }: { text: string; date: string }) {
  const at = text.indexOf(date);
  if (at < 0) return <>{text}</>;
  return <>{text.slice(0, at)}<span className="cd-nj-date">{date}</span>{text.slice(at + date.length)}</>;
}

/**
 * Companies not on Fullshift yet (owner, 2026-12-16), from the checked reference list (`companiesNotJoined.ts`): static,
 * so it is in the prerendered page. Each with what it says, its robot, its published terms and, where it publishes a rate,
 * that rate and, for a described job, what the rate comes to. No "Ask to meet" and no logo.
 */
function NotJoined({ companies, kind, state, job }: {
  companies: readonly NotJoinedCompany[]; kind: OfferJobType | null; state: string; job: DescribedJob | null;
}) {
  const kindChosen = kind !== null;
  // The list is never filtered by state (no data on where they work): with a state picked and a company listed, the
  // intro says it was not checked (owner, 2026-12-16). The state is read from the address after the first draw.
  const stateLine = state && companies.length > 0 ? notJoinedStateLine(state) : null;
  // With none matching, the "none" line alone (site audit, 2026-12-17): the intro, the state line and the source line
  // describe research that is not shown.
  if (companies.length === 0) return <section className="cd-not-joined" aria-labelledby="cd-not-joined-title">
    <h2 id="cd-not-joined-title">{NOT_JOINED_TITLE}</h2>
    <p className="cd-not-joined-none">{NOT_JOINED_NONE}</p>
  </section>;
  return <section className="cd-not-joined" aria-labelledby="cd-not-joined-title">
    <h2 id="cd-not-joined-title">{NOT_JOINED_TITLE}</h2>
    <p className="cd-not-joined-intro">{notJoinedIntro(kindChosen)}{stateLine && ` ${stateLine}`}</p>
    <ul className="cd-not-joined-list" aria-label={NOT_JOINED_TITLE}>{companies.map(company => {
        // A published rate follows everyone's rule (owner, 2026-12-16): only once a job is described, and only for a
        // company that takes the described job's kind. Otherwise the row says its terms in words alone.
        const rate = notJoinedShownRate(company, !kind || job?.kind === kind ? job?.kind : null);
        const monthly = rate && job ? notJoinedMonthly(rate, job.numbers) : null;
        const says = notJoinedSays(company, kind);
        return <li key={company.name}>
          <div className="cd-nj-who">
            <h3>{company.name}</h3>
            <p>{company.robot}</p>
            <p>{says}</p>
          </div>
          <div className="cd-nj-terms">
            {rate && <p className="cd-nj-rate">{notJoinedRateWords(rate)}</p>}
            {monthly && <p className="cd-fact">If one robot can keep up, before set-up. Pace and local availability unknown.</p>}
            {monthly && <p className="cd-nj-monthly">{monthly}</p>}
            <p>{company.terms}</p>
          </div>
          <div className="cd-nj-links">
            <a className="b-link" href={company.website} target="_blank" rel="noopener noreferrer">{NOT_JOINED_WEBSITE}
              <span className="cd-visually-hidden"> ({company.name}, opens in a new tab)</span></a>
            {/* Carries this listing's key; the form prefills the name and website from our own list (owner, 2026-12-16). */}
            {/* The company's name for a screen reader, as on "Its website", so the repeated links can be told apart (2026-12-17). */}
            <a className="b-link" href={applicationHref(claimKeyOf(company.name))}>{NOT_JOINED_CLAIM}
              <span className="cd-visually-hidden"> ({company.name})</span></a>
          </div>
        </li>;
      })}</ul>
    <p className="cd-note"><DateKeptWhole text={notJoinedFoot(COMPANIES_NOT_JOINED_CHECKED)} date={COMPANIES_NOT_JOINED_CHECKED} /></p>
  </section>;
}

/**
 * Robot companies (/companies, spec 10): every listed company as a card, with filters across the top for the kind of
 * job and the state, and the robot under "More filters" (site audit, 2026-12-17), as a directory people already know.
 * Only companies listed under the offer statement that says so. With none listed: no count, one line, "Post a job" and a link for a company to apply.
 *
 * Owner, 2026-12-16 (the approved mockup): a "For your job" bar from the job described in this browser; the kind filter
 * starts on its kind; a card shows its company's rate only when a job is described and the filter is on its kind (the
 * offers come from `/api/public/job-offers`, never from the list's own read); and a second section, "Not on Fullshift
 * yet", always shows, so the page is never empty.
 */
export default function Companies() {
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [companies, setCompanies] = useState<CompanyCard[] | null>(null);
  const [total, setTotal] = useState(0);
  const [nextPage, setNextPage] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [offers, setOffers] = useState<{ kind: OfferJobType; rows: JobOfferRow[] } | null>(null);
  // "More filters" (the robot filter): closed, unless the address already sets a robot.
  const [moreOpen, setMoreOpen] = useState(false);
  // The described job lives in this browser: read only once drawn, so the first draw matches the prerendered page.
  const stored = useDescribedJob();
  const [drawn, setDrawn] = useState(false);
  useEffect(() => { setDrawn(true); }, []);
  const job = drawn ? stored : null;
  const auth = useOptionalAuth();
  const checked = job && job.kind === filters.kind && auth && !auth.loading
    ? directoryCheck(job, auth.currentUser?.uid ?? null) : undefined;
  const comparisonJob = job && checked?.limitedSavings ? { ...job, numbers: { ...job.numbers, payAnHour: null } } : job;
  useEffect(() => {
    const fromAddress = filtersFromLocation();
    // The kind filter starts on the described job's kind (owner, 2026-12-16); the person can change it.
    setFilters(fromAddress.kind || !stored?.kind ? fromAddress : { ...fromAddress, kind: stored.kind });
    if (fromAddress.robot) setMoreOpen(true);
    // Only the first draw: a later change to the stored job does not move a filter the person set.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Rates only for a described job and only while the filter is on its kind: the offers of that kind, read once.
  const ratesKind = job?.kind && filters.kind === job.kind ? job.kind : null;
  useEffect(() => {
    if (!ratesKind || offers?.kind === ratesKind) return;
    let active = true;
    fetch(jobOffersUrl(ratesKind)).then(response => response.ok ? response.json() : null)
      .then(body => { if (active) setOffers({ kind: ratesKind, rows: sanitizeJobOfferRows(body).filter(row => row.offer.kinds.includes(ratesKind)) }); })
      .catch(() => { if (active) setOffers({ kind: ratesKind, rows: [] }); });
    return () => { active = false; };
  }, [ratesKind, offers?.kind]);
  const rowsBySlug = new Map((ratesKind && offers?.kind === ratesKind ? offers.rows : []).map(row => [row.slug, row]));
  const ratesFor = (slug: string) => {
    const row = rowsBySlug.get(slug);
    return row && comparisonJob ? cardRateLines(row, comparisonJob.numbers, comparisonJob.kind) : undefined;
  };
  // Which read of the list is on screen: a later page that answers for an earlier one is dropped.
  const listRead = useRef(0);
  useEffect(() => {
    let active = true;
    listRead.current += 1;
    setFailed(false);
    setNextPage(null);
    const failure = () => { setFailed(true); setCompanies(null); };
    fetch(`/api/public/companies?${queryOf(filters)}`).then(response => response.ok ? response.json() : null).then(body => {
      if (!active) return;
      const list = sanitizeCompanyList(body);
      if (!list) { failure(); return; }
      setCompanies(list.companies); setTotal(list.total); setNextPage(list.nextPage);
    }).catch(() => { if (active) failure(); });
    return () => { active = false; };
  }, [filters.kind, filters.robot, filters.state]);
  function change(next: Filters) {
    setFilters(next);
    const query = queryOf(next);
    window.history.replaceState(null, "", `${COMPANIES_PATH}${query ? `?${query}` : ""}`);
  }
  async function more() {
    if (nextPage === null || loadingMore) return;
    setLoadingMore(true);
    const read = listRead.current;
    try {
      const list = sanitizeCompanyList(await fetch(`/api/public/companies?${queryOf(filters, nextPage)}`).then(response => response.json()));
      if (list && read === listRead.current) { setCompanies(current => [...(current ?? []), ...list.companies]); setNextPage(list.nextPage); }
    } catch { /* The button stays; a press tries again. */ }
    finally { setLoadingMore(false); }
  }
  const filtered = Boolean(filters.kind || filters.robot || filters.state);
  const shown = (companies ?? []).map(company => ({ company, rates: ratesFor(company.slug) }));
  const ratesShown = shown.some(card => card.rates);
  // The companies not on Fullshift yet: by the kind filter, and by the robot filter where the list names the robot.
  const notJoined = notJoinedForKind(filters.kind || null).filter(company => !filters.robot || !company.robotKind || company.robotKind === filters.robot);
  return <>
    <SEO title={`${COMPANIES_TITLE} | Fullshift`} description={COMPANIES_SEO_DESCRIPTION} canonical={COMPANIES_PATH} noIndex />
    {/* Bench's page box and type (2026-12-11), as the approved mockup lays it out (owner, 2026-12-16). */}
    <div className="cd-page bench-page bench-width b-pad">
      <header className="cd-intro">
        <h1>{COMPANIES_TITLE}</h1>
        <p className="b-lead">{COMPANIES_LEAD}</p>
      </header>
      <ForYourJob job={job} />
      {/* What a site knows first, its kind of job and its state; the robot behind "More filters" (site audit, 2026-12-17). */}
      <div className="cd-filters">
        <Chips label={FILTER_KIND_LABEL} value={filters.kind} onChange={kind => change({ ...filters, kind })}
          options={PILOT_OFFER_JOB_TYPES.map(kind => ({ value: kind, label: jobKindLabel(kind) }))} />
        <label className="cd-filter cd-state"><span className="cd-filter-label">{FILTER_STATE_LABEL}</span>
          <select value={filters.state} onChange={event => change({ ...filters, state: event.target.value })}>
            <option value="">{FILTER_ANY}</option>
            {US_STATE_CODES.map(code => <option key={code} value={code}>{US_STATE_NAMES[code]}</option>)}
          </select></label>
        <details className="cd-more-filters" open={moreOpen} onToggle={event => setMoreOpen(event.currentTarget.open)}>
          {/* A set filter shows on the summary, so a closed disclosure never narrows the list unseen. */}
          <summary><span>{FILTER_MORE}{filters.robot && <><span aria-hidden="true"> · 1</span>
            <span className="cd-visually-hidden">, {filterMoreOn(1)}</span></>}</span></summary>
          <Chips label={FILTER_ROBOT_LABEL} value={filters.robot} onChange={robot => change({ ...filters, robot })}
            options={ROBOT_KINDS_SHOWN.map(kind => ({ value: kind, label: ROBOT_KIND_LABELS[kind] }))} />
        </details>
      </div>
      {failed && <p className="cd-status" role="alert">{COMPANIES_LOAD_FAILED}</p>}
      {/* The page's one polite live region (site audit, 2026-12-17): the companies on Fullshift apart from those read
          from their own websites, the second linked to their section. Never "0 companies" (2026-12-06 redesign). */}
      <p className="cd-count" role="status">{failed ? null : companies === null ? "Loading…" : <>
        <span>{companies.length > 0 ? companiesOnFullshift(total) : COMPANIES_EMPTY}</span>
        {notJoined.length > 0 && <><span aria-hidden="true"> · </span><span className="cd-visually-hidden">. </span>
          <a className="b-link" href="#cd-not-joined-title">{notJoinedCount(notJoined.length)}</a></>}
      </>}</p>
      {companies !== null && <>
        {companies.length === 0 ? <div className="cd-empty">
          {filters.kind && <TaskUpdates route="direct_signup" key={queryOf(filters)} initialState={filters.state || checked?.state} suggested={checked?.suggested}
            task={checked?.task ?? { kind: filters.kind, task: jobKindLabel(filters.kind), source: "accepted" }} />}
          <div className="b-actions cd-none-actions">
            <a className="cd-button" href={POST_PATH}>{SITE_ACTION}</a>
            {filtered && <button type="button" className="b-link cd-clear" onClick={() => change(NO_FILTERS)}>{COMPANIES_CLEAR_FILTERS}</button>}
          </div>
          {/* For deployment companies, apart from the site's own actions above (owner, 2026-12-16). */}
          <p className="cd-apply-line">{COMPANIES_APPLY_LEAD} <a className="b-link" href={COMPANIES_APPLY_HREF}>{COMPANIES_APPLY_LINK}</a></p>
        </div> : <ul className="cd-grid" aria-label={COMPANIES_TITLE}>{shown.map(({ company, rates }) =>
          <Card key={company.slug} company={company} rates={rates} />)}</ul>}
        {nextPage !== null && <button type="button" className="cd-more" onClick={() => void more()} disabled={loadingMore}>
          {loadingMore ? "Loading…" : COMPANIES_MORE}</button>}
        {ratesShown && <p className="cd-note"><span>{COMPANIES_RATES_NOTE}</span> Estimates assume the stated pace and full labor replacement, before set-up. Check availability at your site.</p>}
      </>}
      <NotJoined companies={notJoined} kind={filters.kind || null} state={filters.state} job={job} />
    </div>
  </>;
}
