import { withCsrfHeader } from "@/lib/csrf";
import { withFirebaseAuthHeaders } from "@/lib/firebaseAuthHeaders";
import { currentArrivalSource } from "@/lib/arrivalSource";
import { jobLibraryPathWithClaim } from "@/lib/claimListing";
import type { User } from "firebase/auth";

export const BROWSE_JOBS_PATH = "/contact/robot-team";
/** One name for the company job list everywhere: header, nav, links and the page itself (owner, 2026-11-20). */
export const BROWSE_JOBS_LABEL = "Find jobs";
export const BROWSE_JOBS_TITLE = BROWSE_JOBS_LABEL;

export function jobLibrarySignInHref(claimKey: string | null = null): string {
  const hash = typeof window === "undefined" ? "" : window.location.hash;
  const path = /^#job-[A-Za-z0-9_-]+$/.test(hash) ? `${BROWSE_JOBS_PATH}${hash}` : BROWSE_JOBS_PATH;
  // A listing's claim key, read by the caller once the page is drawn, goes with the sign-in so the form after it is
  // prefilled (`claimListing.ts`).
  return `/sign-in?next=${encodeURIComponent(jobLibraryPathWithClaim(path, claimKey))}`;
}

/** Mirrors `LibraryAccess` on the server. */
export interface LibraryAccess {
  status: "applied" | "approved" | "declined" | "none";
  signedIn: boolean;
  emailVerified: boolean;
  allowed: boolean;
  staff: boolean;
  /** An approved deployment company that must agree to the current Terms and Privacy Policy first. */
  termsRequired?: boolean;
  /** An approved account that is not a deployment company (a technology partner, Fullshift's internal test company). */
  notDeploymentCompany?: true;
}

/** What an approved account that is not a deployment company reads instead of "Apply" or "no longer available" (C-7). */
export const DEPLOYMENT_COMPANIES_ONLY_LINE = "Jobs are shown to approved deployment companies.";

/** Approval is based on the verified company email, including for accounts without workspace setup. */
export async function isApprovedDeploymentCompany(user: User): Promise<boolean> {
  if (!user.emailVerified) return false;
  try {
    const signal = AbortSignal.timeout(2000);
    const response = await fetch("/api/robot-team-access/me", {
      headers: await withFirebaseAuthHeaders(user), signal,
    });
    if (!response.ok) return false;
    const { access } = (await response.json()) as { access?: LibraryAccess };
    return access?.emailVerified === true && access.status === "approved" && !access.staff;
  } catch {
    // An unavailable discovery route never blocks sign-in or opens a job.
    return false;
  }
}

export interface EarlyAccessApplication {
  /** A partner's delivery role, not an approval or a claim of compatibility. */
  partnerRole?: "deployment" | "technology";
  name: string;
  email: string;
  company: string;
  website: string;
  returnToJob?: string;
}

export class EarlyAccessApplicationError extends Error {}

export type AccessNotificationStatus = "queued" | "sent" | "needs_attention" | "not_requested";

/** Ask for a fresh invitation link; it is sent only if the address is approved. */
export async function requestInvitationLink(email: string): Promise<void> {
  const response = await fetch("/api/robot-team-access/invitation", {
    method: "POST",
    headers: await withCsrfHeader({ "Content-Type": "application/json" }),
    body: JSON.stringify({ email }),
  });
  if (!response.ok) throw new EarlyAccessApplicationError("The link could not be sent. Try again.");
}

export async function applyForEarlyAccess(application: EarlyAccessApplication, options: { fallbackRef?: string } = {}): Promise<{
  status: LibraryAccess["status"]; notificationStatus: AccessNotificationStatus;
}> {
  const response = await fetch("/api/robot-team-access/apply", {
    method: "POST",
    headers: await withCsrfHeader({ "Content-Type": "application/json" }),
    // Where the company arrived from, kept in this tab since it arrived (`arrivalSource.ts`); none is left out.
    // With no outside tag, a listing's claim link names the listing instead (`claimListing.ts`); an outside tag is never replaced.
    body: JSON.stringify({ ...application,
      arrivalSource: currentArrivalSource() ?? (options.fallbackRef ? { ref: options.fallbackRef } : undefined) }),
  });
  const body = (await response.json().catch(() => ({}))) as {
    status?: LibraryAccess["status"]; notificationStatus?: AccessNotificationStatus; error?: string;
  };
  if (!response.ok) {
    throw new EarlyAccessApplicationError(body.error || "The request could not be sent. Try again.");
  }
  return { status: body.status ?? "applied", notificationStatus: body.notificationStatus ?? "needs_attention" };
}
