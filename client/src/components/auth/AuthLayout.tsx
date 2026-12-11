import type { PropsWithChildren } from "react";
import { MinimalSiteLayout } from "@/components/site/MinimalSiteLayout";

/**
 * The sign-in pages' frame, as Bench draws Sign in (2026-12-11): the header and footer every public page has, and one
 * column in the middle, 460 px wide at most (`wide`: the site's reading width), its parts 21 px apart. `path` marks the
 * header's own link to this page as the current one.
 */
export function AuthLayout({ children, wide = false, path = "" }: PropsWithChildren<{ wide?: boolean; path?: string }>) {
  return (
    <MinimalSiteLayout path={path}>
      <div className={`auth-shell auth-bare${wide ? " auth-shell-wide" : ""}`}>
        <div className="auth-content">{children}</div>
      </div>
    </MinimalSiteLayout>
  );
}
