/**
 * The words a person reads in an email or a stored row, with the random part of each link taken out. A link's signed or
 * one-use token is random letters (`<base64url payload>.<HMAC>`, invitation tokens): by chance it holds runs such as
 * "OEM", "pilot", "price" or "1000" in some case (CI, 2026-12-09, PR #1535: an approval email failed its word guard on
 * its invitation token alone). Only long runs of token letters inside a link are replaced; every other word, and each
 * link's readable path, is still searched, so a guard over this text is as strict about the wording as before.
 */
const LINK = /https?:\/\/[^\s<>"'\\]+/g;
const TOKEN_RUN = /[A-Za-z0-9_-]{24,}/g;

export function withoutLinkTokens(text: string): string {
  return text.replace(LINK, link => link.replace(TOKEN_RUN, "<token>"));
}
