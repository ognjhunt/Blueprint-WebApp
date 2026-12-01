// @vitest-environment node
/**
 * The start form sends the place as the site's name (`SiteCaptureStart.tsx`), and from 2026-12-01 the place is a street
 * address. As an organisation's name, its capitalised words were removed alone from what companies read, so "Park the cart"
 * lost "Park" for a site on Park Ave. Such a name now names no organisation for current reads: the whole address is still
 * removed. The Pipeline's task context, bound to its text, reads it as before.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("../utils/field-encryption", () => ({ decryptFieldValue: async (value: unknown) => value }));
vi.mock("../../client/src/lib/firebaseAdmin", () => ({ default: {}, dbAdmin: {}, authAdmin: null, storageAdmin: null }));
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

const { knownSiteIdentity } = await import("../utils/siteIdentity");
const { siteWordsDeterministic } = await import("../utils/freeTextScreening");

const place = "1200 Park Ave, Austin, TX 78701, USA";
const job = { contact: { firstName: "there", lastName: "—", company: "harbor-site.example.test", email: "ops@harbor-site.example.test" },
  request: { siteName: place, siteLocation: place } };

describe("a site name that is only the place", () => {
  it("does not take a street's words out of what companies read, and still takes the whole address out", async () => {
    const known = await knownSiteIdentity(job);
    expect(known.organisations).not.toContain(place);
    const read = siteWordsDeterministic(`Park the cart by the dock. We are at ${place}.`, known);
    expect(read.startsWith("Park the cart by the dock.")).toBe(true);
    expect(read).not.toContain("1200");
    expect(read).not.toMatch(/Park Ave/);
  });

  it("is still an organisation name for the Pipeline's task context, byte for byte as before", async () => {
    const known = await knownSiteIdentity(job, { placeholderNames: "keep" });
    expect(known.organisations).toContain(place);
  });

  it("keeps a real site name an organisation name", async () => {
    const known = await knownSiteIdentity({ ...job, request: { siteName: "Harbor Foods", siteLocation: place } });
    expect(known.organisations).toContain("Harbor Foods");
  });
});
