"use client";

import { useEffect, useRef, useState } from "react";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { SEO } from "@/components/SEO";
import { AuthLayout } from "@/components/auth/AuthLayout";
import { useAuth } from "@/contexts/AuthContext";
import { authReturnPath } from "@/lib/authReturnPath";
import { siteDataBlocked, SITE_DATA_NEEDED } from "@/lib/sessionValue";
import { applicationHref, currentClaimKey } from "@/lib/claimListing";
import { REQUEST_ACCESS } from "@/lib/publicCopy";
import { friendlyAuthError } from "@/lib/siteClaim";
import { messageOf } from "@/lib/messageOf";
import { askForEmailedLink, CompanySignInLinkFailure, CREDENTIALS_DO_NOT_MATCH, LINK_ASK_FAILED, OTHER_SIGN_IN_HEADING,
  PASSWORD_REFUSED_LINK_LABEL, PASSWORD_REFUSED_LINK_LINE, readSignInLinkFromAddress, SIGN_IN_TRY_AGAIN, signInWithCompanyLink,
  stripSignInLinkFromAddress } from "@/lib/companySignInLink";
import { EMAIL_ME_A_LINK_LABEL, LOST_JOB_LINK_LEAD, LOST_JOB_LINK_TO_THE_BOX, YOUR_EMAIL_LABEL } from "@/lib/emailMeALink";
import { useTypedBeforeReady } from "@/lib/useTypedBeforeReady";
import { Helmet } from "@/lib/helmet";

interface ValidationErrors {
  email?: string;
  password?: string;
}

function validateEmail(email: string): string | undefined {
  if (!email) return "Enter your email.";
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? undefined : "Enter a valid email address.";
}

function validatePassword(password: string): string | undefined {
  if (!password) return "Enter your password.";
  return undefined;
}

function googleRedirectIsPending(): boolean {
  try {
    return sessionStorage.getItem("googleRedirectPending") === "1";
  } catch {
    // The auth context will report a storage error if redirect recovery needs it.
    return false;
  }
}

