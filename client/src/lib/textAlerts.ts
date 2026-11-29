/**
 * Optional text alerts (owner, 2026-11-28), every sentence a person reads about them, shared by the pages and the server.
 *
 * Email stays the record and the sign-in. A text goes for three moments only: to a site, a company applied and an offer
 * fits; to a company, a site asked for its offer. A site that lost its link can also have it texted. The whole feature is
 * dark until Twilio is configured and `BLUEPRINT_TEXT_ALERTS=on` (`server/utils/textAlerts.ts`).
 *
 * A phone number is a contact detail: stored encrypted, shown back only as its last two digits, and never given to a
 * company (a site's) or a site (a company's), never in an email, a log, a URL, the brief, the task context or anything
 * sent to the Pipeline.
 *
 * The two consent sentences below are recorded statements (drafted 2026-11-28; approved by the owner on 2026-11-29): each is texted
 * against only after the person read it beside the field, pressed the button and proved the number with a code. A change
 * to either needs a new version (`client/tests/recordedStatements.guard.test.ts`).
 */

/** The site's consent sentence, beside its phone field on the job page. */
export const SITE_TEXT_ALERTS_STATEMENT_VERSION = "site-text-alerts-2026-11-28.1";
export const SITE_TEXT_ALERTS_STATEMENT = "Blueprint will text this number about your job: when a company applies, when an offer "
  + "fits, and to send your link if you lose it. A few messages a month. Message and data rates may apply. Reply STOP to "
  + "stop, HELP for help.";

/** The company's consent sentence, beside its phone field in Settings. */
export const COMPANY_TEXT_ALERTS_STATEMENT_VERSION = "company-text-alerts-2026-11-28.1";
export const COMPANY_TEXT_ALERTS_STATEMENT = "Blueprint will text this number when a site asks for your deployment offer. "
  + "Message frequency varies. Message and data rates may apply. Reply STOP to stop, HELP for help.";

export const TEXT_ALERTS_STATEMENT_VERSIONS: readonly string[] = [SITE_TEXT_ALERTS_STATEMENT_VERSION, COMPANY_TEXT_ALERTS_STATEMENT_VERSION];

/* ------------------------------------------------------------------ the row */

export const SITE_TEXT_ALERTS_TITLE = "Get a text when a company answers";
export const COMPANY_TEXT_ALERTS_TITLE = "Get a text when a site asks for your offer";
export const TEXT_ALERTS_PHONE_LABEL = "Mobile number (US)";
export const TEXT_ME_A_CODE = "Text me a code";
export const TEXT_ALERTS_CODE_LABEL = "6-digit code";
export const TEXT_ALERTS_CONFIRM = "Confirm";
export const TEXT_ALERTS_TURN_OFF = "Turn off";
export const TEXT_ALERTS_TURN_ON_AGAIN = "Turn texts on again";
export const TEXT_ALERTS_CODE_SENT = (ending: string) => `We texted a code to the number ending ${ending}.`;
export const textAlertsOnLine = (ending: string) => `Texts on · number ending ${ending}`;
export const TEXT_ALERTS_STOPPED = "Texts are off. You replied STOP.";
export const TEXT_ALERTS_NUMBER_FAILED = "Texts are off. That number could not get our texts.";
export const TEXT_ALERTS_NOT_US = "Enter a US mobile number, like (512) 555-0134.";
export const TEXT_ALERTS_FAILED = "That did not work just now. Try again shortly.";
export const TEXT_ALERTS_WRONG_CODE = "That code is not right. Check the text and try again.";
export const TEXT_ALERTS_CODE_ENDED = "That code has ended. Ask for a new one.";
export const TEXT_ALERTS_TOO_MANY_CODES = "Too many codes for now. Try again later.";
export const TEXT_ALERTS_NUMBER_REFUSED = "We could not text that number. Check it and try again.";
export const TEXT_ALERTS_STATEMENT_CHANGED = "The wording here has changed. Reload the page, read it, then try again.";

/* ------------------------------------------------------------------ a way back in */

