import { campaignLanding, numericAd, packingAd, paidSource, shelfAd, stackingAd, towelAd } from "./paidSource";
import type { MeasureSource } from "./measurementContract";

// Only the current public URL. The separate arrival record may belong to a private page.
// Reject malformed values instead of turning contact information into a campaign slug.
export function getCampaignTags(search = typeof window === "undefined" ? "" : window.location.search): MeasureSource {
  const params = new URLSearchParams(search);
  const slug = (name: string) => {
    const values = params.getAll(name);
    if (values.length === 1 && /^[a-z0-9_-]{1,64}$/i.test(values[0])) return values[0].toLowerCase();
  };
  const source = slug("utm_source"), medium = slug("utm_medium");
  const tags: MeasureSource = { source, medium, campaign: slug("utm_campaign"), ref: slug("ref") };
  // Only paid Meta traffic carries ad IDs. Keep long IDs as strings. They live
  // in the consented session and never become fields on a job or application.
  if (paidSource(source, medium)) {
    const ad = slug("utm_content"), adset = slug("utm_term");
    if (ad && numericAd.test(ad)) tags.ad = ad;
    if (adset && numericAd.test(adset)) tags.adset = adset;
  }
  return tags;
}

export const adExamples = ["pack", "pick", "palletize", "fold"] as const;
export type AdExample = typeof adExamples[number];

// Use the same decision for the first HTML response and in-page navigation. Never
// interpolate a query value into a filename. A new ad has no ID until it is saved,
// so its one fixed hint is allowed only on a valid paid link for this campaign.
export function landingExample(search: string): AdExample | "generic" | undefined {
  const tags = getCampaignTags(search);
  if (!campaignLanding(tags)) return;
  if (tags.ad === packingAd) return "pack";
  if (tags.ad === stackingAd) return "palletize";
  if (tags.ad === shelfAd) return "pick";
  if (tags.ad === towelAd) return "fold";
  const hints = new URLSearchParams(search).getAll("fs_example");
  return hints.length === 1 && hints[0] === "pick" ? "pick" : "generic";
}

// Carry only validated numeric creative keys on the public home → check navigation.
// Nothing goes into form data, persistent storage, private links or the arrival record.
export function checkDestination(url: URL): string {
  if (window.location.pathname === "/" && !window.location.hash && url.pathname === "/post" &&
      url.origin === window.location.origin && !url.hash && [...url.searchParams.keys()].every(key =>
        ["ref", "utm_source", "utm_medium", "utm_campaign"].includes(key))) {
    const tags = getCampaignTags();
    if (tags.source === url.searchParams.get("utm_source") && tags.medium === url.searchParams.get("utm_medium") &&
        tags.campaign === (url.searchParams.get("utm_campaign") ?? undefined)) {
      if (tags.ad) url.searchParams.set("utm_content", tags.ad);
      if (tags.adset) url.searchParams.set("utm_term", tags.adset);
    }
  }
  return url.pathname + url.search;
}
