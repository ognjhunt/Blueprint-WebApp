/**
 * The page's one React Query client, and the provider its pages are drawn in. Loaded only by the pages that read through
 * queries (`queryRoute` in `client/src/app/routes.tsx`: the company workspace, Settings and the staff consoles) and by
 * the workspace read `AuthProvider` starts on `/app` and `/settings` before the page is drawn (`prefetchWorkspace`);
 * both use this same client. No other page downloads or runs it, or React Query (`vite.config.ts`).
 */
import { createElement, type ComponentType } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      queryFn: async ({ queryKey }) => {
        const res = await fetch(queryKey[0] as string, {
          credentials: "include",
        });

        if (!res.ok) {
          if (res.status >= 500) {
            throw new Error(`${res.status}: ${res.statusText}`);
          }

          throw new Error(`${res.status}: ${await res.text()}`);
        }

        return res.json();
      },
      refetchInterval: false,
      refetchOnWindowFocus: false,
      staleTime: Infinity,
      retry: false,
    },
    mutations: {
      retry: false,
    }
  },
});

// Mounted for the rest of the page's life, as the provider around the whole app kept it: it follows the browser's
// focus and connection from the first read, whichever page draws a provider, and does not drop them while the person
// is on a page without one. A read started offline waits for the connection, as before.
if (typeof window !== "undefined") queryClient.mount();

/** `Page`, drawn inside the provider of the page's one client. Made once per route, so the page keeps its type. */
export function withQueryClient<P extends object>(Page: ComponentType<P>): ComponentType<P> {
  return function QueryClientPage(props: P) {
    return createElement(QueryClientProvider, { client: queryClient }, createElement(Page, props));
  };
}
