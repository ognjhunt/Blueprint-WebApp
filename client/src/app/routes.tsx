import { minimalMarketingRedirects, queryDroppingRedirects } from "../data/minimalPublicSite";
import { lazy } from "react";
import { useParams } from "wouter";
import { PUBLIC_JOB_SLUG } from "../lib/publicJobSlug";
import type { ComponentType, LazyExoticComponent } from "react";
import { MarketingRedirect } from "../pages/MarketingRedirect";
import type { AccessRole } from "../lib/adminAccess";
import { markLoadFailure } from "./loadFailures";
import { routePatternMatches, routePatternParams } from "./routeMatch";
import { invitationFromSearch } from "../lib/accountInvitation";

export type AppRoute = {
  path?: string;
  layout: "public" | "protected";
  shell?: "site" | "bare";
  // Restrict a protected route to users holding at least one of these roles.
  requireRoles?: AccessRole[];
  // A public page that exists to be pressed on: main.tsx reads its CSRF token when idle after load, as on a signed-in
  // page (`warmsCsrfWhenIdle`). Every other public page reads none on a plain view: `/api/csrf` sets a cookie.
  warmsCsrf?: true;
  // Some route components require `params` props from wouter dynamic segments.
  component: ComponentType<any>;
  // For a component that is not itself a lazy page but picks one by the address: the chunk `preloadMatchedRoute`
  // starts for these params, or null for none. A lazy page's own `preload` needs none.
  preload?: (params: Record<string, string>) => Promise<unknown> | null;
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
      modulePromise = loader().catch((error: unknown) => {
        markLoadFailure(error);
        throw error;
      });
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
// The company's page starts downloading at boot, while the sign-in runs; it was asked for only when first drawn, after
// the sign-in and the profile read. A `j-` address starts nothing, as before: the server answers it with a page in its
// markup (a public reference, `PUBLIC_JOB_SLUG`, or a malformed one; `public-job-pages.ts`), and main.tsx would hold
// that page's mount for the download.
const preloadJobRoute = ({ jobId = "" }: Record<string, string>) =>
  jobId.startsWith("j-") ? null : CompanyJob.preload();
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
// Post a job is its own chunk, apart from the companies' board above: neither page downloads the other's code.
const PostJob = lazyRoute(() => import("../pages/PostJob"));
const Login = lazyRoute(() => import("../pages/Login"));
const ForgotPassword = lazyRoute(() => import("../pages/ForgotPassword"));
// The legal pages keep their files byte for byte (a digest pins each version); Bench's docs layout, with the index of
// their sections, is drawn around them (`LegalDocs.tsx`, 2026-12-11).
const legalRoute = (loader: () => Promise<{ default: ComponentType }>, showMeasurementNotice = false, managed?: "terms" | "privacy") =>
  lazyRoute<{}>(async () => {
    const [page, docs] = await Promise.all([loader(), import("../components/site/LegalDocs")]);
    return { default: docs.withLegalIndex(page.default, showMeasurementNotice, managed) };
  });
const Privacy = legalRoute(() => import("../pages/Privacy"), true, "privacy");
const Terms = legalRoute(() => import("../pages/Terms"), false, "terms");
const PrivacyPrevious = legalRoute(() => import("../pages/PrivacyPrevious"));
const TermsPrevious = legalRoute(() => import("../pages/TermsPrevious"));
// The pages that read through React Query: the company workspace (`useWorkspace`), Settings and the staff consoles. Each
// comes with the page's one query client and is drawn inside its provider (`withQueryClient`); no other page downloads
// or runs React Query. `/app` and `/settings` import the client with the workspace hooks, so their preloads name it
// (`app-signed-in-preloads.json`) with React Query.
const queryRoute = (loader: () => Promise<{ default: ComponentType<any> }>) =>
  lazyRoute(async () => {
    const [page, queries] = await Promise.all([loader(), import("../lib/queryClient")]);
    return { default: queries.withQueryClient(page.default) };
  });
const Settings = queryRoute(() => import("../pages/workspace/Settings"));
const PilotOfferSettings = lazyRoute(() => import("../pages/PilotOfferSettings"));
const PastDeploymentsSettings = lazyRoute(() => import("../pages/PastDeploymentsSettings"));
// Spec 10: the deployment companies anyone may see, and each one's page.
const Companies = lazyRoute(() => import("../pages/Companies"));
const CompanyPublicPage = lazyRoute(() => import("../pages/CompanyPublicPage"));
const AdminRobotTeamAccess = queryRoute(() => import("../pages/AdminRobotTeamAccess"));
const AdminJobConsole = queryRoute(() => import("../pages/AdminJobConsole"));
const AdminNumbers = queryRoute(() => import("../pages/AdminNumbers"));

// Redesign — public pages (distinct surfaces per SCREENS.md)

// Redesign — buyer app (entitlement-backed protected surfaces)
const AppOverview = queryRoute(() => import("../pages/workspace/Overview"));

const NotFound = lazyRoute(() => import("../pages/NotFound"));

// Shared role requirement for admin/ops surfaces (stable reference so the
// ProtectedRoute effect deps don't churn).
const ADMIN_ROLES: AccessRole[] = ["admin", "ops"];

// Old addresses whose target is computed, or that stay client-only (sign-in and sign-up entry points); every static
// old address is in `minimalMarketingRedirects`, which the server answers with a 301.

// Operator alerts link a job at /admin/leads/:requestId, and /ops was the old operator home; both open the job console, as
// does /admin/outreach, whose page was removed (owner, 2026-12-11).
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
          ? "/post"
          : "/contact/robot-team?persona=robot-team&source=public-route-redirect"
      }
    />
  );
};

