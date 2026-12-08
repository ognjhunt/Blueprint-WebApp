import { minimalMarketingRedirects, queryDroppingRedirects } from "../data/minimalPublicSite";
import { lazy } from "react";
import { useParams } from "wouter";
import { PUBLIC_JOB_SLUG } from "../lib/publicJobs";
import type { ComponentType, LazyExoticComponent } from "react";
import { MarketingRedirect } from "../pages/MarketingRedirect";
import type { AccessRole } from "../lib/adminAccess";
import { routePatternMatches } from "./routeMatch";

export type AppRoute = {
  path?: string;
  layout: "public" | "protected";
  shell?: "site" | "bare";
  // Restrict a protected route to users holding at least one of these roles.
  requireRoles?: AccessRole[];
  // Some route components require `params` props from wouter dynamic segments.
  component: ComponentType<any>;
};

// A lazy route component that also exposes its raw module loader, so
// main.tsx can preload the matched route's chunk before swapping out the
// prerendered markup — avoiding a Suspense-fallback flash on first paint.
export type PreloadableComponent<P = any> = LazyExoticComponent<ComponentType<P>> & {
  preload: () => Promise<unknown>;
};

function lazyRoute<P = any>(
  loader: () => Promise<{ default: ComponentType<P> }>,
): PreloadableComponent<P> {
  // Memoized so a manual preload() call and React.lazy's own internal
  // call (on first render of this component) resolve the exact same
  // promise — calling the raw loader twice would only warm the module
  // cache, not React.lazy's internal payload, so React would still
  // suspend on a fresh, separate thenable.
  let modulePromise: Promise<{ default: ComponentType<P> }> | undefined;
  const load = () => {
    if (!modulePromise) {
      modulePromise = loader();
    }
    return modulePromise;
  };
  return Object.assign(lazy(load), { preload: load });
}

const Partners = lazyRoute(() => import("../pages/Partners"));
const JobOutcomeThanks = lazyRoute(() => import("../pages/JobOutcomeThanks"));
const CompanyJob = lazyRoute(() => import("../pages/CompanyJob"));
const PublicJob = lazyRoute(() => import("../pages/PublicJob"));
// `/jobs/:jobId`: a job's public page when the address is a public reference (owner, 2026-12-08), else the company's page.
const JobRoute = () => {
  const { jobId = "" } = useParams();
  return PUBLIC_JOB_SLUG.test(jobId) ? <PublicJob /> : <CompanyJob />;
};
const YourJobs = lazyRoute(() => import("../pages/YourJobs"));
const CompanyApplicationStatus = lazyRoute(() => import("../pages/CompanyApplicationStatus"));
const Beta = lazyRoute(() => import("../pages/Beta"));
const Home = lazyRoute(() => import("../pages/Home"));
const SelfCaptureUpload = lazyRoute(() => import("../pages/SelfCaptureUpload"));
const ClaimSite = lazyRoute(() => import("../pages/ClaimSite"));
const BusinessSignUpFlow = lazyRoute(() => import("../pages/BusinessSignUpFlow"));
const OnboardingChecklist = lazyRoute(() => import("../pages/OnboardingChecklist"));
// /robot-team/eval merged into /for-robot-teams (#intake); keep the URL as a redirect.
const Contact = lazyRoute(() => import("../pages/Contact"));
const Login = lazyRoute(() => import("../pages/Login"));
const ForgotPassword = lazyRoute(() => import("../pages/ForgotPassword"));
const Privacy = lazyRoute(() => import("../pages/Privacy"));
const Terms = lazyRoute(() => import("../pages/Terms"));
const PrivacyPrevious = lazyRoute(() => import("../pages/PrivacyPrevious"));
const TermsPrevious = lazyRoute(() => import("../pages/TermsPrevious"));
const Settings = lazyRoute(() => import("../pages/workspace/Settings"));
const PilotOfferSettings = lazyRoute(() => import("../pages/PilotOfferSettings"));
// Spec 10: the deployment companies anyone may see, and each one's page.
const Companies = lazyRoute(() => import("../pages/Companies"));
const CompanyPublicPage = lazyRoute(() => import("../pages/CompanyPublicPage"));
const AdminRobotTeamAccess = lazyRoute(() => import("../pages/AdminRobotTeamAccess"));
const AdminOutreach = lazyRoute(() => import("../pages/AdminOutreach"));
const AdminJobConsole = lazyRoute(() => import("../pages/AdminJobConsole"));

