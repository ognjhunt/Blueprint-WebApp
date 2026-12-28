import { useEffect, useRef, useState, type MouseEvent } from "react";
import { LineIcon } from "@/components/site/BenchArt";
import { US_STARTS_ON } from "@/lib/client-env";
import { CHOICES_CHANGED, CHOICES_KEY, currentChoices, declined, measurementOptions, privacySignal, saveChoices, startsOn, type Choices } from "@/lib/measurementConsent";
import { measurementPage } from "@/lib/visitMetrics";

/** A press on a modal panel's dimmed surround. */
export function pressedOutside(event: MouseEvent<HTMLDialogElement>) {
  if (event.target !== event.currentTarget) return false;
  const box = event.currentTarget.getBoundingClientRect();
  return event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
}

/** The footer's link to the settings. Where measurement can start on, it is the way to turn it off, so it says so. */
export const COOKIE_SETTINGS_LABEL = US_STARTS_ON ? "Your privacy choices" : "Cookie settings";
export const OPEN_COOKIE_SETTINGS_EVENT = "blueprint:open-cookie-settings";
export function openCookieSettings() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(OPEN_COOKIE_SETTINGS_EVENT));
}

export function CookieConsent() {
  const [isVisible, setIsVisible] = useState(false);
  const [ask, setAsk] = useState(false);
  const [draft, setDraft] = useState<Choices>(declined);
  const notice = useRef<HTMLElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const options = measurementOptions();
  const enabled = options.analytics || options.marketing;

  useEffect(() => {
    function sync() {
      const choices = currentChoices();
      setAsk(!choices.decided && !!measurementPage());
      setDraft(choices);
    }
    function open() {
      sync();
      opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setIsVisible(true);
    }
    function fromStorage(event: StorageEvent) {
      if (!event.key || event.key === CHOICES_KEY) sync();
    }
    sync();
    window.addEventListener(OPEN_COOKIE_SETTINGS_EVENT, open);
    window.addEventListener(CHOICES_CHANGED, sync);
    window.addEventListener("storage", fromStorage);
    window.addEventListener("focus", sync);
    for (const name of ["hashchange", "popstate", "pushState", "replaceState"]) window.addEventListener(name, sync);
    return () => {
      window.removeEventListener(OPEN_COOKIE_SETTINGS_EVENT, open);
      window.removeEventListener(CHOICES_CHANGED, sync);
      window.removeEventListener("storage", fromStorage);
      window.removeEventListener("focus", sync);
      for (const name of ["hashchange", "popstate", "pushState", "replaceState"]) window.removeEventListener(name, sync);
    };
  }, []);

  useEffect(() => {
    const element = dialog.current;
    if (!isVisible || !element || element.open) return;
    if (typeof element.showModal === "function") element.showModal();
    else element.setAttribute("open", "");
  }, [isVisible]);

  useEffect(() => {
    const element = notice.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const style = document.documentElement.style;
    const update = () => style.setProperty("--notice-height", element.offsetHeight + 8 + "px");
    const observer = new ResizeObserver(update);
    update();
    observer.observe(element);
    return () => { observer.disconnect(); style.removeProperty("--notice-height"); };
  }, [ask, enabled, isVisible]);

  function close() {
    if (dialog.current?.open && typeof dialog.current.close === "function") dialog.current.close();
    setIsVisible(false);
    opener.current?.focus();
  }
  function accept(choices: Choices) {
    saveChoices(choices);
    close();
  }
  // One press either way, the two buttons alike: California's rules ask that saying no be as easy as saying yes. Accept covers
  // only what the line names, so interaction replay stays a choice in the settings (owner, 2026-12-22).
  if (!isVisible) return ask && enabled ? (
    <aside ref={notice} className="ms-measure-notice" aria-label="Optional cookies" data-measure-ignore="">
      {/* One line on a phone, so the notice stays clear of the page's main button. */}
      <p>Allow {options.analytics && options.marketing ? "analytics and Meta ad" : options.analytics ? "analytics" : "Meta ad"} cookies?</p>
      <div><button type="button" onClick={() => accept({ analytics: options.analytics, marketing: options.marketing, replay: false })}>Accept</button>
        <button type="button" onClick={() => accept(declined)}>Decline</button>
        <button type="button" className="ms-measure-settings" onClick={openCookieSettings}>Settings</button></div>
    </aside>
  ) : null;

  return (
    <dialog ref={dialog} className="site-dialog ms-cookie-panel" data-measure-ignore="" aria-labelledby="cookie-preferences-title"
      onCancel={event => { event.preventDefault(); close(); }}
      onClick={event => { if (pressedOutside(event)) close(); }}>
      <div className="site-dialog-head">
        <h2 id="cookie-preferences-title">Cookie preferences</h2>
        <button type="button" onClick={close} className="site-iconbtn" aria-label="Close cookie settings"><LineIcon name="close" /></button>
      </div>
      <div className="site-dialog-body">
        {enabled ? <>
          <p>Essential storage keeps you signed in, protects forms and saves an unsent job draft. You can change optional settings here at any time.</p>
          {startsOn() && <p>The settings below are on unless you turn them off.</p>}
          {privacySignal() ? <p>Your browser privacy signal turns off all optional measurement.</p> : <fieldset className="ms-measure-choices">
            <legend>Optional measurement</legend>
            {options.analytics && <label><input type="checkbox" checked={draft.analytics} onChange={e => setDraft({ ...draft, analytics: e.target.checked, replay: draft.replay && e.target.checked })} />
              Website analytics — count visits, time on public pages, scroll depth and selected actions. From January 2, 2027, also roughly where you are: country, state and city. For 30 days, staff can see which ad led to your job check, even without an email. We may use PostHog to analyze site activity. If you open a personal link we emailed you, we also record when it is opened and used, beside the address we sent it to, for 365 days.</label>}
            {options.replay && <label><input type="checkbox" disabled={!draft.analytics} checked={draft.replay} onChange={e => setDraft({ ...draft, replay: e.target.checked })} />
              Interaction replay and heatmaps — save approximate click positions and timing. Form entries and screen contents stay private.</label>}
            {options.marketing && <label><input type="checkbox" checked={draft.marketing} onChange={e => setDraft({ ...draft, marketing: e.target.checked })} />
              Meta advertising — use the Meta Pixel and server events to measure public page visits, completed job checks, waitlist signups, email verifications and job posts. Meta receives event names and IDs, a measurement page address, your IP address and browser information. If you arrive from a Meta ad and opt in, our server can include the ad click identifier for up to 30 minutes. Meta may match events to your account or ads. We leave out your job description, video, email address and verification code.</label>}
          </fieldset>}
          <p>Read our <a href="/privacy" target="_blank" rel="noopener noreferrer">Privacy Policy{options.marketing ? " and Meta advertising notice" : ""}</a>.</p>
        </> : <>
          <p>We use only essential cookies and browser storage: they keep you signed in, protect forms from forgery and keep an unsent job draft on your device. Read our <a href="/privacy">Privacy Policy</a>.</p>
          <p>Our Privacy Policy describes optional analytics and marketing cookies; none are in use.</p>
        </>}
        {startsOn() && enabled && <button type="button" className="site-button-alt" onClick={() => accept(declined)}>Turn all off</button>}{" "}
        <button type="button" className="site-button-alt" onClick={() => enabled && !privacySignal() ? accept(draft) : close()}>{enabled && !privacySignal() ? "Save preferences" : "Close"}</button>
      </div>
    </dialog>
  );
}
