import { useEffect } from "react";

declare global {
  interface Window {
    /** The guard for presses made before the app runs (the inline script in `client/index.html`). */
    __presses?: { clear: () => void; fail: () => void; replay: () => void };
  }
}

/**
 * Drawn inside the route's Suspense boundary, beside the page, so its effect runs once the page itself is live, not only
 * the frame around it. The press held until then is made a tick later: the page's layout effects have taken up what
 * was typed (`useTypedBeforeReady`) and drawn it by then.
 */
export function PageLive() {
  useEffect(() => {
    const timer = setTimeout(() => window.__presses?.replay(), 0);
    return () => clearTimeout(timer);
  }, []);
  return null;
}