// Redesign — public pages (distinct surfaces per SCREENS.md)

// Redesign — buyer app (entitlement-backed protected surfaces)
const AppOverview = lazyRoute(() => import("../pages/workspace/Overview"));

const NotFound = lazyRoute(() => import("../pages/NotFound"));

// Shared role requirement for admin/ops surfaces (stable reference so the
// ProtectedRoute effect deps don't churn).
const ADMIN_ROLES: AccessRole[] = ["admin", "ops"];

const HomeRedirect = () => <MarketingRedirect to="/" />;

const HowItWorksRedirect = () => <MarketingRedirect to="/#how-it-works" />;

// Retired proof/docs pages land on the method section in one hop, not via /proof.
const ProofRedirect = () => <MarketingRedirect to="/#how-it-works" />;

// Help goes to the site start page: sites are the primary audience, and the
// server's 301 for /help sends the same place.
const HelpRedirect = () => <MarketingRedirect to="/post" />;

const SitesRedirect = () => <MarketingRedirect to="/jobs" />;

// Operator alerts link a job at /admin/leads/:requestId, and /ops was the old operator home; both open the job console.
const LeadToJobConsole = ({ params }: { params?: { requestId?: string } }) => (
  <MarketingRedirect preserveQuery={false}
    to={params?.requestId ? `/admin/jobs?job=${encodeURIComponent(params.requestId)}` : "/admin/jobs"} />
);

const ContactRedirect = () => {
  const search =
    typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
  const persona = search?.get("persona") ?? search?.get("buyerType") ?? "";
  const isContactRoot = typeof window !== "undefined" && window.location.pathname.replace(/\/$/, "") === "/contact";
  const isSiteOperator = persona === "site-operator" || persona === "site_operator" || (isContactRoot && persona !== "robot-team" && persona !== "robot_team");
  return (
    <MarketingRedirect
      to={
        isSiteOperator
          ? "/post?source=public-route-redirect"
          : "/contact/robot-team?persona=robot-team&source=public-route-redirect"
      }
    />
  );
};


// Legacy redirects
const LegacyPilotExchangeRedirect = () => (
  <MarketingRedirect to="/#how-it-works" />
);

const LegacyPilotExchangeGuideRedirect = () => (
  <MarketingRedirect to="/#how-it-works" />
);

const LegacyPartnersRedirect = () => (
  <MarketingRedirect to="/contact/robot-team" />
);

const LegacyEnvironmentsRedirect = () => (
  <MarketingRedirect to="/#how-it-works" />
);

const LegacySiteLibraryDetailRedirect = ({
  params: _params,
}: {
  params?: { slug?: string };
}) => <MarketingRedirect to="/jobs" />;

const LegacySiteWorldsRedirect = () => <MarketingRedirect to="/jobs" />;

const LegacyReadinessPackRedirect = () => (
  <MarketingRedirect to="/#how-it-works" />
);

const LegacySolutionsRedirect = () => (
  <MarketingRedirect to="/#how-it-works" />
);

const LegacyQualifiedOpportunitiesRedirect = () => (
  <MarketingRedirect to="/#how-it-works" />
);

const LegacyForRobotIntegratorsRedirect = () => (
  <MarketingRedirect to="/jobs" />
);

const LegacyForSiteOperatorsRedirect = () => (
  <MarketingRedirect to="/post" />
);

const LegacyHostedReviewRedirect = () => (
  <MarketingRedirect to="/#how-it-works" />
);

const LegacyProofStoryRedirect = () => (
  <MarketingRedirect to="/#how-it-works" />
);

const LegacyBookExactSiteReviewRedirect = () => (
  <MarketingRedirect to="/contact/robot-team?persona=robot-team&buyerType=robot_team&interest=task-evaluation-run&source=book-exact-site-review" />
);

const LegacyOfferRedirect = () => (
  <MarketingRedirect to="/questions" />
);

const LegacyBlogRedirect = () => (
  <MarketingRedirect to="/" />
);

const LegacyLoginRedirect = () => (
  <MarketingRedirect to="/sign-in" />
);

