/**
 * The place an older job posted with none was stored as. What is stored is what the site gave (stress test 2026-11-29,
 * A-19, owner-approved): a job posted with no place now stores none (`encryptInboundRequestForStorage`), and wherever a
 * place is shown this one is absent.
 */
export const NO_PLACE_PLACEHOLDER = "Location pending";

/** A job's stored place as the site gave it: empty for none, and for an older record's placeholder. */
export function givenSitePlace(value: unknown): string {
  const place = typeof value === "string" ? value.trim() : "";
  return place === NO_PLACE_PLACEHOLDER ? "" : place;
}
