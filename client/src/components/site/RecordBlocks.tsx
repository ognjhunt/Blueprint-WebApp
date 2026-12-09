import type { ReactNode } from "react";
import { AlertTriangle, Check, FileText, MessageCircle, MousePointerClick } from "lucide-react";
import { DEPLOYMENT_STATUS_LABELS, type DeploymentStatus } from "@/lib/companyProfiles";
import type { CountOf } from "@/lib/deploymentRecord";
import { sanitizeStandsBehind, standsBehindCardLine, type StandsBehind } from "@/lib/standsBehind";

/**
 * The six block types the profile and deployment pages share (spec 2026-12-09, "Pages"; the owner, on the first mock:
 * keep every data point, but "everything just looks too similar/blends together"). Each kind of content has its own look,
 * and every tag says what it is in words, so colour is never the only signal. The look is the mock's
 * (`docs/superpowers/specs/2026-12-09-profiles-mock-v2.html`) in the product's own paper, ink and greens.
 *
 * 1. Identity band: who the page is about, one per screen. 2. Record: what Blueprint recorded from what both sides pressed.
 * 3. Own statement: what a side says about itself, unchecked. 4. Terms: an offer or agreed terms, as a sheet.
 * 5. Action: the one primary button. 6. Alert: a reported problem.
 */

export const RECORD_TAG = "Recorded on Blueprint";
export const OWN_STATEMENT_TAG = "Their own statement";
export const HOW_TO_READ_LABEL = "How to read this page";

type Heading = "h1" | "h2" | "h3" | "h4";

/** 1. Who the page is about: dark green, white type. `mark`: the company's icon beside the title. */
export function IdentityBand({ title, lines, badges = [], children, mark, as: Title = "h1", titleId }: {
  title: string; lines?: ReactNode; badges?: string[]; children?: ReactNode; mark?: ReactNode; as?: Heading; titleId?: string }) {
  return <header className={`rb-band${mark ? "" : " rb-band-plain"}`}>
    {mark && <div className="rb-band-mark">{mark}</div>}
    <div className="rb-band-body">
      <Title id={titleId} className="rb-band-title">{title}</Title>
      {lines && <div className="rb-band-lines">{lines}</div>}
      {badges.length > 0 && <ul className="rb-band-badges">{badges.map(badge => <li key={badge}><Check size={14} aria-hidden="true" />{badge}</li>)}</ul>}
      {children}
    </div>
  </header>;
}

export type BlockKind = "record" | "claim" | "terms" | "action" | "alert";
/** The legend's tag and line for each block type a page can show (the identity band needs none). */
export const HOW_TO_READ_LINES: Readonly<Record<BlockKind, { tag: string; line: string }>> = {
  record: { tag: RECORD_TAG, line: "what both sides pressed on Blueprint" },
  claim: { tag: OWN_STATEMENT_TAG, line: "what they say, not checked by Blueprint" },
  terms: { tag: "Terms", line: "their own terms, not a quote" },
  action: { tag: "Next step", line: "the one thing to press" },
  alert: { tag: "Problem reported", line: "what one side reported to the other" },
};
const ALL_KINDS: BlockKind[] = ["record", "claim", "terms", "action", "alert"];

/** The tag each block wears, as the legend shows it. */
function Tag({ kind, children }: { kind: BlockKind; children: ReactNode }) {
  const Icon = { record: Check, claim: MessageCircle, terms: FileText, action: MousePointerClick, alert: AlertTriangle }[kind];
  return <span className={`rb-tag rb-tag-${kind}`}><Icon size={13} aria-hidden="true" />{children}</span>;
}

/** The legend under the band: what each block type on the page means, one line each. `kinds`: only those the page shows. */
export function HowToRead({ kinds = ALL_KINDS }: { kinds?: BlockKind[] }) {
  return <div className="rb-legend">
    <p className="rb-legend-title" aria-hidden="true">{HOW_TO_READ_LABEL}</p>
    <ul aria-label={HOW_TO_READ_LABEL}>
      {kinds.map(kind => <li key={kind}><Tag kind={kind}>{HOW_TO_READ_LINES[kind].tag}</Tag><span>{HOW_TO_READ_LINES[kind].line}</span></li>)}
    </ul>
  </div>;
}

/** A section's plain heading and the one line that says what it is. */
export function SectionHeading({ title, subtitle, as: Title = "h2", id }: { title: string; subtitle: string; as?: Heading; id?: string }) {
  return <div className="rb-section-head">
    <Title id={id}>{title}</Title>
    <p>{subtitle}</p>
  </div>;
}

/** 2. What Blueprint recorded: a sage panel with the seal "Recorded on Blueprint". */
export function RecordPanel({ children, note }: { children: ReactNode; note?: string }) {
  return <div className="rb-record">
    <span className="rb-seal"><span className="rb-seal-dot"><Check size={12} aria-hidden="true" /></span>{RECORD_TAG}</span>
    {children}
    {note && <p className="rb-foot">{note}</p>}
  </div>;
}

/** One number of the record, large (headline) or small, with its label under it. */
export function RecordNumber({ value, label, size = "headline" }: { value: string; label: string; size?: "headline" | "small" }) {
  return <div className={`rb-number rb-number-${size}`}>
    <span className="rb-value">{value}</span>
    <span className="rb-label">{label}</span>
  </div>;
}

const STATUS_CLASS: Readonly<Record<DeploymentStatus, string>> = { agreed: "agreed", robots_on_site: "on-site", doing_the_job: "working",
  finished_as_agreed: "finished", stopped_early: "stopped-early", stopped: "stopped" };

/** A deployment's status: its own colour, and always its label in words. */
export function StatusChip({ status }: { status: DeploymentStatus }) {
  return <span className={`rb-status rb-status-${STATUS_CLASS[status]}`}>{DEPLOYMENT_STATUS_LABELS[status]}</span>;
}

/** 3. What a side says about itself: a dashed outline and the tag "Their own statement". */
export function OwnStatementCard({ children, note }: { children: ReactNode; note?: string }) {
  return <div className="rb-claim">
    <div className="rb-claim-head"><Tag kind="claim">{OWN_STATEMENT_TAG}</Tag></div>
    <div className="rb-claim-body">{children}</div>
    {note && <p className="rb-foot rb-claim-foot">{note}</p>}
  </div>;
}

/** 4. An offer or agreed terms: a white sheet, a double rule on top and a green margin line. */
export function TermsSheet({ title, children }: { title?: string; children: ReactNode }) {
  return <div className="rb-terms">
    {title && <p className="rb-terms-title">{title}</p>}
    {children}
  </div>;
}

/** 5. The card for the one primary button on the screen. */
export function ActionCard({ children }: { children: ReactNode }) {
  return <div className="rb-action">{children}</div>;
}

/** 6. A reported problem: a clay-tinted panel with a solid bar. */
export function AlertPanel({ children }: { children: ReactNode }) {
  return <div className="rb-alert">{children}</div>;
}

/** "4 of 5", or null when the count is absent. */
export function countText(count: CountOf | undefined): string | null {
  return count ? `${count.n} of ${count.m}` : null;
}

/**
 * The one line a site's offer card and applicant card carry of the company's own statements (`standsBehindCardLine`);
 * nothing when the payload carries none (a server from before they were sent).
 */
export function StandsBehindLine({ standsBehind }: { standsBehind: StandsBehind | undefined }) {
  if (!standsBehind) return null;
  return <p className="bare-helper rb-stands-line"><MessageCircle size={13} aria-hidden="true" />{standsBehindCardLine(sanitizeStandsBehind(standsBehind))}</p>;
}