export const LOST_LINK_PROMPT = "Lost your link?";
export const TEXT_ME_MY_LINK = "Text me my link";
export const LOST_LINK_HELPER = "If you turned on texts for your job, we can text your link to that number.";
/** The one answer, whether or not the number is on a job (it tells an asker nothing). */
export const FIND_BY_PHONE_ANSWER = "If that number is on a job, we just texted it.";

/* ------------------------------------------------------------------ the texts */

/** A code, sent when the person presses "Text me a code". */
export const textAlertsCodeText = (code: string) => `Blueprint code: ${code}. It works for 10 minutes. Reply STOP to stop.`;
/** To a site: the twin of the `company_answered` email for an application. No company's name, no figure. */
export const siteCompanyAppliedText = (link: string) =>
  `Blueprint: a deployment company applied to your job. See it: ${link} Reply STOP to stop.`;
/** To a site: the twin of the `site_offers_fit` email. */
export const siteOfferFitsText = (link: string) => `Blueprint: a deployment offer fits your job. See it: ${link} Reply STOP to stop.`;
/** To a company: the twin of the `pilot_requested_company` email. */
export const companySiteAskedText = (link: string) =>
  `Blueprint: a site asked for your deployment offer. Open the job: ${link} Reply STOP to stop.`;
/** To a site that asked for its link by phone. */
export const siteLinkByPhoneText = (link: string) => `Blueprint: your job link: ${link}`;

/* ------------------------------------------------------------------ the view */

export type TextAlertsState = "off" | "code_sent" | "on" | "stopped";
export type TextAlertsStopReason = "replied_stop" | "number_failed";
/** What a page is told: never the number, only its last two digits. */
export interface TextAlertsView {
  available: true;
  state: TextAlertsState;
  ending?: string;
  /** Only when stopped: STOP, or a number that could not get texts. */
  stopReason?: TextAlertsStopReason;
}

const STATES: readonly TextAlertsState[] = ["off", "code_sent", "on", "stopped"];

/** The view as a page may trust it, or null (the feature is off, or the value is not one). */
export function sanitizeTextAlertsView(value: unknown): TextAlertsView | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  if (raw.available !== true || !STATES.includes(raw.state as TextAlertsState)) return null;
  const ending = typeof raw.ending === "string" && /^\d{2}$/.test(raw.ending) ? raw.ending : undefined;
  const stopReason = raw.state === "stopped" && (raw.stopReason === "replied_stop" || raw.stopReason === "number_failed")
    ? raw.stopReason : undefined;
  return { available: true, state: raw.state as TextAlertsState, ...(ending ? { ending } : {}), ...(stopReason ? { stopReason } : {}) };
}

/* ------------------------------------------------------------------ numbers */

/** Area codes that are not a person's mobile line: premium-rate and toll-free. */
const NOT_A_MOBILE_AREA = new Set(["900", "976", "800", "833", "844", "855", "866", "877", "888"]);

/**
 * A US number in E.164 (`+1` and ten digits), or null. Accepts the ways people type one ("(512) 555-0134",
 * "512.555.0134", "+1 512 555 0134"). Refuses anything not US, short codes (too few digits), premium-rate and toll-free
 * area codes, and area codes or exchanges that cannot be dialled (starting 0 or 1, or N11).
 */
export function usMobileNumber(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 40) return null;
  if (!/^[\d\s().+-]+$/.test(value.trim())) return null;
  let digits = value.replace(/\D/g, "");
  if (value.trim().startsWith("+") && !digits.startsWith("1")) return null;
  if (digits.length === 11 && digits.startsWith("1")) digits = digits.slice(1);
  if (digits.length !== 10) return null;
  const area = digits.slice(0, 3), exchange = digits.slice(3, 6);
  if (!/^[2-9]\d\d$/.test(area) || !/^[2-9]\d\d$/.test(exchange)) return null;
  if (/^[2-9]11$/.test(area) || /^[2-9]11$/.test(exchange) || NOT_A_MOBILE_AREA.has(area)) return null;
  return `+1${digits}`;
}

/** A six-digit code as typed, or null. */
export function textAlertsCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const digits = value.replace(/\s/g, "");
  return /^\d{6}$/.test(digits) ? digits : null;
}
