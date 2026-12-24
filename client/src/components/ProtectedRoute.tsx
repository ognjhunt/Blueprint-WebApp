import { useEffect, useState } from "react";
import { useLocation, useSearch } from "wouter";
import { useAuth } from "@/contexts/AuthContext";
import { Loader2 } from "lucide-react";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { hasAnyRole, type AccessRole } from "@/lib/adminAccess";
import { authReturnPath } from "@/lib/authReturnPath";
import { removeSession, saveSession } from "@/lib/sessionValue";

interface ProtectedRouteProps {
  children: React.ReactNode;
  requireRoles?: AccessRole[];
}

/** How long a signed-in page waits for its account record before it says so (stress test M-2, 2026-11-30). */
export const ACCOUNT_RECORD_WAIT_MS = 15_000;

export default function ProtectedRoute({ children, requireRoles }: ProtectedRouteProps) {
  const { currentUser, userData, tokenClaims, loading, authPending, logout } = useAuth();
  const [location, setLocation] = useLocation();
  const search = useSearch();
  // Account privacy belongs to every authenticated account, including
  // accounts whose workspace profile is missing. This exception
  // must track query changes and must never waive an explicit role requirement.
  const isAccountPrivacy = location === "/settings"
    && new URLSearchParams(search).get("privacy") === "1"
    && !requireRoles?.length;
  // Derive visibility from this render's authority. A sticky ready flag can
  // keep private children mounted after sign-out or role revocation while
  // the navigation effect runs.
  // An account that still carries the retired capturer role (2026-11-11) is
  // treated like any other account.
  // Not signed out, only not heard from yet (a slow connection): wait, never send to sign-in.
  const finding = loading || (!currentUser && authPending);
  const isReady = !loading && Boolean(currentUser) && (isAccountPrivacy || (
    Boolean(userData)
    && (!requireRoles?.length || hasAnyRole(requireRoles, userData, tokenClaims))));

  useEffect(() => {
    // Only proceed once who is signed in is known
    if (!finding) {
      if (!currentUser) {
        // Store the current location to redirect back after auth
        const currentPath =
          window.location.pathname +
          window.location.search +
          window.location.hash;
        // Where it cannot be kept, the address carries the return path, for the paths sign-in accepts.
        const next = saveSession("redirectAfterAuth", currentPath) ? null : authReturnPath(currentPath);
        // In this page's place: Back from sign-in never returns to a page that sends it there again.
        setLocation(next ? `/sign-in?next=${encodeURIComponent(next)}` : "/sign-in", { replace: true });
      } else if (isAccountPrivacy) {
        return;
      } else if (!userData) {
        // Wait for user data to be loaded
        return;
      } else if (
        requireRoles &&
        requireRoles.length > 0 &&
        !hasAnyRole(requireRoles, userData, tokenClaims)
      ) {
        removeSession("redirectAfterAuth");
        setLocation("/");
      }
    }
  }, [currentUser, userData, tokenClaims, finding, setLocation, requireRoles, isAccountPrivacy]);

  // A signed-in account whose record never arrives (an unreachable database, or an account left mid-sign-up) waited on
  // the spinner for ever (stress test M-2). After a bounded wait the page says so, with a way forward. So does a sign-in
  // that never answers.
  const unanswered = !loading && !currentUser && Boolean(authPending);
  const waitingForRecord = unanswered || (!loading && Boolean(currentUser) && !userData && !isAccountPrivacy);
  const [recordLate, setRecordLate] = useState(false);
  useEffect(() => {
    setRecordLate(false);
    if (!waitingForRecord) return;
    const timer = window.setTimeout(() => setRecordLate(true), ACCOUNT_RECORD_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [waitingForRecord, currentUser]);

  if (waitingForRecord && recordLate) {
    return (
      <div className="app-error">
        <div role="alert" className="app-error-box">
          <p>We could not load your account. Reload the page to try again. If it keeps happening, {unanswered
            ? "sign in again" : "sign out and sign in again"}, or email hello@tryblueprint.io.</p>
          <div className="app-error-actions">
            <button type="button" onClick={() => window.location.reload()}>Reload</button>
            {unanswered ? <a href="/sign-in">Sign in</a> : <button type="button" onClick={() => { void logout?.(); }}>Sign out</button>}
          </div>
        </div>
      </div>
    );
  }

  if (finding || waitingForRecord) {
    return (
      <div className="app-loading">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    );
  }

  if (!isReady) {
    return null;
  }

  // Keyed by account: another account signing in draws the page afresh, keeping nothing typed or read for the one before.
  return (
    <ErrorBoundary
      key={currentUser!.uid}
      fallback={<div className="app-error"><div role="alert" className="app-error-box">Something went wrong. Reload the page to try again. If it keeps happening, email hello@tryblueprint.io.</div></div>}
    >
      {children}
    </ErrorBoundary>
  );
}
