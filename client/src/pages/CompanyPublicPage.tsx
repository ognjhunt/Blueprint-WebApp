import { useEffect, useState } from "react";
import { SEO } from "@/components/SEO";
import { BareButton } from "@/components/bare/Bare";
import { LineIcon } from "@/components/site/BenchArt";
import { CompanyProfile } from "@/components/site/CompanyProfile";
import { POST_JOB, POST_PATH } from "@/lib/publicCopy";
import {
  BACK_TO_COMPANIES, COMPANIES_PATH, COMPANY_NOT_FOUND, COMPANY_PAGE_LOAD_FAILED, COMPANY_SLUG, PUBLIC_PROFILE_LINE, companyPagePath, jobKindLabel,
  sanitizeCompanyProfile, statesShort, type CompanyProfileView,
} from "@/lib/companyProfiles";
import { printedLine } from "@/lib/pastDeployments";
import "@/components/site/jobListStyles";

/**
 * One deployment company's page for anyone (/companies/:slug, spec 10): the company page without its terms and without
 * a request button; its one button is "Post a job". Only a company listed under the offer statement that says so; any
 * other address is "not found".
 */
export default function CompanyPublicPage({ params }: { params?: { slug?: string } }) {
  const slug = String(params?.slug ?? "");
  const [profile, setProfile] = useState<CompanyProfileView | null | "missing" | "failed">(null);
  useEffect(() => {
    if (!COMPANY_SLUG.test(slug)) { setProfile("missing"); return; }
    let active = true;
    fetch(`/api/public/companies/${encodeURIComponent(slug)}`).then(async response => {
      if (!active) return;
      if (response.status === 404) { setProfile("missing"); return; }
      const shown = response.ok ? sanitizeCompanyProfile((await response.json())?.profile) : null;
      setProfile(shown && shown.listed ? shown : "failed");
    }).catch(() => { if (active) setProfile("failed"); });
    return () => { active = false; };
  }, [slug]);
  const loaded = profile && typeof profile === "object" ? profile : null;
  // "Print or save as PDF" on the company's own past deployments page opens this page with `?print=1` (owner, 2026-12-16).
  const printAsked = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("print") === "1";
  useEffect(() => {
    if (!loaded || !printAsked || typeof window.print !== "function") return;
    const timer = window.setTimeout(() => window.print(), 300);
    return () => window.clearTimeout(timer);
  }, [loaded, printAsked]);
  const description = loaded ? `${loaded.name} on Fullshift: ${(loaded.kinds ?? []).map(jobKindLabel).join(", ").toLowerCase()}, in `
    + `${statesShort(loaded.states ?? "all_us")}.` : "A deployment company on Fullshift.";
  return <>
    <SEO title={loaded ? `${loaded.name} | Fullshift` : "Deployment company | Fullshift"} description={description}
      canonical={COMPANY_SLUG.test(slug) ? companyPagePath(slug) : undefined} noIndex={profile === "missing"} />
    {/* Bench's page box and way back (2026-12-11); the company's own page under it as everywhere it is shown. */}
    <div className="cd-page cp-page bench-page bench-width b-pad">
      <a className="b-back" href={COMPANIES_PATH}><LineIcon name="prev" />{BACK_TO_COMPANIES}</a>
      {profile === null && <p className="cd-status" role="status">Loading…</p>}
      {profile === "missing" && <div className="cd-empty"><h1>{COMPANY_NOT_FOUND}</h1></div>}
      {profile === "failed" && <p className="cd-status" role="alert">{COMPANY_PAGE_LOAD_FAILED}</p>}
      {/* Printed only: whose record, when, and where it lives (owner, 2026-12-16: "a portable record"). */}
      {loaded && <p className="cp-print-head">{printedLine(loaded.name, new Date())}<br />
        {typeof window === "undefined" ? companyPagePath(slug) : `${window.location.origin}${companyPagePath(slug)}`}</p>}
      {loaded && <CompanyProfile profile={loaded} headingLevel={1}
        action={<BareButton href={POST_PATH} helper={PUBLIC_PROFILE_LINE}>{POST_JOB}</BareButton>} />}
    </div>
  </>;
}