export default function Login() {
  // The address's parameters, read after the first draw: the page is prerendered without them.
  const [search, setSearch] = useState<string | null>(null);
  const fleetEntry = new URLSearchParams(search ?? "").get("fleet") === "1";
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [googleReady, setGoogleReady] = useState(false);
  const [errors, setErrors] = useState<ValidationErrors>({});
  const [authError, setAuthError] = useState<string | null>(null);
  const [authErrorCode, setAuthErrorCode] = useState<string | null>(null);
  // Which press the account layer's words answer: Google's (beside its button) or the password's (inside its row).
  const [errorAt, setErrorAt] = useState<"google" | "password">("google");
  const [linkCopied, setLinkCopied] = useState(false);
  const redirectChecked = useRef(false);
  const emailField = useRef<HTMLInputElement>(null);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [formData, setFormData] = useState({ email: "", password: "" });
  // Typed, or filled by a password manager, before the prerendered page's script ran.
  const passwordField = useRef<HTMLInputElement>(null);
  useTypedBeforeReady(emailField, email => setFormData(current => ({ ...current, email })));
  useTypedBeforeReady(passwordField, password => setFormData(current => ({ ...current, password })));
  const [linkStatus, setLinkStatus] = useState<string | null>(null);
  // Where the emailed link was last asked for, or failed: the form at the top, or the line under a refused password.
  const [linkFrom, setLinkFrom] = useState<"top" | "password">("top");
  const [linkError, setLinkError] = useState<string | null>(null);
  // A deployment company's emailed sign-in link, read once and kept until the company presses to spend it.
  const [pendingLink, setPendingLink] = useState<string | null>(null);
  const { signIn, signInWithGoogle, completeGoogleRedirect, prepareGoogleSignIn, currentUser, loading: authLoading } = useAuth();
  // A listing's claim key inside `next` (`claimListing.ts`) goes with "Request access"; read once drawn.
  const [claimKey, setClaimKey] = useState<string | null>(null);
  useEffect(() => { setClaimKey(currentClaimKey()); }, []);
  const browserLocation = typeof window === "undefined" ? null : window.location;
  const returnPath = authReturnPath(new URLSearchParams(search ?? "").get("next"));
  const isCompanyJob = returnPath?.startsWith("/jobs/") || returnPath?.startsWith("/contact/robot-team");
  const returnLink = returnPath && browserLocation
    ? new URL(returnPath, browserLocation.origin).href
    : browserLocation?.href || "";

  // A deployment company's emailed sign-in link (`companySignInLink.ts`): it leaves the address bar at once, and is
  // spent only when the company presses "Sign in with this link" (outreach gap 1, 2026-11-27). A mail scanner that loads
  // the page and runs its scripts spends nothing, so the company's own open still works.
  useEffect(() => {
    const opened = window.location.search, link = readSignInLinkFromAddress();
    setSearch(current => current ?? opened);
    setPendingLink(current => current ?? link);
    stripSignInLinkFromAddress();
  }, []);

  // A company already signed in that follows an emailed "Find jobs" link (`/sign-in?next=/contact/robot-team`) goes
  // straight there; a form for an account already signed in would mislead.
  useEffect(() => {
    if (!authLoading && currentUser && isCompanyJob && returnPath && !pendingLink) window.location.replace(returnPath);
  }, [authLoading, currentUser, isCompanyJob, returnPath, pendingLink]);

  // Said once, up front: otherwise the person only reaches the next failure. Read after the first draw (prerendered page).
  const [storageBlocked, setStorageBlocked] = useState(false);
  useEffect(() => { setStorageBlocked(siteDataBlocked()); }, []);

  useEffect(() => {
    if (returnPath) {
      try {
        sessionStorage.setItem("redirectAfterAuth", returnPath);
      } catch {
        // Sign-in still works when this browser disables session storage.
      }
    }
  }, [returnPath]);

  // A sign-in that answers by itself (slow to come, or made in another tab) goes back to the page that was asked for
  // (`ProtectedRoute` saved it). A press on this page is the account layer's to finish, and to refuse; with no page saved,
  // a signed-in person who opened this page stays on it.
  const pressed = useRef(googleRedirectIsPending());
  useEffect(() => {
    if (search === null || authLoading || !currentUser || isCompanyJob || pendingLink || pressed.current) return;
    let saved: string | null = null;
    try { saved = sessionStorage.getItem("redirectAfterAuth"); sessionStorage.removeItem("redirectAfterAuth"); } catch { saved = null; }
    if (saved && saved.startsWith("/") && !saved.startsWith("//") && !saved.startsWith("/sign-in")) window.location.replace(saved);
  }, [search, authLoading, currentUser, isCompanyJob, pendingLink]);

  const spendSignInLink = async () => {
    if (!pendingLink || isLoading) return;
    pressed.current = true;
    const link = pendingLink;
    setIsLoading(true);
    setLinkError(null);
    setLinkFrom("top");
    try {
      const returnTo = await signInWithCompanyLink(link);
      // A job the company was opening in this tab comes first; the emailed link's own destination otherwise.
      let saved: string | null = null;
      try { saved = sessionStorage.getItem("redirectAfterAuth"); sessionStorage.removeItem("redirectAfterAuth"); } catch { saved = null; }
      // Replaced, as every sign-in is (`navigateAfterAuth`): Back never returns to this sign-in page once signed in.
      window.location.replace(authReturnPath(saved) ?? authReturnPath(returnTo) ?? "/contact/robot-team");
    } catch (error) {
      // Only a link the server says has ended is let go; after a 503 or a lost connection the press can be tried again.
      if (error instanceof CompanySignInLinkFailure && error.ended) setPendingLink(null);
      setLinkError(error instanceof CompanySignInLinkFailure ? error.message : SIGN_IN_TRY_AGAIN);
      setIsLoading(false);
    }
  };

  const requestSignInLink = async (from: "top" | "password" = "top", fleet = false) => {
    const emailError = validateEmail(formData.email);
    setErrors((current) => ({ ...current, email: emailError, password: undefined }));
    setTouched((current) => ({ ...current, email: true }));
    if (isLoading || emailError) return;
    setIsLoading(true);
    setLinkFrom(from);
    setLinkError(null);
    if (from === "top") setAuthError(null);
    setLinkStatus(null);
    try {
      // One ask for any address (S2-4, X2-5): the server emails a company's address its sign-in link and an address with
      // jobs its "Your jobs" email, and answers the same for every address. The page this sign-in returns to goes with the
      // ask: a job's page is the job a company's link opens, on any device (C-3).
      setLinkStatus(await askForEmailedLink(formData.email.trim(), returnPath, fleet) || null);
    } catch (error) {
      setLinkError(messageOf(error, LINK_ASK_FAILED));
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (redirectChecked.current) return;
    redirectChecked.current = true;
    const redirectPending = googleRedirectIsPending();
    if (redirectPending) setIsLoading(true);
    void completeGoogleRedirect().catch((error: unknown) => {
      setErrorAt("google");
      setAuthError(error instanceof Error ? error.message : "Google sign-in failed. Please try again.");
      setAuthErrorCode((error as { code?: string } | null)?.code || null);
    }).finally(() => {
      if (redirectPending) setIsLoading(false);
    });
  }, []);

  useEffect(() => {
    let active = true;
    void prepareGoogleSignIn().then(() => {
      if (active) setGoogleReady(true);
    }).catch(() => {
      if (active) { setErrorAt("google"); setAuthError("Google sign-in is unavailable. Please sign in with email and password."); }
    });
    return () => { active = false; };
  }, [prepareGoogleSignIn]);

  const handleInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = event.target;
    setFormData((current) => ({ ...current, [name]: value }));
    if (errors[name as keyof ValidationErrors]) {
      setErrors((current) => ({ ...current, [name]: undefined }));
    }
  };

  const handleBlur = (event: React.FocusEvent<HTMLInputElement>) => {
    const { name } = event.target;
    setTouched((current) => ({ ...current, [name]: true }));
    const nextErrors: ValidationErrors = { ...errors };
    if (name === "email") nextErrors.email = validateEmail(formData.email);
    if (name === "password") nextErrors.password = validatePassword(formData.password);
    setErrors(nextErrors);
  };

  const validateForm = () => {
    const nextErrors: ValidationErrors = {
      email: validateEmail(formData.email),
      password: validatePassword(formData.password),
    };
    setErrors(nextErrors);
    setTouched({ email: true, password: true });
    return !Object.values(nextErrors).some(Boolean);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isLoading || !validateForm()) return;
    pressed.current = true;
    setIsLoading(true);
    setAuthError(null);
    setAuthErrorCode(null);
    setLinkError(null);
    setLinkStatus(null);
    try {
      await signIn(formData.email, formData.password);
    } catch (error) {
      // The account layer has already put credential, network and account errors into words; anything still raw gets
      // the fallback.
      setErrorAt("password");
      setAuthError(friendlyAuthError(error, "We could not sign you in. Please try again."));
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    if (isLoading || !googleReady) return;
    pressed.current = true;
    setIsLoading(true);
    setAuthError(null);
    setAuthErrorCode(null);
    try {
      await signInWithGoogle();
    } catch (error) {
      setErrorAt("google");
      setAuthError(error instanceof Error ? error.message : "Google sign-in failed. Please try again.");
      setAuthErrorCode((error as { code?: string } | null)?.code || null);
    } finally {
      setIsLoading(false);
    }
  };

  const copyReturnLink = async () => {
    try {
      await navigator.clipboard.writeText(returnLink);
      setLinkCopied(true);
    } catch {
      setLinkCopied(false);
      setErrorAt("google");
      setAuthError("Copying was blocked here. Select the link below and copy it manually.");
    }
  };

  // The account layer's words for a refused password, a Google failure or a blocked popup, said where the press was made.
  const errorBox = authError && <div className="auth-error" role="alert"><p>{authError}</p>
    {/* Every refused password, for any address: nothing says whether an account or a password exists (C-1). */}
    {authError === CREDENTIALS_DO_NOT_MATCH && <p>{PASSWORD_REFUSED_LINK_LINE} <button type="button" className="auth-inline-button"
      onClick={() => void requestSignInLink("password")} disabled={isLoading}>{PASSWORD_REFUSED_LINK_LABEL}</button></p>}
  </div>;

  return (
    <AuthLayout path="/sign-in">
      <SEO title="Sign in | Fullshift" description="Sign in to your Fullshift account." canonical="/sign-in" noIndex />
      <Helmet><meta name="referrer" content="no-referrer" /></Helmet>
      <h1>{fleetEntry ? "Sign in to Fleet" : "Sign in"}</h1>
      {/* Bench's line (2026-12-11), true of the one box below: a company's address gets its sign-in link, a site's its jobs. */}
      <p className="auth-description">{fleetEntry ? "Use your email to see station reports and manage equipment alerts." : "Use your company email or the address you posted with."}</p>
      {storageBlocked && <p className="auth-error" role="alert">{SITE_DATA_NEEDED}</p>}
      {pendingLink && <div className="auth-form">
        <p className="auth-account-link">You opened a sign-in link from your email. It works once.</p>
        <button type="button" className="auth-primary" onClick={() => void spendSignInLink()} disabled={isLoading}>{isLoading
          ? <><Loader2 size={18} className="animate-spin" aria-hidden="true" />Signing in…</>
          : "Sign in with this link"}</button>
      </div>}
      {/* The emailed link leads (owner-approved, C-1, 2026-11-30), in one box for any address (S2-4, X2-5): a deployment
          company's account has no password, and a site that lost its job link types the address it posted with. The
          server sends what the address holds, and the answer is the same for any address. */}
      <form method="post" onSubmit={(event) => { event.preventDefault(); void requestSignInLink("top", fleetEntry); }} className="auth-form auth-link-form"
        noValidate aria-label={EMAIL_ME_A_LINK_LABEL}>
        {linkError && linkFrom === "top" && <p className="auth-error" role="alert">{linkError}</p>}
        <div className="auth-field"><label htmlFor="email">{YOUR_EMAIL_LABEL}</label><input ref={emailField} id="email" name="email" type="email" autoComplete="email" autoCapitalize="none" inputMode="email" value={formData.email} onChange={handleInputChange} onBlur={handleBlur} placeholder="you@example.com" disabled={isLoading} aria-invalid={Boolean(errors.email && touched.email)} aria-describedby={errors.email && touched.email ? "email-error" : undefined} />{errors.email && touched.email && <p id="email-error" className="auth-field-error">{errors.email}</p>}</div>
        <button type="submit" className="auth-primary" disabled={isLoading}>{EMAIL_ME_A_LINK_LABEL}</button>
        {!fleetEntry && <button type="button" className="auth-account-link" disabled={isLoading} onClick={() => void requestSignInLink("top", true)}>Email my fleet sign-in link</button>}
        <p role="status" className="auth-account-link">{linkStatus && linkFrom === "top" ? linkStatus : ""}</p>
      </form>
      {/* Fleet is entered by the emailed link alone: the two below lead to the account's own pages, not to Fleet. */}
      {!fleetEntry && <>
      {/* For the accounts that use Google or have a password (Bench, 2026-12-11): Google as an outlined button, then the
          password in a row that opens in place. The heading names the two for a screen reader; the page draws none. */}
      <h2 className="sr-only auth-other-heading">{OTHER_SIGN_IN_HEADING}</h2>
      <button type="button" className="auth-google" onClick={handleGoogleSignIn} disabled={isLoading || !googleReady}>Continue with Google</button>
      {errorAt === "google" && errorBox}
      {authErrorCode === "auth/popup-blocked" && (
        <div className="auth-browser-handoff">
          <p>Copy this link and open it in Safari or Chrome, then sign in there.</p>
          <button type="button" onClick={copyReturnLink}>{linkCopied ? "Link copied" : "Copy link"}</button>
          <input aria-label="Link to open in Safari or Chrome" readOnly value={returnLink} onFocus={(event) => event.currentTarget.select()} />
        </div>
      )}
      <details className="site-accordion auth-password-fold">
        <summary>Use a password</summary>
        <form method="post" onSubmit={handleSubmit} className="auth-form" noValidate aria-label="Sign in" aria-busy={isLoading}>
          {errorAt === "password" && errorBox}
          {linkError && linkFrom === "password" && <p className="auth-error" role="alert">{linkError}</p>}
          {linkStatus && linkFrom === "password" && <p role="status" className="auth-account-link">{linkStatus}</p>}
          {/* The address typed above, for a password manager filling or saving this sign-in. */}
          <input type="email" name="username" autoComplete="username" value={formData.email} readOnly hidden tabIndex={-1} aria-hidden="true" />
          <div className="auth-field"><label htmlFor="password">Password</label><div className="auth-password"><input ref={passwordField} id="password" name="password" type={showPassword ? "text" : "password"} autoComplete="current-password" value={formData.password} onChange={handleInputChange} onBlur={handleBlur} disabled={isLoading} aria-invalid={Boolean(errors.password && touched.password)} aria-describedby={errors.password && touched.password ? "password-error" : undefined} /><button type="button" onClick={() => setShowPassword((current) => !current)} aria-label={showPassword ? "Hide password" : "Show password"}>{showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}</button></div>{errors.password && touched.password && <p id="password-error" className="auth-field-error">{errors.password}</p>}</div>
          <button type="submit" className="auth-primary auth-password-submit" disabled={isLoading}>{isLoading ? <><Loader2 size={18} className="animate-spin" aria-hidden="true" />Signing in…</> : <>Sign in</>}</button>
          <a className="auth-forgot" href="/forgot-password">Forgot password?</a>
        </form>
      </details>
      </>}
      {isCompanyJob
        ? <p className="auth-account-link">New deployment company? <a href={applicationHref(claimKey)}>{REQUEST_ACCESS}</a></p>
        : <>
          {/* Both sides start here (site audit, 2026-12-17): a site checks a job, a company requests access. */}
          <p className="auth-account-link">New to Fullshift? <a href="/post">Check a job</a> or{" "}
            <a href={applicationHref(claimKey)}>request company access</a>.</p>
          {/* The one box at the top serves a lost job link too (S2-4, X2-5): a quiet line points there, no second box. */}
          {!fleetEntry && <p className="auth-account-link">{LOST_JOB_LINK_LEAD} <a href="#email" onClick={(event) => { event.preventDefault();
            emailField.current?.scrollIntoView?.({ block: "center" }); emailField.current?.focus(); }}>{LOST_JOB_LINK_TO_THE_BOX}</a></p>}
        </>}
    </AuthLayout>
  );
}
