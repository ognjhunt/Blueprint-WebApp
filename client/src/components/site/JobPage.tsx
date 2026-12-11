import { useId, useState, type ReactNode } from "react";
import { LineIcon } from "@/components/site/BenchArt";
import { TaskThumbnail } from "@/components/site/TaskThumbnail";

/**
 * The site's job page as one system (owner, 2026-12-01: "Overall UI of these screens can be improved/standardized
 * (remember we're creating the go-to job opportunities/pages for all robot deployments)"; "Where are visuals??"). Small
 * shared pieces, styled in `job-page.css`, that the company side can adopt: the job's header card (`JobHeader`), a
 * section with the one heading style (`JobSection`), and the card the page's quiet links sit in (`JobLinks`).
 */

/** The title of the site's own job page. */
export const YOUR_JOB_TITLE = "Your job";

/**
 * The job's header card: its picture beside (on a phone, above) "Your job" and where the job stands. The picture is the
 * one companies see for the job (`TaskThumbnail`, as on the company's job cards): a frame of the job's video or its
 * simulation when Blueprint serves one to this page (`thumbnailUrl`), else the line drawing of its kind of job (the one
 * its brief chose, `drawing`, else today's rules), labelled as an illustration, never a site photo. Nothing is made up
 * for it: no stock photo and no generated picture.
 */
export function JobHeader({ title, taskFamily, thumbnailUrl = null, thumbnailSource = null, drawing = null, meta = null, heading = YOUR_JOB_TITLE,
  children }: {
  /** The job in the site's own words: what the drawing's kind and the picture's description are read from. */
  title: string;
  taskFamily: string;
  thumbnailUrl?: string | null;
  thumbnailSource?: "simulation_render" | "company_clip_frame" | null;
  /** The drawing the job's brief chose (`client/src/lib/jobDrawings.ts`), as companies' cards show it; else today's rules. */
  drawing?: string | null;
  /** Bench's meta line under the title (2026-12-11): the kind of job and when it was posted, from the job's own data. */
  meta?: ReactNode;
  /** The page's one h1: "Your job", or what is true of the link instead (a link that no longer works says so). */
  heading?: string;
  /** Where the job stands (its chip, and any press it owes), and the site's sentence when no section shows it. */
  children?: ReactNode;
}) {
  return <div className="jp-card jp-hero" data-testid="job-header">
    <div className="jp-hero-picture">
      <TaskThumbnail src={thumbnailUrl} title={title} taskFamily={taskFamily} source={thumbnailSource} drawing={drawing} />
    </div>
    <div className="jp-hero-text">
      <h1 tabIndex={-1}>{heading}</h1>
      {meta && <p className="jp-hero-meta">{meta}</p>}
      {children}
    </div>
  </div>;
}

/** A section of the job page: its title in the one heading style, an optional lead line, then its card or cards. */
export function JobSection({ id, title, lead, className, children }: { id: string; title: string; lead?: ReactNode;
  className?: string; children: ReactNode }) {
  return <section className={className ? `jp-section ${className}` : "jp-section"} aria-labelledby={id}>
    <h2 className="jp-section-title" id={id}>{title}</h2>
    {lead && <p className="bare-helper jp-section-lead">{lead}</p>}
    {children}
  </section>;
}

/** The page's quiet links ("Job settings ›", "Your jobs ›") as rows of one card, without underlines. */
export function JobLinks({ children }: { children: ReactNode }) {
  return <div className="jp-card jp-links">{children}</div>;
}

/**
 * Who sees the site's details (Bench, 2026-12-11), said where the site posts its job and beside its job page. True of
 * the service: a site's name, street address and contact details reach a company only once the two agree to meet
 * (`SITE_IDENTITY_RULE`, the company's side of the same rule).
 */
export const WHO_YOU_MEET_TITLE = "You choose who to meet.";
export const WHO_YOU_MEET_LINE = "Your name, street address and contact details go only to companies you agree to meet.";
export const WHO_SEES_TITLE = "Who sees your details";

/** Bench's privacy panel: a lock, a bold line and what it means, on the panel tone with a green rule at its left. */
export function PrivacyPanel({ title, children, className }: { title?: ReactNode; children?: ReactNode; className?: string }) {
  return <div className={className ? `bench-privacy ${className}` : "bench-privacy"}>
    <LineIcon name="lock" />
    {title ? <div><b>{title}</b>{children && <p>{children}</p>}</div> : <div className="bench-privacy-plain">{children}</div>}
  </div>;
}

/**
 * One of Bench's fold rows (2026-12-11): a bold label, a short muted line under it and "+", closed until the site opens it
 * ("−" while open). What it holds keeps its own headings; the row is the one press that shows it.
 */
export function JobFold({ label, line, className, children }: { label: string; line?: ReactNode; className?: string; children: ReactNode }) {
  return <details className={className ? `jp-fold ${className}` : "jp-fold"}>
    <summary><span className="jp-fold-text"><span className="jp-fold-label">{label}</span>{line && <span className="jp-fold-line">{line}</span>}</span></summary>
    <div className="jp-fold-body">{children}</div>
  </details>;
}

/**
 * One of Bench's chapters on the job page (2026-12-11): a 68 px row that opens and closes what it holds, the open one green
 * over a 2 px green rule. Its sections keep their own headings and regions; a closed chapter's content is hidden from
 * everyone. It opens as `open` says when the page is first drawn, and then stays as the site leaves it.
 */
export function JobChapter({ title, open: initiallyOpen, className, children }: { title: string; open: boolean; className?: string;
  children: ReactNode }) {
  const id = useId();
  const [open, setOpen] = useState(initiallyOpen);
  return <div className={`jp-chapter${open ? " jp-chapter-open" : ""}${className ? ` ${className}` : ""}`}>
    <button type="button" className="jp-chapter-button" aria-expanded={open} aria-controls={`${id}-body`} onClick={() => setOpen(value => !value)}>
      {title}<LineIcon name={open ? "up" : "down"} />
    </button>
    <div className="jp-chapter-body" id={`${id}-body`} hidden={!open}>{children}</div>
  </div>;
}
