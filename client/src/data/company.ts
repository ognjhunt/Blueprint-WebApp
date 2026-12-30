/**
 * The company behind the site, stated once. The product's name and the site's address are in `./brand`.
 *
 * The footer, the About page, the legal pages and every email read from here,
 * so the company name and mailing address a visitor sees cannot drift between
 * surfaces. In-person capture visits are a separate fact and are stated as a
 * service area rather than inferred from the mailing address.
 */
export const COMPANY = {
  /** The company's name since it was legally renamed (owner, 2026-12-23): the site's footer, Questions and every email. */
  name: "Fullshift Robotics",
  /**
   * The company's registered name (owner, 2026-12-23: "Yes, with Inc."). Terms and Privacy 2026-12-23.2 and later name it.
   * If the name changes again, add a new value: a page kept under this name reads it when it is shown.
   */
  registeredName: "Fullshift Robotics, Inc.",
  /**
   * The registered name before that, which every Terms and Privacy version up to 2026-12-23.1 was agreed under. The kept
   * pages read it when they are shown, so changing it would rewrite them without failing their digests.
   */
  legalName: "Blueprint Robotics, Inc.",
  mailingAddress: "6801 Burnet Rd, Austin, TX 78757",
  /** Current public inboxes. Replies go to the same work inbox via verified forwarding. */
  contacts: {
    hello: "hello@fullshift.us",
    support: "support@fullshift.us",
    privacy: "privacy@fullshift.us",
    legal: "legal@fullshift.us",
  },
  /** Historical addresses read directly by the frozen legal documents. Never edit these in place. */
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
export const COMPANY_POSTAL_LINE = `${COMPANY.name} · ${COMPANY.mailingAddress}`;
