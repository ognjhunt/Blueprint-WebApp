import { StrictMode } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import Login from "@/pages/Login";

const signIn = vi.hoisted(() => vi.fn());
const signInWithGoogle = vi.hoisted(() => vi.fn());
const prepareGoogleSignIn = vi.hoisted(() => vi.fn());
const completeGoogleRedirect = vi.hoisted(() => vi.fn());
const account = vi.hoisted(() => ({ currentUser: null as null | { uid: string }, loading: false }));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ signIn, signInWithGoogle, completeGoogleRedirect, prepareGoogleSignIn,
  currentUser: account.currentUser, loading: account.loading }),
  // The public header around the page (Bench, 2026-12-11) reads the account too.
  useOptionalAuth: () => ({ currentUser: account.currentUser, userData: null }) }));
const customSignIn = vi.hoisted(() => vi.fn());
vi.mock("firebase/auth", () => ({ signInWithCustomToken: customSignIn }));
vi.mock("@/lib/firebase", () => ({ auth: { fixture: true } }));
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "x-csrf-token": "t" }) }));
beforeEach(() => {
  signIn.mockReset().mockResolvedValue(undefined);
  signInWithGoogle.mockReset().mockResolvedValue(undefined);
  prepareGoogleSignIn.mockReset().mockResolvedValue(undefined);
  completeGoogleRedirect.mockReset().mockResolvedValue(undefined);
  sessionStorage.clear();
  account.currentUser = null;
  window.history.replaceState({}, "", "/sign-in");
});

function fillCredentials() {
  fireEvent.change(screen.getByLabelText("Your email"), { target: { value: "person@example.com" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "test-password" } });
}

