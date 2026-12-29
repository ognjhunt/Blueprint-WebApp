import { ArrowUpRight, ChevronDown } from "lucide-react";
import type { setupForJob } from "@/data/deployableSetups";
import { usd, usdCents } from "@/lib/jobEstimate";

const amount = (value: number) => value % 1 ? usdCents(value) : usd(value);
const longDate = (day: string) => new Date(day).toLocaleDateString("en-US", { dateStyle: "long", timeZone: "UTC" });

// Our own rough estimate of what a seller's page can't tell: sales tax, shipping, putting the box together, small parts and
// wiring, and an installer. About 1,650 for the box and its buttons, 800 for the installer and up to 800 in tax, with room
// either way.
const EXTRA_USD = [2000, 5000] as const;

/**
 * A "yes" with the robot doing it (owner, 2026-12-29): the benchmark's own clip, who filmed it and how it did, then what to
 * buy, from whom, and what the place needs. The site buys from the makers itself. The email form that asks about it comes
 * right after (`setup` on TaskUpdates). The words around the list are true of the one setup listed today: a setup with other
 * arms or another box needs its own. `preload="none"`: nothing is asked of the publisher until the visitor presses play.
 */
export function SetupVideo({ match }: { match: NonNullable<ReturnType<typeof setupForJob>> }) {
  const { setup, tests } = match;
  const sum = (items: typeof setup.equipment) => items.reduce((total, item) => total + item.listUsd * (item.count ?? 1), 0);
  // The oldest day an amount was seen, so the date is true of every line.
  const seen = setup.equipment.map(item => item.seen).sort()[0];
  const of = (part?: "guard" | "spare") => setup.equipment.filter(item => item.part === part);
  const list = (label: string, items: typeof setup.equipment) => <ul className="dj-buy" aria-label={label}>
    {items.map(({ name, count = 1, href, listUsd, note }) => <li key={name}>
      <a href={href} target="_blank" rel="noopener noreferrer">{count > 1 && `${count} × `}{name}</a>
      <strong>{amount(listUsd * count)}</strong>
      {(count > 1 || note) && <small>{[count > 1 && `${amount(listUsd)} each.`, note].filter(Boolean).join(" ")}</small>}
    </li>)}
  </ul>;
  const folded = (label: string, items: typeof setup.equipment) => <details>
    <summary><span>{label}<small>{items.length} items</small></span><strong>{amount(sum(items))}<ChevronDown aria-hidden="true" /></strong></summary>
    {list(label, items)}
  </details>;
  return <section className="dj-setup" aria-labelledby="setup-title">
    {tests.slice(0, 3).map(test => <figure key={test.clip}>
      <video controls muted loop playsInline preload="none" poster={test.poster} src={test.clip} aria-label={`${setup.title}, filmed by ${test.by}`} />
      <figcaption>
        <strong>{setup.title}</strong>
        <span>{test.by} tested this setup. It got {test.right} of {test.tries} right, at about {Math.floor(test.unitsPerHour).toLocaleString("en-US")} an hour. This isn’t your site.</span>
        <a href={test.href} target="_blank" rel="noopener noreferrer">See the test<ArrowUpRight aria-hidden="true" size={15} /></a>
      </figcaption>
    </figure>)}
    <h2 id="setup-title">Want this setup?</h2>
    <p>You buy it straight from the makers and their shops. No payment goes through Fullshift.</p>
    <p>Plan for up to four hours a day with light items, about half a pound each. That’s our own starting limit. The maker warns against heavy daily use of these arms.</p>
    <h3>What to buy</h3>
    <p>The equipment in the video:</p>
    {list("The equipment in the video", of())}
    <p>The robot may only work inside a closed clear box, with a door that stays locked until the arms are down and their power is off. The arms fall when their power is cut, and they aren’t made to work next to people in the open.</p>
    <div className="dj-match-groups">
      {folded("The closed box, its lock and its buttons", of("guard"))}
      {folded("Spare parts, so one broken piece doesn’t stop the work", of("spare"))}
    </div>
    <p className="dj-buy-total"><strong>Total</strong> <strong>{amount(sum(setup.equipment))}</strong></p>
    <p>Spread over 36 months, that’s about {usd(sum(setup.equipment) / 36)} a month before interest.</p>
    <p><strong>Not in this total:</strong> sales tax, shipping, putting the box together, small parts and wiring, and an installer. Our own rough estimate for these is {usd(EXTRA_USD[0])} to {usd(EXTRA_USD[1])} more.</p>
    <p>You also need a small computer and a stand for the top camera. We have no confirmed amount for them. The arms don’t come with the software that does this job, so ask us about it before you order.</p>
    <p className="dj-buy-notes">The amounts in the list are the sellers’ own, seen on {longDate(seen)}. They can change.</p>
    <h3>What your place needs</h3>
    <ul>
      <li>A sturdy table of about 6 by 4 feet, or the space for one</li>
      <li>A power outlet</li>
      <li>Internet</li>
      <li>Someone to receive the deliveries</li>
    </ul>
  </section>;
}
