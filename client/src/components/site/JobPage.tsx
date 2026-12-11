import type { ReactNode } from "react";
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
export function JobHeader({ title, taskFamily, thumbnailUrl = null, thumbnailSource = null, drawing = null, children }: {
  /** The job in the site's own words: what the drawing's kind and the picture's description are read from. */
  title: string;
  taskFamily: string;
  thumbnailUrl?: string | null;
  thumbnailSource?: "simulation_render" | "company_clip_frame" | null;
  /** The drawing the job's brief chose (`client/src/lib/jobDrawings.ts`), as companies' cards show it; else today's rules. */
  drawing?: string | null;
  /** Where the job stands (its chip, and any press it owes), and the site's sentence when no section shows it. */
  children?: ReactNode;
}) {
  return <div className="jp-card jp-hero" data-testid="job-header">
    <div className="jp-hero-picture">
      <TaskThumbnail src={thumbnailUrl} title={title} taskFamily={taskFamily} source={thumbnailSource} drawing={drawing} />
    </div>
    <div className="jp-hero-text">
      <h1 tabIndex={-1}>{YOUR_JOB_TITLE}</h1>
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