describe("Minimal sign in", () => {
  it("validates empty fields without calling authentication", async () => {
    render(<Login />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Continue with Google" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: /^sign in$/i }));
    expect(screen.getByText("Enter your email.")).toBeInTheDocument();
    expect(screen.getByText("Enter your password.")).toBeInTheDocument();
    expect(signIn).not.toHaveBeenCalled();
  });
  it("retains the essential account and recovery links", async () => {
    render(<Login />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Continue with Google" })).toBeEnabled());
    // In the page itself (site audit, 2026-12-17): both sides' way in, a site's "Check a job" and a company's access request.
    const main = within(screen.getByRole("main"));
    expect(main.getByRole("link", { name: "Check a job" })).toHaveAttribute("href", "/post");
    expect(main.getByRole("link", { name: "request company access" })).toHaveAttribute("href", "/jobs#partner-application");
    expect(main.getByRole("link", { name: "Check a job" }).closest("p")).toHaveTextContent("New to Fullshift? Check a job or request company access.");
    expect(screen.getByRole("link", { name: "Forgot password?" })).toHaveAttribute("href", "/forgot-password");
    // A site that lost its link types its address in the one box at the top (S-3, S2-4, X2-5): no second box further down,
    // only a quiet line that points at the one box.
    expect(screen.queryByRole("form", { name: "Email me links to my jobs" })).toBeNull();
    expect(screen.queryByLabelText(/Lost your job link\? Enter the email/)).toBeNull();
    expect(screen.getByText(/^Lost your job link\?/)).toHaveClass("auth-account-link");
    expect(screen.getByRole("link", { name: "Enter your email at the top" })).toHaveAttribute("href", "#email");
    expect(screen.queryByText(/Lost your job link\? Email/)).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Capture app access" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Secure Access Portal|Scope before signup/)).not.toBeInTheDocument();
  });
  it("signs in with the entered credentials and retains password visibility control", async () => {
    render(<Login />); fillCredentials();
    fireEvent.click(screen.getByRole("button", { name: "Show password" }));
    expect(screen.getByLabelText("Password")).toHaveAttribute("type", "text");
    fireEvent.click(screen.getByRole("button", { name: "Hide password" }));
    expect(screen.getByLabelText("Password")).toHaveAttribute("type", "password");
    fireEvent.click(screen.getByRole("button", { name: /^sign in$/i }));
    await waitFor(() => expect(signIn).toHaveBeenCalledWith("person@example.com", "test-password"));
  });
  it("keeps Google authentication connected", async () => {
    render(<Login />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Continue with Google" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));
    await waitFor(() => expect(signInWithGoogle).toHaveBeenCalledTimes(1));
  });
  it("waits for Firebase before allowing a popup click", async () => {
    let finish!: () => void;
    prepareGoogleSignIn.mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve; }));
    render(<Login />);
    const googleButton = screen.getByRole("button", { name: "Continue with Google" });
    expect(googleButton).toBeDisabled();
    fireEvent.click(googleButton);
    expect(signInWithGoogle).not.toHaveBeenCalled();
    await act(async () => { finish(); });
    await waitFor(() => expect(googleButton).toBeEnabled());
    fireEvent.click(googleButton);
    expect(signInWithGoogle).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(googleButton).toBeEnabled());
  });
  it("keeps the emailed result path for sign-in", async () => {
    window.history.replaceState({}, "", "/sign-in?next=%2Fapp%2Fresults%2Fcapture-run-123");
    render(<Login />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Continue with Google" })).toBeEnabled());
    expect(sessionStorage.getItem("redirectAfterAuth")).toBe("/app/results/capture-run-123");
  });
  it("keeps the emailed company job path for sign-in", async () => {
    window.history.replaceState({}, "", "/sign-in?next=%2Fjobs%2Fcapture-run-123");
    render(<Login />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Continue with Google" })).toBeEnabled());
    expect(sessionStorage.getItem("redirectAfterAuth")).toBe("/jobs/capture-run-123");
  });
  it.each(["/contact/robot-team", "/contact/robot-team#job-job-1"])("returns to %s after sign-in", async (path) => {
    window.history.replaceState({}, "", `/sign-in?next=${encodeURIComponent(path)}`);
    render(<Login />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Continue with Google" })).toBeEnabled());
    expect(sessionStorage.getItem("redirectAfterAuth")).toBe(path);
  });
  it("rejects a company job path with a trailing newline", async () => {
    window.history.replaceState({}, "", "/sign-in?next=%2Fjobs%2Fcapture-run-123%0A");
    render(<Login />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Continue with Google" })).toBeEnabled());
    expect(sessionStorage.getItem("redirectAfterAuth")).toBeNull();
  });
  it("rejects an external sign-in return path", async () => {
    window.history.replaceState({}, "", "/sign-in?next=https%3A%2F%2Foutside.example");
    render(<Login />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Continue with Google" })).toBeEnabled());
    expect(sessionStorage.getItem("redirectAfterAuth")).toBeNull();
  });
  it("keeps a listing's claim key on the way to the application (owner, 2026-12-16)", async () => {
    window.history.replaceState({}, "", `/sign-in?next=${encodeURIComponent("/contact/robot-team?claim=ultra")}`);
    render(<Login />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Continue with Google" })).toBeEnabled());
    expect(screen.getByRole("link", { name: "Request access" })).toHaveAttribute("href", "/jobs?claim=ultra#partner-application");
  });
  it("offers a company the application instead of a site's start link", async () => {
    window.history.replaceState({}, "", "/sign-in?next=%2Fjobs%2Fjob-1");
    render(<Login />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Continue with Google" })).toBeEnabled());
    expect(screen.getByRole("link", { name: "Request access" })).toHaveAttribute("href", "/jobs#partner-application");
    expect(within(screen.getByRole("main")).queryByRole("link", { name: "Check a job" })).not.toBeInTheDocument();
    expect(screen.queryByText(/Lost your job link/)).not.toBeInTheDocument();
  });
  it("offers a copyable link when a browser blocks the popup", async () => {
    window.history.replaceState({}, "", "/sign-in?next=%2Fapp%2Fresults%2Fcapture-run-123");
    const blocked = Object.assign(new Error("Google sign-in was blocked here."), { code: "auth/popup-blocked" });
    signInWithGoogle.mockRejectedValueOnce(blocked);
    render(<Login />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Continue with Google" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));
    expect(await screen.findByRole("button", { name: "Copy link" })).toBeInTheDocument();
    expect(screen.getByText("Copy this link and open it in Safari or Chrome, then sign in there.")).toBeInTheDocument();
    expect(screen.getByLabelText("Link to open in Safari or Chrome")).toHaveValue(`${window.location.origin}/app/results/capture-run-123`);
  });
  it("offers the company job link when a browser blocks the popup", async () => {
    window.history.replaceState({}, "", "/sign-in?next=%2Fjobs%2Fjob-1");
    signInWithGoogle.mockRejectedValueOnce(Object.assign(new Error("Google sign-in was blocked here."), { code: "auth/popup-blocked" }));
    render(<Login />);
    const google = screen.getByRole("button", { name: "Continue with Google" });
    await waitFor(() => expect(google).toBeEnabled());
    fireEvent.click(google);
    expect(await screen.findByRole("button", { name: "Copy link" })).toBeInTheDocument();
    expect(screen.getByLabelText("Link to open in Safari or Chrome")).toHaveValue(`${window.location.origin}/jobs/job-1`);
  });
  it("shows the account layer's words after credential rejection and retains input", async () => {
    signIn.mockRejectedValueOnce(new Error("That email and password do not match an account."));
    render(<Login />); fillCredentials();
    fireEvent.click(screen.getByRole("button", { name: /^sign in$/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent("That email and password do not match an account.");
    expect(screen.getByLabelText("Your email")).toHaveValue("person@example.com");
    expect(screen.getByRole("button", { name: /^sign in$/i })).toBeEnabled();
  });
  it.each(["auth/user-not-found", "Firebase: Error (auth/internal-error)."])("never shows a raw sign-in error (%s)", async (raw) => {
    signIn.mockRejectedValueOnce(new Error(raw));
    render(<Login />); fillCredentials();
    fireEvent.click(screen.getByRole("button", { name: /^sign in$/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent("We could not sign you in. Please try again.");
  });
  it("disables both authentication actions while a request is pending", async () => {
    let finish!: () => void;
    signIn.mockImplementationOnce(() => new Promise<void>((resolve) => { finish = resolve; }));
    render(<Login />); fillCredentials();
    fireEvent.click(screen.getByRole("button", { name: /^sign in$/i }));
    expect(screen.getByRole("button", { name: /Signing in/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Continue with Google" })).toBeDisabled();
    finish();
    await waitFor(() => expect(screen.getByRole("button", { name: /^sign in$/i })).toBeEnabled());
  });

  // S2-4, X2-5 (owner-approved, 2026-11-30): one box for any address. The server sends an approved company's address its
  // sign-in link and an address with jobs its "Your jobs" email (both when both); the page shows the server's one answer.
  it("keeps the regular sign-in action distinct from fleet access", async () => {
    const request = vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ message: "Check your inbox." }));
    render(<Login />);
    expect(screen.getByRole("button", { name: /Email me a link/i })).toBeVisible();
    fireEvent.change(screen.getByLabelText("Your email"), { target: { value: "owner@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Email my fleet sign-in link" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Check your inbox."));
    expect(request).toHaveBeenCalledWith("/api/robot-team-access/email-link", expect.objectContaining({
      body: JSON.stringify({ email: "owner@example.com", fleet: true })
    }));
    request.mockRestore();
  });

  it("emails a link for any address through one ask, and shows the server's one answer", async () => {
    const message = "If that address has a Fullshift account, an application or jobs, we've emailed it a link. Check your inbox.";
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ ok: true, message }), { status: 202 }));
    render(<Login />);
    fireEvent.click(screen.getByRole("button", { name: "Email me a link" }));
    expect(screen.getByText("Enter your email.")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("Your email"), { target: { value: " site.owner@example.com " } });
    fireEvent.click(screen.getByRole("button", { name: "Email me a link" }));
    // The box's status is a live region from the start (Bench, 2026-12-11), so the answer is waited for in it.
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(message));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith("/api/robot-team-access/email-link", expect.objectContaining({ method: "POST",
      body: JSON.stringify({ email: "site.owner@example.com" }) }));
    expect(signIn).not.toHaveBeenCalled();
    fetchMock.mockRestore();
  });
  it("says the server's limit in its own words, the same for any address", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ code: "rate_limited",
      error: "Too many tries in a short time. Wait a minute and try again." }), { status: 429 }));
    render(<Login />);
    fireEvent.change(screen.getByLabelText("Your email"), { target: { value: "team@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Email me a link" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Too many tries in a short time. Wait a minute and try again.");
    fetchMock.mockRestore();
  });
  it("says a dropped connection in the site's words, not the browser's", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Failed to fetch"));
    render(<Login />);
    fireEvent.change(screen.getByLabelText("Your email"), { target: { value: "team@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Email me a link" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The link could not be sent. Try again.");
    expect(document.body).not.toHaveTextContent("Failed to fetch");
    fetchMock.mockRestore();
  });
  it("points the quiet line at the one box: its link focuses the email field", async () => {
    render(<Login />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Continue with Google" })).toBeEnabled());
    fireEvent.click(screen.getByRole("link", { name: "Enter your email at the top" }));
    expect(screen.getByLabelText("Your email")).toHaveFocus();
  });
  // Outreach gap 1 (2026-11-27): a mail scanner loads the page and runs its scripts but presses nothing.
  it("takes an emailed sign-in link out of the address bar on load and spends nothing until the press", async () => {
    const assign = vi.spyOn(window.location, "replace").mockImplementation(() => undefined);
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ customToken: "custom", returnTo: "/jobs/job-1" }), { status: 200 }));
    customSignIn.mockReset();
    window.history.replaceState({}, "", "/sign-in?link=signed-link");
    render(<StrictMode><Login /></StrictMode>);
    expect(window.location.search).toBe("");
    expect(await screen.findByRole("button", { name: "Sign in with this link" })).toBeEnabled();
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 50)); });
    expect(fetchMock.mock.calls.some(([path]) => String(path).includes("/sign-in-link/redeem"))).toBe(false);
    expect(customSignIn).not.toHaveBeenCalled();
    expect(assign).not.toHaveBeenCalled();
    fetchMock.mockRestore(); assign.mockRestore();
  });
  it("spends an emailed sign-in link on the press, takes it out of the address bar and signs the account in", async () => {
    const assign = vi.spyOn(window.location, "replace").mockImplementation(() => undefined);
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ customToken: "custom", returnTo: "/jobs/job-1" }), { status: 200 }));
    customSignIn.mockResolvedValue({ user: { uid: "u1" } });
    window.history.replaceState({}, "", "/sign-in?link=signed-link");
    render(<Login />);
    expect(window.location.search).toBe("");
    fireEvent.click(screen.getByRole("button", { name: "Sign in with this link" }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/jobs/job-1"));
    expect(fetchMock).toHaveBeenCalledWith("/api/robot-team-access/sign-in-link/redeem", expect.objectContaining({ body: JSON.stringify({ link: "signed-link" }) }));
    expect(customSignIn).toHaveBeenCalledWith({ fixture: true }, "custom");
    fetchMock.mockRestore(); assign.mockRestore();
  });
  it("after a link sign-in, goes to the job the company was opening in this tab and clears it", async () => {
    const assign = vi.spyOn(window.location, "replace").mockImplementation(() => undefined);
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ customToken: "custom", returnTo: "/jobs/job-1" }), { status: 200 }));
    customSignIn.mockResolvedValue({ user: { uid: "u1" } });
    sessionStorage.setItem("redirectAfterAuth", "/jobs/job-2");
    window.history.replaceState({}, "", "/sign-in?link=signed-link");
    render(<Login />);
    fireEvent.click(screen.getByRole("button", { name: "Sign in with this link" }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/jobs/job-2"));
    expect(sessionStorage.getItem("redirectAfterAuth")).toBeNull();
    fetchMock.mockRestore(); assign.mockRestore();
  });
  it("says a spent or expired link no longer works", async () => {
    // The server's refusal of a spent link carries its code (`companySignInLink.ts`: 403 sign_in_link_invalid).
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({
      error: "This sign-in link no longer works. Ask for a new one on this page.", code: "sign_in_link_invalid" }), { status: 403 }));
    customSignIn.mockReset();
    window.history.replaceState({}, "", "/sign-in?link=spent");
    render(<Login />);
    fireEvent.click(screen.getByRole("button", { name: "Sign in with this link" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("This sign-in link no longer works. Ask for a new one on this page.");
    expect(customSignIn).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Sign in with this link" })).toBeNull();
    fetchMock.mockRestore();
  });
  // Review, 2026-11-27: a 503 says "Try again shortly"; the link is out of the address bar, so dropping it would send the
  // company back to its email. Only the server's sign_in_link_invalid lets it go.
  it("keeps the link after a 503 or a lost connection, so a second press can spend it", async () => {
    const assign = vi.spyOn(window.location, "replace").mockImplementation(() => undefined);
    const fetchMock = vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(new Response(JSON.stringify({ error: "Sign-in is temporarily unavailable. Try again shortly.",
        code: "sign_in_link_unavailable" }), { status: 503 }))
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(new Response(JSON.stringify({ customToken: "custom", returnTo: "/jobs/job-1" }), { status: 200 }));
    customSignIn.mockReset();
    customSignIn.mockResolvedValue({ user: { uid: "u1" } });
    window.history.replaceState({}, "", "/sign-in?link=signed-link");
    render(<Login />);
    fireEvent.click(screen.getByRole("button", { name: "Sign in with this link" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Sign-in is temporarily unavailable. Try again shortly.");
    await waitFor(() => expect(screen.getByRole("button", { name: "Sign in with this link" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Sign in with this link" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole("alert")).toHaveTextContent("Sign-in is temporarily unavailable. Try again shortly.");
    await waitFor(() => expect(screen.getByRole("button", { name: "Sign in with this link" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Sign in with this link" }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/jobs/job-1"));
    expect(fetchMock.mock.calls.every(([, init]) => (init as RequestInit).body === JSON.stringify({ link: "signed-link" }))).toBe(true);
    fetchMock.mockRestore(); assign.mockRestore();
  });
  // C-1 (owner-approved, 2026-11-30): a deployment company's account has no password, so the page leads with the
  // emailed link; S2-4 and X2-5 (owner-approved, 2026-11-30): for any address, "Your email" and "Email me a link" first,
  // the password and Google below, under a quiet line.
  it("leads with one box, Your email and Email me a link; the password and Google sit below under a quiet line", async () => {
    render(<Login />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Continue with Google" })).toBeEnabled());
    const emailField = screen.getByLabelText("Your email");
    const linkButton = screen.getByRole("button", { name: "Email me a link" });
    // The one box is the page's first form.
    expect(document.querySelector("form")).toBe(screen.getByRole("form", { name: "Email me a link" }));
    expect(screen.queryByRole("button", { name: "Email me a sign-in link" })).toBeNull();
    const other = screen.getByRole("heading", { name: "Sign in with a password or Google" });
    // Tree order, read from the page's own elements.
    const order = Array.from(document.body.querySelectorAll("*"));
    const after = (first: Element, second: Element) => order.indexOf(first) >= 0 && order.indexOf(first) < order.indexOf(second);
    expect(linkButton).toHaveClass("auth-primary");
    expect(after(emailField, linkButton)).toBe(true);
    expect(after(linkButton, other)).toBe(true);
    for (const below of [screen.getByRole("button", { name: "Continue with Google" }), screen.getByLabelText("Password"),
      screen.getByRole("button", { name: /^sign in$/i })]) expect(after(other, below)).toBe(true);
    // One email field for both ways: the password form reads the same address.
    expect(screen.getAllByLabelText("Your email")).toHaveLength(1);
    expect(document.querySelectorAll('input[type="email"]:not([hidden])')).toHaveLength(1);
    // The password and its Sign in sit in Bench's "Use a password" row, which opens in place (2026-12-11).
    const fold = screen.getByText("Use a password").closest("details")!;
    expect(fold).not.toHaveAttribute("open");
    expect(fold).toContainElement(screen.getByLabelText("Password"));
    expect(fold).toContainElement(screen.getByRole("button", { name: /^sign in$/i }));
    expect(after(screen.getByRole("button", { name: "Continue with Google" }), fold)).toBe(true);
    expect(screen.queryByText("Deployment company? Enter your email above.")).toBeNull();
  });
  it("after a refused password, points to the emailed link in the same words for any address, and sends it in one press", async () => {
    const message = "If that address has a Fullshift account, an application or jobs, we've emailed it a link. Check your inbox.";
    signIn.mockRejectedValue(new Error("That email and password do not match an account."));
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ ok: true, message }), { status: 202 }));
    render(<Login />); fillCredentials();
    fireEvent.click(screen.getByRole("button", { name: /^sign in$/i }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("That email and password do not match an account.");
    expect(alert).toHaveTextContent("A deployment company signs in with an emailed link, not a password.");
    // The same one ask as the box at the top (S2-4): a site that tried a password gets its "Your jobs" email too.
    fireEvent.click(within(alert).getByRole("button", { name: "Email me a sign-in link instead" }));
    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("/api/robot-team-access/email-link", expect.objectContaining({ method: "POST",
      body: JSON.stringify({ email: "person@example.com" }) }));
    // Another address, the same words: nothing tells whether an account exists or has a password.
    fireEvent.change(screen.getByLabelText("Your email"), { target: { value: "nobody@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: /^sign in$/i }));
    await waitFor(() => expect(signIn).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole("alert")).toHaveTextContent("A deployment company signs in with an emailed link, not a password.");
    fetchMock.mockRestore();
  });
  // C-3 (owner-approved, 2026-11-30): a link asked for on the way to a job opens that job, on any device.
  it("asks for a link that opens the job the page was opened for", async () => {
    window.history.replaceState({}, "", "/sign-in?next=%2Fjobs%2Fjob-1");
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ ok: true, message: "Sent." }), { status: 202 }));
    render(<Login />);
    fireEvent.change(screen.getByLabelText("Your email"), { target: { value: "team@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Email me a link" }));
    expect(await screen.findByText("Sent.")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("/api/robot-team-access/email-link", expect.objectContaining({
      body: JSON.stringify({ email: "team@example.com", next: "/jobs/job-1" }) }));
    fetchMock.mockRestore();
  });
  // Outreach gap 1 (2026-11-27): the approval email's "Find jobs" link goes through sign-in.
  it("sends a company already signed in straight to Find jobs from the emailed link, and shows the form otherwise", async () => {
    const replace = vi.spyOn(window.location, "replace").mockImplementation(() => undefined);
    window.history.replaceState({}, "", "/sign-in?next=%2Fcontact%2Frobot-team");
    const signedOut = render(<Login />);
    expect(screen.getByRole("link", { name: "Request access" })).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
    signedOut.unmount();
    account.currentUser = { uid: "u1" };
    render(<Login />);
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/contact/robot-team"));
    replace.mockRestore();
  });
});

// A sign-in that answers by itself (slow to come, or made in another tab) goes back to the page that was asked for.
describe("an account that turns up without a press", () => {
  const replace = () => vi.spyOn(window.location, "replace").mockImplementation(() => undefined);

  it("returns to the page saved on the way here", async () => {
    const spy = replace();
    window.sessionStorage.setItem("redirectAfterAuth", "/settings/deployment-offer?offer=2");
    const view = render(<Login />);
    expect(spy).not.toHaveBeenCalled();
    account.currentUser = { uid: "u1" };
    view.rerender(<Login />);
    await waitFor(() => expect(spy).toHaveBeenCalledWith("/settings/deployment-offer?offer=2"));
    expect(window.sessionStorage.getItem("redirectAfterAuth")).toBeNull();
    spy.mockRestore();
  });

  it("stays when no page was saved, for someone who opened this page to change account", async () => {
    const spy = replace();
    account.currentUser = { uid: "u1" };
    render(<Login />);
    await waitFor(() => expect(screen.getByRole("button", { name: "Continue with Google" })).toBeEnabled());
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it("leaves a sign-in pressed here to the account layer", async () => {
    const spy = replace();
    window.sessionStorage.setItem("redirectAfterAuth", "/app");
    const view = render(<Login />);
    fillCredentials();
    fireEvent.click(screen.getByRole("button", { name: /^sign in$/i }));
    await waitFor(() => expect(signIn).toHaveBeenCalled());
    account.currentUser = { uid: "u1" };
    view.rerender(<Login />);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});


// The sign-in page is prerendered without its address's parameters, and reads them after its first draw.
describe("parameters on the prerendered page", () => {
  it.each([["?fleet=1", "Sign in to Fleet"], ["?link=abc.def", "Sign in with this link"], ["?next=%2Fjobs%2Fjob-1", "New deployment company?"]])(
    "hydrates %s without a recoverable error", async (search, shown) => {
      const container = document.createElement("div");
      container.innerHTML = renderToString(<Login />);
      document.body.append(container);
      window.history.replaceState({}, "", `/sign-in${search}`);
      const errors = vi.fn();
      let root!: ReturnType<typeof hydrateRoot>;
      await act(async () => { root = hydrateRoot(container, <Login />, { onRecoverableError: errors }); });
      expect(errors).not.toHaveBeenCalled();
      expect(container).toHaveTextContent(shown);
      await act(async () => root.unmount());
      container.remove();
    });

  it("offers on the Fleet sign-in only what leads to Fleet", async () => {
    window.history.replaceState({}, "", "/sign-in?fleet=1");
    render(<Login />);
    expect(await screen.findByRole("heading", { level: 1, name: "Sign in to Fleet" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Continue with Google" })).toBeNull();
    expect(screen.queryByText("Use a password")).toBeNull();
    expect(screen.queryByText(/^Lost your job link\?/)).toBeNull();
    expect(screen.getByRole("button", { name: "Email me a link" })).toBeInTheDocument();
  });
});
