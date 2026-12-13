/**
 * A part of a page whose code is downloaded when the page first shows it, not with the page (c47, 2026-12-13: on the site's
 * job page ~27 kB of sections most visits never show were downloaded on the first visit).
 *
 * The section never shows a fallback, an empty frame or a later frame than it would with its code in the page:
 * - Its code is in: it renders at once, as a static import would.
 * - Its code is not in yet: it suspends. Every update that first shows one is either a transition (the page's reads, which
 *   apply in `startTransition`), so React keeps the screen it has until the code arrives and then draws the new screen
 *   whole, or a press that waits for the code before it applies (`afterLoaded`).
 * - Its code could not be fetched (or did not arrive within `LATER_SECTION_WAIT_MS`): it renders nothing, so the rest of the
 *   page stands and no read waits on it any longer; it asks again whenever it is drawn, and draws itself once its code is in.
 */
import { createElement, useEffect, useSyncExternalStore, type ComponentType, type ReactElement } from "react";

/** How long a read or a press waits for a section's code before the page goes on without that section. */
export const LATER_SECTION_WAIT_MS = 10_000;

export type LaterSection<P extends object> = ((props: P) => ReactElement | null) & {
  /** Fetches the section's code (again, after a failure). Resolves once it is in, or could not be fetched in time; never rejects. */
  load: () => Promise<void>;
  /** Whether drawing the section now needs no wait: its code is in, or could not be fetched (it then draws nothing). */
  settled: () => boolean;
};

export function laterSection<P extends object>(loader: () => Promise<ComponentType<P>>): LaterSection<P> {
  let loaded: ComponentType<P> | null = null;
  let failed = false;
  let loading: Promise<void> | null = null;
  const listeners = new Set<() => void>();
  const load = (): Promise<void> => {
    if (loaded) return Promise.resolve();
    loading ??= new Promise<void>((resolve) => {
      const timer = setTimeout(() => { failed = true; resolve(); }, LATER_SECTION_WAIT_MS);
      loader().then((component) => {
        loaded = component;
        failed = false;
        listeners.forEach((listener) => listener());
      }, () => { failed = true; }).finally(() => { clearTimeout(timer); loading = null; resolve(); });
    });
    return loading;
  };
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  };
  const current = () => loaded;
  function LaterSection(props: P): ReactElement | null {
    const Loaded = useSyncExternalStore(subscribe, current, current);
    // Drawn without its code (it could not be fetched): asks again, and draws itself once the code is in.
    useEffect(() => { if (!Loaded) void load(); });
    if (Loaded) return createElement(Loaded as ComponentType<P>, props);
    if (failed) return null;
    throw load();
  }
  return Object.assign(LaterSection, { load, settled: () => loaded !== null || failed });
}

/**
 * Null when every section in `sections` draws without a wait (always so once the page has fetched them at idle), else a
 * promise that resolves once their code is in, or could not be fetched.
 */
export function loadingOf(sections: readonly LaterSection<any>[]): Promise<void> | null {
  if (sections.every((section) => section.settled())) return null;
  return Promise.all(sections.map((section) => section.load())).then(() => undefined);
}

/**
 * Runs `show`, a press's change of screen, at once when every section in `sections` draws without a wait, else once their
 * code is in (`loadingOf`). A press never suspends on a section: React would show the route's loading screen in place of
 * the page.
 */
export function afterLoaded(sections: readonly LaterSection<any>[], show: () => void): void {
  const loading = loadingOf(sections);
  if (loading) void loading.then(show);
  else show();
}
