/**
 * Past deployments a deployment company adds, done outside Fullshift (owner, 2026-12-16: "Allow deployment companies to add
 * historical deployments they acquired outside Fullshift. Give them a reason to do it."). The company edits them on its
 * own page (`/settings/past-deployments`); they are stored as its past work (`PastWorkEntry`, `companyProfiles.ts`) and
 * shown on its public page as its own claim, unchecked by Fullshift. Read by the client and the server.
 */
import { PAST_WORK_MAX, sanitizePastWork, type PastWorkEntry } from "./companyProfiles";

export const PAST_DEPLOYMENTS_PATH = "/settings/past-deployments";

/** "14 months, still running", "Still running", "1 month", or null when neither is said. */
export function howLongWords(entry: Pick<PastWorkEntry, "months" | "running">): string | null {
  const months = entry.months ? `${entry.months} ${entry.months === 1 ? "month" : "months"}` : null;
  if (months && entry.running) return `${months}, still running`;
  return months ?? (entry.running ? "Still running" : null);
}

/* ------------------------------------------------------------------ the company's page */

export const PAST_DEPLOYMENTS_TITLE = "Past deployments";
export const PAST_DEPLOYMENTS_SEO_TITLE = "Past deployments | Fullshift";
export const PAST_DEPLOYMENTS_SEO_DESCRIPTION = "Add the deployments your company did outside Fullshift to your company page.";
export const PAST_DEPLOYMENTS_LEAD = "Deployments you did outside Fullshift. They show on your company page as your own claim.";
/**
 * Why a company would add them (owner, 2026-12-16: "Give them a reason to do it"), short and plain.
 * owner, 2026-12-16: a customer confirming a deployment was designed and dropped for now; an entry's optional keys leave
 * room for it.
 */
export const PAST_DEPLOYMENTS_REASONS = [
  "A fuller page. Sites read what you have done before they ask to meet.",
  "Better matches. A site with the same kind of job sees your past work of that kind.",
  "One link to share. Send your page to a new customer or a lender, or print it.",
] as const;
export const PAST_DEPLOYMENTS_PUBLISH_FIRST = "Publish your deployment offer first. Your company page starts then.";
export const PAST_DEPLOYMENTS_OFFER_LINK = "Open your deployment offer";
export const PAST_DEPLOYMENTS_LOAD_FAILED = "Your past deployments could not be loaded. Reload the page to try again.";
export const PAST_DEPLOYMENTS_SAVE_FAILED = "Your past deployments could not be saved just now. Try again.";
export const PAST_DEPLOYMENTS_SAVED = "Saved.";
export const PAST_DEPLOYMENTS_NONE = "No past deployments added yet.";
export const PAST_DEPLOYMENTS_ADD = "Add a past deployment";
export const PAST_DEPLOYMENTS_SAVE = "Save";
export const PAST_DEPLOYMENTS_REMOVE = "Remove";
export const PAST_DEPLOYMENTS_TOO_MANY = `Add at most ${PAST_WORK_MAX} past deployments.`;
export const FIELD_KIND = "Kind of job";
export const FIELD_ROBOT = "Robot";
export const FIELD_YEAR = "Year it started";
export const FIELD_MONTHS = "How long it ran, in months (optional)";
export const FIELD_RUNNING = "Still running";
export const FIELD_LINE = "One line about the work";
export const FIELD_LINE_HINT = "Do not name your customer.";
export const FIELD_URL = "Link on your website (optional)";
export const PAST_WORK_MONTHS_REFUSED = "Enter how long it ran in whole months, from 1 to 600, or leave it empty.";

export const YOUR_RECORD_HEADING = "Your record";
export const YOUR_RECORD_LEAD = "Your company page, with your past deployments. Share the link, or print it.";
export const COPY_LINK = "Copy link";
export const COPIED = "Copied.";
export const COPY_FAILED = "Select the address above and copy it.";
export const PRINT_RECORD = "Print or save as PDF";

/** The one row on the offer form and the company home. */
export const PAST_DEPLOYMENTS_ROW_LABEL = "Past deployments";
export const PAST_DEPLOYMENTS_ROW_LINK = "Add or edit";
export const pastDeploymentsCountLine = (added: number) => `${added} added`;

/* ------------------------------------------------------------------ the public page */

/** How many entries the public page shows before "Show all". */
export const PAST_WORK_SHOWN_FIRST = 6;
export const showAllLine = (count: number) => `Show all ${count}`;
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** The printed page's first line. */
export const printedLine = (company: string, at: Date) => `${company}: record on Fullshift, printed `
  + `${at.getDate()} ${MONTHS[at.getMonth()]} ${at.getFullYear()}`;

/* ------------------------------------------------------------------ shapes */

/** The company's own page: its entries, or `{ page: false }` before its company page starts. */
export type CompanyPastDeploymentsView =
  | { page: false }
  | { page: true; slug: string; entries: PastWorkEntry[]; unchecked?: true };

/** A cheap shape check of the company's own page read; anything else is null. */
export function sanitizeCompanyPastDeployments(value: unknown): CompanyPastDeploymentsView | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  if (raw.page === false) return { page: false };
  if (raw.page !== true || typeof raw.slug !== "string" || !Array.isArray(raw.entries)) return null;
  return { page: true, slug: raw.slug, entries: sanitizePastWork(raw.entries), ...(raw.unchecked === true ? { unchecked: true as const } : {}) };
}
