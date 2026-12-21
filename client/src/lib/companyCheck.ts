/** The check records evidence only. Application status is decided separately. */
export const COMPANY_CHECK_SCHEMA = "company_check.v1" as const;
/**
 * The website owner controls the first three signals. An email-domain redirect
 * alone is weaker since anyone can point their own domain at another website.
 * Reference-list matches require both domains and skip the website fetch.
 */
export type DomainTie = "same" | "website_names_email_domain" | "website_redirects_to_email_domain" | "email_domain_redirects_to_website"
  | "reference_list";
export const DOMAIN_TIE_WORDS: Readonly<Record<DomainTie, string>> = {
  same: "The work email is at the website's domain.",
  website_names_email_domain: "The website's home page names the work email's domain (a link or an address).",
  website_redirects_to_email_domain: "The website sends visitors to the work email's domain.",
  email_domain_redirects_to_website: "The work email's domain sends visitors to the website.",
  reference_list: "The work email and the website are at the domain of a company on Fullshift's reference list of AI-robot deployment companies.",
};

/** Which ties pass the evidence check. */
export function domainTieApproves(tie: DomainTie | null | undefined): boolean {
  return tie === "same" || tie === "website_names_email_domain" || tie === "website_redirects_to_email_domain" || tie === "reference_list";
}

const TIE_IN_A_SENTENCE: Readonly<Record<Exclude<DomainTie, "same" | "reference_list">, string>> = {
  website_names_email_domain: "the website's home page names the work email's domain",
  website_redirects_to_email_domain: "the website sends visitors to the work email's domain",
  email_domain_redirects_to_website: "the work email's domain sends visitors to the website",
};

export function companyCheckApprovedWhy(tie: string | null | undefined): string {
  if (tie === "reference_list") return "its work email and its website are at the domain of a company on the reference list of AI-robot deployment companies";
  const clause = tie && tie !== "same" && Object.hasOwn(TIE_IN_A_SENTENCE, tie) ? TIE_IN_A_SENTENCE[tie as Exclude<DomainTie, "same" | "reference_list">]
    : "its work email is at its website's domain";
  return `${clause}, and the website shows it deploys robots`;
}

export const COMPANY_CHECK_OWNER_LINE = "Every application needs your approval. For deployment companies, we check the work email against the website and look for evidence of robot deployments or a match on the reference list.";
/** What an approved deployment company sees (a ready job is shown to every approved deployment company). */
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
