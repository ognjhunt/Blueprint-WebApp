/**
 * A deployment company's standing statements (spec 2026-12-09, "A company's standing statements"): whether it carries
 * general liability insurance and to when, who does the risk assessment, what it does if a robot stops, whether anyone
 * operates the robot from off site and what happens to camera footage. Each is a fixed choice with its own sentence,
 * stated once with its own press (`company-statements-2026-12-09.1` and `company-statements-2026-12-15.2`, both in
 * force) on the company's own record, never on an offer, and shown as the company's own statement, unchecked by
 * Fullshift. Nothing here is required; a part left out reads "Not stated". Read by the client and the server.
 */
import { ifItStopsText, sanitizeIfItStops, type IfItStops } from "./ifItStops";

/**
 * The first version: the line carried the old name. Its words stay as recorded, and it stays in force: a company whose
 * statements were saved under it keeps them shown, and a form opened under it still saves, recorded under the version
 * pressed.
 */
export const COMPANY_STATEMENTS_STATEMENT_2026_12_09_1_VERSION = "company-statements-2026-12-09.1";
export const COMPANY_STATEMENTS_STATEMENT_2026_12_09_1 = "By pressing Save, you state that these are true today. They are shown on your company page for anyone to see, and to a site with your offer or your application, as your own statement. Blueprint does not check them.";
/**
 * The second version (owner, 2026-12-15, "update the company statements line to Fullshift too"): `.1` word for word but
 * for the name, after the rename to Fullshift. The block shows and records this one from now on.
 */
export const COMPANY_STATEMENTS_STATEMENT_VERSION = "company-statements-2026-12-15.2";
export const COMPANY_STATEMENTS_STATEMENT = "By pressing Save, you state that these are true today. They are shown on your company page for anyone to see, and to a site with your offer or your application, as your own statement. Fullshift does not check them.";
export const COMPANY_STATEMENTS_VERSIONS_IN_FORCE = [COMPANY_STATEMENTS_STATEMENT_2026_12_09_1_VERSION, COMPANY_STATEMENTS_STATEMENT_VERSION] as const;
/** The words of each version in force, as recorded. */
export const COMPANY_STATEMENTS_STATEMENT_TEXTS: Readonly<Record<string, string>> = {
  [COMPANY_STATEMENTS_STATEMENT_2026_12_09_1_VERSION]: COMPANY_STATEMENTS_STATEMENT_2026_12_09_1,
  [COMPANY_STATEMENTS_STATEMENT_VERSION]: COMPANY_STATEMENTS_STATEMENT };
export const isCompanyStatementsVersion = (value: unknown): value is (typeof COMPANY_STATEMENTS_VERSIONS_IN_FORCE)[number] =>
  (COMPANY_STATEMENTS_VERSIONS_IN_FORCE as readonly string[]).includes(String(value));

export const RISK_ASSESSMENT = [
  { code: "own_staff", sentence: "Done before the robot runs, by the company's own staff." },
  { code: "outside_assessor", sentence: "Done before the robot runs, by an outside assessor the company brings in." },
  { code: "left_to_site", sentence: "Left to the site." },
] as const;
export type RiskAssessment = (typeof RISK_ASSESSMENT)[number]["code"];
export const REMOTE_OPERATION = [
  { code: "none", sentence: "The robot runs on its own. No one operates it from off site." },
  { code: "setup_only", sentence: "A person may operate it from off site during set-up only." },
  { code: "when_stuck", sentence: "A person off site steps in when the robot is stuck." },
  { code: "part_of_work", sentence: "A person off site operates it for part of the work." },
] as const;
export type RemoteOperation = (typeof REMOTE_OPERATION)[number]["code"];
export const FOOTAGE = [
  { code: "not_kept", sentence: "Camera footage is used only to run the robot and is not kept." },
  { code: "kept_for_job", sentence: "Camera footage is kept to run and fix this deployment, and is not used for training." },
  { code: "may_train", sentence: "Camera footage may be used to train the company's robots." },
] as const;
export type Footage = (typeof FOOTAGE)[number]["code"];

export interface StandsBehind { insurance?: { validTo: string }; riskAssessment?: RiskAssessment; ifItStops?: IfItStops;
  remoteOperation?: RemoteOperation; footage?: Footage }

/** A month as `YYYY-MM`, month 01-12. */
const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;
type Choice = { readonly code: string; readonly sentence: string };
const sentenceOf = (list: readonly Choice[], code: unknown) => list.find(item => item.code === code)?.sentence;

/** Known values only: `validTo` must be `YYYY-MM` with month 01-12. */
export function sanitizeStandsBehind(value: unknown): StandsBehind {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const raw = value as Record<string, unknown>;
  const validTo = raw.insurance && typeof raw.insurance === "object" ? (raw.insurance as Record<string, unknown>).validTo : undefined;
  const ifItStops = sanitizeIfItStops(raw.ifItStops);
  return {
    ...(typeof validTo === "string" && MONTH.test(validTo) ? { insurance: { validTo } } : {}),
    ...(sentenceOf(RISK_ASSESSMENT, raw.riskAssessment) ? { riskAssessment: raw.riskAssessment as RiskAssessment } : {}),
    ...(ifItStops ? { ifItStops } : {}),
    ...(sentenceOf(REMOTE_OPERATION, raw.remoteOperation) ? { remoteOperation: raw.remoteOperation as RemoteOperation } : {}),
    ...(sentenceOf(FOOTAGE, raw.footage) ? { footage: raw.footage as Footage } : {}),
  };
}

