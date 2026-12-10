import type { Page } from "@playwright/test";

// The site's web fonts are self-hosted (client/index.html, client/src/index.css), so a page makes no font request to
// another host and the CSP no longer allows one. This stays as a guard: a request to Google Fonts, should one ever
// come back, is answered empty at once instead of making a browser check wait on a third party.
export async function mockExternalFonts({ page }: { page: Page }): Promise<void> {
  await page.route("https://fonts.googleapis.com/**", route => route.fulfill({ contentType: "text/css", body: "" }));
  await page.route("https://fonts.gstatic.com/**", route => route.fulfill({ body: "" }));
}
