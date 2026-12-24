export const towelAd = "120252737493370564";
export const shelfAd = "120252737435520564";
export const packingAd = "120252725164200564";
export const stackingAd = "120252725030760564";

// One versioned map for the first page, in-app navigation and staff labels.
// A copied ad gets a new ID. Keep old IDs here for historical attribution.
export const pilotCampaign = "120252725030740564";
export const pilotAdSet = "120252725030750564";
export const qaCampaign = "fullshift_qa_20261222";
export const adRegistry = [
  { id: stackingAd, label: "Case stacking", example: "palletize" },
  { id: packingAd, label: "Packing boxes", example: "pack" },
  { id: shelfAd, label: "Shelf picking", example: "pick" },
  { id: towelAd, label: "Folding towels", example: "fold" },
] as const;

/** When the paid ads are scheduled to run, read from Ads Manager on 2026-12-24. Change it when the schedule changes there. */
export const adFlights: readonly { campaign: string; ads: readonly string[]; from: number; until: number }[] = [
  { campaign: pilotCampaign, ads: [stackingAd, packingAd, shelfAd],
    from: Date.parse("2027-01-04T20:04:00-06:00"), until: Date.parse("2027-01-11T20:04:00-06:00") },
];

export const metaSources = ["meta", "facebook", "instagram", "fb", "ig", "msg", "messenger", "an", "threads", "th", "wa", "whatsapp"];
// Closed vocabulary only. A placement describes inventory, never which file won.
// Asset tags are for links pinned to one file. Never infer them from dimensions.
export const placements = [
  "feed", "story", "stories", "reels", "facebook_feed", "facebook_mobile_feed", "facebook_desktop_feed",
  "facebook_profile_feed", "facebook_marketplace", "facebook_right_column", "facebook_stories", "facebook_reels",
  "facebook_instream_video", "facebook_search_results", "facebook_notifications", "facebook_reels_overlay",
  "facebook_business_explore", "facebook_video_feeds", "instagram_feed", "instagram_profile_feed", "instagram_stories",
  "instagram_reels", "instagram_explore", "instagram_explore_home", "instagram_search_results", "threads_feed",
  "messenger_inbox", "messenger_stories", "whatsapp_status", "audience_network_rewarded_video",
  "audience_network_native_banner_and_interstitial", "audience_network",
] as const;
export const revisionTag = /^v[1-9][0-9]{0,2}$/;
export const assetTag = /^(?:video|still)_(?:4x5|9x16|1x1)_v[1-9][0-9]{0,2}$/;
export function placementTag(value?: string) {
  return placements.find(name => name === value?.toLowerCase());
}

export function campaignLanding(tags?: { campaign?: string; ad?: string }) {
  return (tags?.campaign === pilotCampaign || tags?.campaign === qaCampaign) && !!tags.ad;
}

export function paidSource(source?: string, medium?: string) {
  return metaSources.includes(source ?? "") &&
    ["paid_social","paid-social","cpc","paid"].includes(medium ?? "");
}
export const CHECK_AD_NOTICE = "private-check-ad-v1";
export const REVIEW_PERMISSION = "facility-outcome-v1";

export function eligibleReviewAd(tags?: { source?: string; medium?: string; campaign?: string; ad?: string }) {
  return tags?.ad && numericAd.test(tags.ad) && paidSource(tags.source, tags.medium) && !testCampaign(tags)
    ? tags.ad : undefined;
}
export const numericAd = /^[1-9][0-9]{5,24}$/;
export function testCampaign(tags?: { ad?: string; campaign?: string }) {
  return tags?.ad === "123456789012345678" || tags?.campaign === qaCampaign;
}

/** Test-only markers are server-derived. Older records can still carry the reserved QA tags. */
export function isQaEvent(event: { internalTest?: boolean; tags?: { ad?: string; campaign?: string } }) {
  return event.internalTest === true || testCampaign(event.tags);
}
