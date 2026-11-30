/**
 * The cookie a site's browser holds once it opened a link we emailed for its job (owner, 2026-11-30; finding I-2;
 * `server/utils/siteProof.ts`). Accept, "Request this deployment" and "Accept this offer" need it for a job whose poster is
 * proven by its emailed link alone (or not proven at all), so a test that presses as the real site sends it, built with the
 * server's own helpers for the job's contact email. The route tests take it from a real status read's Set-Cookie instead
 * (`site-proof.test.ts`).
 *
 * Imported lazily, so the test's own mocks (the fake Firestore, the logger) are in place first.
 */
export async function siteProofCookie(requestId: string, email: string): Promise<string> {
  const { posterEmailKey, siteProofCookieName, siteProofCookieValue } = await import("../../utils/sitePoster");
  const value = siteProofCookieValue(requestId, posterEmailKey(email));
  if (!value) throw new Error("No site proof without a valid address");
  return `${siteProofCookieName(requestId)}=${value}`;
}

/** A cookie header of the CSRF cookie and the site's proof for one job. */
export async function siteCookies(csrfCookie: string, requestId: string, email: string): Promise<string> {
  return `${csrfCookie}; ${await siteProofCookie(requestId, email)}`;
}
