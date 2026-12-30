import { Fragment, useEffect, useRef, useState } from "react";
import { applicationHref, currentClaimKey } from "@/lib/claimListing";
import { REQUEST_ACCESS, SITE_ACTION } from "@/lib/publicCopy";
import { signInWithCustomToken, type User } from "firebase/auth";
import { sendAccountVerification } from "@/lib/accountAuth";
import { Helmet } from "@/lib/helmet";
import { SEO } from "@/components/SEO";
import { AuthLayout } from "@/components/auth/AuthLayout";
import { workspaceRequest } from "@/lib/workspaceRequest";
import { invitationFromSearch, invitationRequest, type AccountInvitation } from "@/lib/accountInvitation";
import { friendlyAuthError } from "@/lib/siteClaim";
import { PRIVACY_URL, PRIVACY_VERSION, TERMS_URL, TERMS_VERSION } from "@/lib/legalAcceptance";
import { authReturnPath } from "@/lib/authReturnPath";
import { messageOf } from "@/lib/messageOf";

/** Said when the invitation could not be checked at all: a dropped connection, or a server that could not answer. */
const INVITATION_UNCHECKED = "We could not check your invitation. Try again.";
/** The server's own refusal of the invitation: a plain `Error` with an answer other than "later" (429 or 5xx). */
const refused = (failure: unknown) => {
  const status = (failure as { status?: number } | null)?.status ?? 0;
  return failure instanceof Error && Object.getPrototypeOf(failure) === Error.prototype && status !== 429 && status < 500;
};

/**
 * Public URLs collect interest; only a current server-approved invitation shows the setup. The invitation reached this
 * address, so "Accept and see jobs" creates the account, signs it in with no password (owner, 2026-11-23) and opens Find
 * jobs, with the name and company from the application already filled in (owner, 2026-12-07: approved means in); Google
 * still works. A link that lapsed or was used has no dead end: "Email me a new link" sends one to the same address.
 */
