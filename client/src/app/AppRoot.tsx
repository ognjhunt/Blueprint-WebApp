/**
 * The whole client tree, shared by the browser (main.tsx) and the prerender
 * step (scripts/prerender.tsx). A prerendered page is the server rendering of
 * exactly this tree, so the browser can hydrate it: React adopts the markup
 * already on screen instead of drawing it again. No stylesheet imports here;
 * main.tsx owns those, and Node cannot load them.
 */
import { StrictMode, Suspense, type ComponentType, type ReactNode } from "react";
import { Route, Router as WouterRouter, Switch } from "wouter";
import { QueryClientProvider } from "@tanstack/react-query";
import { HelmetProvider, type HelmetServerState } from "@/lib/helmet";
import { queryClient } from "@/lib/queryClient";
import { Toaster } from "@/components/ui/toaster";
import { SiteLayout } from "@/components/site/SiteLayout";
import { LoadingScreen } from "@/components/site/LoadingScreen";
import { CanvasSurfaceSync } from "@/components/site/CanvasSurfaceSync";
import { CookieConsent } from "@/components/CookieConsent";
import { AuthProvider } from "@/contexts/AuthContext";
import ProtectedRoute from "@/components/ProtectedRoute";
import { appRoutes, type AppRoute } from "./routes";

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

function AppRoutes() {
  return (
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
    </Suspense>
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
      <QueryClientProvider client={queryClient}>
        <AuthProvider>
          <CanvasSurfaceSync />
          <AppRoutes />
          <Toaster />
          <CookieConsent />
        </AuthProvider>
      </QueryClientProvider>
    </HelmetProvider>
  );
  return <StrictMode>{ssrPath ? <WouterRouter ssrPath={ssrPath}>{tree}</WouterRouter> : tree}</StrictMode>;
}
