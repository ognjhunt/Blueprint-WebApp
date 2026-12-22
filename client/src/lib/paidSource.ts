export const towelAd = "120252737493370564";
export const shelfAd = "120252737435520564";
export const packingAd = "120252725164200564";
export const stackingAd = "120252725030760564";

export function campaignLanding(tags?: { campaign?: string; ad?: string }) {
  return tags?.campaign === "120252725030740564" && !!tags.ad;
}

export function paidSource(source?: string, medium?: string) {
  return ["meta","facebook","instagram","fb","ig","msg","messenger","an","threads","th"].includes(source ?? "") &&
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
  return tags?.ad === "123456789012345678" || tags?.campaign === "fullshift_qa_20261222";
}
