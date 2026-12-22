import type { MeasureSource } from "./measurementContract";

// Only the current public URL. The separate arrival record may belong to a private page.
// Reject malformed values instead of turning contact information into a campaign slug.
export function getCampaignTags(): MeasureSource {
  if (typeof window === "undefined") return {};
  const params = new URLSearchParams(window.location.search);
  const slug = (name: string) => {
    const values = params.getAll(name);
    if (values.length === 1 && /^[a-z0-9_-]{1,64}$/i.test(values[0])) return values[0].toLowerCase();
  };
  const source = slug("utm_source"), medium = slug("utm_medium");
  const tags: MeasureSource = { source, medium, campaign: slug("utm_campaign"), ref: slug("ref") };
  // Only paid Meta traffic carries ad IDs. Keep long IDs as strings. They live
  // in the consented session and never become fields on a job or application.
  if (["meta", "facebook", "instagram", "fb", "ig", "msg", "an"].includes(source ?? "") &&
      ["paid_social", "paid-social", "cpc", "paid"].includes(medium ?? "")) {
    const ad = slug("utm_content"), adset = slug("utm_term");
    if (ad && /^[1-9][0-9]{5,24}$/.test(ad)) tags.ad = ad;
    if (adset && /^[1-9][0-9]{5,24}$/.test(adset)) tags.adset = adset;
  }
  return tags;
}
