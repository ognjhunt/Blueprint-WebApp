/**
 * The parts the public pages are built from (2026-12-06 redesign): a section with its small label, the two kinds of
 * button, the cards (a title and a line), the numbered steps and the example tiles, each with the line drawing of its
 * kind of job (2026-12-09). One set of styles (the public-pages part of `bare-public.css`), so the home page, Find jobs
 * and the companies list keep the same rhythm. These parts carry no words of their own; every word comes from
 * `publicCopy.ts` or the page.
 */
import type { ReactNode } from "react";
import { Boxes, Layers, Package, Shirt, Split, UtensilsCrossed, type LucideIcon } from "lucide-react";
import type { HowStep } from "@/lib/publicCopy";
import type { JobExampleIcon } from "@/lib/jobExamples";

/**
 * A page section: its heading, an optional lead, then its body. With only a label, the label is the h2; with a title, the
 * title is the h2 and the label is not shown (2026-12-11: no small labels over headings). `split` puts the heading in a
 * left column beside the body on a wide screen.
 */
export function PublicSection({ id, label, title, lead, children, className, tone, split }: {
  id?: string; label: string; title?: ReactNode; lead?: ReactNode; children?: ReactNode; className?: string; tone?: "band"; split?: boolean;
}) {
  const headingId = `${id ?? label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-heading`;
  const classes = ["pp-section", tone === "band" ? "pp-band" : "", split ? "pp-split" : "", className ?? ""].filter(Boolean).join(" ");
  return <section className={classes} id={id} aria-labelledby={headingId}>
    <div className="pp-wrap">
      <header className="pp-section-head">
        {title ? <h2 id={headingId}>{title}</h2> : <h2 className="pp-label" id={headingId}>{label}</h2>}
        {lead && <p className="pp-lead">{lead}</p>}
      </header>
      {children}
    </div>
  </section>;
}

/** A link styled as the page's filled button, or (`quiet`) as its outlined second action. */
export function PublicButton({ href, children, quiet = false, describedBy, measureAs }: { href: string; children: ReactNode; quiet?: boolean; describedBy?: string; measureAs?: string }) {
  return <a data-measure-target={measureAs} className={quiet ? "pp-button pp-button-quiet" : "pp-button"} href={href} aria-describedby={describedBy}>{children}</a>;
}

/**
 * Numbered steps (01, 02, 03: Bench, 2026-12-11), each with its title, then its line, with its short fact (where it has one)
 * run into the line. `after` adds words after a step's line, in the same paragraph, and `titleLinks` makes a step's title
 * a link, each by the step's key.
 */
export function PublicSteps({ steps, label, titleAs: Title = "h3", stacked, after, titleLinks }: {
  steps: readonly (Omit<HowStep, "fact" | "line"> & Partial<Pick<HowStep, "fact" | "line">>)[]; label: string; titleAs?: "h3" | "h4"; stacked?: boolean;
  after?: Record<string, ReactNode>; titleLinks?: Record<string, { href: string; className?: string }>;
}) {
  return <ol className={stacked ? "pp-steps pp-steps-stacked" : "pp-steps"} aria-label={label}>
    {steps.map((step, index) => <li key={step.key} className="pp-step">
      <span className="pp-step-number" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span>
      <div className="pp-step-body">
        <Title className="pp-step-title">{titleLinks?.[step.key]
          ? <a className={titleLinks[step.key].className} href={titleLinks[step.key].href}>{step.title}</a> : step.title}</Title>
        {(step.fact || step.line || after?.[step.key]) && <p className="pp-step-line">
          {step.fact && <span className="pp-step-fact">{step.fact}</span>}{step.fact && step.line ? " " : null}{step.line && <span>{step.line}</span>}
          {after?.[step.key] ? <> {after[step.key]}</> : null}
        </p>}
      </div>
    </li>)}
  </ol>;
}

/** Cards with a title and one line: the home page's example description, for a visitor from an ad. */
export function PublicCards({ cards, label }: { cards: ReadonlyArray<{ key: string; title: string; line: string }>; label: string }) {
  return <ul className="pp-cards" aria-label={label}>
    {cards.map(card => <li key={card.key} className="pp-card">
      <h3>{card.title}</h3>
      <p>{card.line}</p>
    </li>)}
  </ul>;
}

const EXAMPLE_ICONS: Record<JobExampleIcon, LucideIcon> = {
  package: Package, shirt: Shirt, layers: Layers, utensils: UtensilsCrossed, boxes: Boxes, split: Split,
};

/** The posting form's example chips keep the small icon. */
export function JobExampleIconFor({ icon, size = 22 }: { icon: JobExampleIcon; size?: number }) {
  const Icon = EXAMPLE_ICONS[icon];
  return <Icon size={size} strokeWidth={1.75} aria-hidden="true" />;
}

