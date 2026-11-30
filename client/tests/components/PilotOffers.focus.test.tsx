import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PilotOffers } from "@/components/site/PilotOffers";
import type { SitePilotOffer, SitePilotOffers } from "@/lib/pilotOffers";

vi.mock("@/lib/csrf", () => ({ withCsrfHeader: async (headers: Record<string, string>) => ({ ...headers, "x-csrf-token": "t" }) }));

const REF = `p-${"d".repeat(32)}`;
const offer: SitePilotOffer = {
  offerRef: REF, company: { name: "North Robotics", website: "https://north.example" }, unknown: [],
  offer: { kinds: ["palletizing"], limits: { maxKg: 25, maxSide: null, minHours: null, states: ["TX"] },
    terms: { weeks: 6, sitePays: { kind: "nothing" }, siteProvides: ["floor_space"], earliestStart: "within_month", afterPilot: "per_task" } },
};
const pilot: SitePilotOffers = { offers: [offer], introductionStatementVersion: "introduction-request-2026-11-24" };

/**
 * The company's page over the site's job page is a modal dialog (`aria-modal="true"`), but Tab walked out of it to the job
 * page behind (stress test lane H, 2026-11-29: Tab x25 from the dialog's first control reached the page behind on the
 * third press). Tab and Shift+Tab now wrap inside the dialog.
 */
describe("the company's page over the job page keeps the keyboard inside it", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("wraps Tab from the last control to the first, and Shift+Tab from the first to the last", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ profile: { name: "North Robotics", website: "https://north.example",
      domainChecked: false, listed: false } }), { status: 200 })));
    render(<><button type="button">Behind the dialog</button><PilotOffers token="tok" pilot={pilot} /></>);
    fireEvent.click(screen.getByRole("button", { name: "North Robotics" }));
    const dialog = await screen.findByRole("dialog");
    const back = within(dialog).getByRole("button", { name: /Back to your job/ });
    await waitFor(() => expect(document.activeElement).toBe(back));
    const focusable = Array.from(dialog.querySelectorAll<HTMLElement>("a[href], button:not([disabled])"));
    const last = focusable[focusable.length - 1];
    expect(last).not.toBe(back);
    last.focus();
    const forward = fireEvent.keyDown(last, { key: "Tab" });
    expect(forward).toBe(false);
    expect(document.activeElement).toBe(back);
    const backward = fireEvent.keyDown(back, { key: "Tab", shiftKey: true });
    expect(backward).toBe(false);
    expect(document.activeElement).toBe(last);
  });
});

/**
 * "Request this deployment" is replaced by where the request stands (stress test lane H, 2026-11-29): the button the
 * keyboard was on went away and focus fell to the page's body. The line that replaces it now takes focus.
 */
describe("after Request this deployment, the keyboard is on the line that says where it stands", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("moves focus to the card's status line", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: true, requestedAtIso: "2026-11-29T10:00:00.000Z" }),
      { status: 200 })));
    render(<PilotOffers token="tok" pilot={pilot} />);
    const button = screen.getByRole("button", { name: "Request this deployment" });
    button.focus();
    fireEvent.click(button);
    const line = await screen.findByRole("status");
    expect(line).toHaveTextContent(/^Requested Nov 29, 2026/);
    await waitFor(() => expect(document.activeElement).toBe(line));
  });
});
