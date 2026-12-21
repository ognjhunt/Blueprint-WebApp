import { withCsrfHeader } from "@/lib/csrf";

/** Said when an emailed sign-in link was used already, expired, or its company's approval changed. */
export const SIGN_IN_LINK_ENDED = "This sign-in link no longer works. Ask for a new one on this page.";
/** Said when a press could not finish for a moment (no answer, or not a link that ended): the server's own 503 words. */
export const SIGN_IN_TRY_AGAIN = "Sign-in is temporarily unavailable. Try again shortly.";

/**
 * A deployment company's own pages ask for its sign-in link with this press (a job page's sign-in). The sign-in page leads
 * with the emailed link (owner-approved, C-1, 2026-11-30): a deployment company's account has no password. Its one box
 * there is "Email me a link", for any address (S2-4, X2-5: `@/lib/emailMeALink`). The password and Google sit below,
 * under this quiet line, for the accounts that have one.
 */
export const EMAIL_LINK_LABEL = "Email me a sign-in link";
export const OTHER_SIGN_IN_HEADING = "Sign in with a password or Google";
/** The account layer's one sentence for every refused password (`AuthContext`), whatever was wrong. */
export const CREDENTIALS_DO_NOT_MATCH = "That email and password do not match an account.";
/**
 * Said under every refused password, for any address (C-1): a deployment company's account has no password, and the page
 * never tells whether an address has an account or a password.
 */
export const PASSWORD_REFUSED_LINK_LINE = "A deployment company signs in with an emailed link, not a password.";
export const PASSWORD_REFUSED_LINK_LABEL = "Email me a sign-in link instead";

/**
 * A failed press of "Sign in with this link". `ended` only when the server said the link itself no longer works
 * (`sign_in_link_invalid`: used, expired, its approval changed, or not a link at all); then the page lets the link go.
 * Anything else (a 503 that says "Try again shortly", the network) keeps the link, so the company can press again
 * without reopening its email (review, 2026-11-27).
 */
export class CompanySignInLinkFailure extends Error {
  constructor(message: string, public ended: boolean) { super(message); }
}

/**
 * A used or expired emailed link (owner-approved, C-3 and X-21, 2026-11-30): one press emails a new one to the address the
 * old one was made for, and it opens the job the page is for. Never the application form for an approved company.
 */
export const LINK_USED_HEADING = "This link has been used.";
export const LINK_EXPIRED_HEADING = "This link has expired.";
/** A link the page cannot read (not one of ours, or cut short): the email is asked for instead. */
export const LINK_UNREADABLE_HEADING = "This link no longer works.";
export const NEW_LINK_LABEL = "Email me a new sign-in link";
export const NEW_LINK_TO_ITS_ADDRESS = "We email a new one to the address this link was sent to. It opens this job.";
export const NEW_LINK_BY_EMAIL = "Enter your company's email and we email you a new one. It opens this job.";
export const LINK_ASK_FAILED = "The link could not be sent. Try again.";

/**
 * What the page can read of an emailed sign-in link without trusting it: whether it is shaped as ours and has expired.
 * The server checks its signature before anything is sent; the page never shows the address inside it.
 */
/**
 * How long after it expires a link can still ask for a new one (the server's `ACCOUNT_SIGN_IN_RENEWAL_SECONDS`): past it,
 * the server sends nothing for the link, so the page asks for the email instead (review of #1484).
 */
export const LINK_RENEWAL_MS = 30 * 24 * 60 * 60 * 1000;

export function emailedLinkShape(link: string, nowMs = Date.now()): { expired: boolean; renewable: boolean } | null {
  try {
    const [body, signature] = link.split(".");
    if (!body || !signature || link.split(".").length !== 2) return null;
    const json = new TextDecoder().decode(Uint8Array.from(atob(body.replace(/-/g, "+").replace(/_/g, "/")), char => char.charCodeAt(0)));
    const payload = JSON.parse(json) as { kind?: unknown; email?: unknown; exp?: unknown };
    if (payload.kind !== "account_sign_in" || typeof payload.email !== "string" || !payload.email.includes("@")
      || typeof payload.exp !== "number" || !Number.isFinite(payload.exp)) return null;
    return { expired: payload.exp * 1000 <= nowMs, renewable: payload.exp * 1000 + LINK_RENEWAL_MS > nowMs };
  } catch { return null; }
}

