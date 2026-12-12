import type { PropsWithChildren } from "react";
import { MinimalSiteLayout } from "@/components/site/MinimalSiteLayout";

/**
 * The sign-in pages' frame, as Bench draws Sign in (2026-12-11): the header and footer every public page has, and one
 * column in the middle, 460 px wide at most (`wide`: the site's reading width), its parts 21 px apart. `path` marks the
 * header's own link to this page as the current one. `held`: the page holds a screen's height (`bare-site-held`), so the
 * footer starts below the screen and content that arrives later never moves it into or out of view.
 */
export function AuthLayout({ children, wide = false, path = "", held = false }: PropsWithChildren<{ wide?: boolean; path?: string; held?: boolean }>) {
  return (
    <MinimalSiteLayout path={path}>
      <div className={`auth-shell auth-bare${wide ? " auth-shell-wide" : ""}${held ? " bare-site-held" : ""}`}>
        <div className="auth-content">{children}</div>
      </div>
    </MinimalSiteLayout>
  );
}