const LegacyLoginRedirect = () => (
  <MarketingRedirect to="/sign-in" />
);

const BuyerAppRedirect = () => <MarketingRedirect to="/app" />;

const BusinessSignupRedirect = () => <MarketingRedirect to="/signup/business" />;

const RobotTeamSignupRedirect = () => (
  <MarketingRedirect to="/signup/business?buyerType=robot_team&source=signup-route" />
);

const SiteOperatorSignupRedirect = () => (
  <MarketingRedirect to="/signup/business?buyerType=site_operator&source=signup-route" />
);

export const appRoutes: AppRoute[] = [
  ...Object.entries(minimalMarketingRedirects).map(([path, to]): AppRoute => ({
    path, layout: "public", component: () => <MarketingRedirect to={to} preserveQuery={!queryDroppingRedirects.has(path)} />,
  })),
  { path: "/", layout: "public", component: Home },
  { path: "/jobs", layout: "public", component: Partners },
  // The posting form and the Questions page at the addresses a person reads (2026-12-06); the older addresses below
  // render the same pages, so every link already emailed keeps its query (`?job=`, `ref`, `utm_*`).
  { path: "/post", layout: "public", component: PostJob },
  { path: "/questions", layout: "public", component: Beta },
  { path: "/beta", layout: "public", component: Beta },
  { path: "/companies", layout: "public", component: Companies },
  { path: "/companies/:slug", layout: "public", component: CompanyPublicPage },
  // The site's own capture link and claim.
  // The link in a dispatch email. Bare shell: the page draws Bench's public header
  // and footer itself (`MinimalSiteLayout`, its footer without "Companies"), so
  // whoever opens it reaches the site's job with no account to navigate with. The site acts on its job here, so the
  // CSRF token is read when idle (`warmsCsrf`).
  { path: "/capture-upload/:token", layout: "public", shell: "bare", warmsCsrf: true, component: SelfCaptureUpload },
  // A site's list of all its jobs, behind the link we email to its own address (owner, 2026-11-28).
  { path: "/your-jobs/:token", layout: "public", shell: "bare", component: YourJobs },
  // A deployment company's own application, behind the link emailed to its address (owner, 2026-12-02).
  { path: "/partners/application/:token", layout: "public", shell: "bare", component: CompanyApplicationStatus },
  { path: "/job-outcome/thanks", layout: "public", shell: "bare", component: JobOutcomeThanks },
  { path: "/claim/:token", layout: "public", shell: "bare", component: ClaimSite },

  // City landing aliases stay request-first instead of implying open city coverage.
  { path: "/city/:citySlug", layout: "public", component: ContactRedirect },

  // Core pages
  { path: "/contact", layout: "public", component: ContactRedirect },
  { path: "/contact/robot-team", layout: "public", component: Contact },
  // The company's page for one job (package E, E3): signed-in, approved companies only; the server decides.
  { path: "/jobs/:jobId", layout: "public", shell: "bare", component: JobRoute, preload: preloadJobRoute },
  { path: "/contact/site-operator", layout: "public", component: PostJob },

  // Auth & account
  { path: "/portal", layout: "public", shell: "bare", component: LegacyLoginRedirect },
  { path: "/sign-in", layout: "public", shell: "bare", component: Login },
  { path: "/login", layout: "public", component: LegacyLoginRedirect },
  { path: "/signup", layout: "public", shell: "bare", component: BusinessSignUpFlow },
  { path: "/signup/business", layout: "public", shell: "bare", component: BusinessSignUpFlow },
  { path: "/signup/robot-team", layout: "public", shell: "bare", component: RobotTeamSignupRedirect },
  { path: "/signup/site-operator", layout: "public", shell: "bare", component: SiteOperatorSignupRedirect },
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
  // Past deployments done outside Fullshift (owner, 2026-12-16): the one place a company's past work is edited.
  { path: "/settings/past-deployments", layout: "protected", shell: "bare", component: PastDeploymentsSettings },

  // Admin: the staff shell (`StaffShell`) is the page's own.
  { path: "/admin/jobs", layout: "protected", shell: "bare", requireRoles: ADMIN_ROLES, component: AdminJobConsole },
  { path: "/admin/robot-team-access", layout: "protected", shell: "bare", requireRoles: ADMIN_ROLES, component: AdminRobotTeamAccess },
  { path: "/admin/numbers", layout: "protected", shell: "bare", requireRoles: ADMIN_ROLES, component: AdminNumbers },
  { path: "/admin/outreach", layout: "protected", shell: "bare", requireRoles: ADMIN_ROLES, component: LeadToJobConsole },
  { path: "/admin/leads", layout: "protected", shell: "bare", requireRoles: ADMIN_ROLES, component: LeadToJobConsole },
  { path: "/admin/leads/:requestId", layout: "protected", shell: "bare", requireRoles: ADMIN_ROLES, component: LeadToJobConsole },
  { path: "/ops", layout: "protected", shell: "bare", requireRoles: ADMIN_ROLES, component: LeadToJobConsole },
  { path: "/ops/supply", layout: "protected", shell: "bare", requireRoles: ADMIN_ROLES, component: LeadToJobConsole },
  { path: "/ops/evidence", layout: "protected", shell: "bare", requireRoles: ADMIN_ROLES, component: LeadToJobConsole },
  { path: "/ops/handoff", layout: "protected", shell: "bare", requireRoles: ADMIN_ROLES, component: LeadToJobConsole },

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

/**
 * Whether main.tsx reads the CSRF token when idle on this page (`installCsrfWarmUp`): a signed-in page, or a route
 * marked `warmsCsrf`.
 */
export function warmsCsrfWhenIdle(pathname: string): boolean {
  const route = matchAppRoute(pathname);
  return route?.layout === "protected" || route?.warmsCsrf === true;
}

/**
 * Whether the page at this address checks an emailed invitation as it loads: the router draws `BusinessSignUpFlow` here
 * and the query's `invitation` is not empty (`invitationFromSearch`), so `RobotTeamSignUpFlow` posts it to
 * `/api/account-invitations/inspect` when it mounts. main.tsx starts that post's CSRF token read at boot here.
 *
 * The path is taken as wouter takes it: decoded with `decodeURI` (as it is when that fails), any letter case, one
 * trailing `/` at most and no empty segment (regexparam). `matchAppRoute` compares as the server does, letter case
 * included and empty segments skipped, so it is given the path lowered (the table's patterns are lower case), and a
 * path with `//`, which no route of wouter's matches, is not the sign-up page.
 */
export function checksInvitationOnLoad(pathname: string, search: string): boolean {
  if (!invitationFromSearch(search)) return false;
  let path = pathname;
  try { path = decodeURI(pathname); } catch { /* As wouter: a path that cannot be decoded is matched as it is. */ }
  return !path.includes("//") && matchAppRoute(path.toLowerCase())?.component === BusinessSignUpFlow;
}

/** Every path pattern the router renders, for the server's 404 decision. */
export function appRoutePatterns(): string[] {
  return appRoutes.flatMap((route) => (route.path === undefined ? [] : [route.path]));
}

// Preloads the JS chunk for the route matching `pathname`: the route's own
// `preload` for its params, else the component's if it's lazy. Used on initial
// boot so the first client render doesn't suspend (see main.tsx).
export function preloadMatchedRoute(pathname: string): Promise<unknown> | null {
  const route = matchAppRoute(pathname);
  if (!route) return null;
  if (route.preload) return route.preload((route.path && routePatternParams(route.path, pathname)) || {});
  return hasPreload(route.component) ? route.component.preload() : null;
}