const BuyerAppRedirect = () => <MarketingRedirect to="/app" />;

const SiteOperatorCaptureRedirect = () => <MarketingRedirect to="/post" />;

const BusinessSignupRedirect = () => <MarketingRedirect to="/signup/business" />;

const RobotTeamSignupRedirect = () => (
  <MarketingRedirect to="/signup/business?buyerType=robot_team&source=signup-route" />
);

const SiteOperatorSignupRedirect = () => (
  <MarketingRedirect to="/signup/business?buyerType=site_operator&source=signup-route" />
);

const LegacyDocsRedirect = () => (
  <MarketingRedirect to="/#how-it-works" />
);

export const appRoutes: AppRoute[] = [
  ...Object.entries(minimalMarketingRedirects).map(([path, to]): AppRoute => ({
    path, layout: "public", component: () => <MarketingRedirect to={to} preserveQuery={!queryDroppingRedirects.has(path)} />,
  })),
  { path: "/", layout: "public", component: Home },
  { path: "/jobs", layout: "public", component: Partners },
  // The posting form and the Questions page at the addresses a person reads (2026-12-06); the older addresses below
  // render the same pages, so every link already emailed keeps its query (`?job=`, `ref`, `utm_*`).
  { path: "/post", layout: "public", component: Contact },
  { path: "/questions", layout: "public", component: Beta },
  { path: "/beta", layout: "public", component: Beta },
  { path: "/companies", layout: "public", component: Companies },
  { path: "/companies/:slug", layout: "public", component: CompanyPublicPage },
  // The capturer network, its app and Blueprint filming visits are retired
  // (2026-11-11): sites film their own tasks. Old entry points go to the site
  // start page.
  { path: "/launch-map", layout: "public", component: SiteOperatorCaptureRedirect },

  // The site's own capture link and claim.
  { path: "/capture", layout: "public", component: SiteOperatorCaptureRedirect },
  // The link in a dispatch email. Bare shell and no nav: whoever opens this was
  // sent here to do one thing, and has no account to navigate with.
  { path: "/capture-upload/:token", layout: "public", shell: "bare", component: SelfCaptureUpload },
  // A site's list of all its jobs, behind the link we email to its own address (owner, 2026-11-28).
  { path: "/your-jobs/:token", layout: "public", shell: "bare", component: YourJobs },
  // A deployment company's own application, behind the link emailed to its address (owner, 2026-12-02).
  { path: "/partners/application/:token", layout: "public", shell: "bare", component: CompanyApplicationStatus },
  { path: "/job-outcome/thanks", layout: "public", shell: "bare", component: JobOutcomeThanks },
  { path: "/claim/:token", layout: "public", shell: "bare", component: ClaimSite },
  { path: "/capture-app", layout: "public", shell: "bare", component: SiteOperatorCaptureRedirect },
  { path: "/capture-app/account", layout: "public", component: SiteOperatorCaptureRedirect },
  { path: "/capture-app/launch-access", layout: "public", component: SiteOperatorCaptureRedirect },
  { path: "/capture-jobs", layout: "public", component: SiteOperatorCaptureRedirect },
  { path: "/capture-network", layout: "public", component: SiteOperatorCaptureRedirect },
  { path: "/capturer", layout: "public", component: SiteOperatorCaptureRedirect },
  { path: "/capturers", layout: "public", component: SiteOperatorCaptureRedirect },
  { path: "/capturer-access", layout: "public", component: SiteOperatorCaptureRedirect },
  { path: "/become-a-capturer", layout: "public", component: SiteOperatorCaptureRedirect },
  { path: "/for-capturers", layout: "public", component: SiteOperatorCaptureRedirect },
  { path: "/earn", layout: "public", component: SiteOperatorCaptureRedirect },

  // City landing aliases stay request-first instead of implying open city coverage.
  { path: "/city/:citySlug", layout: "public", component: ContactRedirect },

  // Legacy world-model catalog/detail URLs: the job library page is gone (2026-11-12).
  { path: "/world-models", layout: "public", component: SitesRedirect },
  { path: "/world-models/:slug", layout: "public", component: LegacySiteLibraryDetailRedirect },
  { path: "/world-models/:slug/start", layout: "public", component: LegacySiteLibraryDetailRedirect },
  { path: "/world-models/:slug/workspace", layout: "public", component: LegacySiteLibraryDetailRedirect },

  // Legacy site-worlds redirects
  { path: "/site-worlds", layout: "public", component: LegacySiteWorldsRedirect },
  { path: "/site-worlds/:slug", layout: "public", component: LegacySiteLibraryDetailRedirect },
  { path: "/site-worlds/:slug/start", layout: "public", component: LegacySiteLibraryDetailRedirect },
  { path: "/site-worlds/:slug/workspace", layout: "public", component: LegacySiteLibraryDetailRedirect },

  // Persona pages
  { path: "/for-robot-integrators", layout: "public", component: LegacyForRobotIntegratorsRedirect },

  // Core pages
  { path: "/product", layout: "public", component: HowItWorksRedirect },
  { path: "/readiness", layout: "public", component: HowItWorksRedirect },
  { path: "/readiness-pack", layout: "public", component: LegacyReadinessPackRedirect },
  { path: "/agents", layout: "public", component: ContactRedirect },
  { path: "/policy-shortlist", layout: "public", component: LegacyOfferRedirect },
  { path: "/robot-match", layout: "public", component: LegacyOfferRedirect },
  { path: "/policy-improvement-run", layout: "public", component: LegacyOfferRedirect },
  { path: "/post-training-data-package", layout: "public", component: LegacyOfferRedirect },
  { path: "/post-training-policy-improvement-package", layout: "public", component: LegacyOfferRedirect },
  { path: "/data-packages", layout: "public", component: LegacyOfferRedirect },
  { path: "/sample-evaluation", layout: "public", component: LegacyProofStoryRedirect },
  { path: "/sample-deliverables", layout: "public", component: ProofRedirect },
  { path: "/case-studies", layout: "public", component: LegacyProofStoryRedirect },
  { path: "/contact", layout: "public", component: ContactRedirect },
  { path: "/contact/robot-team", layout: "public", component: Contact },
  // The company's page for one job (package E, E3): signed-in, approved companies only; the server decides.
  { path: "/jobs/:jobId", layout: "public", shell: "bare", component: JobRoute },
  { path: "/contact/site-operator", layout: "public", component: Contact },
  { path: "/help", layout: "public", component: HelpRedirect },
  { path: "/help/contact", layout: "public", component: HelpRedirect },
  { path: "/help/category/:categorySlug", layout: "public", component: HelpRedirect },
  { path: "/help/article/:articleSlug", layout: "public", component: HelpRedirect },
  { path: "/exact-site-hosted-review", layout: "public", component: LegacyHostedReviewRedirect },
  { path: "/book-exact-site-review", layout: "public", component: LegacyBookExactSiteReviewRedirect },
  { path: "/docs", layout: "public", component: LegacyDocsRedirect },
  { path: "/updates", layout: "public", component: HomeRedirect },
  { path: "/blog", layout: "public", component: LegacyBlogRedirect },
  { path: "/careers", layout: "public", component: ContactRedirect },

  // Legacy redirects for removed pages
  { path: "/solutions", layout: "public", component: LegacySolutionsRedirect },
  { path: "/quality-standard", layout: "public", component: LegacyReadinessPackRedirect },
  { path: "/qualified-opportunities", layout: "public", component: LegacyQualifiedOpportunitiesRedirect },
  { path: "/qualified-opportunities-guide", layout: "public", component: LegacyQualifiedOpportunitiesRedirect },

  // Legacy redirects
  { path: "/pilot-exchange", layout: "public", component: LegacyPilotExchangeRedirect },
  { path: "/pilot-exchange-guide", layout: "public", component: LegacyPilotExchangeGuideRedirect },
  { path: "/environments", layout: "public", component: LegacyEnvironmentsRedirect },
  { path: "/marketplace", layout: "public", component: SitesRedirect },

  // Auth & account
  { path: "/portal", layout: "public", shell: "bare", component: LegacyLoginRedirect },
  { path: "/sign-in", layout: "public", shell: "bare", component: Login },
  { path: "/login", layout: "public", component: LegacyLoginRedirect },
  { path: "/signup", layout: "public", shell: "bare", component: BusinessSignUpFlow },
  { path: "/signup/business", layout: "public", shell: "bare", component: BusinessSignUpFlow },
  { path: "/signup/robot-team", layout: "public", shell: "bare", component: RobotTeamSignupRedirect },
  { path: "/signup/site-operator", layout: "public", shell: "bare", component: SiteOperatorSignupRedirect },
  { path: "/signup/capturer", layout: "public", shell: "bare", component: SiteOperatorCaptureRedirect },
  { path: "/onboarding", layout: "protected", shell: "bare", component: OnboardingChecklist },
  { path: "/forgot-password", layout: "public", shell: "bare", component: ForgotPassword },
  { path: "/privacy", layout: "public", component: Privacy },
  { path: "/terms", layout: "public", component: Terms },
  // The versions in force until an announced update takes effect.
  { path: "/privacy/previous", layout: "public", component: PrivacyPrevious },
  { path: "/terms/previous", layout: "public", component: TermsPrevious },
  { path: "/settings", layout: "protected", shell: "bare", component: Settings },
  // A deployment company's one standing offer (owner, 2026-11-28: the pages say "deployment offer"), linked from its Settings.
  { path: "/settings/deployment-offer", layout: "protected", shell: "bare", component: PilotOfferSettings },

  // Admin
  { path: "/admin/robot-team-access", layout: "protected", requireRoles: ADMIN_ROLES, component: AdminRobotTeamAccess },
  { path: "/admin/outreach", layout: "protected", requireRoles: ADMIN_ROLES, component: AdminOutreach },
  { path: "/admin/jobs", layout: "protected", shell: "bare", requireRoles: ADMIN_ROLES, component: AdminJobConsole },
  { path: "/admin/leads", layout: "protected", requireRoles: ADMIN_ROLES, component: LeadToJobConsole },
  { path: "/admin/leads/:requestId", layout: "protected", requireRoles: ADMIN_ROLES, component: LeadToJobConsole },
  { path: "/ops", layout: "protected", requireRoles: ADMIN_ROLES, component: LeadToJobConsole },
  { path: "/ops/supply", layout: "protected", requireRoles: ADMIN_ROLES, component: LeadToJobConsole },
  { path: "/ops/evidence", layout: "protected", requireRoles: ADMIN_ROLES, component: LeadToJobConsole },
  { path: "/ops/handoff", layout: "protected", requireRoles: ADMIN_ROLES, component: LeadToJobConsole },

  // Legacy logged-in and signup aliases resolve to the maintained flows.
  { path: "/dashboard", layout: "protected", shell: "bare", component: BuyerAppRedirect },
  {
    path: "/off-waitlist-signup",
    layout: "public",
    component: BusinessSignupRedirect,
  },

  { path: "/join", layout: "public", shell: "bare", component: BusinessSignupRedirect },

  // Redesign — buyer app; own app shell, no SiteLayout
  { path: "/app", layout: "protected", shell: "bare", component: AppOverview },
  // Staff only (launch copy, 2026-11-20, f-103): the capture upload and review page is an operations tool, opened from the
  // admin job console; no customer page links it.

  // 404
  { layout: "public", shell: "bare", component: NotFound },
];

function hasPreload(component: ComponentType<any>): component is PreloadableComponent {
  return typeof (component as { preload?: unknown }).preload === "function";
}

// Mirrors wouter's <Switch>/<Route> first-match-wins semantics (literal
// segments plus `:param` segments) so main.tsx can resolve the same route
// the live <Router> will render, without rendering it.
export function matchAppRoute(pathname: string): AppRoute | undefined {
  const staticMatch = appRoutes.find((route) => route.path !== undefined && routePatternMatches(route.path, pathname));

  return staticMatch ?? appRoutes.find((route) => !route.path);
}

/** Every path pattern the router renders, for the server's 404 decision. */
export function appRoutePatterns(): string[] {
  return appRoutes.flatMap((route) => (route.path === undefined ? [] : [route.path]));
}

// Preloads the JS chunk for the route matching `pathname`, if it's lazy. Used
// on initial boot so the first client render doesn't suspend (see main.tsx).
export function preloadMatchedRoute(pathname: string): Promise<unknown> | null {
  const component = matchAppRoute(pathname)?.component;
  return component && hasPreload(component) ? component.preload() : null;
}