/**
 * Ask for a deployment company's sign-in link (`/api/robot-team-access/sign-in-link`): by address, or with a used or
 * expired emailed link, whose own address it goes to. `next`, a job's page, is the job the new link opens. Returns the
 * server's answer, the same whether or not anything was sent; throws with its words when the ask was refused (a limit).
 */
export async function askForCompanySignInLink(ask: { email: string } | { link: string }, next?: string | null): Promise<string> {
  const response = await fetch("/api/robot-team-access/sign-in-link", { method: "POST", credentials: "include",
    headers: await withCsrfHeader({ "Content-Type": "application/json" }), body: JSON.stringify({ ...ask, ...(next ? { next } : {}) }) });
  const data = await response.json().catch(() => ({})) as { message?: string; error?: string };
  if (!response.ok) throw new Error(data.error || LINK_ASK_FAILED);
  return data.message || "";
}

/**
 * "Email me a link", the sign-in page's one box (owner-approved 2026-11-30; S2-4, X2-5; `@/lib/emailMeALink`): for any
 * address, the server emails an approved company's address its sign-in link and an address with jobs its "Your jobs"
 * email (`/api/robot-team-access/email-link`). `next`, a job's page, is the job a company's link opens. Returns the
 * server's one answer, the same for every address; throws with its words when the ask was refused (a limit).
 */
export async function askForEmailedLink(email: string, next?: string | null, fleet = false): Promise<string> {
  const response = await fetch("/api/robot-team-access/email-link", { method: "POST", credentials: "include",
    headers: await withCsrfHeader({ "Content-Type": "application/json" }), body: JSON.stringify({ email, ...(fleet ? { fleet } : {}), ...(next ? { next } : {}) }) });
  const data = await response.json().catch(() => ({})) as { message?: string; error?: string };
  if (!response.ok) throw new Error(data.error || LINK_ASK_FAILED);
  return data.message || "";
}

/** The server's answer that the link itself is spent or never was one: a 403, or a 400 for a link of the wrong shape. */
export const signInLinkEnded = (status: number, code: unknown) => (status === 403 || status === 400) && code === "sign_in_link_invalid";

/**
 * Spend a deployment company's emailed sign-in link (`server/utils/companySignInLink.ts`) and sign its account in.
 * Called only from a person's press (outreach gap 1, 2026-11-27): a mail scanner that opens the page and runs its scripts
 * must not spend the one use.
 * Returns where the link leads (a job, or the job list). Throws with the server's words when the link no longer works.
 */
export async function signInWithCompanyLink(link: string): Promise<string | null> {
  const response = await fetch("/api/robot-team-access/sign-in-link/redeem", { method: "POST", credentials: "include",
    headers: await withCsrfHeader({ "Content-Type": "application/json" }), body: JSON.stringify({ link }) });
  const data = await response.json().catch(() => ({})) as { customToken?: string; returnTo?: string; error?: string; code?: string };
  if (!response.ok || !data.customToken) {
    throw new CompanySignInLinkFailure(data.error || SIGN_IN_LINK_ENDED, signInLinkEnded(response.status, data.code));
  }
  const [{ signInWithCustomToken }, firebase] = await Promise.all([import("firebase/auth"), import("@/lib/firebase")]);
  await signInWithCustomToken(firebase.auth, data.customToken);
  return data.returnTo ?? null;
}

/**
 * Read `?link=` from the address without changing it. Pure, so React may call it twice (StrictMode in development) and
 * both calls see the link; take it out of the address bar with `stripSignInLinkFromAddress` in an effect.
 */
export function readSignInLinkFromAddress(): string | null {
  if (typeof window === "undefined") return null;
  return new URLSearchParams(window.location.search).get("link") || null;
}

/** Take `?link=` out of the address bar, keeping every other parameter. Safe to call more than once. */
export function stripSignInLinkFromAddress(): void {
  if (typeof window === "undefined") return;
  const params = new URLSearchParams(window.location.search);
  if (!params.has("link")) return;
  params.delete("link");
  const rest = params.toString();
  window.history.replaceState(window.history.state, "", `${window.location.pathname}${rest ? `?${rest}` : ""}${window.location.hash}`);
}
