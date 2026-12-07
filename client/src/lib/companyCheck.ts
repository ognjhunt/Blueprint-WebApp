/**
 * The automatic check on a deployment company's application (owner direction 2026-11-23: approval in minutes, not
 * days). The published rule: a company is approved at once when its work email is tied to its website and that website
 * shows it deploys robots. The tie (owner, 2026-12-02: faster, not looser) is evidence the website's owner controls: the
 * same registrable domain, the website's home page naming the email's domain, or the website sending visitors to it.
 * Anything the rule does not settle goes to the owner, with the reasons below.
 *
 * One list, read by the server (`server/utils/companyCheck.ts`, the Slack bell) and the owner's approvals page.
 */

export const COMPANY_CHECK_SCHEMA = "company_check.v1" as const;
/** `decidedBy` on an application the rule approved. The approvals page marks any `auto:` decision as automatic. */
export const COMPANY_CHECK_DECIDED_BY = "auto:company-check.v1";
export const COMPANY_CHECK_DECISION_NOTE = "Approved by the published rule: work email at the website's domain, and the website shows the company deploys robots.";

export const COMPANY_CHECK_REFERENCE_LIST_NOTE = "Approved by the published rule: the work email and the website are at the domain of a company on the "
  + "reference list of AI-robot deployment companies.";

/**
 * How the work email is tied to the website (`server/utils/companyCheck.ts`). The first three are evidence the website's
 * owner controls, and the rule approves on them. "email_domain_redirects_to_website" is evidence only the email domain's
 * owner controls (anyone can point a domain they own at a company's website), so it is shown to the owner and never
 * approves on its own. "reference_list" (owner, 2026-12-07: approve more on arrival) is the one approval that reads no
 * page: the work email and the website are both at the domain of a company on the reference list
 * (`docs/reference/ai-robot-deployment-companies.md`, `server/data/aiRobotDeploymentDomains.json`).
 */
export type DomainTie = "same" | "website_names_email_domain" | "website_redirects_to_email_domain" | "email_domain_redirects_to_website"
  | "reference_list";
export const DOMAIN_TIE_WORDS: Readonly<Record<DomainTie, string>> = {
  same: "The work email is at the website's domain.",
  website_names_email_domain: "The website's home page names the work email's domain (a link or an address).",
  website_redirects_to_email_domain: "The website sends visitors to the work email's domain.",
  email_domain_redirects_to_website: "The work email's domain sends visitors to the website.",
  reference_list: "The work email and the website are at the domain of a company on Blueprint's reference list of AI-robot deployment companies.",
};

/** The tie the rule approves on: every tie but the one only the email domain's owner controls. */
export function domainTieApproves(tie: DomainTie | null | undefined): boolean {
  return tie === "same" || tie === "website_names_email_domain" || tie === "website_redirects_to_email_domain" || tie === "reference_list";
}

const TIE_IN_A_SENTENCE: Readonly<Record<Exclude<DomainTie, "same" | "reference_list">, string>> = {
  website_names_email_domain: "the website's home page names the work email's domain",
  website_redirects_to_email_domain: "the website sends visitors to the work email's domain",
  email_domain_redirects_to_website: "the work email's domain sends visitors to the website",
};

/** The note on an approval by the rule, naming the tie it found. */
export function companyCheckDecisionNote(tie: DomainTie | null | undefined): string {
  if (tie === "reference_list") return COMPANY_CHECK_REFERENCE_LIST_NOTE;
  if (!tie || tie === "same") return COMPANY_CHECK_DECISION_NOTE;
  return `Approved by the published rule: ${TIE_IN_A_SENTENCE[tie]}, and the website shows the company deploys robots.`;
}

/** Why the rule approved, as the owner's email and bell say it ("its work email is at its website's domain, and …"). */
export function companyCheckApprovedWhy(tie: string | null | undefined): string {
  if (tie === "reference_list") return "its work email and its website are at the domain of a company on the reference list of AI-robot deployment companies";
  const clause = tie && tie !== "same" && Object.hasOwn(TIE_IN_A_SENTENCE, tie) ? TIE_IN_A_SENTENCE[tie as Exclude<DomainTie, "same" | "reference_list">]
    : "its work email is at its website's domain";
  return `${clause}, and the website shows it deploys robots`;
}

/**
 * The rule as the owner's approvals page states it (owner, 2026-11-30; friction audit C-22): what `companyCheck.ts` does,
 * including that a technology partner is never approved by it, and how an automatic approval is marked there.
 */
export const COMPANY_CHECK_OWNER_LINE = "The published rule approves a deployment company at once when its work email is at its website's "
  + "domain (or the website's home page names the email's domain, or sends visitors to it) and that website shows it deploys robots, "
  + "or when both are at the domain of a company on the reference list of AI-robot deployment companies; "
  + "those are marked auto-approved. Every other application, and every technology partner, waits for you here.";
/** What an approved deployment company sees (AGENTS.md: a ready job is shown to every approved deployment company). */
export const APPROVED_COMPANIES_SEE = "Approved deployment companies see every listed site job once signed in with a verified email and the current Terms accepted.";

export const COMPANY_CHECK_REASONS = {
  webmail: "The email is at a personal email provider.",
  domain_mismatch: "The email is not at the website's domain, and the website's home page does not name the email's domain.",
  email_domain_tie_only: "The email's domain sends visitors to the website, but the website does not name the email's domain. "
    + "Anyone can point a domain at a website, so the rule leaves this to you.",
  website_invalid: "The website address could not be read.",
  daily_check_cap: "Today's limit of automatic checks was reached. It is checked again tomorrow.",
  domain_daily_check_cap: "Today's limit of automatic checks for this email domain was reached. It is checked again tomorrow.",
  website_unreadable: "The website could not be read.",
  redirected_off_domain: "The website sends visitors to another domain.",
  website_no_text: "The website has too little text to check.",
  no_model: "No model is set up to check websites.",
  model_unavailable: "The model check did not answer.",
  not_a_robot_company: "The website does not show the company deploys robots.",
  unclear: "The website does not say clearly whether the company deploys robots.",
  quote_not_found: "The model's quote is not on the website, so its answer was not used.",
  check_failed: "The check could not run.",
} as const;

export type CompanyCheckReason = keyof typeof COMPANY_CHECK_REASONS;

export interface CompanyCheck {
  schemaVersion: typeof COMPANY_CHECK_SCHEMA;
  checkedAtIso: string;
  outcome: "approved" | "needs_owner";
  reasons: CompanyCheckReason[];
  /** What was checked: the email's domain and the website as given. */
  emailDomain: string;
  website: string | null;
  /** How the work email was found tied to the website (checks from 2026-12-02 on); absent when no tie was found. */
  domainTie?: DomainTie;
  /** The model's own words, for the owner only, and its quote, checked word for word against the page. */
  modelAnswer?: "yes" | "no" | "unclear";
  modelReason?: string;
  evidenceQuote?: string;
}

export function companyCheckReasonWords(reason: string): string {
  return Object.hasOwn(COMPANY_CHECK_REASONS, reason) ? COMPANY_CHECK_REASONS[reason as CompanyCheckReason] : reason;
}

/** The tie in words for the owner, or null for a check that recorded none. */
export function domainTieWords(tie: string | null | undefined): string | null {
  return tie && Object.hasOwn(DOMAIN_TIE_WORDS, tie) ? DOMAIN_TIE_WORDS[tie as DomainTie] : null;
}
