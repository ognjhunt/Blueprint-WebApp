import { useRef, type PropsWithChildren } from "react";
import { COMPANY } from "@/data/company";
import { openCookieSettings } from "@/components/CookieConsent";
import { useOptionalAuth } from "@/contexts/AuthContext";
import { LegalUpdateBanner } from "./LegalVersionNotes";
import { BrandLogo } from "./BrandLogo";
import { ACCOUNT_LINK, footerLinks, POST_JOB_LINK, primaryNavLinks, SIGN_IN_LABEL, useCompaniesListed } from "./navigation";

export function MinimalSiteLayout({ children, signInHref = "/sign-in", browseCurrent = false, path = "" }: PropsWithChildren<{ signInHref?: string; browseCurrent?: boolean; path?: string }>) {
  const auth = useOptionalAuth();
  const signedIn = Boolean(auth?.currentUser);
  const [howItWorks, findJobs] = primaryNavLinks(signedIn);
  const footer = useRef<HTMLElement>(null);
  const companiesListed = useCompaniesListed(footer);
  // On the posting form itself the header's "Post a job" would lead to the page already open; it steps aside there.
  const onPostingForm = ["/post", "/contact/site-operator"].includes(path.replace(/\/$/, ""));
  return (
    <div className="minimal-site">
      <a className="ms-skip" href="#main-content">Skip to content</a>
      <LegalUpdateBanner />
      <header className="bare-site-head">
        <BrandLogo />
        <nav className="bare-site-nav" aria-label="Main navigation">
          <a className="bare-site-head-link" href={howItWorks.href}>{howItWorks.label}</a>
          <a className="bare-site-head-link" href={findJobs.href} aria-current={signedIn && browseCurrent ? "page" : undefined}>{findJobs.label}</a>
        </nav>
        <nav className="bare-site-account" aria-label="Account">
          {signedIn ? <a className="bare-site-head-link" href={ACCOUNT_LINK.href}>{ACCOUNT_LINK.label}</a>
            : <a className="bare-site-head-link" href={signInHref}>{SIGN_IN_LABEL}</a>}
          {!onPostingForm && <a className="bare-site-head-post" href={POST_JOB_LINK.href}>{POST_JOB_LINK.label}</a>}
        </nav>
      </header>
      <main id="main-content">{children}</main>
      <footer className="bare-site-foot" ref={footer}>
        <nav aria-label="Footer navigation" style={{ display: "contents" }}>
          {footerLinks(companiesListed).map(link => <a key={link.href} href={link.href}>{link.label}</a>)}
          <button type="button" onClick={openCookieSettings}>Cookie settings</button>
        </nav>
        <span className="bare-site-copy">© {new Date().getFullYear()} {COMPANY.legalName}</span>
      </footer>
    </div>
  );
}
