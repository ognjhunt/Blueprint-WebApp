import type { User } from "firebase/auth";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { sendAccountVerification } from "@/lib/accountAuth";

const getIdToken = vi.fn(async () => "sample-token");
const user = { getIdToken, email: "site@example.com" } as unknown as User;
const post = vi.fn(async (_address: string, _options: RequestInit) => Response.json({ ok: true }));
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) =>
  ({ ...headers, "X-CSRF-Token": "csrf-fixture" }) }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", post);
});
afterEach(() => { vi.unstubAllGlobals(); });

describe("verification requests", () => {
  it.each([undefined, "/claim/sample.token?auto=1", "/contact/robot-team?claim=test#job-3", "/jobs/box-2"])(
    "uses the supplied user and sends just the return path %s", async path => {
      await sendAccountVerification(user, path && window.location.origin + path);
      expect(getIdToken).toHaveBeenCalledOnce();
      expect(post).toHaveBeenCalledOnce();
      expect(post).toHaveBeenCalledWith("/api/workspace/verification-email", expect.objectContaining({
        method: "POST", credentials: "include", body: JSON.stringify(path ? { returnTo: path } : {}),
        headers: expect.objectContaining({ Authorization: "Bearer sample-token", "X-CSRF-Token": "csrf-fixture" }),
      }));
    });
  it.each(["https://elsewhere.example/jobs/abc", "//elsewhere.example/contact/robot-team"])(
    "refuses a foreign return address without getting a token", async address => {
      await expect(sendAccountVerification(user, address)).rejects.toThrow();
      expect(post).not.toHaveBeenCalled();
      expect(getIdToken).not.toHaveBeenCalled();
    });
  it("reports a refused delivery and never falls back to a second mail service", async () => {
    post.mockResolvedValueOnce(Response.json({ error: "Please try again." }, { status: 503 }));
    await expect(sendAccountVerification(user)).rejects.toThrow("Please try again.");
    expect(post).toHaveBeenCalledOnce();
  });
});
