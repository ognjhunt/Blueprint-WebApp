// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => headers }));
import { applyForEarlyAccess, jobLibrarySignInHref } from "@/lib/robotTeamAccess";

const APPLICATION = { partnerRole: "deployment" as const, name: "Alex", email: "alex@example.com", company: "Ultra", website: "https://ultra.tech" };
function sentBody() {
  const fetchMock = vi.fn(async () => new Response(JSON.stringify({ status: "applied" }), { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
  return () => JSON.parse(String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body));
}
afterEach(() => { vi.unstubAllGlobals(); window.history.replaceState(null, "", "/"); });

describe("where an application from a listing's claim link came from (owner, 2026-12-16)", () => {
  it("names the listing when the address carries no outside tag", async () => {
    window.history.replaceState(null, "", "/jobs?claim=ultra");
    const body = sentBody();
    await applyForEarlyAccess(APPLICATION, { fallbackRef: "companies-claim-ultra" });
    expect(body().arrivalSource).toEqual({ ref: "companies-claim-ultra" });
  });

  it("never replaces an outside tag", async () => {
    window.history.replaceState(null, "", "/jobs?claim=ultra&ref=newsletter");
    const body = sentBody();
    await applyForEarlyAccess(APPLICATION, { fallbackRef: "companies-claim-ultra" });
    expect(body().arrivalSource).toEqual({ ref: "newsletter" });
  });

  it("without a listing, sends no source of its own", async () => {
    window.history.replaceState(null, "", "/jobs");
    const body = sentBody();
    await applyForEarlyAccess(APPLICATION);
    expect(body().arrivalSource).toBeUndefined();
  });

  it("the sign-in link keeps the key only when given one", () => {
    expect(jobLibrarySignInHref("ultra")).toBe(`/sign-in?next=${encodeURIComponent("/contact/robot-team?claim=ultra")}`);
    expect(jobLibrarySignInHref()).toBe(`/sign-in?next=${encodeURIComponent("/contact/robot-team")}`);
  });
});
