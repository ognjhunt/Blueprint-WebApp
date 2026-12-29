import { minimalMarketingRedirects } from "../client/src/data/minimalPublicSite";
import { BRAND } from "../client/src/data/brand";
import { stampCanvasSurface } from "../client/src/app/canvasSurface";
import { appRoutePatterns, matchAppRoute, preloadMatchedRoute } from "../client/src/app/routes";
import { AppRoot } from "../client/src/app/AppRoot";
import { adExamples, type AdExample } from "../client/src/lib/campaignTags";
import { PrerenderExample } from "../client/src/lib/useLandingExample";
import { HYDRATE_ATTRIBUTE } from "../client/src/app/hydration";
import { POSTING_OPEN } from "../client/src/lib/client-env";
import { ROUTE_PATTERNS_FILE, ROUTE_PRELOADS_FILE, routePatternMatches } from "../client/src/app/routeMatch";
import { injectRoutePreloads } from "../client/src/app/routePreloads";
import { criticalCss, deferStylesheets } from "./criticalCss";
import { routeAssets, type Manifest } from "./routeAssets";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import type { ComponentType } from "react";
import { renderToStaticMarkup, renderToString } from "react-dom/server";
import { Helmet, HelmetProvider, type HelmetServerState } from "../client/src/lib/helmet";
import { Router } from "wouter";
import { legalSectionTitles, setPrerenderedLegalSections } from "../client/src/components/site/LegalDocs";

import { AuthProvider } from "../client/src/contexts/AuthContext";
import { SiteLayout } from "../client/src/components/site/SiteLayout";
import Beta from "../client/src/pages/Beta";
import Home from "../client/src/pages/Home";
import Partners from "../client/src/pages/Partners";
import Companies from "../client/src/pages/Companies";
import Contact from "../client/src/pages/Contact";
import PostJob from "../client/src/pages/PostJob";
import Privacy from "../client/src/pages/Privacy";
import Terms from "../client/src/pages/Terms";
import Login from "../client/src/pages/Login";
import BusinessSignUpFlow from "../client/src/pages/BusinessSignUpFlow";
import ForgotPassword from "../client/src/pages/ForgotPassword";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type StaticRoute = {
  path: string;
  component: ComponentType;
  // The page's source module, as the client's lazy route imports it (a key of
  // the Vite manifest), so its HTML can fetch the page's chunks up front.
  module?: string;
  props?: Record<string, unknown>;
  shell?: "site" | "bare";
};

function MinimalStaticPage({
  title,
  description,
  heading,
  body,
  primaryHref,
  primaryLabel,
  canonical,
  noIndex = false,
}: {
  title: string;
  description: string;
  heading: string;
  body: string;
  primaryHref: string;
  primaryLabel: string;
  canonical?: string;
  noIndex?: boolean;
}) {
  return (
    <>
      <Helmet>
        <title>{title}</title>
        <meta name="description" content={description} />
        {canonical ? <link rel="canonical" href={`${BRAND.origin}${canonical}`} /> : null}
        {noIndex ? <meta name="robots" content="noindex, nofollow" /> : null}
      </Helmet>
      <main>
        <a href="/">Fullshift</a>
        <h1>{heading}</h1>
        <p>{body}</p>
        <a href={primaryHref}>{primaryLabel}</a>
      </main>
    </>
  );
}

const PrerenderFallbackSummary = () => (
  <MinimalStaticPage
    title="Fullshift"
    description="Fullshift exact-site robot evaluation route."
    heading="Fullshift"
    body="This route loads the matching Fullshift surface after the app boots."
    primaryHref="/"
    primaryLabel="Go home"
    noIndex
  />
);

