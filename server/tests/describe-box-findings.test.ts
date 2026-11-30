// @vitest-environment node
/**
 * The three describe-box findings of 2026-11-30 (the describe worker's probes, `finding-screening-probes.log`), fixed at
 * the owner's request the same day:
 *
 * 1. A clean description was held as if it held an email: "The line stops at noon. Stack 12 kg cartons." read as the
 *    spelled-out address "stops at noon.stack". A spaced full stop before a capitalised word is a sentence's end.
 * 2. A blank line between paragraphs reached companies as one space. The paragraphs come back in what a company reads;
 *    the text the name check reads, and so every stored result's digest, is unchanged (nothing paid is bought again).
 * 3. On a long held description the site was not told where the detail is: the page now quotes the part that holds it.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { sharedFakeFirestoreState as state } from "./helpers/fake-firestore";
import { modelPassFindsNothing, modelPassRemoves, resetFreeTextScreeningForTests } from "./helpers/freeTextScreening";

vi.mock("../../client/src/lib/firebaseAdmin", async () => {
  const { sharedFakeFirestore } = await import("./helpers/fake-firestore");
  return { default: {}, dbAdmin: sharedFakeFirestore, authAdmin: null, storageAdmin: null };
});
vi.mock("../logger", () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

const { containsContactDetails, removeContactDetails, withParagraphBreaks } = await import("../../client/src/lib/contactRedaction");
const { describedJobSentenceHold, describedJobHeldExcerpts } = await import("../utils/describedJob");
const { loadScreenings, screenText, screeningKey, siteWordsDeterministic, siteWordsForCompany } = await import("../utils/freeTextScreening");
import type { KnownSiteIdentity } from "../../client/src/lib/contactRedaction";

const JOB = "job-describe-box-1";
const known: KnownSiteIdentity = { names: [], organisations: [], addresses: ["Austin, TX"], contacts: ["ops@site-describe.example.test"] };

beforeEach(() => {
  state.docs.clear();
  // The job the words belong to: each pass is held against its spending cap (`jobLaneSpend.ts`).
  state.docs.set(`inboundRequests/${JOB}`, { requestId: JOB });
  resetFreeTextScreeningForTests();
});

describe("1. a sentence's end is not a spelled-out email", () => {
  const clean = [
    "The line stops at noon. Stack 12 kg cartons.",
    "Cartons arrive at noon. Stack twelve cartons.",
    "We stop at lunch. Stack 12 kg cartons.",
    "We stop at noon. Then we stack 12 cartons.",
    "The robot starts at six. Store the empty totes by the door.",
    "Pallets leave at noon. Co-workers wrap them by hand.",
  ];
  it.each(clean)("%s is not held", sentence => {
    expect(containsContactDetails(sentence)).toBe(false);
    expect(describedJobSentenceHold(sentence)).toBeNull();
  });
  const spelled = [
    "Write to jane at acme.com for the layout.",
    "Write to jane at acme dot com for the layout.",
    "Write to jane at acme (dot) com for the layout.",
    "Write to jane at acme . com for the layout.",
    "Write to jane at acme. com for the layout.",
    "Write to jane at acme . COM for the layout.",
    "Write to jane at acme.co.uk for the layout.",
  ];
  it.each(spelled)("%s still holds", sentence => {
    expect(containsContactDetails(sentence)).toBe(true);
    expect(describedJobSentenceHold(sentence)).toBe("contact_detail");
  });
  it("leaves the Pipeline's rules of 2026-11-19 as they were, so no bound digest changes", () => {
    expect(removeContactDetails("The line stops at noon. Stack 12 kg cartons.", "2026-11-19")).toContain("[removed]");
  });
});

describe("2. paragraphs reach companies as paragraphs, with nothing paid again", () => {
  const typed = "Stack cartons onto the pallet.\n\nEach carton is 12 kg.\nThe line stops twice.\n\n\nWrite to ops@site-describe.example.test with questions.";
  it("the text the name check reads is the one it read before: blank lines as one space", () => {
    const read = siteWordsDeterministic(typed, known).trim();
    expect(read).not.toMatch(/\n\s*\n/);
    expect(read).toBe("Stack cartons onto the pallet. Each carton is 12 kg.\nThe line stops twice. Write to [removed] with questions.");
  });
  it("a company reads the site's paragraphs, the removals kept", async () => {
    modelPassFindsNothing();
    await screenText(JOB, "site", siteWordsDeterministic(typed, known).trim());
    const shown = siteWordsForCompany(typed, known, await loadScreenings(JOB));
    expect(shown).toBe("Stack cartons onto the pallet.\n\nEach carton is 12 kg.\nThe line stops twice.\n\nWrite to [removed] with questions.");
    expect(shown).not.toContain("ops@");
  });
  it("a piece the name check took out stays out, and its paragraph break is kept", async () => {
    const withName = "Ask Dana Whitfield about the cartons.\n\nStack them five high.";
    modelPassRemoves(["Dana Whitfield"]);
    await screenText(JOB, "site", siteWordsDeterministic(withName, known).trim());
    const shown = siteWordsForCompany(withName, known, await loadScreenings(JOB));
    expect(shown).toBe("Ask [removed] about the cartons.\n\nStack them five high.");
  });
  it("only ever turns a space into a paragraph break: never a word of the original back", () => {
    expect(withParagraphBreaks("Call Dana Whitfield.\n\nStack them.", "Call [removed]. Stack them.")).toBe("Call [removed].\n\nStack them.");
    expect(withParagraphBreaks("One.\n\nTwo.", "Something else entirely.")).toBe("Something else entirely.");
  });
  it("a stored result keeps its key: the key is of the text read, which has no blank line", () => {
    const read = siteWordsDeterministic(typed, known).trim();
    expect(screeningKey("site", read)).toBe(screeningKey("site", read.replace(/\n\n/g, " ")));
  });
});

describe("3. a held description says where", () => {
  const long = [
    "Stack sealed cartons from our packing line onto pallets.",
    "Cartons come off a roller conveyor about six a minute.",
    "Each carton is 12 to 18 inches on a side and weighs up to 30 lb.",
    "We run two shifts on weekdays.",
    "For the layout, call our shift lead on 512-555-0147 any morning.",
    "Full pallets are wrapped by hand and moved by forklift.",
    "Success is a full pallet with every label facing out.",
  ].join(" ");
  it("quotes the part that holds the job, in the site's own words", () => {
    expect(describedJobSentenceHold(long)).toBe("contact_detail");
    expect(describedJobHeldExcerpts(long)).toEqual(["For the layout, call our shift lead on 512-555-0147 any morning."]);
  });
  it("quotes each part, at most three", () => {
    const many = "Call 512-555-0147. Stack cartons. Email ops@site-describe.example.test. Wrap pallets. See www.site-describe.example.test. Text 512-555-0199.";
    expect(describedJobHeldExcerpts(many)).toEqual(["Call 512-555-0147.", "Email ops@site-describe.example.test.", "See www.site-describe.example.test."]);
  });
  it("quotes nothing for a clean description, and the whole of a short one it cannot narrow", () => {
    expect(describedJobHeldExcerpts("Stack cartons onto pallets.")).toEqual([]);
    expect(describedJobHeldExcerpts("Write to jane at acme . com")).toEqual(["Write to jane at acme . com"]);
  });
});
