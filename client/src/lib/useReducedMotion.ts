import { useSyncExternalStore } from "react";

const QUERY = "(prefers-reduced-motion: reduce)";
const reducedMotion = () => typeof window !== "undefined" && !!window.matchMedia?.(QUERY).matches;
function watch(changed: () => void) {
  const query = window.matchMedia?.(QUERY);
  query?.addEventListener?.("change", changed);
  return () => query?.removeEventListener?.("change", changed);
}

/**
 * The visitor's "reduce motion" setting, for a first draw. Taking up a prerendered page reads the server's answer (motion
 * on) and the browser's own straight after, so the two draws match and the controls then say what is really happening.
 */
export const useReducedMotion = () => useSyncExternalStore(watch, reducedMotion, () => false);
