/**
 * A page's code that could not be loaded, told apart from a mistake in the page: a deploy replaces the files named by
 * their content under an open tab, and a connection drops. Only this is worth reloading for, and only once a tab.
 */
const failed = new WeakSet<object>();
const RELOADED_KEY = "bp-reloaded-for-code";

export function markLoadFailure(error: unknown) {
  if (typeof error === "object" && error) failed.add(error);
}
export const isLoadFailure = (error: unknown) => typeof error === "object" && error !== null && failed.has(error);

// The built app says so for every `import()`, those inside a page included (`preloadInSlices.ts`).
if (typeof window !== "undefined") window.addEventListener("vite:preloadError", event => markLoadFailure((event as Event & { payload?: unknown }).payload));

/** Reload, unless this tab has already done so for this; never where the tab cannot remember that it did. */
export function reloadOnceForCode() {
  try {
    if (window.sessionStorage.getItem(RELOADED_KEY)) return;
    window.sessionStorage.setItem(RELOADED_KEY, "1");
    if (window.sessionStorage.getItem(RELOADED_KEY) !== "1") return;
  } catch {
    return;
  }
  window.location.reload();
}
