import { CalendarClock, CircleDollarSign, Gauge, LayoutGrid, Package, Plug, Repeat, Timer, Truck, User, Warehouse, Wifi, type LucideIcon }
  from "lucide-react";
import { COMPANY_OWN_FIGURE, SITE_PROVIDES_LABELS, fleetLines, itemsPerHourLine, paysIsFree, paysOnceAtRateLine, pilotProvidesLabel, pilotTermFacts, type PilotOfferTerms,
  type PilotTermKey, type PilotTermsReader, type SiteProvides } from "@/lib/pilotOffers";
import { RobotIcon } from "@/components/site/RobotDrawing";

const TERM_ICONS: Readonly<Record<PilotTermKey, LucideIcon>> = { weeks: Timer, pays: CircleDollarSign, start: CalendarClock, after: Repeat };
const PROVIDES_ICONS: Readonly<Record<SiteProvides, LucideIcon>> = { floor_space: LayoutGrid, power: Plug, wifi: Wifi, a_person: User,
  storage: Warehouse, sample_items: Package, loading_access: Truck };

/**
 * A company's dollar figure, the same words, set so that a narrow column breaks it between the amount and its unit
 * ("$4,000 to $6,000" then "in total"), never inside either.
 */
function Figure({ value }: { value: string }) {
  const parts = /^(\$[\d,]+(?:\.\d\d)?(?: to \$[\d,]+(?:\.\d\d)?)?) (.+)$/.exec(value);
  if (!parts) return <>{value}</>;
  return <><span className="pilot-figure-part">{parts[1]}</span> <span className="pilot-figure-part">{parts[2]}</span></>;
}

/**
 * A deployment offer's terms at a glance (owner, 2026-11-28: fewer words, more to see): four stats, each its value over
 * a short muted label, with no box, then what the site provides as small tagged icons. "Free" is a small green tag; a
 * company's dollar figure is the boldest text, with "Company's figure, not a quote" under it wherever a site reads it.
 *
 * One component for the site's offer card, the company's request banner and the deployment sheet, so the three always
 * read alike; `reader` words it for who reads it. `layout="grid"` is the site's card (owner, 2026-12-01: the card "just
 * doesn't look like good UI / not super professional with spacing and lines"): a facts grid with a small label above each
 * value, two across on a phone and four on a wide screen, and "Free" in the same type as the other values (`job-page.css`).
 * The icons are decoration only: every fact is also in text.
 */
export function PilotTerms({ terms, reader = "site", label, layout = "stack" }: { terms: PilotOfferTerms; reader?: PilotTermsReader;
  label: string; layout?: "stack" | "grid" }) {
  const provides = pilotProvidesLabel(reader);
  // Only the company's own "Nothing" is Free; not stated reads "Determined after reviewing the job" (first-yes design).
  const free = paysIsFree(terms.sitePays);
  // The grid sets every value alike, "Free" included; elsewhere "Free" is still its small green tag.
  const freeTag = layout !== "grid";
  // The robot's pace, the company's own figure (owner, 2026-12-16): "Up to 45 an hour", when stated.
  const pace = itemsPerHourLine(terms);
  return <div className={`pilot-terms pilot-terms-${layout}`} role="group" aria-label={label}>
    <dl className="pilot-term-tiles">
      {pilotTermFacts(terms, reader).map(fact => {
        const Icon = TERM_ICONS[fact.key];
        const kind = fact.key !== "pays" ? "" : free ? " pilot-term-free" : " pilot-term-figure";
        return <div key={fact.key} className={`pilot-term pilot-term-${fact.key}${kind}`}>
          <dt><Icon size={13} aria-hidden="true" />{fact.label}</dt>
          <dd>{fact.key === "pays" && free ? freeTag ? <span className="pilot-free-tag">{fact.value}</span> : fact.value
            : fact.key === "pays" ? <Figure value={fact.value} /> : fact.value}
            {/* What goes with the figure (a minimum of hours, a set-up amount), each its own line, above the note that
                covers them all. */}
            {fact.more?.map(line => <span key={line} className="pilot-term-more">{line}</span>)}
            {fact.note && <small>{fact.note}</small>}</dd>
        </div>;
      })}
    </dl>
    {terms.fleet?.length ? <Fleet terms={terms} reader={reader} /> : null}
    {(terms.paysOnceAtRate || pace || terms.siteProvides.length > 0) && <div className="pilot-terms-extra">
      {/* The company's own term (owner-approved, 2026-11-30): the site reads it in exactly these words. */}
      {terms.paysOnceAtRate && <p className="pilot-term-rate"><Gauge size={13} aria-hidden="true" />{paysOnceAtRateLine(reader)}</p>}
      {pace && <p className="pilot-term-rate pilot-term-pace"><Timer size={13} aria-hidden="true" />{pace}</p>}
      {terms.siteProvides.length > 0 && <div className="pilot-provides">
        <span className="pilot-provides-label">{provides}</span>
        <ul aria-label={provides}>
          {terms.siteProvides.map(item => {
            const Icon = PROVIDES_ICONS[item];
            return <li key={item}><Icon size={13} aria-hidden="true" />{SITE_PROVIDES_LABELS[item]}</li>;
          })}
        </ul>
      </div>}
    </div>}
  </div>;
}

/** What the list of robots is called, for who reads it. */
export const fleetLabel = (reader: PilotTermsReader) => reader === "company" ? "Your robots" : "Robots";

/**
 * The offer's robots (an option for the owner, 2026-12-06, after RoboWork's "Robot Fleet": "just copy the ui/ux of how
 * robowork does it"): one row each, its drawing, its name and what it is, its rates on one line, its minimum booking and
 * how it works as small tags; "Company's figure, not a quote" under the rates wherever a site reads them.
 */
function Fleet({ terms, reader }: { terms: PilotOfferTerms; reader: PilotTermsReader }) {
  const lines = fleetLines(terms);
  const robots = terms.fleet ?? [];
  const priced = lines.some(line => line.rates);
  return <div className="pilot-fleet">
    <span className="pilot-fleet-label">{fleetLabel(reader)}</span>
    <ul aria-label={fleetLabel(reader)}>
      {lines.map((line, at) => <li key={at} className="pilot-fleet-robot">
        <span className="pilot-fleet-picture" aria-hidden="true"><RobotIcon kind={robots[at].kind} /></span>
        <div className="pilot-fleet-words">
          <p className="pilot-fleet-name"><strong>{line.title}</strong>{line.detail && <span>{line.detail}</span>}</p>
          {/* Each rate whole on its line ("$2,500 a month"), the line breaking only after a rate's dot. */}
          {line.rates && <p className="pilot-fleet-rates">{line.rates.split(" · ").map((rate, index, all) => <span key={rate}>
            {index > 0 && " "}<span className="pilot-fleet-rate">{rate}{index < all.length - 1 && " ·"}</span></span>)}</p>}
          {line.minimum && <p className="pilot-fleet-minimum">{line.minimum}</p>}
          {line.runs.length > 0 && <ul className="pilot-fleet-runs" aria-label="How it works">
            {line.runs.map(run => <li key={run}>{run}</li>)}</ul>}
        </div>
      </li>)}
    </ul>
    {priced && reader !== "company" && <small className="pilot-fleet-note">{COMPANY_OWN_FIGURE}</small>}
  </div>;
}

export default PilotTerms;
