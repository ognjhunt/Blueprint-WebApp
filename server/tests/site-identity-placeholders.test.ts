// @vitest-environment node
/**
 * The round 2 friction audit (C2-1, 2026-11-30): a guest site that gives no name is stored with the start form's
 * stand-ins, first name "there" and last name "—" (`inbound-request.ts`). They went into the identity the name removal
 * reads, so every "there" in a site's description reached companies, and the site's own "What companies read", as
 * "the site": "There is room for a cell … power is there too" read "The site is room for a cell … power is the site too".
 * They name no one: what a company or the site reads leaves them alone. The Pipeline's task context, whose digests are
 * bound to its text, keeps reading the identity as before, byte for byte, so nothing paid is bought again.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("../utils/field-encryption", () => ({ decryptFieldValue: async (value: unknown) => value }));
vi.mock("../../client/src/lib/firebaseAdmin", () => ({ default: {}, dbAdmin: {}, authAdmin: null, storageAdmin: null }));
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

const { knownSiteIdentity } = await import("../utils/siteIdentity");
const { taskContextSiteIdentity, TASK_CONTEXT_IDENTITY_FIELD } = await import("../utils/websiteTaskContext");
const { siteWordsDeterministic } = await import("../utils/freeTextScreening");

/** A guest site's job as the start form stores it: the stand-in names, the email's domain as its company. */
const guest = { [TASK_CONTEXT_IDENTITY_FIELD]: true,
  contact: { firstName: "there", lastName: "—", company: "harbor-site.example.test", email: "ops@harbor-site.example.test" },
  request: { siteLocation: "Austin, TX" } };
const typed = "There is room for a robot cell next to the conveyor, and power is there too. Write to ops@harbor-site.example.test.";

describe("a guest site's stand-in names", () => {
  it("are not names a company's or the site's reading removes", async () => {
    const known = await knownSiteIdentity(guest);
    expect(known.names).not.toContain("there");
    expect(known.names).not.toContain("—");
    expect(known.names).not.toContain("there —");
    expect(siteWordsDeterministic(typed, known)).toBe("There is room for a robot cell next to the conveyor, and power is there too. Write to [removed].");
  });

  it("are still read by the Pipeline's task context, so no digest bound to it changes", async () => {
    const identity = await taskContextSiteIdentity(guest);
    expect(identity?.names).toEqual(expect.arrayContaining(["there —", "there", "—"]));
  });

  it("leave a real name a site gave in the identity", async () => {
    const known = await knownSiteIdentity({ ...guest, contact: { ...guest.contact, firstName: "Dana", lastName: "Whitfield" } });
    expect(known.names).toEqual(expect.arrayContaining(["Dana Whitfield", "Dana", "Whitfield"]));
  });
});
