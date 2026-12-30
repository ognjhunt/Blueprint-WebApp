import { useEffect, useState } from "react";
import { CURRENT_UPDATE_PREFERENCES_VERSION } from "@/types/updatePreferences";
import { UpdatePreferencesForm } from "@/components/workspace/UpdatePreferencesForm";
import { JobPreferencesSettings } from "@/components/workspace/JobPreferences";
import { PrivateStationSettings } from "@/components/workspace/PrivateStation";
import { jobPreferencesStated } from "@/lib/jobPreferences";
import { withFirebaseAuthHeaders } from "@/lib/firebaseAuthHeaders";
import { PILOT_OFFER_FORM_LEAD, PILOT_OFFER_SETTINGS_LINK } from "@/lib/pilotOffers";
import AccountDeletion from "@/components/AccountDeletion";
import { CompanyTextAlerts } from "@/components/site/TextAlertsRow";
import { Link, useSearch } from "wouter";
import { AppShell, SignOutButton } from "@/components/blueprint/app/AppShell";
import { LineIcon } from "@/components/site/BenchArt";
import { WorkspaceSetup } from "@/components/workspace/WorkspaceSetup";
import { useAuth } from "@/contexts/AuthContext";
import { useWorkspace } from "@/lib/workspace";
import {
  Frame,
  Field,
  Feedback,
  useAction,
} from "@/components/workspace/WorkspaceUI";
import "@/components/workspace/workspaceStyles";
/**
 * Whether a deployment company has a published deployment offer, read with its own sign-in as its offer form reads it;
 * null until known. Its job-email choice says, without one, that it gets every new job (owner-approved, 2026-11-30).
 */
