import type { ReactNode } from "react";
import { LineIcon } from "@/components/site/BenchArt";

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
