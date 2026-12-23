/**
 * The company behind the site, stated once. The product's name and the site's address are in `./brand`.
 *
 * The footer, the About page, the legal pages and every email read from here,
 * so the entity name and mailing address a visitor sees cannot drift between
 * surfaces. In-person capture visits are a separate fact and are stated as a
 * service area rather than inferred from the mailing address.
 */
export const COMPANY = {
  legalName: "Blueprint Robotics, Inc.",
  /** The company's name in email footers (owner, 2026-12-23). The legal pages keep `legalName`. */
  emailName: "Fullshift Robotics",
  mailingAddress: "6801 Burnet Rd, Austin, TX 78757",
  emails: {
    hello: "hello@tryblueprint.io",
    support: "support@tryblueprint.io",
    privacy: "privacy@tryblueprint.io",
    legal: "legal@tryblueprint.io",
  },
  /**
   * Where Blueprint staff used to visit a site in person. Filming visits are
   * retired (2026-11-11); only the frozen previous legal versions print this.
   */
  visitServiceArea: "Austin metro",
} as const;

/** The company's name and current mailing address, for every email footer. */
export const COMPANY_POSTAL_LINE = `${COMPANY.emailName} · ${COMPANY.mailingAddress}`;
