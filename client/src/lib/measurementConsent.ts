import { CHECK_AD_NOTICE } from "./paidSource";
import { measurementConfig } from "./client-env";

/** Consent is essential preference storage. Optional identifiers live separately. */
export const CHOICES_KEY = "fullshift.measurement.preferences.v1";
export const CHOICES_CHANGED = "fullshift:measurement-preferences";
// Advertising is a separate choice. A saved analytics preference or a
// decision made under different advertising terms must never enable it.
export const META_NOTICE = "meta-pixel-2026-12-22.1";
let preferenceWriteFailed = false;
const SIX_MONTHS = 180 * 24 * 60 * 60 * 1000;

export interface Choices {
  analytics: boolean;
  marketing: boolean;
  replay: boolean;
}
export const declined: Choices = { analytics: false, marketing: false, replay: false };

export function measurementOptions() {
  const config = measurementConfig();
  return { analytics: config.analytics, marketing: !!config.pixelId, replay: config.analytics && config.replay };
}

export function privacySignal() {
  return typeof window === "undefined" || typeof navigator === "undefined" || navigator.doNotTrack === "1" ||
    (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true ||
    (window as Window & { doNotTrack?: string }).doNotTrack === "1";
}

export function currentChoices(): Choices & { decided: boolean; checkAdNotice?: typeof CHECK_AD_NOTICE } {
  const options = measurementOptions();
  if (preferenceWriteFailed || (!options.analytics && !options.marketing) || privacySignal()) return { ...declined, decided: true };
  try {
    const raw = JSON.parse(localStorage.getItem(CHOICES_KEY) || "null");
    if (raw && Number.isFinite(raw.until) && raw.until > Date.now() && raw.until <= Date.now() + SIX_MONTHS &&
        [raw.analytics, raw.marketing, raw.replay].every(value => typeof value === "boolean")) {
      return {
        analytics: options.analytics && raw.analytics,
        ...(options.analytics && raw.analytics && raw.checkAdNotice === CHECK_AD_NOTICE
          ? { checkAdNotice: CHECK_AD_NOTICE } : {}),
        marketing: options.marketing && raw.marketing && raw.metaNotice === META_NOTICE,
        replay: options.replay && raw.analytics && raw.replay,
        decided: true,
      };
    }
  } catch { /* Storage unavailable or corrupt: remain opted out. */ }
  return { ...declined, decided: false };
}

export function saveChoices(choices: Choices) {
  try {
    localStorage.setItem(CHOICES_KEY, JSON.stringify({
      ...choices, replay: choices.analytics && choices.replay, until: Date.now() + SIX_MONTHS,
      checkAdNotice: choices.analytics && measurementOptions().analytics ? CHECK_AD_NOTICE : undefined,
      metaNotice: choices.marketing && measurementOptions().marketing ? META_NOTICE : undefined,
    }));
    preferenceWriteFailed = false;
  } catch {
    preferenceWriteFailed = true;
    try { localStorage.removeItem(CHOICES_KEY); } catch { /* Blocked storage. */ }
  }
  window.dispatchEvent(new Event(CHOICES_CHANGED));
}
