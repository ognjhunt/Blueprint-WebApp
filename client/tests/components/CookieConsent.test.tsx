// @vitest-environment jsdom
/**
 * The website stores only what it needs to work, which needs no consent, so no
 * banner appears on a first visit. Cookie settings still open from the footer
 * link and the Privacy Policy, and say plainly that only essential storage is used.
 */
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { CookieConsent, openCookieSettings } from "@/components/CookieConsent";

beforeEach(() => {
  window.localStorage.clear();
  vi.useFakeTimers();
});

afterEach(() => {
  vi.runOnlyPendingTimers();
  vi.useRealTimers();
});

function renderAndElapse() {
  render(<CookieConsent />);
  act(() => {
    vi.advanceTimersByTime(3000);
  });
}

describe("cookie settings", () => {
  it("shows no banner on a first visit", () => {
    window.history.pushState({}, "", "/");
    renderAndElapse();
    expect(screen.queryByRole("dialog", { name: "Cookie preferences" })).not.toBeInTheDocument();
  });

  it("opens from cookie settings, says only essential storage is used and offers no choice", () => {
    window.history.pushState({}, "", "/privacy");
    renderAndElapse();
    act(() => openCookieSettings());
    const panel = screen.getByRole("dialog", { name: "Cookie preferences" });
    expect(panel).toHaveTextContent(/only essential cookies and browser storage/);
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Accept|Reject|Save/ })).not.toBeInTheDocument();
    // The Privacy Policy (byte-pinned) describes optional analytics and marketing cookies; the panel says none is in use
    // (site audit, 2026-12-17), so the two do not contradict each other.
    expect(panel).toHaveTextContent("Our Privacy Policy describes optional analytics and marketing cookies; none are in use, and we would ask here before turning any on.");
    fireEvent.click(screen.getByRole("button", { name: "Close cookie settings" }));
    expect(screen.queryByRole("dialog", { name: "Cookie preferences" })).not.toBeInTheDocument();
    expect(window.localStorage.length).toBe(0);
  });
});

describe("enabled optional measurement", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("does not offer an inactive Pixel when only the ID remains in a disabled build", () => {
    vi.stubEnv("VITE_FULLSHIFT_ANALYTICS", "off");
    vi.stubEnv("VITE_META_PIXEL_ID", "12345678");
    window.history.pushState({}, "", "/");
    renderAndElapse();
    act(() => openCookieSettings());
    expect(screen.queryByRole("checkbox", { name: /Meta advertising/ })).not.toBeInTheDocument();
  });

  it("offers independent choices and shows replay only with its deployment flag", () => {
    vi.stubEnv("VITE_FULLSHIFT_ANALYTICS", "on");
    vi.stubEnv("VITE_META_PIXEL_ID", "12345678");
    vi.stubEnv("VITE_FULLSHIFT_REPLAY", "on");
    window.history.pushState({}, "", "/post");
    renderAndElapse();
    fireEvent.click(screen.getByRole("button", { name: "Choose settings" }));
    const analytics = screen.getByRole("checkbox", { name: /Website analytics/ });
    const marketing = screen.getByRole("checkbox", { name: /Meta advertising/ });
    const replay = screen.getByRole("checkbox", { name: /Interaction replay/ });
    expect(analytics).not.toBeChecked();
    expect(marketing).not.toBeChecked();
    expect(replay).toBeDisabled();
    fireEvent.click(analytics);
    expect(replay).toBeEnabled();
    expect(replay).not.toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Save preferences" }));
    expect(screen.queryByRole("complementary", { name: "Optional cookies" })).not.toBeInTheDocument();
    act(() => openCookieSettings());
    expect(screen.getByRole("checkbox", { name: /Website analytics/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /Meta advertising/ })).not.toBeChecked();
  });

  it("keeps private routes free of a banner and hides disabled products", () => {
    vi.stubEnv("VITE_FULLSHIFT_ANALYTICS", "on");
    window.history.pushState({}, "", "/your-jobs/private-token");
    renderAndElapse();
    expect(screen.queryByRole("button", { name: "Choose settings" })).not.toBeInTheDocument();
    act(() => openCookieSettings());
    expect(screen.queryByRole("checkbox", { name: /Interaction replay|Meta advertising/ })).not.toBeInTheDocument();
  });
});
