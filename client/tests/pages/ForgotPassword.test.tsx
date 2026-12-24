import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import ForgotPassword from "@/pages/ForgotPassword";
const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: any) => ({...headers, "X-CSRF-Token":"test-csrf"}) }));
beforeEach(() => {request.mockReset().mockResolvedValue({ok:true}); vi.stubGlobal("fetch", request);});
async function submit() {
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "person@example.com" } });
  fireEvent.click(screen.getByRole("button", { name: "Send reset link" }));
  await screen.findByRole("heading", { name: "Check your email" });
}
describe("branded password reset request", () => {
  it("uses the CSRF-protected branded email endpoint and offers sign-in", async () => {
    render(<ForgotPassword />); await submit();
    expect(request).toHaveBeenCalledWith("/api/password-reset", {method:"POST",credentials:"include",headers:{"Content-Type":"application/json","X-CSRF-Token":"test-csrf"},body:JSON.stringify({email:"person@example.com"})});
    expect(screen.getByRole("link", { name: "Return to sign in" })).toHaveAttribute("href", "/sign-in");
  });
  // Owner, 2026-12-01: no line under the heading that only restates the one field and its button.
  it("has no line under its heading", () => {
    render(<ForgotPassword />);
    expect(screen.getByRole("heading", { level: 1, name: "Reset your password" })).toBeInTheDocument();
    expect(screen.queryByText("Enter your email to request a reset link.")).toBeNull();
  });
  // The server answers 202 alike for a known and an unknown account, so only that answer is confirmed.
  it("keeps the same confirmation for an unknown account", async () => {
    request.mockResolvedValueOnce({ ok: true, status: 202, json: async () => ({ ok: true }) });
    render(<ForgotPassword />); await submit();
    expect(screen.getByRole("status")).toHaveTextContent("If an account exists");
  });

  async function refused(address = "person@example.com") {
    render(<ForgotPassword />);
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: address } });
    fireEvent.click(screen.getByRole("button", { name: "Send reset link" }));
    const alert = await screen.findByRole("alert");
    expect(screen.queryByRole("heading", { name: "Check your email" })).toBeNull();
    expect(screen.getByLabelText("Email")).toHaveValue(address);
    return alert;
  }
  const notSent = "We could not send that just now. Check your connection and try again.";

  it("says so when the request never left", async () => {
    request.mockRejectedValueOnce(new Error("provider unavailable"));
    expect(await refused()).toHaveTextContent(notSent);
    expect(screen.queryByText(/provider unavailable/)).not.toBeInTheDocument();
    // The next press clears the line and can succeed.
    fireEvent.click(screen.getByRole("button", { name: "Send reset link" }));
    await screen.findByRole("heading", { name: "Check your email" });
  });

  it.each([
    [400, "Enter a valid email address."],
    [403, "This page needs a refresh. Reload it and try again. If it keeps happening, allow cookies for this site."],
    [429, "Too many tries in a short time. Please wait a few minutes and try again."],
  ])("shows the server's sentence on %i", async (status, error) => {
    request.mockResolvedValueOnce({ ok: false, status, json: async () => ({ error }) });
    expect(await refused()).toHaveTextContent(error);
  });

  it("says it was not sent on a server error", async () => {
    request.mockResolvedValueOnce({ ok: false, status: 503, json: async () => { throw new Error("not json"); } });
    expect(await refused()).toHaveTextContent(notSent);
  });

  it("catches an address with no ending before sending anything", async () => {
    expect(await refused("owner@acme")).toHaveTextContent("Check your email address.");
    expect(request).not.toHaveBeenCalled();
  });
});