const staticRoutes: StaticRoute[] = [
  { path: "/", component: Home, module: "src/pages/Home.tsx" },
  { path: "/jobs", component: Partners, module: "src/pages/Partners.tsx" },
  // /partners lands on /jobs (2026-12-06 redesign); /beta and /contact/site-operator still render their pages for the links
  // already sent, and /questions and /post are the addresses a person reads.
  { path: "/questions", component: Beta, module: "src/pages/Beta.tsx" },
  { path: "/beta", component: Beta, module: "src/pages/Beta.tsx" },
  { path: "/companies", component: Companies, module: "src/pages/Companies.tsx" },
  { path: "/contact/robot-team", component: Contact, module: "src/pages/Contact.tsx" },
  { path: "/post", component: PostJob, module: "src/pages/PostJob.tsx" },
  { path: "/contact/site-operator", component: PostJob, module: "src/pages/PostJob.tsx" },
  { path: "/sign-in", component: Login, module: "src/pages/Login.tsx", shell: "bare" },
  { path: "/signup", component: BusinessSignUpFlow, module: "src/pages/BusinessSignUpFlow.tsx", shell: "bare" },
  { path: "/signup/business", component: BusinessSignUpFlow, module: "src/pages/BusinessSignUpFlow.tsx", shell: "bare" },
  { path: "/signup/robot-team", component: BusinessSignUpFlow, module: "src/pages/BusinessSignUpFlow.tsx", shell: "bare" },
  { path: "/signup/site-operator", component: BusinessSignUpFlow, module: "src/pages/BusinessSignUpFlow.tsx", shell: "bare" },
  { path: "/forgot-password", component: ForgotPassword, module: "src/pages/ForgotPassword.tsx", shell: "bare" },
  { path: "/privacy", component: Privacy, module: "src/pages/Privacy.tsx" },
  { path: "/terms", component: Terms, module: "src/pages/Terms.tsx" },
  { path: "/__blueprint-performance-fallback__", component: PrerenderFallbackSummary, shell: "bare" },
];

const rootPattern = /<div id="root"><\/div>/;

// Vite writes the manifest inside the served directory; it is read here and
// then removed so the build graph is not published.
const MANIFEST_DIR = ".vite";

async function readManifest(distPath: string): Promise<Manifest> {
  const manifestPath = path.join(distPath, MANIFEST_DIR, "manifest.json");
  return JSON.parse(await fs.promises.readFile(manifestPath, "utf8")) as Manifest;
}

/**
 * The page's own chunk and every chunk it imports statically, as tags for its
 * HTML. Without them the browser learns of them only once the entry script
 * has run and asked for the route: a second round of downloads before the
 * page can start (about half a second on a phone). Files the template
 * already names are left out. The page's stylesheets are linked with the
 * site's (`deferStylesheets`).
 */
function routePreloadTags(scripts: string[], template: string): string[] {
  return scripts
    .filter((file) => !template.includes(`/${file}"`))
    .map((file) => `<link rel="modulepreload" crossorigin href="/${file}">`);
}

// The Firebase client, which `AuthContext` imports dynamically (`startFirebaseEarly`, then the provider's sign-in).
const FIREBASE_CLIENT_MODULE = "src/lib/firebase.ts";

/**
 * The signed-in pages served the boot shell (`app-shell.html`), whose files the server names in that shell for their
 * address (`ROUTE_PRELOADS_FILE`, `serveStatic`). Without them, the Firebase client and the page's chunks and
 * stylesheets were asked for only once the entry script had downloaded and run: on a phone (1.6 Mbps, 150 ms, HTTP/2),
 * a company's home `/app` cold asked for them at about 1.0 s, had them at about 2.0 s, and only then started the
 * sign-in.
 *
 * Only pages that draw nothing but a loading frame until the sign-in is in: each is behind `ProtectedRoute`, and
 * `AuthProvider` draws nothing while it reads the sign-in, so neither the page's code nor its styles are wanted before
 * Firebase is. Not a page that draws before the sign-in: the site's job page (`/capture-upload/:token`, from an emailed
 * link) paints its "checking" line first, and named up front its chunk took the link from React and painted that line
 * later (measured 1216 -> 1920 ms on a phone, HTTP/1.1); nor a company's job page (`/jobs/:jobId`), which draws the
 * signed-out gate, nor a public or prerendered page. Nor the staff pages or the retired forwards (`/onboarding`,
 * `/dashboard`), which are signed-in but not a company's pages.
 */
const signedInShellRoutes: { pattern: string; module: string }[] = [
  { pattern: "/settings", module: "src/pages/workspace/Settings.tsx" },
  { pattern: "/settings/deployment-offer", module: "src/pages/PilotOfferSettings.tsx" },
  { pattern: "/settings/past-deployments", module: "src/pages/PastDeploymentsSettings.tsx" },
  { pattern: "/app", module: "src/pages/workspace/Overview.tsx" },
];

