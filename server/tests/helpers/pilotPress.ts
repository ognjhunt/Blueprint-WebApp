/**
 * The revision of the offer the site's page shows beside an `offerRef` (owner, 2026-11-30; finding E-6;
 * `pilotOffersForSite`): the terms a request on record holds, else the company's published offer. A test that presses
 * "Request this deployment" or "Accept this offer" as a page read now does sends it, read from the fake Firestore with
 * no status read (a status read would take a seam a test set for the press itself).
 *
 * Imported lazily, so the test's own mocks are in place first.
 */
export async function shownOfferRevision(docs: ReadonlyMap<string, unknown>, jobId: string, offerRef: string): Promise<string | undefined> {
  const [{ pilotOfferRef, pilotOfferRevision }, { sanitizePilotOfferBody }] = await Promise.all([
    import("../../utils/pilotOffers"), import("../../../client/src/lib/pilotOffers")]);
  for (const key of docs.keys()) {
    const companyId = key.startsWith("pilotOffers/") ? key.slice("pilotOffers/".length) : null;
    if (!companyId || companyId.includes("/") || pilotOfferRef(jobId, companyId) !== offerRef) continue;
    const request = docs.get(`inboundRequests/${jobId}/pilotRequests/${companyId}`) as Record<string, unknown> | undefined;
    const body = sanitizePilotOfferBody(request?.offerSnapshot ?? docs.get(key));
    return body ? pilotOfferRevision(body) : undefined;
  }
  return undefined;
}
