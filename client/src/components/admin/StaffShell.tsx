/**
 * The shell of every staff page: the site's logo with the word "Staff", the three pages, and one left-aligned column
 * (owner, 2026-12-11: the admin console "MUCH more simplistic and same branding as rest of page").
 */
import type { ReactNode } from "react";

import { BrandLogo } from "@/components/site/BrandLogo";
import "./admin.css";

export type StaffPage = "jobs" | "companies" | "numbers";

export const STAFF_PAGES: ReadonlyArray<{ key: StaffPage; label: string; href: string }> = [
  { key: "jobs", label: "Jobs", href: "/admin/jobs" },
  { key: "companies", label: "Companies", href: "/admin/robot-team-access" },
  { key: "numbers", label: "Numbers", href: "/admin/numbers" },
];

export function StaffShell({ current, wide = false, children }: { current: StaffPage; wide?: boolean; children: ReactNode }) {
  return <div className="staff">
    <header className="staff-header">
      <div className="staff-bar">
        <span className="staff-brand"><BrandLogo /><span className="staff-word">Staff</span></span>
        <nav className="staff-nav" aria-label="Staff pages">
          {STAFF_PAGES.map(page => <a key={page.key} href={page.href} aria-current={page.key === current ? "page" : undefined}>{page.label}</a>)}
        </nav>
      </div>
    </header>
    <main id="main-content" className="staff-main">
      <div className={wide ? "staff-column staff-column-wide" : "staff-column"}>{children}</div>
    </main>
  </div>;
}

/** A disclosure with a plain label, closed unless `open` is given. */
export function StaffDisclosure({ summary, children, className, open, onToggle }: {
  summary: ReactNode; children: ReactNode; className?: string; open?: boolean; onToggle?: (open: boolean) => void;
}) {
  return <details className={className ? `staff-disclosure ${className}` : "staff-disclosure"} open={open}
    onToggle={onToggle ? event => onToggle(event.currentTarget.open) : undefined}>
    <summary>{summary}</summary>
    <div className="staff-disclosure-body">{children}</div>
  </details>;
}
