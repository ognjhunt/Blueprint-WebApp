import { META_NOTICE } from "./metaMeasurement";
import { CHECK_AD_NOTICE } from "./paidSource";
import { databaseAccount, storedAccount, type SavedUser } from "./accountAge";
import { measurementConfig } from "./client-env";
import { US_MEASUREMENT_PRIVACY_VERSION, legalEffectiveAtMs } from "./legalAcceptance";

/** Consent is essential preference storage. Optional identifiers live separately. */
export const CHOICES_KEY = "fullshift.measurement.preferences.v1";
export const CHOICES_CHANGED = "fullshift:measurement-preferences";
// Advertising is a separate choice. A saved analytics preference or a
// decision made under different advertising terms must never enable it.
export { META_NOTICE };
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

/**
 * The time zones of the United States. The device's own time zone says where a visitor is without looking up or sending
 * anything. A zone that is not on this list, or none at all, is asked.
 */
const STARTS_ON_ZONES = new Set([
  "New_York", "Detroit", "Louisville", "Kentucky/Louisville", "Kentucky/Monticello", "Indianapolis",
  ...["Indianapolis", "Vincennes", "Winamac", "Marengo", "Petersburg", "Vevay", "Tell_City", "Knox"].map(name => "Indiana/" + name),
  "Chicago", "Menominee", "North_Dakota/Center", "North_Dakota/New_Salem", "North_Dakota/Beulah",
  "Denver", "Boise", "Phoenix", "Los_Angeles", "Anchorage", "Juneau", "Sitka", "Metlakatla", "Yakutat", "Nome", "Adak",
].map(name => "America/" + name).concat("Pacific/Honolulu"));

let remembers: boolean | undefined;
/** Starting on is only fair where a later no can be kept. */
function canRemember() {
  if (remembers === undefined) try {
    localStorage.setItem(CHOICES_KEY + ".test", "1");
    localStorage.removeItem(CHOICES_KEY + ".test");
    remembers = true;
  } catch { remembers = false; }
  return remembers;
}

const policyInForceAt = legalEffectiveAtMs(US_MEASUREMENT_PRIVACY_VERSION);

/** Whether this is a browser nobody asks: one in the United States, once the Privacy Policy that says so is in force. */
function inUnitedStates() {
  if (!measurementConfig().usStartsOn || privacySignal() || Date.now() < policyInForceAt) return false;
  try { return STARTS_ON_ZONES.has(new Intl.DateTimeFormat().resolvedOptions().timeZone) && canRemember(); } catch { return false; }
}

/**
 * Whether a signed-in user's account is older than that policy and was not emailed about it. The email went to the accounts
 * with a confirmed address, so an older account without one is still untold.
 */
const untold = (user: SavedUser) => !(Number(user?.createdAt) >= policyInForceAt) &&
  !(measurementConfig().accountsTold && user?.emailVerified === true);

/**
 * Whether someone untold may be signed in here. Firebase moves its session between stores
 * as it starts, so both are read as this module first runs, and a yes is kept until the page reloads. The database takes a
 * moment to answer: until it has, the answer is yes, and a no is announced like a changed choice.
 */
let untoldAccount = typeof window !== "undefined" && storedAccount(untold);
let readingDatabase = !untoldAccount && typeof indexedDB !== "undefined";
if (readingDatabase) void databaseAccount(untold).then(held => {
  untoldAccount ||= held;
  readingDatabase = false;
  window.dispatchEvent(new Event(CHOICES_CHANGED));
});
const awaitingEmail = () => readingDatabase || (untoldAccount ||= storedAccount(untold));

/** Whether optional measurement starts on here, with the choice kept in the footer's settings, instead of being asked for. */
export function startsOn() {
  return inUnitedStates() && !awaitingEmail();
}

export function currentChoices(): Choices & { decided: boolean; pending?: true; explicitMarketing?: true; checkAdNotice?: typeof CHECK_AD_NOTICE } {
  const options = measurementOptions();
  if (preferenceWriteFailed || (!options.analytics && !options.marketing) || privacySignal()) return { ...declined, decided: true };
  try {
    const saved = localStorage.getItem(CHOICES_KEY);
    // Only a browser that has never answered starts on. An answer that has run out is asked for again, so a no is never
    // turned into a yes. Interaction replay always waits for a choice.
    if (saved === null && inUnitedStates()) {
      // Off either way. "pending" says the database has not answered yet, so this is not a no and nothing is forgotten.
      if (awaitingEmail()) return { ...declined, decided: true,
        ...(readingDatabase && !(untoldAccount ||= storedAccount(untold)) ? { pending: true as const } : {}) };
      return { analytics: options.analytics, marketing: options.marketing, replay: false, decided: true,
        ...(options.analytics ? { checkAdNotice: CHECK_AD_NOTICE } : {}) };
    }
    const raw = JSON.parse(saved || "null");
    if (raw && Number.isFinite(raw.until) && raw.until > Date.now() && raw.until <= Date.now() + SIX_MONTHS &&
        [raw.analytics, raw.marketing, raw.replay].every(value => typeof value === "boolean")) {
      return {
        analytics: options.analytics && raw.analytics,
        ...(options.analytics && raw.analytics && raw.checkAdNotice === CHECK_AD_NOTICE
          ? { checkAdNotice: CHECK_AD_NOTICE } : {}),
        marketing: options.marketing && raw.marketing && raw.metaNotice === META_NOTICE,
        ...(options.marketing && raw.marketing && raw.metaNotice === META_NOTICE ? { explicitMarketing: true as const } : {}),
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
