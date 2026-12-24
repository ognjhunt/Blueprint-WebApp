/**
 * The whole client tree, shared by the browser (main.tsx) and the prerender
 * step (scripts/prerender.tsx). A prerendered page is the server rendering of
 * exactly this tree, so the browser can hydrate it: React adopts the markup
 * already on screen instead of drawing it again. No stylesheet imports here;
 * main.tsx owns those, and Node cannot load them. No React Query either: the
 * pages that read through it bring it and its provider (`queryRoute` in
 * routes.tsx), so no other page downloads or runs it.
 */
import { StrictMode, Suspense, type ComponentType, type ReactNode } from "react";
import { Route, Router as WouterRouter, Switch, useLocation } from "wouter";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { isLoadFailure, reloadOnceForCode } from "./loadFailures";
import { HelmetProvider, type HelmetServerState } from "@/lib/helmet";
import { SiteLayout } from "@/components/site/SiteLayout";
import { LoadingScreen } from "@/components/site/LoadingScreen";
import { CanvasSurfaceSync } from "@/components/site/CanvasSurfaceSync";
import { CookieConsent } from "@/components/CookieConsent";
import { AuthProvider } from "@/contexts/AuthContext";
import ProtectedRoute from "@/components/ProtectedRoute";
import { appRoutes, type AppRoute } from "./routes";
import { PageLive } from "./earlyPresses";

function withShell<P extends object>(
  Component: ComponentType<P>,
  options: { protectedRoute?: boolean; shell?: "site" | "bare"; requireRoles?: AppRoute["requireRoles"] },
) {
  return function ShellRoute(props: P) {
    const content =
      options.shell === "bare" ? (
        <Component {...props} />
      ) : (
        <SiteLayout>
          <Component {...props} />
        </SiteLayout>
      );

    if (options.protectedRoute) {
      return <ProtectedRoute requireRoles={options.requireRoles}>{content}</ProtectedRoute>;
    }

    return content;
  };
}

// Wrapped once: a component made during render is a new type on every render,
// which would remount the whole page whenever the router re-rendered.
const shellRoutes = appRoutes.map((route, index) => ({
  key: route.path ? `${route.path}-${index}` : `fallback-${index}`,
  path: route.path,
  component: withShell(route.component, {
    protectedRoute: route.layout === "protected",
    shell: route.shell || "site",
    requireRoles: route.requireRoles,
  }),
}));

/** What a page that cannot be drawn says, in place of a blank one (`ProtectedRoute`'s words). */
const pageFailed = (
  <div className="app-error">
    <div role="alert" className="app-error-box">
      <p>Something went wrong. Reload the page to try again. If it keeps happening, email hello@tryblueprint.io.</p>
      <div className="app-error-actions">
        <button type="button" onClick={() => window.location.reload()}>Reload</button>
      </div>
    </div>
  </div>
);

function AppRoutes() {
  const [location] = useLocation();
  return (
    <ErrorBoundary resetKey={location} fallback={<>{pageFailed}<PageLive /></>} onError={error => { if (isLoadFailure(error)) reloadOnceForCode(); }}>
      <Suspense fallback={<LoadingScreen />}>
        <Switch>
          {shellRoutes.map((route) =>
            route.path ? (
              <Route key={route.key} path={route.path} component={route.component} />
            ) : (
              <Route key={route.key} component={route.component} />
            ),
          )}
        </Switch>
        <PageLive />
      </Suspense>
    </ErrorBoundary>
  );
}

export type AppRootProps = {
  /** The path to render, on the server; the browser uses its own location. */
  ssrPath?: string;
  /** Collects the page's head tags, on the server. */
  helmetContext?: { helmet?: HelmetServerState };
};

export function AppRoot({ ssrPath, helmetContext }: AppRootProps) {
  const tree: ReactNode = (
    <HelmetProvider context={helmetContext}>
      <AuthProvider>
        <CanvasSurfaceSync />
        <CookieConsent />
        <AppRoutes />
      </AuthProvider>
    </HelmetProvider>
  );
  return <StrictMode>{ssrPath ? <WouterRouter ssrPath={ssrPath}>{tree}</WouterRouter> : tree}</StrictMode>;
}