/** The first instant after the insurance month ends, UTC. */
const monthEndsMs = (validTo: string) => {
  const [, year, month] = MONTH.exec(validTo)!;
  return Date.UTC(Number(year), Number(month), 1);
};

/** What may be shown now, from the stored record: `{}` unless its `statementVersion` is in force; an insurance month that has passed is dropped. */
export function shownStandsBehind(stored: unknown, nowMs: number): StandsBehind {
  if (!stored || typeof stored !== "object" || !isCompanyStatementsVersion((stored as Record<string, unknown>).statementVersion)) return {};
  const { insurance, ...rest } = sanitizeStandsBehind(stored);
  return insurance && nowMs < monthEndsMs(insurance.validTo) ? { insurance, ...rest } : rest;
}

export const NOT_STATED = "Not stated";
export const STANDS_BEHIND_HEADING = "Insurance, safety, repairs and cameras";
export const STANDS_BEHIND_NOTE = "The company's own statements. Fullshift has not checked them.";
export const STANDS_BEHIND_NUDGE = "Sites see 'Not stated' for insurance, safety, repairs and cameras until you fill them in.";

/** The five rows' labels, in their order. */
export const STANDS_BEHIND_LABELS = {
  insurance: "Insurance", riskAssessment: "Risk assessment", ifItStops: "If a robot stops", remoteOperation: "Remote operation",
  footage: "Camera footage",
} as const;

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const monthWords = (validTo: string, short: boolean) => {
  const [, year, month] = MONTH.exec(validTo)!;
  const name = MONTH_NAMES[Number(month) - 1];
  return `${short ? name.slice(0, 3) : name} ${year}`;
};

/** Each row's value, or null when nothing is stated for it. */
function rowValues(shown: StandsBehind): Array<{ key: keyof typeof STANDS_BEHIND_LABELS; value: string | null }> {
  const stops = shown.ifItStops ? ifItStopsText(shown.ifItStops) : "";
  return [
    { key: "insurance", value: shown.insurance ? `Says it carries general liability insurance, valid to ${monthWords(shown.insurance.validTo, false)}.` : null },
    { key: "riskAssessment", value: sentenceOf(RISK_ASSESSMENT, shown.riskAssessment) ?? null },
    { key: "ifItStops", value: stops || null },
    { key: "remoteOperation", value: sentenceOf(REMOTE_OPERATION, shown.remoteOperation) ?? null },
    { key: "footage", value: sentenceOf(FOOTAGE, shown.footage) ?? null },
  ];
}

/** Five rows, always in this order: Insurance, Risk assessment, If a robot stops, Remote operation, Camera footage. */
export function standsBehindRows(shown: StandsBehind): { label: string; value: string; stated: boolean }[] {
  return rowValues(shown).map(({ key, value }) => ({ label: STANDS_BEHIND_LABELS[key], value: value ?? NOT_STATED, stated: value !== null }));
}

/** One line for a card: what is stated, then what is not, each in the rows' order and lower case, e.g.
 *  "Stated: insurance (to Jun 2027), if a robot stops · Not stated: risk assessment, remote operation, camera footage".
 *  A half with nothing in it is left out, with its separator. */
export function standsBehindCardLine(shown: StandsBehind): string {
  const rows = rowValues(shown);
  const word = (key: keyof typeof STANDS_BEHIND_LABELS) => STANDS_BEHIND_LABELS[key].toLowerCase();
  const stated = rows.filter(row => row.value !== null)
    .map(row => row.key === "insurance" && shown.insurance ? `${word("insurance")} (to ${monthWords(shown.insurance.validTo, true)})` : word(row.key));
  const notStated = rows.filter(row => row.value === null).map(row => word(row.key));
  return [stated.length ? `Stated: ${stated.join(", ")}` : "", notStated.length ? `Not stated: ${notStated.join(", ")}` : ""]
    .filter(Boolean).join(" · ");
}

/** Whether any of the five rows is not stated (the nudge on the company's home, `STANDS_BEHIND_NUDGE`). */
export const anyNotStated = (shown: StandsBehind) => standsBehindRows(shown).some(row => !row.stated);

/* ------------------------------------------------------------------ the block's own words */

/** The 409 for a press under wording no longer in force: the same sentence the offer form gets. */
export const COMPANY_STATEMENTS_RELOAD = "The wording on this page has changed. Reload the page, read it, then save again.";
export const COMPANY_STATEMENTS_UNREADABLE = "Your statements could not be read. Reload the page and save again.";
export const COMPANY_STATEMENTS_FAILED = "Your statements could not be saved just now. Try again.";
export const INSURANCE_CHECK_LABEL = "We carry general liability insurance";
export const INSURANCE_VALID_TO_LABEL = "Valid to";
export const INSURANCE_MONTH_NEEDED = "Enter the month your insurance is valid to, or untick it.";
export const COMPANY_STATEMENTS_SAVE = "Save";
export const COMPANY_STATEMENTS_CHANGE = "Change";
export const COMPANY_STATEMENTS_SAVED = "Saved.";
/** The press beside `STANDS_BEHIND_NUDGE` on the company's home. */
export const STANDS_BEHIND_NUDGE_PRESS = "Fill them in";