export default function RobotTeamSignUpFlow() {
  const [token] = useState(() => typeof window === "undefined" ? "" : invitationFromSearch(window.location.search));
  // A listing's claim key (`claimListing.ts`) goes with "Request access"; read once drawn.
  const [claimKey, setClaimKey] = useState<string | null>(null);
  useEffect(() => { setClaimKey(currentClaimKey()); }, []);
  const [invitation, setInvitation] = useState<AccountInvitation | null>(null);
  const [checking, setChecking] = useState(Boolean(token));
  const [name, setName] = useState("");
  const [organization, setOrganization] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [needsNewLink, setNeedsNewLink] = useState(false);
  // The invitation could not be checked: it may well be good, so the page offers the check again, not a new link.
  const [unchecked, setUnchecked] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const [newLinkStatus, setNewLinkStatus] = useState("");
  const account = useRef<User | null>(null);
  const pending = useRef(false);
  const googleReady = useRef(false);
  useEffect(() => {
    if (!token) return;
    let active = true;
    invitationRequest<AccountInvitation>("inspect", token).then(data => {
      if (!active) return;
      setInvitation(data); setName(data.name); setOrganization(data.organization);
      void import("@/lib/firebase").catch(() => undefined);
    }).catch(failure => {
      if (!active) return;
      if (!refused(failure)) { setError(INVITATION_UNCHECKED); setUnchecked(true); return; }
      setError(failure.message); setNeedsNewLink(true);
    }).finally(() => { if (active) setChecking(false); });
    return () => { active = false; };
  }, [token, attempt]);
  // "Try again" goes with the page it was on, so the new page's heading takes the focus it held.
  useEffect(() => { if (attempt && !checking) heading.current?.focus(); }, [attempt, checking]);
  function checkAgain() {
    setError(""); setUnchecked(false); setChecking(true); setAttempt(count => count + 1);
  }

  async function newLink() {
    if (pending.current || !token) return;
    pending.current = true; setBusy(true); setNewLinkStatus("");
    try {
      const data = await invitationRequest<{ message: string }>("renew", token);
      setError(""); setNewLinkStatus(data.message);
    } catch (failure: any) {
      setError(messageOf(failure, "The link could not be sent. Try again shortly."));
    } finally { pending.current = false; setBusy(false); }
  }

  async function finish(user: User) {
    if (!invitation || user.email?.trim().toLowerCase() !== invitation.email) throw new Error("Sign in with the email address on your Fullshift invitation.");
    account.current = user;
    // The versions this page shows: the one press records the company's agreement too (`workspace.ts` setup).
    await workspaceRequest(user, "/setup", "POST", { name: name.trim(), organization: organization.trim(), workspaceType: invitation.workspaceType,
      acceptedTerms: true, termsVersion: TERMS_VERSION, privacyVersion: PRIVACY_VERSION });
    const returnTo = authReturnPath(invitation.returnTo) ?? "/contact/robot-team";
    if (!user.emailVerified) await sendAccountVerification(user, new URL(returnTo, window.location.origin).toString());
    window.location.assign(returnTo);
  }
  async function submit(google: boolean) {
    if (pending.current || !invitation) return;
    setError("");
    if (!name.trim() || !organization.trim()) { setError("Enter your name and company."); return; }
    pending.current = true; setBusy(true);
    try {
      const firebase = await import("@/lib/firebase");
      if (google) {
        if (!googleReady.current) { await invitationRequest("redeem", token, { mode: "google", acceptedTerms: true }); googleReady.current = true; }
        await finish(await firebase.signInWithGoogle());
      } else {
        let user = account.current;
        if (!user) {
          // An address that already has an account signs in on the sign-in page (password, Google or an emailed link).
          const data = await invitationRequest<{ customToken: string }>("redeem", token, { mode: "link", acceptedTerms: true });
          user = (await signInWithCustomToken(firebase.auth, data.customToken)).user;
          account.current = user;
        }
        await finish(user);
      }
    } catch (failure: any) {
      if (failure.code === "account_already_exists" || failure.code === "account_invitation_required") setNeedsNewLink(true);
      setError(failure.code === "auth/popup-blocked" && googleReady.current
        ? "Your invitation is ready. Click Continue with Google again to open sign-in."
        : friendlyAuthError(failure, "We could not finish account setup. Please try again."));
    } finally { pending.current = false; setBusy(false); }
  }
  // A used invitation: the account exists, so no create form and no error; one press emails a sign-in link to the invitation's own
  // address, or Google signs in (an emailed sign-in link and Google are the sign-in page's own ways, `companySignInLink.ts`).
  async function signInWithGoogleOnly() {
    if (pending.current || !invitation) return;
    setError(""); pending.current = true; setBusy(true);
    try {
      const firebase = await import("@/lib/firebase");
      const user = await firebase.signInWithGoogle();
      if (user.email?.trim().toLowerCase() !== invitation.email) throw new Error("Sign in with the email address on your Fullshift invitation.");
      window.location.assign(authReturnPath(invitation.returnTo) ?? "/contact/robot-team");
    } catch (failure: any) {
      setError(friendlyAuthError(failure, "We could not sign you in. Please try again."));
    } finally { pending.current = false; setBusy(false); }
  }
  const newLinkButton = needsNewLink && token && !checking && !newLinkStatus
    && <button className="auth-primary" type="button" disabled={busy} onClick={() => void newLink()}>Email me a new link</button>;
  return <>
    <Helmet><meta name="referrer" content="no-referrer" /></Helmet>
    <SEO noIndex title={`${invitation?.accountExists ? "Your account is ready" : invitation ? "Create your account" : "Access by invitation"} | Fullshift`} description="Accounts for deployment companies Fullshift has approved." canonical="/signup/business" />
    {/* Measured 2026-12-12: while the invitation was checked the page showed its heading, the "Already have an account?"
        line and the footer; the checked page then arrived above the line and pushed it and the footer down (0.1956 on a
        phone, 0.0705 on a laptop). Now, opened with an invitation, the page holds a screen's height from its first render
        (`held`), so the footer starts below the screen; while checking it shows only its heading, and the checked page is
        drawn as new elements in that heading's place, so nothing on screen moves when the check answers.
        The hold stays after the check. The form is taller than a phone's or a laptop's screen, but "Your account is
        ready" and a link that no longer works are shorter than most screens: letting go of the hold there would bring the
        footer up into view, itself a shift (about 0.05 on a phone, 0.02 on a laptop). Holding it moves nothing in any of
        them; the cost is that on those shorter pages the footer sits just below the screen rather than at its foot. */}
    <AuthLayout held={Boolean(token)}>
      {checking ? <h1 key="checking">Checking your invitation</h1> : <Fragment key="checked">
      <h1 ref={heading} tabIndex={-1}>{invitation?.accountExists ? "Your account is ready" : invitation ? "Create your account" : unchecked ? "Your invitation" : "Access by invitation"}</h1>
      {!invitation ? <>
        {!token && <p className="auth-description">Deployment companies request access first.</p>}
        {!token && <div className="auth-form">
          <a className="auth-primary" href={applicationHref(claimKey)}>{REQUEST_ACCESS}</a>
          <a className="auth-google" href="/post">{SITE_ACTION}</a>
        </div>}
        {token && <div className="auth-form">{unchecked
          ? <button className="auth-primary" type="button" onClick={checkAgain}>Try again</button> : newLinkButton}</div>}
        {!unchecked && <p className="auth-description">Already approved? Open the invitation link we emailed you, or <a href="/contact/robot-team#approved-team">get a new invitation link</a>.</p>}
      </> : invitation.accountExists ? <>
        <p className="auth-description">{invitation.organization ? <><strong>{invitation.organization}</strong> is approved</> : "Your company is approved"} and its account is set up. Sign in to see jobs.</p>
        {!newLinkStatus && <div className="auth-form">
          <button className="auth-primary" type="button" disabled={busy} aria-busy={busy} onClick={() => void newLink()}>Email me a sign-in link</button>
        </div>}
        <div className="auth-divider"><span>or</span></div>
        <button className="auth-google" type="button" disabled={busy} onClick={() => void signInWithGoogleOnly()}>Continue with Google</button>
      </> : <>
        <p className="auth-description">{invitation.organization ? <><strong>{invitation.organization}</strong> is approved.</> : "Your company is approved."} Use the email address on your invitation.</p>
        <form className="auth-form auth-simple-signup" onSubmit={event => { event.preventDefault(); void submit(false); }} aria-busy={busy}>
          <div><label htmlFor="email">Work email</label><input id="email" type="email" value={invitation.email} readOnly autoComplete="email" /></div>
          {/* The name and company come from the application, to change if they are not right. */}
          <div><label htmlFor="contactName">Your name</label><input id="contactName" value={name} onChange={e => setName(e.target.value)} autoComplete="name" maxLength={160} disabled={busy} /></div>
          <div><label htmlFor="organizationName">Company</label><input id="organizationName" value={organization} onChange={e => setOrganization(e.target.value)} autoComplete="organization" maxLength={160} disabled={busy} /></div>
          {/* Sign-in wrap (owner, 2026-12-07): the sentence names both presses that record the agreement, and both buttons keep
              these labels while busy or after a retry, so it never names a button that is not there. */}
          <p className="auth-signup-statement">By pressing Accept and see jobs or Continue with Google, you agree to the <a href={TERMS_URL} target="_blank" rel="noreferrer">Terms</a> and <a href={PRIVACY_URL} target="_blank" rel="noreferrer">Privacy Policy</a> and confirm you are authorized to create this company’s account.</p>
          <button className="auth-primary" type="submit" disabled={busy} aria-busy={busy}>Accept and see jobs</button>
        </form>
        <div className="auth-divider"><span>or</span></div>
        <button className="auth-google" type="button" disabled={busy} onClick={() => void submit(true)}>Continue with Google</button>
        {newLinkButton && <div className="auth-form">{newLinkButton}</div>}
      </>}
      {newLinkStatus && <p role="status" className="auth-account-link">{newLinkStatus}</p>}
      {error && <div className="auth-error" role="alert">{error}</div>}
      <p className="auth-account-link">Already have an account? <a href={`/sign-in?next=${encodeURIComponent(authReturnPath(invitation?.returnTo ?? null) ?? "/contact/robot-team")}`}>Sign in</a></p>
      </Fragment>}
    </AuthLayout>
  </>;
}
