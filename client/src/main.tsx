import { createRoot, hydrateRoot } from "react-dom/client";
// The styles every page may use. The job lists', a job's and the company workspace's come with the pages that use them
// (`jobListStyles.ts`, `jobPageStyles.ts`, `workspaceStyles.ts`). `partners.css` and `job-workspace.css` stay here,
// before the bare forms' files: their rules and those files' break ties by this order. Pinned in
// `client/tests/route-styles.test.ts`.
import "./index.css";
import "./components/site/minimal-site.css";
import "./components/site/partners.css";
import "./components/site/job-workspace.css";
import "./components/bare/bare.css";
import "./components/bare/bare-public.css";
import "./components/site/example-clips.css";
import "./components/auth/auth.css";
import { installClientLogger } from "./utils/clientLogger";
import { AppRoot } from "./app/AppRoot";
import { checksInvitationOnLoad, preloadMatchedRoute, warmsCsrfWhenIdle } from "./app/routes";
import { HYDRATE_ATTRIBUTE } from "./app/hydration";
import { carryArrivalTagsOnLinks, rememberArrivalSource } from "./lib/arrivalSource";
import { installCsrfWarmUp } from "./lib/csrfWarmUp";
import { warmCsrfToken } from "./lib/csrf";
import { startFirebaseEarly } from "./contexts/AuthContext";
import { startEarlyReads } from "./lib/earlyReads";
import { blankCheckVisit } from "./lib/blankCheck";

import { installVisitMetrics } from "./lib/visitMetrics";
import { installLinkActivity } from "./lib/linkActivity";

installClientLogger();
// The check page with nothing to show is the home page (`blankCheck.ts`). Before the visit is measured, so it counts once,
// as a visit to the home page. The address's tags stay.
const sentHome = blankCheckVisit();
if (sentHome) window.history.replaceState(window.history.state, "", "/" + window.location.search);
// index.html's script is already opening the home page in this one's place: that page counts the visit.
if (!document.documentElement.hasAttribute("data-leaving")) installVisitMetrics();
installLinkActivity();
// The site's job page (`/capture-upload/:token`) asks for its job now, while its code downloads and runs, and takes each
// answer once when it mounts (`earlyReads.ts`): on a throttled phone those reads used to start only after the page's
// chunk had run. Any other page reads nothing here.
startEarlyReads(window.location.pathname);
// Where this visit came from, kept in this tab until a job or an application is sent (`arrivalSource.ts`); read before
// any route redirects and drops the address's query.
rememberArrivalSource();
carryArrivalTagsOnLinks();
// The first write of a page load needs no extra round trip for its CSRF token: read it on the first focus of a form
// control, or when idle on a signed-in page or the site's job page (`warmsCsrfWhenIdle`). Not on a plain view of any
// other public page: `/api/csrf` sets a cookie. The job page is the site's own page for acting on its job, opened from
// the emailed link, which already sets the site's own `bp_site_` cookie, and its presses are buttons, not form fields:
// on a phone at 150 ms round trip, Accept after a reload waited 154–163 ms for the token, then ~165 ms for itself and
// ~175 ms for the status read.
installCsrfWarmUp(warmsCsrfWhenIdle);
// On an emailed invitation's address (`checksInvitationOnLoad`) the token is read now, while the page's code downloads:
// on a throttled phone the code was in at ~1.47 s, then `/api/csrf` (~155 ms) and only after it the invitation check
// (~165 ms), ready at ~1.85 s. The page reads that token here anyway, so no new cookie is set; its `getCsrfToken()`
// joins this read or takes its token.
if (checksInvitationOnLoad(window.location.pathname, window.location.search)) warmCsrfToken();

// index.html loads the web fonts non-blocking (media="print" flipped by an
// inline onload). The production CSP allows that one handler by hash, but a
// browser without 'unsafe-hashes' support blocks it; finish the flip here so
// fonts always apply.
if (typeof document !== "undefined") {
  document
    .querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"][media="print"][onload]')
    .forEach((link) => {
      link.media = "all";
    });
}

const rootElement = document.getElementById("root")!;

