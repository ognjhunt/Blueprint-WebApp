/*
 * The tab's stored values, for a browser set to block site data: there, touching `sessionStorage` throws. A read is then
 * nothing, and a write says it did not happen.
 */
export function readSession(key: string): string | null {
  try { return sessionStorage.getItem(key); } catch { return null; }
}
export function saveSession(key: string, value: string): boolean {
  try { sessionStorage.setItem(key, value); return true; } catch { return false; }
}
export function removeSession(key: string): void {
  try { sessionStorage.removeItem(key); } catch { /* Nothing was kept. */ }
}
export function siteDataBlocked(): boolean {
  try { sessionStorage.getItem("redirectAfterAuth"); return false; } catch { return true; }
}
export const SITE_DATA_NEEDED = "Signing in needs this browser to allow site data for this site. Allow it and try again.";
