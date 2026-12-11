import type { PropsWithChildren } from "react";
import { useLocation } from "wouter";
import { MinimalSiteLayout } from "./MinimalSiteLayout";
import { isMinimalPublicPath } from "@/data/minimalPublicSite";
import { BROWSE_JOBS_PATH, jobLibrarySignInHref } from "@/lib/robotTeamAccess";

/**
 * The public pages' frame. Every other route on the site shell only redirects away (old addresses), so it shows on
 * plain paper for the moment it takes, with no header to flash.
 */
export function SiteLayout({ children }: PropsWithChildren) {
  const [location] = useLocation();
  if (isMinimalPublicPath(location)) {
    const browseCurrent = location === BROWSE_JOBS_PATH;
    return <MinimalSiteLayout key={location} path={location} browseCurrent={browseCurrent} signInHref={browseCurrent ? jobLibrarySignInHref() : undefined}>{children}</MinimalSiteLayout>;
  }
  return <main id="main-content">{children}</main>;
}