/**
 * The tags for each listed page, in route-table order. Scripts: the Firebase client's chunks first, since the
 * sign-in waits for them and the page only after it, then the page's own chunk and its static imports. Stylesheets:
 * in the order the client adds them (`main.tsx` starts Firebase, then the page's chunk; `routeAssets`), so
 * `injectRoutePreloads` links them after the site's as a client navigation would. Files the shell already names are
 * left out. Throws on a pattern the router does not have, a page that is not signed-in, or one that is prerendered.
 */
function signedInShellTags(manifest: Manifest, shell: string): Record<string, string[]> {
  const patterns = appRoutePatterns();
  for (const { pattern } of signedInShellRoutes) {
    if (!patterns.includes(pattern)) {
      throw new Error(`${pattern} is not a route pattern of client/src/app/routes.tsx; update signedInShellRoutes in scripts/prerender.tsx.`);
    }
    if (matchAppRoute(pattern)?.path !== pattern || matchAppRoute(pattern)?.layout !== "protected") {
      throw new Error(`${pattern} is not a signed-in page (layout "protected"): it may draw before the sign-in is in, and naming its files and Firebase up front would slow that. Take it out of signedInShellRoutes in scripts/prerender.tsx.`);
    }
    if (staticRoutes.some((route) => routePatternMatches(pattern, route.path))) {
      throw new Error(`${pattern} is prerendered: its page names its own files. Take it out of signedInShellRoutes in scripts/prerender.tsx.`);
    }
  }
  const ordered = [...signedInShellRoutes].sort((a, b) => patterns.indexOf(a.pattern) - patterns.indexOf(b.pattern));
  return Object.fromEntries(ordered.map(({ pattern, module }) => {
    const assets = routeAssets(manifest, [FIREBASE_CLIENT_MODULE, module]);
    const stylesheets = assets.styles
      .filter((file) => !shell.includes(`/${file}"`))
      .map((file) => `<link rel="stylesheet" crossorigin href="/${file}">`);
    return [pattern, [...routePreloadTags(assets.scripts, shell), ...stylesheets]];
  }));
}

