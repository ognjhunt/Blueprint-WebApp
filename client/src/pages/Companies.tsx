import { useEffect, useState } from "react";
import { MapPin, Users } from "lucide-react";
import { SEO } from "@/components/SEO";
import { AssemblyPlate } from "@/components/site/BenchArt";
import { CompanyMark } from "@/components/site/CompanyMark";
import { RobotDrawing } from "@/components/site/RobotDrawing";
import { POST_JOB, POST_PATH } from "@/lib/publicCopy";
import { PILOT_OFFER_JOB_TYPES, US_STATE_CODES, US_STATE_NAMES, type OfferJobType } from "@/lib/pilotOffers";
import {
  COMPANIES_APPLY_HREF, COMPANIES_APPLY_LINK, COMPANIES_CLEAR_FILTERS, COMPANIES_EMPTY, COMPANIES_LEAD, COMPANIES_LOAD_FAILED, COMPANIES_MORE, COMPANIES_NONE_MATCH, COMPANIES_PATH,
  COMPANIES_SEO_DESCRIPTION, COMPANIES_TITLE, COMPANY_CARD_OPEN, FILTER_ANY, FILTER_KIND_LABEL, FILTER_ROBOT_LABEL, FILTER_STATE_LABEL,
  ROBOT_KINDS, ROBOT_KINDS_SHOWN, ROBOT_KIND_LABELS, cardOnBlueprintLine, companiesCount, companyPagePath, firstFew, jobKindLabel, robotKindsShown, sanitizeCompanyList,
  statesShort, type CompanyCard, type RobotKind,
} from "@/lib/companyProfiles";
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

/** One company in the list: its mark, its name, three facts and one link (spec 10, as a directory card). */
function Card({ company }: { company: CompanyCard }) {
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
 * Deployment companies (/companies, spec 10): every listed company as a card, with filter chips across the top for the
 * kind of job, the robot and the state, as a directory people already know. Only companies listed under the offer
 * statement that says so; never a company's terms. With none listed at all: no filters and no count, one line, a link
 * for a company to apply and the "Post a job" button (2026-12-06 redesign).
 */
export default function Companies() {
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [companies, setCompanies] = useState<CompanyCard[] | null>(null);
  const [total, setTotal] = useState(0);
  const [nextPage, setNextPage] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  useEffect(() => { setFilters(filtersFromLocation()); }, []);
  useEffect(() => {
    let active = true;
    setFailed(false);
    fetch(`/api/public/companies?${queryOf(filters)}`).then(response => response.ok ? response.json() : null).then(body => {
      if (!active) return;
      const list = sanitizeCompanyList(body);
      if (!list) { setFailed(true); return; }
      setCompanies(list.companies); setTotal(list.total); setNextPage(list.nextPage);
    }).catch(() => { if (active) setFailed(true); });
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
    try {
      const list = sanitizeCompanyList(await fetch(`/api/public/companies?${queryOf(filters, nextPage)}`).then(response => response.json()));
      if (list) { setCompanies(current => [...(current ?? []), ...list.companies]); setNextPage(list.nextPage); }
    } catch { /* The button stays; a press tries again. */ }
    finally { setLoadingMore(false); }
  }
  const filtered = Boolean(filters.kind || filters.robot || filters.state);
  // Filters and the count only once there is something to filter: never "0 companies" over an empty list.
  const noneListed = companies !== null && !filtered && total === 0 && companies.length === 0;
  const showFilters = filtered || (companies !== null && !noneListed);
  return <>
    <SEO title={`${COMPANIES_TITLE} | Blueprint`} description={COMPANIES_SEO_DESCRIPTION} canonical={COMPANIES_PATH} />
    {/* Bench's page box and type (2026-12-11). With none listed at all: Bench's intro beside the drawing, the line, "Post a
        job" and the way to apply. */}
    <div className="cd-page bench-page bench-width b-pad">
      {noneListed ? <section className="b-intro cd-none" aria-labelledby="cd-title">
        <div className="b-intro-copy">
          <h1 id="cd-title">{COMPANIES_TITLE}</h1>
          <p className="b-lead" role="status">{COMPANIES_EMPTY}</p>
          <div className="b-actions cd-none-actions">
            <a className="cd-button" href={POST_PATH}>{POST_JOB}</a>
            <a className="b-link" href={COMPANIES_APPLY_HREF}>{COMPANIES_APPLY_LINK}</a>
          </div>
        </div>
        <div className="b-diagram"><AssemblyPlate /></div>
      </section> : <>
        <header className="cd-intro">
          <h1>{COMPANIES_TITLE}</h1>
          <p className="b-lead">{COMPANIES_LEAD}</p>
        </header>
        {showFilters && <div className="cd-filters">
          <Chips label={FILTER_KIND_LABEL} value={filters.kind} onChange={kind => change({ ...filters, kind })}
            options={PILOT_OFFER_JOB_TYPES.map(kind => ({ value: kind, label: jobKindLabel(kind) }))} />
          <Chips label={FILTER_ROBOT_LABEL} value={filters.robot} onChange={robot => change({ ...filters, robot })}
            options={ROBOT_KINDS_SHOWN.map(kind => ({ value: kind, label: ROBOT_KIND_LABELS[kind] }))} />
          <label className="cd-filter cd-state"><span className="cd-filter-label">{FILTER_STATE_LABEL}</span>
            <select value={filters.state} onChange={event => change({ ...filters, state: event.target.value })}>
              <option value="">{FILTER_ANY}</option>
              {US_STATE_CODES.map(code => <option key={code} value={code}>{US_STATE_NAMES[code]}</option>)}
            </select></label>
        </div>}
        {failed && <p className="cd-status" role="alert">{COMPANIES_LOAD_FAILED}</p>}
        {companies === null && !failed && <p className="cd-status" role="status">Loading…</p>}
        {companies !== null && <>
          <p className="cd-count" role="status">{companiesCount(total)}</p>
          {companies.length === 0 ? <div className="cd-empty">
            <p>{filtered ? COMPANIES_NONE_MATCH : COMPANIES_EMPTY}</p>
            {filtered && <button type="button" className="b-link cd-clear" onClick={() => change(NO_FILTERS)}>{COMPANIES_CLEAR_FILTERS}</button>}
          </div> : <ul className="cd-grid" aria-label={COMPANIES_TITLE}>{companies.map(company => <Card key={company.slug} company={company} />)}</ul>}
          {nextPage !== null && <button type="button" className="cd-more" onClick={() => void more()} disabled={loadingMore}>
            {loadingMore ? "Loading…" : COMPANIES_MORE}</button>}
        </>}
      </>}
    </div>
  </>;
}
