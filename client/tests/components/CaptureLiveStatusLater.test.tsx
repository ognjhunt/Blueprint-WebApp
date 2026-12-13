// @vitest-environment jsdom
/**
 * The post form's live status line, with its code apart from the form's (`CaptureLiveStatusLater.tsx`): the form draws it
 * only on the screen after a job is saved. Fetched at idle by the page, it draws at once, as it did in the form's code;
 * drawn before its code is in, the rest of the saved screen is not held for it.
 */
import { render, screen } from "@testing-library/react";
import { Suspense } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const CAPTURE_URL = "https://tryblueprint.io/capture-upload/signed.token.value";
const fetchMock = vi.fn();

beforeEach(() => {
  vi.resetModules();
  fetchMock.mockReset().mockResolvedValue({ ok: true, json: async () => ({ scope: "owner", status: { headline: "Video received" } }) });
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("the saved screen's live status line", () => {
  it("draws at once with its props once the page has fetched its code", async () => {
    const { CaptureLiveStatus, loadCaptureLiveStatus } = await import("@/components/site/CaptureLiveStatusLater");
    await loadCaptureLiveStatus();
    render(<CaptureLiveStatus compact captureUrl={CAPTURE_URL} />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading job updates");
    expect(await screen.findByText("Video received")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("/api/site-task-brief/signed.token.value/status", expect.anything());
  });

  it("holds nothing else while its code is fetched, then draws itself", async () => {
    const { CaptureLiveStatus } = await import("@/components/site/CaptureLiveStatusLater");
    render(<Suspense fallback={<p>The whole page waits</p>}>
      <h1>Your job is saved.</h1>
      <CaptureLiveStatus compact captureUrl={CAPTURE_URL} />
    </Suspense>);
    expect(screen.getByRole("heading", { name: "Your job is saved." })).toBeInTheDocument();
    expect(screen.queryByText("The whole page waits")).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
    expect(await screen.findByText("Video received")).toBeInTheDocument();
  });
});