function routePathToFile(distPath: string, routePath: string) {
  if (routePath === "/") {
    return path.join(distPath, "index.html");
  }

  return path.join(distPath, routePath.replace(/^\//, ""), "index.html");
}

/**
 * Whether the client answers `routePath` with the same lazy page this script
 * prerenders, so the page can be the server rendering of the client's own
 * tree and be hydrated. A path the client redirects (`/signup/robot-team`)
 * keeps a plain snapshot that the client replaces.
 */
function hydratable(route: StaticRoute): boolean {
  const component = matchAppRoute(route.path)?.component as { preload?: unknown } | undefined;
  return Boolean(route.module) && typeof component?.preload === "function";
}

// React 18 says this of every useLayoutEffect it meets on the server (the
// canvas sync, the toaster); the effects run in the browser after hydration,
// as intended, and React 19 no longer says it.
const SERVER_LAYOUT_EFFECT_WARNING = "useLayoutEffect does nothing on the server";

/** The client's whole tree at `routePath`, as markup React can hydrate. */
async function renderHydratableRoute(routePath: string, example?: AdExample) {
  const render = () => {
    const helmetContext: { helmet?: HelmetServerState } = {};
    const consoleError = console.error;
    console.error = (...args: unknown[]) => {
      if (typeof args[0] === "string" && args[0].includes(SERVER_LAYOUT_EFFECT_WARNING)) return;
      consoleError(...args);
    };
    try {
      const tree = <AppRoot ssrPath={routePath} helmetContext={helmetContext} />;
      const markup = renderToString(example ? <PrerenderExample.Provider value={example}>{tree}</PrerenderExample.Provider> : tree);
      return { markup, helmet: helmetContext.helmet };
    } finally {
      console.error = consoleError;
    }
  };
  await preloadMatchedRoute(routePath);
  // React.lazy reads even a loaded module only after the render that first
  // asks for it has suspended; the second render has the page.
  render();
  await new Promise((resolve) => setImmediate(resolve));
  let rendered = render();
  // A legal page (the `b-docs-body` marker of LegalDocs) draws an index of its sections, which the page itself lists: read the
  // titles off this markup and render once more with them, so the HTML carries the index and a phone does not see the text
  // move down when it arrives. LegalDocs hydrates from the buttons in the document, so this markup is what it must equal.
  const titles = legalSectionTitles(rendered.markup);
  if (titles?.length) {
    setPrerenderedLegalSections(titles);
    try {
      rendered = render();
    } finally {
      setPrerenderedLegalSections(null);
    }
  }
  if (rendered.markup.includes("<!--$!-->")) {
    throw new Error(`${routePath} still suspended when prerendered; its page would be drawn by the loading screen.`);
  }
  return rendered;
}

function renderStaticRoute(route: StaticRoute) {
  const Page = route.component;
  const page = <Page {...(route.props || {})} />;
  const content = route.shell === "bare" ? page : <SiteLayout>{page}</SiteLayout>;
  const helmetContext: { helmet?: HelmetServerState } = {};
  const markup = renderToStaticMarkup(
    <HelmetProvider context={helmetContext}>
      <Router ssrPath={route.path}>
        <AuthProvider>
          {content}
        </AuthProvider>
      </Router>
    </HelmetProvider>,
  );
  const helmet = helmetContext.helmet;

  return { markup, helmet };
}

function injectHelmet(template: string, helmet: HelmetServerState | undefined) {
  if (!helmet) {
    return template;
  }
  const injectedHead = [
    helmet.title.toString(),
    helmet.priority?.toString?.() ?? "",
    helmet.meta.toString(),
    helmet.link.toString(),
    helmet.script.toString(),
  ]
    .filter(Boolean)
    .join("\n");

  return template.replace("</head>", `${injectedHead}\n</head>`);
}

function stripDefaultSeo(template: string) {
  return template
    .replace(/<title>[\s\S]*?<\/title>\s*/i, "")
    .replace(/<meta\s+name="description"[^>]*>\s*/i, "")
    .replace(/<meta\s+property="og:type"[^>]*>\s*/i, "")
    .replace(/<meta\s+property="og:url"[^>]*>\s*/i, "")
    .replace(/<meta\s+property="og:title"[^>]*>\s*/i, "")
    .replace(/<meta\s+property="og:description"[^>]*>\s*/i, "")
    .replace(/<meta\s+property="og:image"[^>]*>\s*/i, "")
    .replace(/<meta\s+name="twitter:card"[^>]*>\s*/i, "")
    .replace(/<meta\s+name="twitter:title"[^>]*>\s*/i, "")
    .replace(/<meta\s+name="twitter:description"[^>]*>\s*/i, "")
    .replace(/<meta\s+name="twitter:image"[^>]*>\s*/i, "")
    .replace(/<meta\s+name="robots"[^>]*>\s*/i, "")
    .replace(/<link\s+rel="canonical"[^>]*>\s*/i, "");
}

function stripViteThemeStyle(template: string) {
  return template.replace(/\s*<style\s+data-vite-theme[^>]*>[\s\S]*?<\/style>\s*/i, "\n");
}

// A prerendered page the client replaces rather than hydrates (see main.tsx)
// is a transient snapshot. Eager/above-the-fold images in that
// snapshot are the only resources left that block the document `load` event, so
// force every prerendered <img> to lazy + async-decode. This keeps the live app's
// authored loading strategy intact (React re-renders the real <img> on boot) while
// removing images from the first-load critical path measured by perf:pages.
function deferImageLoading(template: string) {
  return template.replace(
    /<img\b([^>]*?)(\s*\/?)>/gi,
    (_match, rawAttrs: string, closing: string) => {
      let attrs = rawAttrs;
      if (/\bloading\s*=/i.test(attrs)) {
        attrs = attrs.replace(
          /\bloading\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/i,
          'loading="lazy"',
        );
      } else {
        attrs = `${attrs} loading="lazy"`;
      }
      if (!/\bdecoding\s*=/i.test(attrs)) {
        attrs = `${attrs} decoding="async"`;
      }
      const selfClosing = closing.includes("/") ? " /" : "";
      return `<img${attrs}${selfClosing}>`;
    },
  );
}

async function main() {
  const distPath = path.resolve(__dirname, "..", "dist", "public");
  const templatePath = path.join(distPath, "index.html");
  const template = stripViteThemeStyle(
    stripDefaultSeo(await fs.promises.readFile(templatePath, "utf8")),
  );

  if (!rootPattern.test(template)) {
    throw new Error("Could not locate the root element in the built HTML template.");
  }

  // Emit a minimal SPA boot shell: empty root, no route markup or imagery.
  // serveStatic serves this for client-rendered routes without
  // a dedicated prerendered document (e.g. /app, /ops, /join, private/admin views)
  // instead of the heavy homepage markup, so those routes parse a ~3KB shell rather
  // than the ~39KB home document on first load. createRoot (not hydration) renders
  // the real surface on boot, so the shell content is purely transient.
  const shellHtml = rootPattern.test(template)
    ? template.replace("</head>", "<title>Fullshift</title>\n</head>")
    : template;
  await fs.promises.writeFile(
    path.join(distPath, "app-shell.html"),
    shellHtml,
    "utf8",
  );

  // The server answers a path no route renders with a 404 status. It reads the
  // patterns from here rather than importing the React route table. Written
  // outside `public` so it is not served.
  await fs.promises.writeFile(
    path.resolve(distPath, "..", ROUTE_PATTERNS_FILE),
    JSON.stringify({ patterns: appRoutePatterns() }, null, 2),
    "utf8",
  );

  const manifest = await readManifest(distPath);
  // Read by the server, which adds a listed signed-in page's tags to the shell above. Outside `public`, like the
  // patterns.
  await fs.promises.writeFile(
    path.resolve(distPath, "..", ROUTE_PRELOADS_FILE),
    JSON.stringify({ preloads: signedInShellTags(manifest, shellHtml) }, null, 2),
    "utf8",
  );
  // The site's stylesheet, which every page links and none can paint before.
  const entryStylesheet = template.match(/<link rel="stylesheet" crossorigin href="(\/assets\/[^"]+\.css)">/)?.[1];
  if (!entryStylesheet) throw new Error("Could not find the built stylesheet link in the HTML template.");
  const readCss = (href: string) => fs.promises.readFile(path.join(distPath, href.slice(1)), "utf8");
  const entryCss = await readCss(entryStylesheet);

  // Keep the campaign variants outside the public tree. They are selected
  // on / only and contain no visitor data or tracking parameters.
  const routes = staticRoutes.filter(route => !minimalMarketingRedirects[route.path]);
  for (const route of routes) {
    const examples = route.path === "/" ? [undefined, ...adExamples] : [undefined];
    for (const example of examples) await writePage(route, example);
  }

  async function writePage(route: StaticRoute, example?: AdExample) {
    const hydrate = hydratable(route);
    const { markup, helmet } = hydrate ? await renderHydratableRoute(route.path, example) : renderStaticRoute(route);
    // Only a hydrated page's client renders `module`; a redirect path's would not use its chunks.
    const assets = hydrate && route.module ? routeAssets(manifest, [route.module]) : { scripts: [], styles: [] };
    const routeTemplate = injectRoutePreloads(template, routePreloadTags(assets.scripts, template));
    // The page's own stylesheets (`jobListStyles.ts`), after the site's, as the client adds them: the page is drawn
    // from both, so both go into its inline rules, and the client waits for both before it hydrates (`main.tsx`).
    const pageStylesheets = assets.styles.map((file) => `/${file}`).filter((href) => href !== entryStylesheet);
    const stylesheets = [entryStylesheet, ...pageStylesheets];
    const css = [entryCss, ...(await Promise.all(pageStylesheets.map(readCss)))].join("\n");
    const marker = example ? ` data-home-example="${example}"` : "";
    const withMarkup = injectHelmet(
      routeTemplate.replace(
        rootPattern,
        hydrate ? `<div id="root" ${HYDRATE_ATTRIBUTE}${marker}>${markup}</div>` : `<div id="root">${markup}</div>`,
      ),
      helmet,
    );
    // A hydrated page keeps the images it was drawn with, so they keep the
    // loading the page asks for; a replaced snapshot's images wait.
    const page = stampCanvasSurface(hydrate ? withMarkup : deferImageLoading(withMarkup), route.path);
    // With posting off, a blank visit to the check page goes home (index.html's first script, `blankCheck.ts`).
    const checkOnly = route.component === PostJob && !POSTING_OPEN;
    const html = deferStylesheets(checkOnly ? page.replace("<html ", "<html data-check-only ") : page, stylesheets, criticalCss(css, page));
    const outputFile = example ? path.resolve(distPath, "..", `home-${example}.html`) : routePathToFile(distPath, route.path);

    await fs.promises.mkdir(path.dirname(outputFile), { recursive: true });
    await fs.promises.writeFile(outputFile, html, "utf8");
  }

  await fs.promises.rm(path.join(distPath, MANIFEST_DIR), { recursive: true, force: true });
}

await main();
