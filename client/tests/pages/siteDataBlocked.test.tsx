/** A browser set to block site data throws when storage is touched: the signed-in pages still lead to sign-in, and sign-in says why. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { useEffect, useState } from "react";
import ProtectedRoute from "@/components/ProtectedRoute";
import Login from "@/pages/Login";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";

const auth = vi.hoisted(() => ({ mocked: null as unknown }));
const route = vi.hoisted(() => ({ setLocation: vi.fn() }));
const redirect = vi.hoisted(() => vi.fn());
vi.mock("@/contexts/AuthContext", async original => {
  const real = await original<typeof import("@/contexts/AuthContext")>();
  return { ...real, useAuth: () => (auth.mocked ?? real.useAuth()) as ReturnType<typeof real.useAuth> };
});
vi.mock("wouter", () => ({ useLocation: () => ["/x", route.setLocation], useSearch: () => "",
  Link: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a> }));
vi.mock("@/lib/firebase", () => ({
  auth: {}, browserLocalPersistence: {}, firebasePersistence: vi.fn(async () => {}), onAuthStateChanged: vi.fn(() => () => {}),
  signInWithGoogle: vi.fn(), startGoogleSignInRedirect: redirect, getGoogleRedirectUser: vi.fn(), getUserData: vi.fn(),
  canUseGoogleRedirect: true,
}));
vi.mock("@/lib/operatorQaAuth", () => ({ resolveOperatorQaAuth: () => ({ enabled: false }) }));
vi.mock("@/components/SEO", () => ({ SEO: () => null }));
vi.mock("react-helmet", () => ({ Helmet: () => null }));
vi.mock("react-helmet-async", () => ({ Helmet: () => null }));

const blocked = () => { throw new DOMException("Access is denied for this document.", "SecurityError"); };
beforeEach(() => {
  auth.mocked = null; route.setLocation.mockReset(); redirect.mockReset();
  vi.stubGlobal("sessionStorage", { getItem: blocked, setItem: blocked, removeItem: blocked, clear: () => {} });
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); window.history.replaceState({}, "", "/"); });

const signedOut = { currentUser: null, userData: null, tokenClaims: null, loading: false, authPending: false };

describe("a signed-in page with site data blocked", () => {
  it.each([
    ["/settings", "/sign-in"],
    ["/jobs/job-1", "/sign-in?next=%2Fjobs%2Fjob-1"],
  ])("sends %s to %s", async (path, to) => {
    window.history.replaceState({}, "", path);
    auth.mocked = signedOut;
    render(<ProtectedRoute><div>Private</div></ProtectedRoute>);
    await waitFor(() => expect(route.setLocation).toHaveBeenCalledWith(to, { replace: true }));
  });
});

describe("the sign-in page with site data blocked", () => {
  it("shows no browser error before anything is pressed, and says what signing in needs", async () => {
    window.history.replaceState({}, "", "/sign-in");
    render(<AuthProvider><Login /></AuthProvider>);
    await screen.findByText("Signing in needs this browser to allow site data for this site. Allow it and try again.");
    await new Promise(resolve => setTimeout(resolve, 100));
    expect(document.body.textContent).not.toContain("Access is denied");
  });

  it("answers a Google press on a phone with the same sentence", async () => {
    vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)");
    const failed = vi.fn();
    function Press() {
      const { prepareGoogleSignIn, signInWithGoogle } = useAuth();
      const [ready, setReady] = useState(false);
      useEffect(() => { void prepareGoogleSignIn().then(() => setReady(true)); }, [prepareGoogleSignIn]);
      return <button disabled={!ready} onClick={() => { void signInWithGoogle().catch((error: Error) => failed(error.message)); }}>Google</button>;
    }
    render(<AuthProvider><Press /></AuthProvider>);
    await waitFor(() => expect(screen.getByRole("button", { name: "Google" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Google" }));
    await waitFor(() => expect(failed).toHaveBeenCalledWith(
      "Signing in needs this browser to allow site data for this site. Allow it and try again."));
    expect(redirect).not.toHaveBeenCalled();
  });
});
