import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor, cleanup, within } from "@testing-library/react";
import BusinessSignUpFlow from "@/pages/RobotTeamSignUpFlow";
import { PRIVACY_VERSION, TERMS_VERSION } from "@/lib/legalAcceptance";
const mocks = vi.hoisted(() => ({ invitation: vi.fn(), google: vi.fn(), custom: vi.fn(), verify: vi.fn(), workspace: vi.fn(), assign: vi.fn() }));
vi.mock("@/lib/accountInvitation", async (importOriginal) => ({ ...await importOriginal<typeof import("@/lib/accountInvitation")>(), invitationRequest: mocks.invitation }));
vi.mock("firebase/auth", () => ({ signInWithCustomToken: mocks.custom }));
vi.mock("@/lib/accountAuth", () => ({ sendAccountVerification: mocks.verify }));
vi.mock("@/lib/firebase", () => ({ auth: {}, signInWithGoogle: mocks.google }));
vi.mock("@/lib/workspaceRequest", () => ({ workspaceRequest: mocks.workspace, WorkspaceRequestError: class extends Error {} }));
const user = { uid: "new-user", email: "team@example.com", displayName: "Team", emailVerified: false };
const invitation = { email: user.email, name: "Team", organization: "Robot Co", workspaceType: "robot_team", returnTo: "/contact/robot-team" };
async function openInvitation() { window.history.replaceState({}, "", "/signup/business?invitation=signed-invitation"); render(<BusinessSignUpFlow />); await screen.findByRole("heading", { name: "Create your account" }); }
beforeEach(() => {
  cleanup(); vi.clearAllMocks(); window.history.replaceState({}, "", "/signup/business");
  vi.spyOn(window.location, "assign").mockImplementation(mocks.assign);
  mocks.invitation.mockImplementation(async (path: string) => path === "inspect" ? invitation : { customToken: "server-created-session" });
  mocks.custom.mockResolvedValue({ user }); mocks.google.mockResolvedValue({ ...user, emailVerified: true });
  mocks.workspace.mockResolvedValue({ ok: true }); mocks.verify.mockResolvedValue(undefined);
});
describe("invitation-only account creation", () => {
  it("brings an unverified account back to the original job using its prefilled details", async () => {
    mocks.invitation.mockImplementation(async (path: string) => path === "inspect" ? { ...invitation, returnTo: "/jobs/carton-job" } : { customToken: "server-created-session" });
    await openInvitation();
    fireEvent.click(screen.getByRole("button", { name: "Accept and see jobs" }));
    await waitFor(() => expect(mocks.assign).toHaveBeenCalledWith("/jobs/carton-job"));
    expect(mocks.verify).toHaveBeenCalledWith(user, `${window.location.origin}/jobs/carton-job`);
    expect(mocks.workspace).toHaveBeenCalledWith(user, "/setup", "POST", { name: "Team", organization: "Robot Co",
      workspaceType: "robot_team", acceptedTerms: true, termsVersion: TERMS_VERSION, privacyVersion: PRIVACY_VERSION });
  });
  it("shows the company and the email, with name and company filled in and editable, one button and no box", async () => {
    await openInvitation();
    expect(screen.getByText("Robot Co")).toBeVisible();
    expect(screen.getByLabelText("Work email")).toHaveValue(user.email);
    expect(screen.getByLabelText("Your name")).toHaveValue("Team");
    expect(screen.getByLabelText("Company")).toHaveValue("Robot Co");
    expect(screen.queryByLabelText("Password")).not.toBeInTheDocument();
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    const statement = screen.getByText(/By pressing/);
    expect(statement).toHaveTextContent("By pressing Accept and see jobs or Continue with Google, you agree to the Terms and Privacy Policy and confirm you are authorized to create this company’s account.");
    expect(statement.querySelector('a[href="/terms"]')).not.toBeNull(); expect(statement.querySelector('a[href="/privacy"]')).not.toBeNull();
    expect(screen.getByRole("button", { name: "Accept and see jobs" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Continue with Google" })).toBeVisible();
    expect(screen.queryByText(/Fullshift updates/)).not.toBeInTheDocument();
  });
  it("sends the edited name and company with the same recorded Terms versions", async () => {
    await openInvitation();
    fireEvent.change(screen.getByLabelText("Your name"), { target: { value: "Ada Lee" } });
    fireEvent.change(screen.getByLabelText("Company"), { target: { value: "Robot Company Inc" } });
    fireEvent.click(screen.getByRole("button", { name: "Accept and see jobs" }));
    await waitFor(() => expect(mocks.assign).toHaveBeenCalledWith("/contact/robot-team"));
    expect(mocks.workspace).toHaveBeenCalledWith(user, "/setup", "POST", { name: "Ada Lee", organization: "Robot Company Inc",
      workspaceType: "robot_team", acceptedTerms: true, termsVersion: TERMS_VERSION, privacyVersion: PRIVACY_VERSION });
  });
  it("keeps a listing's claim key on its link to the application (owner, 2026-12-16)", async () => {
    window.history.replaceState({}, "", "/signup/business?claim=dyna-robotics");
    render(<BusinessSignUpFlow />);
    await waitFor(() => expect(screen.getByRole("link", { name: "Request access" }))
      .toHaveAttribute("href", "/jobs?claim=dyna-robotics#partner-application"));
    window.history.replaceState({}, "", "/");
  });
  it("offers public intake without credentials or Google signup", () => {
    render(<BusinessSignUpFlow />);
    expect(screen.getByRole("heading", { name: "Access by invitation" })).toBeVisible();
    // In the page itself: the public header around it has its own (Bench, 2026-12-11).
    expect(within(screen.getByRole("main")).getByRole("link", { name: "Check my job" })).toHaveAttribute("href", "/post");
    expect(screen.getByRole("link", { name: "Request access" })).toHaveAttribute("href", "/jobs#partner-application");
    expect(screen.getByText("Deployment companies request access first.")).toBeVisible();
    expect(screen.queryByLabelText("Password")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Continue with Google" })).not.toBeInTheDocument();
    expect(mocks.invitation).not.toHaveBeenCalled();
  });
  it("keeps malformed/expired invitations out of the credential form, and offers one press for a new link", async () => {
    mocks.invitation.mockImplementation(async (path: string) => {
      if (path === "renew") return { ok: true, message: "If the address on this invitation is still approved, check its inbox for a new link." };
      throw new Error("This invitation link no longer works. Use the link on this page to get a new one.");
    });
    window.history.replaceState({}, "", "/signup/business?invitation=invalid"); render(<BusinessSignUpFlow />);
    expect(await screen.findByRole("alert")).toHaveTextContent("This invitation link no longer works. Use the link on this page to get a new one.");
    expect(screen.queryByLabelText("Password")).not.toBeInTheDocument(); expect(mocks.custom).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Email me a new link" }));
    expect(await screen.findByRole("status")).toHaveTextContent("check its inbox for a new link");
    expect(mocks.invitation).toHaveBeenCalledWith("renew", "invalid");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Email me a new link" })).not.toBeInTheDocument();
  });
  it.each([
    ["a dropped connection", new TypeError("Failed to fetch")],
    ["a busy server", Object.assign(new Error("Account invitations are temporarily unavailable. Please try again."), { status: 503 })],
    ["the rate limit", Object.assign(new Error("We could not check your invitation. Please try again."), { status: 429 })],
  ])("keeps a good invitation good after %s: it says so and checks again on a press", async (_what, failure) => {
    mocks.invitation.mockRejectedValueOnce(failure);
    window.history.replaceState({}, "", "/signup/business?invitation=signed-invitation"); render(<BusinessSignUpFlow />);
    expect(await screen.findByRole("alert")).toHaveTextContent("We could not check your invitation. Try again.");
    expect(document.body).not.toHaveTextContent("Failed to fetch");
    expect(screen.queryByRole("button", { name: "Email me a new link" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    const heading = await screen.findByRole("heading", { name: "Create your account" });
    expect(heading).toHaveFocus();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(mocks.invitation).toHaveBeenLastCalledWith("inspect", "signed-invitation");
  });
  it("says a new link could not be sent in the site's words when the connection drops", async () => {
    mocks.invitation.mockImplementation(async (path: string) => {
      if (path === "renew") throw new TypeError("Failed to fetch");
      throw new Error("This invitation link no longer works. Use the link on this page to get a new one.");
    });
    window.history.replaceState({}, "", "/signup/business?invitation=invalid"); render(<BusinessSignUpFlow />);
    fireEvent.click(await screen.findByRole("button", { name: "Email me a new link" }));
    expect(await screen.findByText("The link could not be sent. Try again shortly.")).toBeVisible();
    expect(document.body).not.toHaveTextContent("Failed to fetch");
  });
  it("locks identity and team type to the server invitation despite query overrides", async () => {
    window.history.replaceState({}, "", "/signup/business?invitation=signed-invitation&buyerType=site_operator&email=attacker@example.com");
    render(<BusinessSignUpFlow />); await screen.findByRole("heading", { name: "Create your account" });
    expect(screen.getByLabelText("Work email")).toHaveValue(user.email); expect(screen.getByLabelText("Work email")).toHaveAttribute("readonly");
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
  });
  it("needs a name and a company before either authentication method", async () => {
    await openInvitation(); fireEvent.change(screen.getByLabelText("Company"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Accept and see jobs" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Enter your name and company.");
    fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));
    expect(mocks.invitation).toHaveBeenCalledTimes(1); expect(mocks.google).not.toHaveBeenCalled();
  });
  it("signs the invited address in with no password and lands in the job library without a second verification", async () => {
    // The server creates the invited account verified: the invitation was delivered to that address.
    const invited = { ...user, emailVerified: true };
    mocks.custom.mockResolvedValue({ user: invited });
    await openInvitation();
    fireEvent.click(screen.getByRole("button", { name: "Accept and see jobs" }));
    await waitFor(() => expect(mocks.assign).toHaveBeenCalledWith("/contact/robot-team"));
    expect(mocks.invitation).toHaveBeenCalledWith("redeem", "signed-invitation", { mode: "link", acceptedTerms: true });
    expect(mocks.custom).toHaveBeenCalledWith({}, "server-created-session");
    expect(mocks.workspace).toHaveBeenCalledWith(invited, "/setup", "POST", { name: "Team", organization: "Robot Co", workspaceType: "robot_team",
      acceptedTerms: true, termsVersion: TERMS_VERSION, privacyVersion: PRIVACY_VERSION });
    expect(mocks.verify).not.toHaveBeenCalled();
  });
  it("sends no one back to apply: the page without an invitation offers a new link to approved teams", () => {
    render(<BusinessSignUpFlow />);
    expect(screen.getByRole("link", { name: "get a new invitation link" })).toHaveAttribute("href", "/contact/robot-team#approved-team");
  });
  it("prepares only the invited Google identity and rejects a different Google email", async () => {
    mocks.google.mockResolvedValue({ ...user, email: "other@example.com", emailVerified: true });
    await openInvitation(); fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("email address on your Fullshift invitation");
    expect(mocks.invitation).toHaveBeenCalledWith("redeem", "signed-invitation", { mode: "google", acceptedTerms: true });
    expect(mocks.workspace).not.toHaveBeenCalled();
  });
  it("sends an address that already has an account to sign in, and replaces nothing", async () => {
    mocks.invitation.mockImplementation(async path => { if (path === "inspect") return invitation;
      throw Object.assign(new Error("An account already uses this email. Sign in to continue."), { code: "account_already_exists" }); });
    await openInvitation();
    fireEvent.click(screen.getByRole("button", { name: "Accept and see jobs" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("An account already uses this email. Sign in to continue.");
    expect(within(screen.getByRole("main")).getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/sign-in?next=%2Fcontact%2Frobot-team");
    // A used link is no dead end: a new link goes to the same address (a sign-in link, since the account exists).
    expect(screen.getByRole("button", { name: "Email me a new link" })).toBeVisible();
    expect(mocks.custom).not.toHaveBeenCalled(); expect(mocks.assign).not.toHaveBeenCalled();
  });
  it("shows a used invitation as an account that is ready: one press for a sign-in link, or Google, and no create form", async () => {
    mocks.invitation.mockImplementation(async (path: string) => path === "inspect" ? { ...invitation, accountExists: true }
      : { ok: true, message: "If the address on this invitation is still approved, check its inbox for a new link." });
    window.history.replaceState({}, "", "/signup/business?invitation=signed-invitation");
    render(<BusinessSignUpFlow />);
    expect(await screen.findByRole("heading", { name: "Your account is ready" })).toBeVisible();
    expect(screen.queryByLabelText("Your name")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Accept and see jobs" })).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continue with Google" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Email me a sign-in link" }));
    expect(await screen.findByRole("status")).toHaveTextContent("check its inbox");
    expect(mocks.invitation).toHaveBeenCalledWith("renew", "signed-invitation");
    expect(mocks.invitation.mock.calls.some(call => call[0] === "redeem")).toBe(false);
  });
  it("signs a used invitation in with Google, only as the invited address", async () => {
    mocks.invitation.mockImplementation(async (path: string) => path === "inspect" ? { ...invitation, accountExists: true } : {});
    window.history.replaceState({}, "", "/signup/business?invitation=signed-invitation");
    render(<BusinessSignUpFlow />);
    await screen.findByRole("heading", { name: "Your account is ready" });
    fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));
    await waitFor(() => expect(mocks.assign).toHaveBeenCalledWith("/contact/robot-team"));
    mocks.assign.mockClear();
    mocks.google.mockResolvedValue({ ...user, email: "other@example.com" });
    fireEvent.click(screen.getByRole("button", { name: "Continue with Google" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("email address on your Fullshift invitation");
    expect(mocks.assign).not.toHaveBeenCalled();
  });
  it("retains the created account across a workspace retry without replacing credentials", async () => {
    mocks.workspace.mockRejectedValueOnce(new Error("Try again"));
    await openInvitation();
    fireEvent.click(screen.getByRole("button", { name: "Accept and see jobs" })); await screen.findByRole("alert");
    fireEvent.click(screen.getByRole("button", { name: "Accept and see jobs" }));
    await waitFor(() => expect(mocks.assign).toHaveBeenCalled());
    expect(mocks.custom).toHaveBeenCalledTimes(1); expect(mocks.invitation.mock.calls.filter(call => call[0] === "redeem")).toHaveLength(1);
  });
});

// Measured layout shift (2026-12-12): while the invitation was checked the page showed its heading, "Already have an
// account? Sign in" and the footer; the checked page was then drawn above that line and pushed it and the footer down
// (0.1956 on a phone, 0.0705 on a laptop).
describe("while the invitation is checked", () => {
  const shell = () => document.querySelector(".auth-shell");
  function openWithCheckPending() {
    let answer: (value: unknown) => void = () => undefined;
    let refuse: (reason: unknown) => void = () => undefined;
    mocks.invitation.mockImplementation((path: string) => path === "inspect"
      ? new Promise((resolve, reject) => { answer = resolve; refuse = reject; }) : Promise.resolve({ ok: true, message: "" }));
    window.history.replaceState({}, "", "/signup/business?invitation=signed-invitation");
    render(<BusinessSignUpFlow />);
    return { answer: (value: unknown) => act(async () => { answer(value); }), refuse: (reason: unknown) => act(async () => { refuse(reason); }) };
  }

  it("holds a screen's height and shows only its heading, then draws the checked page as new elements in its place", async () => {
    const check = openWithCheckPending();
    const checking = screen.getByRole("heading", { level: 1, name: "Checking your invitation" });
    const held = shell();
    expect(held).toHaveClass("bare-site-held");
    // Only the heading: the sign-in line comes with the checked page, below it, instead of being pushed down by it.
    expect(screen.queryByText(/Already have an account\?/)).toBeNull();
    expect(within(screen.getByRole("main")).queryAllByRole("link")).toHaveLength(0);
    expect(held?.querySelector(".auth-content")?.children).toHaveLength(1);
    await check.answer(invitation);
    expect(await screen.findByRole("heading", { level: 1, name: "Create your account" })).toBeVisible();
    // A new element, not the checking heading grown into the page.
    expect(checking).not.toBeInTheDocument();
    expect(shell()).toBe(held);
    expect(held).toHaveClass("bare-site-held");
    expect(screen.getByText(/Already have an account\?/)).toBeVisible();
  });

  // "Your account is ready" and a link that no longer works are shorter than most screens: letting go of the hold there
  // would bring the footer up into view, itself a shift. The hold stays, so nothing moves on any of them.
  it("keeps the hold on the shorter pages the check can end in", async () => {
    let check = openWithCheckPending();
    await check.answer({ ...invitation, accountExists: true });
    expect(await screen.findByRole("heading", { level: 1, name: "Your account is ready" })).toBeVisible();
    expect(shell()).toHaveClass("bare-site-held");
    cleanup();
    check = openWithCheckPending();
    await check.refuse(new Error("This invitation link no longer works. Use the link on this page to get a new one."));
    expect(await screen.findByRole("heading", { level: 1, name: "Access by invitation" })).toBeVisible();
    expect(screen.getByRole("alert")).toHaveTextContent("This invitation link no longer works.");
    expect(shell()).toHaveClass("bare-site-held");
  });

  it("holds nothing on the page without an invitation, which checks nothing", () => {
    render(<BusinessSignUpFlow />);
    expect(screen.getByRole("heading", { level: 1, name: "Access by invitation" })).toBeVisible();
    expect(shell()).not.toHaveClass("bare-site-held");
    expect(screen.getByText(/Already have an account\?/)).toBeVisible();
  });
});
