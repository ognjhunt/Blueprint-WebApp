/**
 * The words a person reads in an email or a stored row, with each link's random token taken out. A token is random
 * letters: by chance it holds runs such as "OEM", "pilot", "price" or "1000" in some case (CI, 2026-12-09, PR #1535: an
 * approval email failed its word guard on its invitation token alone). Only the shapes the server's link builders
 * really mint are replaced, so every readable part of a link (a slug, a path of words, a phone number, an email
 * address, an address, encoded text, any other query value) is still searched by the guards:
 *
 * - a signed pair, `<base64url JSON payload>.<base64url HMAC-SHA256>`: the payload of a JSON object always starts
 *   `eyJ` (`{"`) and the signature is always 43 letters (`request-review-auth.ts`, `captureUploadToken.ts`,
 *   `jobOutcomeToken.ts`, `siteVisitToken.ts`, `companyApplicationLinks.ts`), in a path or as a query value;
 * - a sealed poster list link, `yj1.<base64url>` (`posterJobsToken.ts`, `/your-jobs/<token>`);
 * - the value of the query parameters the builders put a token in: `link=` (`companySignInLink.ts`, `jobAutoSend.ts`),
 *   `invitation=` (`robotTeamAccessEmails.ts`, `company-application.ts`) and `token=` (the sealed unsubscribe token,
 *   `email-suppression.ts`), when that value is one unbroken run of 24 or more token letters.
 */
const LINK = /https?:\/\/[^\s<>"'\\]+/g;
const SIGNED_PAIR = /(?<=[/=])eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}(?![A-Za-z0-9_-])/g;
const SEALED_POSTER_LIST = /(?<=\/)yj1\.[A-Za-z0-9_-]{38,}(?![A-Za-z0-9_-])/g;
export const TOKEN_PARAMETERS = ["link", "invitation", "token"] as const;
const TOKEN_VALUE = new RegExp(`(?<=(?:[?&]|&amp;)(?:${TOKEN_PARAMETERS.join("|")})=)[A-Za-z0-9_-]{24,}(?![A-Za-z0-9_.%-])`, "g");

export function withoutLinkTokens(text: string): string {
  return text.replace(LINK, link => link
    .replace(SIGNED_PAIR, "<token>")
    .replace(SEALED_POSTER_LIST, "<token>")
    .replace(TOKEN_VALUE, "<token>"));
}
