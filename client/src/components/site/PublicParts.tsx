/**
 * The parts the public pages are built from (2026-12-06 redesign): a section with its small label, the two kinds of
 * button, a card with an icon, the numbered steps and the example tiles. One set of styles
 * (the public-pages part of `bare-public.css`), so the home page, Find jobs and the companies list keep the same rhythm. These parts carry no
 * words of their own; every word comes from `publicCopy.ts` or the page.
 */
import type { ReactNode } from "react";
import { BadgeCheck, Boxes, ClipboardCheck, FileText, Handshake, Layers, LockKeyhole, Package, Shirt, Split, UtensilsCrossed, type LucideIcon } from "lucide-react";
import type { HowStep } from "@/lib/publicCopy";
import { jobExampleHref, type JobExample, type JobExampleIcon } from "@/lib/jobExamples";

/** A page section: a small label (its heading when no title is given), an optional title and lead, then its body. */
export function PublicSection({ id, label, title, lead, children, className, tone }: {
  id?: string; label: string; title?: ReactNode; lead?: ReactNode; children?: ReactNode; className?: string; tone?: "band";
}) {
  const headingId = `${id ?? label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-heading`;
  const classes = ["pp-section", tone === "band" ? "pp-band" : "", className ?? ""].filter(Boolean).join(" ");
  return <section className={classes} id={id} aria-labelledby={headingId}>
    <div className="pp-wrap">
      <header className="pp-section-head">
        {title ? <><p className="pp-label">{label}</p><h2 id={headingId}>{title}</h2></> : <h2 className="pp-label" id={headingId}>{label}</h2>}
        {lead && <p className="pp-lead">{lead}</p>}
      </header>
      {children}
    </div>
  </section>;
}

/** A link styled as the page's filled button, or (`quiet`) as its outlined second action. */
export function PublicButton({ href, children, quiet = false, describedBy }: { href: string; children: ReactNode; quiet?: boolean; describedBy?: string }) {
  return <a className={quiet ? "pp-button pp-button-quiet" : "pp-button"} href={href} aria-describedby={describedBy}>{children}</a>;
}

/** Numbered steps (01, 02, 03), each with its title, a short fact and one line. */
export function PublicSteps({ steps, label, titleAs: Title = "h3", stacked }: {
  steps: readonly (Omit<HowStep, "fact" | "line"> & Partial<Pick<HowStep, "fact" | "line">>)[]; label: string; titleAs?: "h3" | "h4"; stacked?: boolean;
}) {
  return <ol className={stacked ? "pp-steps pp-steps-stacked" : "pp-steps"} aria-label={label}>
    {steps.map((step, index) => <li key={step.key} className="pp-step">
      <span className="pp-step-number" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
      <div className="pp-step-body">
        <Title className="pp-step-title">{step.title}</Title>
        {step.fact && <p className="pp-step-fact">{step.fact}</p>}
        {step.line && <p className="pp-step-line">{step.line}</p>}
      </div>
    </li>)}
  </ol>;
}

const CARD_ICONS: Record<string, LucideIcon> = { lock: LockKeyhole, badge: BadgeCheck, free: Handshake, words: FileText, visit: ClipboardCheck };

/** Cards with an icon, a title and one line: the trust cards and Find jobs' three benefits. */
export function PublicCards({ cards, label }: { cards: ReadonlyArray<{ key: string; icon: string; title: string; line: string }>; label: string }) {
  return <ul className="pp-cards" aria-label={label}>
    {cards.map(card => {
      const Icon = CARD_ICONS[card.icon] ?? BadgeCheck;
      return <li key={card.key} className="pp-card">
        <span className="pp-icon" aria-hidden="true"><Icon size={22} strokeWidth={1.75} /></span>
        <h3>{card.title}</h3>
        <p>{card.line}</p>
      </li>;
    })}
  </ul>;
}

const EXAMPLE_ICONS: Record<JobExampleIcon, LucideIcon> = {
  package: Package, shirt: Shirt, layers: Layers, utensils: UtensilsCrossed, boxes: Boxes, split: Split,
};

export function JobExampleIconFor({ icon, size = 22 }: { icon: JobExampleIcon; size?: number }) {
  const Icon = EXAMPLE_ICONS[icon];
  return <Icon size={size} strokeWidth={1.75} aria-hidden="true" />;
}

/** The example tiles: each opens the posting form with its words in the box (`?job=`), for the site to edit. */
export function JobExampleTiles({ examples, label }: { examples: readonly JobExample[]; label: string }) {
  return <ul className="pp-tiles" aria-label={label}>
    {examples.map(example => <li key={example.key}>
      <a className="pp-tile" href={jobExampleHref(example)}>
        <span className="pp-icon" aria-hidden="true"><JobExampleIconFor icon={example.icon} /></span>
        <span className="pp-tile-title">{example.title}</span>
        <span className="pp-tile-line">{example.starter}</span>
      </a>
    </li>)}
  </ul>;
}
