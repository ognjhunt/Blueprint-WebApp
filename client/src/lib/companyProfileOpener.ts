/**
 * Opens a company's page on the site's job page from anywhere on it (spec 10): the offer card's company name and an
 * applicant row with an offer (`SiteAnswer`) both ask the offers block (`PilotOffers`), which holds the card's own
 * button, so the page's press does exactly what the card's does.
 */
type Listener = (offerRef: string) => void;
const listeners = new Set<Listener>();

/** Whether a page is listening; the caller shows no link otherwise. */
export const companyProfileCanOpen = () => listeners.size > 0;
export function openCompanyProfile(offerRef: string): boolean {
  listeners.forEach(listener => listener(offerRef));
  return listeners.size > 0;
}
export function onOpenCompanyProfile(listener: Listener): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
