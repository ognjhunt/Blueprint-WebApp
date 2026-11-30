import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { JobCompanyResponses } from "@/components/site/SiteAnswer";

vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "X-CSRF-Token": "local-test" }) }));
beforeEach(() => { vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 200 }))); window.localStorage.clear(); });

/**
 * The applicants side by side are a box that scrolls sideways on a tablet (a 520 px table in a 512 px card), and nothing
 * in it could take focus, so a keyboard could not scroll it (stress test lane H, 2026-11-29; axe:
 * scrollable-region-focusable, serious). The box is now a named region the keyboard can reach.
 */
describe("the applicants side by side", () => {
  it("are a named region the keyboard can reach and scroll", () => {
    const activity = { interested: true, views: 2, sent: { count: 2, firstAtIso: "2026-11-29T10:00:00.000Z" }, introductions: { used: 0 }, entries: [
      { kind: "answered" as const, alias: "Company A", atIso: "2026-11-29T11:00:00.000Z", state: "interested" as const, canIntroduce: true },
      { kind: "answered" as const, alias: "Company B", atIso: "2026-11-29T12:00:00.000Z", state: "interested" as const, canIntroduce: true },
    ] };
    render(<JobCompanyResponses token="owner-token" sharing={{ state: "visible", sharedAtIso: "2026-11-29T09:00:00.000Z" }} activity={activity as never} />);
    const table = screen.getByRole("table", { name: "Compare applicants" });
    const box = table.parentElement!;
    expect(box).toHaveAttribute("tabindex", "0");
    expect(within(screen.getByRole("region", { name: "Compare applicants" })).getByRole("table")).toBe(table);
  });
});
