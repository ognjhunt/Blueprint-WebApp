import { CalendarClock, CircleDollarSign, LayoutGrid, Package, Plug, Repeat, Timer, Truck, User, Warehouse, Wifi, type LucideIcon }
  from "lucide-react";
import { SITE_PROVIDES_LABELS, pilotProvidesLabel, pilotTermFacts, type PilotOfferTerms, type PilotTermKey, type PilotTermsReader,
  type SiteProvides } from "@/lib/pilotOffers";

const TERM_ICONS: Readonly<Record<PilotTermKey, LucideIcon>> = { weeks: Timer, pays: CircleDollarSign, start: CalendarClock, after: Repeat };
const PROVIDES_ICONS: Readonly<Record<SiteProvides, LucideIcon>> = { floor_space: LayoutGrid, power: Plug, wifi: Wifi, a_person: User,
  storage: Warehouse, sample_items: Package, loading_access: Truck };

/**
 * A pilot offer's terms at a glance (owner, 2026-11-28: fewer words, more to see): four tiles, each an icon, a short
 * label and the value, then what the site provides as small tagged icons. One component for the site's offer card, the
 * company's request banner and the pilot sheet, so the three always read alike; `reader` words it for who reads it. The
 * icons are decoration only: every fact is also in text.
 */
export function PilotTerms({ terms, reader = "site", label }: { terms: PilotOfferTerms; reader?: PilotTermsReader; label: string }) {
  const provides = pilotProvidesLabel(reader);
  return <div className="pilot-terms" role="group" aria-label={label}>
    <dl className="pilot-term-tiles">
      {pilotTermFacts(terms, reader).map(fact => {
        const Icon = TERM_ICONS[fact.key];
        return <div key={fact.key}>
          <dt><Icon size={15} aria-hidden="true" />{fact.label}</dt>
          <dd>{fact.value}{fact.note && <small>{fact.note}</small>}</dd>
        </div>;
      })}
    </dl>
    {terms.siteProvides.length > 0 && <div className="pilot-provides">
      <span className="pilot-provides-label">{provides}</span>
      <ul aria-label={provides}>
        {terms.siteProvides.map(item => {
          const Icon = PROVIDES_ICONS[item];
          return <li key={item}><Icon size={14} aria-hidden="true" />{SITE_PROVIDES_LABELS[item]}</li>;
        })}
      </ul>
    </div>}
  </div>;
}

export default PilotTerms;