// Prerendered HTML serves crawlers that run no JavaScript and gives visitors a
// real first paint before the bundle runs. A page the prerender step marked
// with HYDRATE_ATTRIBUTE is the server rendering of this same tree, so React
// hydrates it: the markup on screen stays and becomes live, and the page's
// largest paint is its first one. A mismatch is not fatal: React redraws the
// page on the client, which is what every page did before.
//
// Other prerendered markup (a path the client answers with a redirect) is
// replaced. Either way the matched route's chunk is awaited
// first, and the whole stylesheet for a few seconds, so React neither shows a loading fallback
// over the prerendered page nor draws anything unstyled. Routes with no
// prerendered markup (app-shell.html) mount at once with the usual Suspense
// fallback, and their chunk starts downloading at the same moment instead of
// when the page first renders. A signed-in page (layout "protected") renders
// only after sign-in and the account's Firestore read, so without this its
// chunk waited for both: on a throttled phone, `/app`'s Overview chunk was
// requested at 2.5 s, after the Firestore read. Now it downloads while
// sign-in resolves. `lazyRoute` memoizes the loader, so React.lazy reuses
// this same download when the page renders.
const ROUTE_PRELOAD_TIMEOUT_MS = 3000;
const hasPrerenderedMarkup = rootElement.hasChildNodes();

// Not for a link from an email, which opens another page than the one built at its address (`data-own-page`, set by
// index.html's script): that one is drawn afresh.
// Nor for a blank visit to the check page: the form built there takes no words while the home page's code loads.
rootElement.inert = sentHome;
const hydratable = !sentHome && rootElement.hasAttribute(HYDRATE_ATTRIBUTE) && hasPrerenderedMarkup &&
  !document.documentElement.hasAttribute("data-own-page");

function mountApp() {
  // Any "did not finish loading" note goes: it did. A press held by index.html's guard is made once the page is live.
  window.__presses?.clear();
  rootElement.inert = false;
  if (hydratable) {
    hydrateRoot(rootElement, <AppRoot />, {
      onRecoverableError: (error) => {
        console.warn("The prerendered page did not match; it was redrawn on the client.", error);
      },
    });
    return;
  }
  if (rootElement.hasChildNodes()) {
    rootElement.textContent = "";
  }
  createRoot(rootElement).render(<AppRoot />);
}

// A prerendered page inlines only the CSS its own markup needs and loads the
// whole stylesheet without blocking the first paint (scripts/criticalCss.ts).
// React draws more than that markup (menus, toasts, the cookie notice), so
// the swap also waits for the whole stylesheet, for ROUTE_PRELOAD_TIMEOUT_MS at most.
function siteStylesheetsLoaded(): Promise<unknown> {
  const pending = Array.from(
    document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"][href^="/assets/"]'),
  ).filter((link) => !link.sheet);
  return Promise.all(
    pending.map(
      (link) =>
        new Promise((resolve) => {
          link.addEventListener("load", resolve, { once: true });
          link.addEventListener("error", resolve, { once: true });
        }),
    ),
  );
}

// A page whose AuthProvider starts the sign-in at once (a page that needs an account, or one that reads the sign-in in
// a browser holding a session) starts loading Firebase now, alongside its own chunk, not from the provider's effect
// after React mounts. On a prerendered page that mount waits for the chunk and the stylesheet: measured on a throttled
// phone, signed in, warm cache, `/contact/robot-team`'s chunks were in at 1.0 s but Firebase, already in the HTTP cache,
// was imported only at 1.26 s, and the sign-in, the account's reads and the job list all followed it (ready at 2.15 s).
// Not awaited, for prerendered and app-shell pages alike. A first-time or signed-out visitor on a marketing page still
// never downloads it.
startFirebaseEarly(window.location.pathname);

const routePreload = hasPrerenderedMarkup ? preloadMatchedRoute(window.location.pathname) : null;
if (routePreload) {
  const timeout = new Promise((resolve) => setTimeout(resolve, ROUTE_PRELOAD_TIMEOUT_MS));
  // The page's own code is waited for however long it takes: mounting without it would draw "Loading" over the built
  // page and empty its fields. Only the stylesheet has a time limit. A chunk that cannot be loaded leaves the built
  // page on screen, readable.
  Promise.all([routePreload, Promise.race([siteStylesheetsLoaded(), timeout])])
    .then(mountApp, () => {
      rootElement.inert = false;
      window.__presses?.fail();
    });
} else {
  if (!hasPrerenderedMarkup) {
    // Not awaited: the page mounts now. If the download fails, React.lazy
    // gets the same rejected promise when the page renders and reports it
    // there; the catch only keeps it from being logged as unhandled.
    preloadMatchedRoute(window.location.pathname)?.catch(() => {});
  }
  mountApp();
}
