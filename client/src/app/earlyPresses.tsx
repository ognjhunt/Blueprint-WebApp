/**
 * Presses made on a built page before the app runs (the second inline script in `client/index.html`, whose hash is in
 * `server/utils/contentSecurityPolicy.ts`). Until then a button is dead, and the browser sends a form itself: a reload that
 * loses the typed words and the address's tags, or "Not Found".
 *
 * - The last button press, or form send, is held and made once when the page is live. Nothing else on the page hears it
 *   before that, so React cannot answer it as well and the visit counts it once. A press on an element React has taken up is
 *   React's.
 * - It is dropped when the person types, follows a link or leaves the page after it.
 * - Links and `<summary>` stay the browser's own. A link followed this early carries the address's ad tags, as
 *   `carryArrivalTagsOnLinks` adds them later.
 * - If the page's code cannot load, or has not after 30 seconds, whoever has pressed or typed is told so, and the words
 *   stay on screen to be copied: a reload empties the box.
 * - A link from an email (saved answers, a new offer, stop updates) opens a page of its own at /post. The form built there
 *   is hidden until that page is drawn (`data-own-page`; `main.tsx` draws it afresh).
 */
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
