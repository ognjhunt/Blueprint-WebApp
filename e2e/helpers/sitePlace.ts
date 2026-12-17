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
    const resolved = page.waitForResponse(response => isDetails(new URL(response.url())));
    await page.getByRole("listbox", { name: "Location suggestions" }).getByRole("option").first().click();
    await resolved;
    await expect(field).toHaveValue(label);
  } finally {
    await page.unroute(isSuggestions, suggestions);
    await page.unroute(isDetails, details);
  }
}
