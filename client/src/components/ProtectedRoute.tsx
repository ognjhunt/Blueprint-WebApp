import { useEffect, useState } from "react";
import { useLocation, useSearch } from "wouter";
import { useAuth } from "@/contexts/AuthContext";
import { Loader2 } from "lucide-react";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { hasAnyRole, type AccessRole } from "@/lib/adminAccess";

interface ProtectedRouteProps {
  children: React.ReactNode;
  requireRoles?: AccessRole[];
}

/** How long a signed-in page waits for its account record before it says so (stress test M-2, 2026-11-30). */
export const ACCOUNT_RECORD_WAIT_MS = 15_000;

export default function ProtectedRoute({ children, requireRoles }: ProtectedRouteProps) {
  const { currentUser, userData, tokenClaims, loading, logout } = useAuth();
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
  const isReady = !loading && Boolean(currentUser) && (isAccountPrivacy || (
    Boolean(userData)
    && (!requireRoles?.length || hasAnyRole(requireRoles, userData, tokenClaims))));

  useEffect(() => {
    // Only proceed when loading is complete
    if (!loading) {
      if (!currentUser) {
        // Store the current location to redirect back after auth
        const currentPath =
          window.location.pathname +
          window.location.search +
          window.location.hash;
        sessionStorage.setItem("redirectAfterAuth", currentPath);
        setLocation("/sign-in");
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
        sessionStorage.removeItem("redirectAfterAuth");
        setLocation("/");
      }
    }
  }, [currentUser, userData, tokenClaims, loading, setLocation, requireRoles, isAccountPrivacy]);

  // A signed-in account whose record never arrives (an unreachable database, or an account left mid-sign-up) waited on
  // the spinner for ever (stress test M-2). After a bounded wait the page says so, with a way forward.
  const waitingForRecord = !loading && Boolean(currentUser) && !userData && !isAccountPrivacy;
  const [recordLate, setRecordLate] = useState(false);
  useEffect(() => {
    setRecordLate(false);
    if (!waitingForRecord) return;
    const timer = window.setTimeout(() => setRecordLate(true), ACCOUNT_RECORD_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [waitingForRecord, currentUser]);

  if (waitingForRecord && recordLate) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div role="alert" className="max-w-md space-y-4">
          <p>We could not load your account. Reload the page to try again. If it keeps happening, sign out and sign in again, or email hello@tryblueprint.io.</p>
          <div className="flex gap-3">
            <button type="button" className="ms-button" onClick={() => window.location.reload()}>Reload</button>
            <button type="button" className="ms-button" onClick={() => { void logout?.(); }}>Sign out</button>
          </div>
        </div>
      </div>
    );
  }

  if (loading || waitingForRecord) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    );
  }

  if (!isReady) {
    return null;
  }

  return (
    <ErrorBoundary
      fallback={<div role="alert" className="p-6">Something went wrong. Reload the page to try again. If it keeps happening, email hello@tryblueprint.io.</div>}
    >
      {children}
    </ErrorBoundary>
  );
}
