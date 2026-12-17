import { expect, type Page, type Route } from "@playwright/test";

/**
 * The site's address, picked from the start form's suggestions (owner, 2026-12-01: the form has no country select; the
 * country comes from a picked place; owner, 2026-12-02: typed text is read only when no provider answers for it,
 * `typedUsAddress`). Google's suggestions and its details for the pick are
 * answered in the browser with one synthetic place that reads exactly as typed, so a spec's address is the one posted.
 * By default the place reports its country alone, the United States, as a pick with no structured city or state: the
 * server then keeps the state a US address ends with, as it did for a typed place (`withTypedUsState`). Give `city` and
 * `state` to have the provider report them, and another `country` for a site outside the United States (the form then
 * shows "Save my job").
 */
export async function pickSitePlace(page: Page, address?: string,
  place: { country?: string; city?: string; state?: string } = {}) {
  const field = page.locator("#start-location");
  const label = (address ?? await field.inputValue()).trim();
  const isSuggestions = (url: URL) => url.pathname === "/api/location-autocomplete";
  const isDetails = (url: URL) => url.pathname === "/api/location-autocomplete/country";
  const suggestions = (route: Route) => route.fulfill({ json: { suggestions: [
    { label, placeId: "synthetic-site-place", mainText: label, secondaryText: "" }] } });
  const details = (route: Route) => route.fulfill({ json: { countryCode: place.country ?? "US", city: place.city ?? null,
    state: place.state ?? null } });
  await page.route(isSuggestions, suggestions);
  await page.route(isDetails, details);
  try {
    // Emptied first, so the same text typed again still asks for suggestions.
    await field.fill("");
    await field.fill(label);
    // DIAGNOSTIC (local only, not committed)
    const seen: string[] = []; const t0 = Date.now();
    const note = (text: string) => seen.push(`${Date.now() - t0}ms ${text}`);
    const lookup = (url: string) => { const u = new URL(url); return u.pathname.startsWith("/api/location-autocomplete") || /photon|googleapis/.test(u.hostname) ? `${u.hostname === "127.0.0.1" ? "" : u.hostname}${u.pathname}` : null; };
    const onRequest = (r: any) => { const p = lookup(r.url()); if (p) note(`request ${p}`); };
    const onFailed = (r: any) => { const p = lookup(r.url()); if (p) note(`FAILED ${p} ${r.failure()?.errorText}`); };
    const onResponse = (r: any) => { const p = lookup(r.url()); if (p) note(`response ${p} ${r.status()}`); };
    const onConsole = (m: any) => { if (m.text().startsWith("DIAG")) note(m.text()); };
    page.on("request", onRequest); page.on("requestfailed", onFailed); page.on("response", onResponse); page.on("console", onConsole);
    await page.evaluate(() => {
      const field = document.getElementById("start-location");
      window.addEventListener("scroll", event => console.log("DIAG scroll y=" + window.scrollY + " target=" + ((event.target as any)?.id || (event.target as any)?.nodeName)), { capture: true, passive: true });
      field?.addEventListener("blur", () => console.log("DIAG blur active=" + (document.activeElement?.id || document.activeElement?.nodeName)));
      field?.addEventListener("focus", () => console.log("DIAG focus"));
      new MutationObserver(() => console.log("DIAG expanded=" + field?.getAttribute("aria-expanded") + " options=" + document.querySelectorAll('[role="option"]').length))
        .observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["aria-expanded"] });
    });
    note("filled, waiting for option");
    const resolved = page.waitForResponse(response => isDetails(new URL(response.url())));
    resolved.catch(() => undefined);
    try {
      await page.getByRole("listbox", { name: "Location suggestions" }).getByRole("option").first().click({ timeout: 20_000 });
      note("clicked");
      await Promise.race([resolved, new Promise((_, reject) => setTimeout(() => reject(new Error("details response did not arrive in 20s")), 20_000))]);
      note("details arrived");
    } catch (error) {
      const state = await page.evaluate(() => ({ listbox: Boolean(document.querySelector('[role="listbox"]')), options: document.querySelectorAll('[role="option"]').length,
        value: (document.getElementById("start-location") as HTMLInputElement | null)?.value, expanded: document.getElementById("start-location")?.getAttribute("aria-expanded"),
        active: document.activeElement?.id || document.activeElement?.nodeName, scrollY: window.scrollY, hasFocus: document.hasFocus(), visibility: document.visibilityState })).catch(e => String(e));
      console.error("PICK-DIAG " + JSON.stringify({ error: String(error).slice(0, 400), state, seen }));
      throw error;
    } finally {
      page.off("request", onRequest); page.off("requestfailed", onFailed); page.off("response", onResponse); page.off("console", onConsole);
    }
    await expect(field).toHaveValue(label);
  } finally {
    await page.unroute(isSuggestions, suggestions);
    await page.unroute(isDetails, details);
  }
}
