// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { allowedArrivalSource, arrivalSourceFrom, rememberArrivalSource, withArrivalTags } from "@/lib/arrivalSource";
import { getCampaignTags } from "@/lib/campaignTags";

describe("Meta link to public job check", () => {
  it("keeps Meta IDs out of regular job and application links and retains them for the visit", () => {
    const query = "?utm_source=ig&utm_medium=paid_social&utm_campaign=warehouse_1&utm_content=123456789012345678&utm_term=909090&fbclid=sensitive&email=person@example.com";
    window.history.replaceState({}, "", "/" + query);
    rememberArrivalSource(false);
    const arrival = arrivalSourceFrom(query, "", "tryblueprint.io");
    const link = withArrivalTags("/post", "https://tryblueprint.io", arrival);
    expect(link).toBe("https://tryblueprint.io/post" + query.split("&utm_content")[0]);
    expect(getCampaignTags()).toEqual({ source:"ig", medium:"paid_social", campaign:"warehouse_1", ad:"123456789012345678", adset:"909090" });
  });
  it("does not import stale arrival tags or convert bad input into a slug", () => {
    window.history.replaceState({}, "", "/private?utm_source=meta&utm_medium=cpc");
    rememberArrivalSource(false);
    window.history.replaceState({}, "", "/post?utm_campaign=me@example.com&ref=one&ref=two");
    expect(getCampaignTags()).toEqual({});
  });
  it("does not collect unrelated search terms or freeform ad tags", () => {
    const source = "?utm_source=meta&utm_medium=paid_social&utm_content=job-title&utm_term=person@example.com";
    window.history.replaceState({}, "", "/" + source);
    expect(getCampaignTags()).toEqual({source:"meta",medium:"paid_social"});
    window.history.replaceState({}, "", "/?utm_source=search&utm_medium=cpc&utm_content=123456");
    expect(getCampaignTags()).toEqual({source:"search",medium:"cpc"});
    expect(arrivalSourceFrom(source,"","")).toEqual({utmSource:"meta",utmMedium:"paid_social"});
    expect(allowedArrivalSource({utmSource:"search",utmContent:"1234567",utmTerm:"1234567"})).toEqual({utmSource:"search"});
  });
});
