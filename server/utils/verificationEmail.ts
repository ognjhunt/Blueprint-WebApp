import { BRAND } from "../../client/src/data/brand";
import { brandedEmail, EMAIL_SIGN_OFF, emailGreeting } from "./emailLayout";

/** Only the fixed first-party proxy may receive a Firebase verification code. Never take a link from a caller. */
export function verificationEmail(generatedLink: string, continueUrl?: string) {
  const url = new URL(generatedLink);
  const firebaseOrigin = `https://${process.env.FIREBASE_PROJECT_ID || "blueprint-8c1ca"}.firebaseapp.com`;
  const params = url.searchParams;
  if ((url.origin !== firebaseOrigin && url.origin !== BRAND.origin) || url.pathname !== "/__/auth/action"
    || url.username || url.password || url.hash
    || params.getAll("mode").length !== 1 || params.get("mode") !== "verifyEmail"
    || params.getAll("oobCode").length !== 1 || !params.get("oobCode")
    || params.getAll("continueUrl").length > 1 || params.get("continueUrl") !== (continueUrl ?? null)) {
    throw new Error("verification_link_invalid");
  }
  // Leave Firebase's query string, including any encoded claim and language, exactly as issued.
  const link = BRAND.origin + url.pathname + url.search;
  const subject = `Verify your ${BRAND.name} email address`;
  return { subject, ...brandedEmail({ subject, text: [
    emailGreeting(), "",
    `Confirm this email address for your ${BRAND.name} account.`, "",
    `Verify email address:\n${link}`, "",
    "This link is private. If you didn’t request it, you can ignore this email.", "",
    EMAIL_SIGN_OFF,
  ].join("\n") }) };
}
