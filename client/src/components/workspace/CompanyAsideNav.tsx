import { Link } from "wouter";
import { BROWSE_JOBS_LABEL, BROWSE_JOBS_PATH } from "@/lib/robotTeamAccess";

/**
 * The left column's links (Bench, 2026-12-11): where a deployment company can go from its home and from Find jobs. Its own
 * module, with no stylesheet, so the prerendered Find jobs page can show it (`client/tests/build-output.test.ts`); the
 * company's home adds its public page under it (`CompanyHome.tsx`).
 */
export const ASIDE_HEADING = "Your company";
export const ASIDE_LINKS = [
  { key: "overview", label: "Overview", href: "/app" },
  { key: "find", label: BROWSE_JOBS_LABEL, href: BROWSE_JOBS_PATH },
  { key: "offers", label: "Deployment offers", href: "/settings/deployment-offer" },
  { key: "settings", label: "Account settings", href: "/settings" },
] as const;
export type CompanyAsideKey = (typeof ASIDE_LINKS)[number]["key"];

/** `plain`: ordinary links, for the prerendered Find jobs page (its header's links are ordinary links too). */
export function CompanyAsideNav({ current, plain = false }: { current?: CompanyAsideKey; plain?: boolean }) {
  const Press = plain ? "a" : Link;
  return <nav aria-labelledby="ch-aside">
    <h2 id="ch-aside">{ASIDE_HEADING}</h2>
    {ASIDE_LINKS.map(link => <Press key={link.key} className="cw-rowlink" href={link.href}
      aria-current={current === link.key ? "page" : undefined}>{link.label}</Press>)}
  </nav>;
}
