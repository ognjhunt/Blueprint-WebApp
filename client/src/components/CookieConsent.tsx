import { useEffect, useRef, useState, type MouseEvent } from "react";
import { LineIcon } from "@/components/site/BenchArt";

/** A press on a modal panel's dimmed surround (the dialog's own box, outside its edges), not on the panel. */
export function pressedOutside(event: MouseEvent<HTMLDialogElement>) {
  if (event.target !== event.currentTarget) return false;
  const box = event.currentTarget.getBoundingClientRect();
  return event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
}

/** Dispatched by the footer's "Cookie settings" link to reopen these choices. */
export const OPEN_COOKIE_SETTINGS_EVENT = "blueprint:open-cookie-settings";

export function openCookieSettings() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(OPEN_COOKIE_SETTINGS_EVENT));
}

/**
 * Cookie settings. The website uses only essential cookies and browser storage
 * (sign-in, form protection, an unsent job draft), which need no consent, so
 * nothing is asked on a first visit. The panel opens only from the footer's
 * "Cookie settings" link or the Privacy Policy's "open cookie settings" button,
 * and says what is used. Bench (2026-12-11): a modal panel over a dimmed page, closed by its close button, the
 * "Close" button under the text, Escape or a press outside; the keyboard returns to what opened it.
 */
export function CookieConsent() {
  const [isVisible, setIsVisible] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const open = () => {
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setIsVisible(true);
    };
    window.addEventListener(OPEN_COOKIE_SETTINGS_EVENT, open);
    return () => window.removeEventListener(OPEN_COOKIE_SETTINGS_EVENT, open);
  }, []);

  useEffect(() => {
    const element = dialog.current;
    if (!isVisible || !element || element.open) return;
    if (typeof element.showModal === "function") element.showModal();
    else element.setAttribute("open", "");
  }, [isVisible]);

  const close = () => {
    const element = dialog.current;
    if (element?.open && typeof element.close === "function") element.close();
    setIsVisible(false);
    opener.current?.focus();
  };

  if (!isVisible) return null;

  return (
    <dialog ref={dialog} className="site-dialog ms-cookie-panel" aria-labelledby="cookie-preferences-title"
      onCancel={event => { event.preventDefault(); close(); }}
      onClick={event => { if (pressedOutside(event)) close(); }}>
      <div className="site-dialog-head">
        <h2 id="cookie-preferences-title">Cookie preferences</h2>
        <button type="button" onClick={close} className="site-iconbtn" aria-label="Close cookie settings">
          <LineIcon name="close" />
        </button>
      </div>
      <div className="site-dialog-body">
        <p>
          We use only essential cookies and browser storage: they keep you signed in, protect forms from forgery and
          keep an unsent job draft on your device. We use no analytics or marketing cookies, so there is nothing to
          choose. Read our{" "}
          <a href="/privacy">Privacy Policy</a>.
        </p>
        {/* The Privacy Policy (byte-pinned) still describes optional analytics and marketing cookies; none is loaded in the
            client (no Google Analytics, PostHog or own analytics events anywhere), so this says so (site audit, 2026-12-17). */}
        <p>
          Our Privacy Policy describes optional analytics and marketing cookies; none are in use, and we would ask here
          before turning any on.
        </p>
        <button type="button" className="site-button-alt" onClick={close}>Close</button>
      </div>
    </dialog>
  );
}
