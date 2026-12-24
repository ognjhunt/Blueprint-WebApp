// @vitest-environment jsdom
/**
 * What the server said of a film recorded in the page stays on the page (finding F7-7): a saved film that is held shows
 * the server's reason, as a held file upload does, never "Nothing is needed from you now". The recorder is stood in for.
 * TEST DATA ONLY.
 */
import { afterEach, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import SelfCaptureUpload from "@/pages/SelfCaptureUpload";

vi.mock("wouter", () => ({ useRoute: () => [true, { token: "tok-held" }], useLocation: () => ["/capture-upload/test", vi.fn()] }));
vi.mock("@/components/site/CaptureRecorder", () => ({ CaptureRecorder: (props: { onSaved?: (result: unknown) => void }) =>
  <button type="button" onClick={() => props.onSaved?.({ status: "held", message: "Held until permission is confirmed." })}>Finish</button> }));

afterEach(() => { vi.unstubAllGlobals(); window.history.replaceState(null, "", "/"); });

const PHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148";

it("shows the reason a recorded film is held", async () => {
  Object.defineProperty(window.navigator, "userAgent", { value: PHONE_UA, configurable: true });
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => ({ ok: true, json: async () =>
    String(input).endsWith("/api/self-capture/uploads/tok-held/status")
      ? { ok: true, state: "ready", captureReceived: false, uploadState: "not_received", accepts: ["mov", "mp4"], expiresAt: "2027-01-01T00:00:00.000Z" }
      : { ok: true, ready: false } })));
  render(<SelfCaptureUpload />);
  fireEvent.click(await screen.findByRole("button", { name: "Finish" }, { timeout: 10_000 }));
  expect(await screen.findByText("Held until permission is confirmed.")).toBeVisible();
});
