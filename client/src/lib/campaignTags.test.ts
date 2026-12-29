// @vitest-environment jsdom
import { expect, it } from "vitest";
import { checkDestination, getCampaignTags, landingExample } from "./campaignTags";
import { arrivalSourceFrom, withArrivalTags } from "./arrivalSource";

it("retains numeric ad IDs through the public check handoff for a later choice, without storing them on a job", () => {
  for (const source of ["fb", "ig", "an", "msg", "threads"]) {
    const tags = "?utm_source=" + source + "&utm_medium=paid_social&utm_campaign=120252725030740564&utm_content=120252725164200564&utm_term=120252725030750564&fbclid=discard";
    history.replaceState({}, "", "/" + tags);
    const arrival = arrivalSourceFrom(tags, "", location.hostname);
    const path = checkDestination(new URL(withArrivalTags("/post", location.origin, arrival)));
    expect(path).not.toMatch(/fbclid|discard/);
    expect(JSON.stringify(arrival)).not.toMatch(/120252725164200564|120252725030750564/);
    history.replaceState({}, "", path);
    expect(getCampaignTags()).toMatchObject({ source, ad: "120252725164200564", adset: "120252725030750564" });
  }
  history.replaceState({}, "", "/?utm_source=ig&utm_medium=paid_social&utm_content=personal");
  expect(getCampaignTags().ad).toBeUndefined();
});

it("preserves the campaign through public home section links only", () => {
  const tags = "?utm_source=ig&utm_medium=paid_social&utm_campaign=123456";
  for (const hash of ["#ownership", "#how-it-works", "#ownership=private", "#private"]) {
    history.replaceState({}, "", "/" + tags + "&utm_content=123456789" + hash);
    const path = checkDestination(new URL("/post" + tags, location.origin));
    expect(path.includes("utm_content=123456789")).toBe(hash === "#ownership" || hash === "#how-it-works");
    expect(path).not.toContain("#");
  }
  history.replaceState({}, "", "/");
});

it("never forwards new ad keys into private, cross-origin or independently tagged destinations", () => {
  const tags = "?utm_source=ig&utm_medium=paid_social&utm_campaign=123456";
  history.replaceState({}, "", "/" + tags + "&utm_content=123456789");
  for (const path of ["/post" + tags + "#secret", "/post" + tags + "&job=private", "/post" + tags + "8",
    "https://other.invalid/post" + tags, "/private" + tags]) {
    const url = new URL(path, location.href);
    checkDestination(url);
    expect(url.searchParams.has("utm_content")).toBe(false);
  }
});

it("allows one fixed shelf marker only for a new paid ad in this campaign", () => {
  const base = "?utm_source=fb&utm_medium=paid_social&utm_campaign=120252725030740564&utm_content=";
  const shelf = base + "6789123456&fs_example=pick";
  expect(landingExample(shelf)).toBe("pick");
  expect(landingExample(shelf + "&fs_example=pick")).toBe("generic");
  expect(landingExample(base + "6789123456&fs_example=fold")).toBe("generic");
  expect(landingExample(base + "120252725030760564&fs_example=pick")).toBe("palletize");
  expect(landingExample(base + "120252725164200564&fs_example=pick")).toBe("pack");
  expect(landingExample(shelf + "&utm_content=23456789")).toBeUndefined();
  expect(landingExample(shelf.replace("paid_social", "organic"))).toBeUndefined();
  expect(landingExample(shelf.replace("120252725030740564", "23456789"))).toBeUndefined();
  expect(landingExample(shelf.replace("6789123456", "{{ad.id}}"))).toBeUndefined();
  expect(landingExample("?fs_example=pick")).toBeUndefined();
  expect(JSON.stringify(getCampaignTags(shelf))).not.toContain("pick");
});

it("keeps approved placement and fixed asset labels on the private check handoff only", () => {
  const query = "?utm_source=wa&utm_medium=paid_social&utm_campaign=120252725030740564&utm_content=120252725030760564&utm_term=120252725030750564&fs_rev=v2&fs_asset=still_4x5_v1&utm_placement=WhatsApp_Status";
  history.replaceState({}, "", "/" + query);
  const arrival = arrivalSourceFrom(query, "", location.hostname);
  const path = checkDestination(new URL(withArrivalTags("/post", location.origin, arrival)));
  expect(path).toContain("utm_placement=whatsapp_status");
  expect(path).toContain("fs_rev=v2");
  expect(path).toContain("fs_asset=still_4x5_v1");
  expect(JSON.stringify(arrival)).not.toMatch(/whatsapp_status|still_4x5/i);
  expect(landingExample(query.replace("120252725030760564", "999999999999999999") + "&fs_example=fold")).toBe("fold");
  history.replaceState({}, "", "/");
});

it.each(["sort", "totes"])("only allows the reserve %s link on the pilot ad set", example => {
  const base = "?utm_source=ig&utm_medium=paid_social&utm_campaign=120252725030740564&utm_content=6789123456&fs_example=" + example;
  const tagged = base + "&utm_term=120252725030750564";
  expect(landingExample(base)).toBe("generic");
  expect(landingExample(tagged)).toBe(example);
  expect(landingExample(tagged + "&fs_example=" + example)).toBe("generic");
  expect(landingExample(tagged.replace("6789123456", "120252725164200564"))).toBe("pack");
});