function useOfferPublished(enabled: boolean): boolean | null {
  const { currentUser } = useAuth();
  const [published, setPublished] = useState<boolean | null>(null);
  useEffect(() => {
    if (!enabled || !currentUser) return;
    let active = true;
    withFirebaseAuthHeaders(currentUser).then(headers => fetch("/api/site-worlds/pilot-offer", { headers }))
      .then(response => response.ok ? response.json() : null)
      .then(body => { if (active) setPublished(body ? body.offer?.published === true
        || (Array.isArray(body.offers) && body.offers.some((line: { published?: unknown }) => line?.published === true)) : null); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [enabled, currentUser?.uid]);
  return published;
}

/** Bench's account page (2026-12-11): one column, the forms, then privacy and deletion folded, and Sign out. */
function WorkspaceSettings() {
  const query = useWorkspace(),
    action = useAction(query),
    { currentUser } = useAuth();
  const robot = query.data?.role === "robot_team";
  const offerPublished = useOfferPublished(robot);
  return (
    <Frame query={query} active="settings" title="Account settings" layout="narrow" back={{ href: "/app", label: "Overview" }} holdWhileLoading>
      <Feedback error={action.error} notice={action.notice} />
      <h2 className="sr-only">Account</h2>
      <form
        method="post"
        className="ws-form ws-account-form ws-section"
        aria-label="Account"
        key={query.data?.profile.email}
        onSubmit={(event) => {
          event.preventDefault();
          const values = new FormData(event.currentTarget);
          void action.perform(
            "/profile",
            {
              name: String(values.get("name") || ""),
              organization: String(values.get("organization") || ""),
            },
            undefined,
            "PATCH",
          );
        }}
      >
        <Field label="Your name">
          <input
            name="name"
            autoComplete="name"
            required
            maxLength={160}
            defaultValue={query.data?.profile.name}
          />
        </Field>
        <Field label={robot ? "Company" : "Business name"}
          hint={robot ? "This is the name sites see. To change it, write to hello@fullshift.us." : undefined}>
          <input
            name="organization"
            autoComplete="organization"
            required
            readOnly={robot}
            maxLength={160}
            defaultValue={query.data?.profile.organization}
          />
        </Field>
        <Field label="Email" hint="Your sign-in email">
          <input
            type="email"
            value={query.data?.profile.email || ""}
            readOnly
          />
        </Field>
        <button className="ws-primary cw-btn-wide" disabled={action.pending}>
          {action.pending ? "Saving…" : "Save changes"}
        </button>
      </form>
      <UpdatePreferencesForm preferences={query.data?.profile.updatePreferences} pending={action.pending} jobEmails={robot}
        offerPublished={offerPublished} preferencesSaved={query.data ? jobPreferencesStated(query.data.profile.jobPreferences) : null}
        save={input => { void action.perform("/update-preferences", { ...input, shownVersion: CURRENT_UPDATE_PREFERENCES_VERSION }, undefined, "PATCH"); }} />
      {/* A deployment company's job preferences (the "first yes" design, 2026-12-14), beside its new-job email choices. */}
      {robot && <JobPreferencesSettings saved={query.data?.profile.jobPreferences} pending={action.pending}
        save={preferences => { void action.perform("/job-preferences", { preferences, from: "settings" }, undefined, "PUT"); }} />}
      {robot && <section className="ws-section ws-settings-part">
        <h2>{PILOT_OFFER_SETTINGS_LINK}</h2>
        <p className="ws-muted">{PILOT_OFFER_FORM_LEAD}</p>
        <Link className="ws-link" href="/settings/deployment-offer">{PILOT_OFFER_SETTINGS_LINK}</Link>
        {/* Optional texts (owner, 2026-11-28): renders nothing while the feature is off. */}
        <CompanyTextAlerts />
      </section>}
      {robot && currentUser && <PrivateStationSettings key={currentUser.uid} user={currentUser} />}
      <section className="ws-section ws-settings-part">
        <h2>Security</h2>
        <dl className="ws-facts">
          <div>
            <dt>Password</dt>
            <dd>
              <Link href="/forgot-password" className="ws-link">
                Reset password
              </Link>
            </dd>
          </div>
          <div>
            <dt>Email status</dt>
            <dd>
              {currentUser?.emailVerified ? (
                "Verified"
              ) : (
                <button
                  className="ws-link"
                  onClick={async () => {
                    try {
                      if (!currentUser) return;
                      const { sendEmailVerification } =
                        await import("firebase/auth");
                      await sendEmailVerification(currentUser);
                      action.setNotice(
                        "Verification email sent. Follow the link, then sign in again.",
                      );
                    } catch {
                      action.setError(
                        "Could not send a verification email. Please try again.",
                      );
                    }
                  }}
                >
                  Send verification email
                </button>
              )}
            </dd>
          </div>
        </dl>
      </section>
      <section className="ws-section ws-settings-part">
        <h2>Account type</h2>
        <p className="ws-section">
          {robot ? "Deployment company account" : "Site account"}
        </p>
      </section>
      <details className="cw-fold">
        <summary>Privacy and account deletion</summary>
        <div className="cw-reveal">
          <Link className="ws-link" href="/settings?privacy=1">Delete my account and data</Link>
        </div>
      </details>
      <SignOutButton />
    </Frame>
  );
}

export default function Settings() {
  const search = useSearch();
  if (new URLSearchParams(search).get("privacy") === "1")
    return <AppShell active="settings" breadcrumb="Account privacy">
      <div className="cw-narrow cw-pad cw-stack ws-privacy-page">
        <Link className="cw-back" href="/settings"><LineIcon name="prev" />Account settings</Link>
        <AccountDeletion />
      </div>
    </AppShell>;
  const manage = new URLSearchParams(search).get("setup") === "1";
  if (manage)
    return (
      <AppShell active="settings" breadcrumb="Account setup">
        <div className="cw-narrow cw-pad cw-stack">
          <WorkspaceSetup manage />
          <Link className="ws-link" href="/settings?privacy=1">Delete my account and data</Link>
        </div>
      </AppShell>
    );
  return <WorkspaceSettings />;
}
