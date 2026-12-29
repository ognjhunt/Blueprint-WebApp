import { adRegistry, assetTag, campaignLanding, numericAd, paidSource, pilotAdSet, placementTag, revisionTag } from "./paidSource";
import { PAGE_SECTIONS, type MeasureSource } from "./measurementContract";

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
    if (ad && numericAd.test(ad)) {
      tags.ad = ad;
      const placement = placementTag(slug("utm_placement"));
      const revision = slug("fs_rev");
      if (revision && revisionTag.test(revision)) tags.revision = revision;
      const asset = slug("fs_asset");
      if (placement) tags.placement = placement;
      if (asset && assetTag.test(asset)) tags.asset = asset;
    }
    if (adset && numericAd.test(adset)) tags.adset = adset;
  }
  return tags;
}

export const adExamples = ["pack", "pick", "palletize", "fold", "sort", "totes"] as const;
export type AdExample = typeof adExamples[number];

// Use the same decision for the first HTML response and in-page navigation. Never
// interpolate a query value into a filename. Registered IDs always take priority.
// Newly copied ads can use a fixed hint scoped to the pilot campaign and ad set.
export function landingExample(search: string): AdExample | "generic" | undefined {
  const tags = getCampaignTags(search);
  if (!campaignLanding(tags)) return;
  const known = adRegistry.find(row => row.id === tags.ad);
  if (known) return known.example;
  const hints = new URLSearchParams(search).getAll("fs_example");
  if (hints.length !== 1) return "generic";
  if (hints[0] === "pick") return "pick"; // Original shelf URL predates the ad set guard.
  return (tags.adset === pilotAdSet && adExamples.find(key => key === hints[0])) || "generic";
}

// Carry only validated campaign keys on the public home → check navigation.
// Nothing goes into form data, persistent storage, private links or the arrival record.
export function checkDestination(url: URL): string {
  const homeSection = !window.location.hash || PAGE_SECTIONS.home.includes(window.location.hash.slice(1));
  if (window.location.pathname === "/" && homeSection && url.pathname === "/post" &&
      url.origin === window.location.origin && !url.hash && [...url.searchParams.keys()].every(key =>
        ["ref", "utm_source", "utm_medium", "utm_campaign"].includes(key))) {
    const tags = getCampaignTags();
    if (tags.source === url.searchParams.get("utm_source") && tags.medium === url.searchParams.get("utm_medium") &&
        tags.campaign === (url.searchParams.get("utm_campaign") ?? undefined)) {
      if (tags.ad) url.searchParams.set("utm_content", tags.ad);
      if (tags.adset) url.searchParams.set("utm_term", tags.adset);
      if (tags.placement) url.searchParams.set("utm_placement", tags.placement);
      if (tags.revision) url.searchParams.set("fs_rev", tags.revision);
      if (tags.asset) url.searchParams.set("fs_asset", tags.asset);
    }
  }
  return url.pathname + url.search;
}
