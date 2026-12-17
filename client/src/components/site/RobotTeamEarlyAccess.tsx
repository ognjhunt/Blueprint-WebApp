/**
 * What a deployment company sees on the job library's page before it is approved.
 *
 * The library is shown to approved companies only. Every other visitor gets the
 * one thing they can do next: apply (the application form, the same one as on
 * `/jobs`), wait for approval, or verify the email that was approved.
 */
import { useEffect, useState } from "react";

import { PartnerApplication } from "@/components/site/PartnerApplication";
import { currentAuthUser, sendAccountVerification } from "@/lib/accountAuth";
import { DEPLOYMENT_COMPANIES_ONLY_LINE, jobLibrarySignInHref, requestInvitationLink, type LibraryAccess } from "@/lib/robotTeamAccess";
import { applicationHref, currentClaimKey } from "@/lib/claimListing";
import { REQUEST_ACCESS } from "@/lib/publicCopy";

/**
 * An approved team creates its account only from its emailed invitation link;
 * a sign-up page without that link can only send it back here. So an approved
 * team that lost the link, or let it expire, asks for a new one.
 */
function ApprovedTeamAccess() {
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [interactive, setInteractive] = useState(false);
  const [claimKey, setClaimKey] = useState<string | null>(null);
  useEffect(() => { setInteractive(true); setClaimKey(currentClaimKey()); }, []);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get("approvedEmail") ?? "").trim();
    setState("sending");
    try {
      await requestInvitationLink(email);
      setState("sent");
    } catch {
      setState("error");
    }
  }

  // Bench's apply page (2026-12-11): the sign-in line, then "Lost or expired link?" as a row that opens.
  return (
    <div className="ms-early-access-account" id="approved-team">
      <p>
        Already approved? <a className="b-link" href={jobLibrarySignInHref(claimKey)}>Sign in</a> or use your emailed invitation to set up your account.
      </p>
      <details className="b-fold">
        <summary>Lost or expired link?</summary>
        <div className="b-fold-body">
          <form className="ms-form b-form" method="post" onSubmit={submit} aria-label="Request a new invitation link">
            <label>Work email<input disabled={!interactive} name="approvedEmail" type="email" autoComplete="email" maxLength={320} required /></label>
            <div className="ms-form-actions">
              <button className="ms-button" disabled={!interactive || state === "sending"}>{state === "sending" ? "Sending…" : "Email me a new one"}</button>
            </div>
          </form>
          {state === "sent" && <p role="status">If that address is approved, check its inbox for your invitation. If it does not arrive, <a href="mailto:hello@tryblueprint.io">contact us</a>.</p>}
          {state === "error" && <p role="alert">The link could not be sent. Try again, or email <a href="mailto:hello@tryblueprint.io">hello@tryblueprint.io</a>.</p>}
        </div>
      </details>
    </div>
  );
}

export function RobotTeamEarlyAccess({ access, email, returnTo = "/contact/robot-team", onVerified }: {
  access: LibraryAccess | null; email: string | null; returnTo?: string; onVerified?: () => void;
}) {
  const status = access?.status ?? "none";
  // A listing's claim key (`claimListing.ts`) goes with "Request access again"; read once drawn.
  const [claimKey, setClaimKey] = useState<string | null>(null);
  useEffect(() => { setClaimKey(currentClaimKey()); }, []);
  const [verification, setVerification] = useState<"idle" | "sending" | "sent" | "error">("idle");
  useEffect(() => {
    if (status !== "approved" || access?.emailVerified !== false || !email || !onVerified) return;
    let active = true;
    async function checkVerification() {
      try {
        const user = await currentAuthUser();
        if (!user || user.email?.toLowerCase() !== email?.toLowerCase()) return;
        await user.reload();
        if (!user.emailVerified) return;
        await user.getIdToken(true);
        if (active) onVerified?.();
      } catch {
        // Reopening the verification link or returning to this tab will try again.
      }
    }
    void checkVerification();
    const checkOnFocus = () => void checkVerification();
    window.addEventListener("focus", checkOnFocus);
    return () => { active = false; window.removeEventListener("focus", checkOnFocus); };
  }, [status, access?.emailVerified, email, onVerified]);

  async function resendVerification() {
    setVerification("sending");
    try {
      const user = await currentAuthUser();
      if (!user || !email || user.email?.toLowerCase() !== email.toLowerCase()) throw new Error("account_changed");
      await sendAccountVerification(user, new URL(returnTo, window.location.origin).toString());
      setVerification("sent");
    } catch {
      setVerification("error");
    }
  }

  if (status === "approved" && access && !access.emailVerified) {
    return (
      <div className="ms-task-empty">
        <h2>You are approved. Verify your email to see jobs.</h2>
        <p>Open the verification email we sent{email ? ` to ${email}` : ""}. Its link takes you back here.</p>
        <button className="ms-button" type="button" disabled={verification === "sending"} onClick={() => void resendVerification()}>
          {verification === "sending" ? "Sending…" : "Resend verification email"}
        </button>
        {verification === "sent" && <p role="status">Verification email sent. Open the link in your inbox.</p>}
        {verification === "error" && <p role="alert">We could not resend the email. Try again from Settings.</p>}
      </div>
    );
  }

  if (status === "applied") {
    return (
      <div className="ms-task-empty">
        <h2>Your request is in review.</h2>
        <p>We'll email you if your company is approved.</p>
      </div>
    );
  }

  // An approved technology partner, or Fullshift's internal test company: no site's job is shown to it, and it has
  // nothing to apply for (C-7).
  if (access?.notDeploymentCompany) return <div className="ms-task-empty"><p>{DEPLOYMENT_COMPANIES_ONLY_LINE}</p></div>;

  // A declined company may apply again (owner, 2026-12-02): the one application form, filled in afresh.
  if (status === "declined") {
    return (
      <div className="ms-task-empty">
        <h2>Thanks for your request.</h2>
        <p>Your company was not approved. You can request access again at any time, or reach us at <a href="mailto:hello@tryblueprint.io">hello@tryblueprint.io</a>.</p>
        <p><a className="ms-button" href={applicationHref(claimKey)}>Request access again</a></p>
      </div>
    );
  }

  // The intro under the page's title, and the application beside it ("Your company").
  return (
    <section aria-label={REQUEST_ACCESS} className="ms-early-access rt-apply-section">
      <div className="rt-apply-intro">
        <p className="b-lead">Approved deployment companies can see jobs and respond.</p>
        {!access?.signedIn && <ApprovedTeamAccess />}
      </div>
      <div className="b-panel rt-apply-panel">
        <PartnerApplication heading="Your company" />
      </div>
    </section>
  );
}
