// @vitest-environment node
/**
 * The off position of a described job's name check (`BLUEPRINT_DESCRIBED_JOB_NAME_CHECK=off`): what the rule-based
 * screening alone misses and what it takes out (stress test lanes F and A, F-12 and A-14; owner, 2026-11-29: say plainly
 * what it misses and what it takes out). Pure functions, no model: the rule-based reading a company then gets
 * (`describedJobWordsForCompany`). This test is the statement of those limits; no guide repeats it. The off position
 * stays the fallback because a missed name is the worse error.
 */
import { describe, expect, it } from "vitest";
import { describedJobWordsForCompany } from "../utils/describedJob";
import { JOB_EXAMPLES } from "../../client/src/lib/jobExamples";
import { composeJobDescription } from "../../client/src/lib/jobDetails";
import { jobDetailLabels } from "../../client/src/lib/jobDetailKinds";
import { PILOT_OFFER_JOB_TYPES } from "../../client/src/lib/pilotOffers";

const NONE = { names: [], addresses: [], contacts: [] };
const read = (text: string) => describedJobWordsForCompany(text, NONE);

describe("the name check switched off: what the rule-based screening alone misses", () => {
  it("a name typed in lower case, a name in a script written without capitals, and a lone name first in a sentence", () => {
    expect(read("Stack cartons for harbor fresh onto the pallet.")).toContain("harbor fresh");
    expect(read("Ask 王芳 about the boxes.")).toContain("王芳");
    expect(read("Ask مريم about the boxes.")).toContain("مريم");
    expect(read("Maria stacks the boxes.")).toContain("Maria");
  });
});

describe("the name check switched off: what the rule-based screening alone takes out", () => {
  it("German nouns and words in capitals, as if they were names: the fallback's cost", () => {
    expect(read("Jeden versiegelten Karton vom Band auf die Palette stapeln.")).toContain("[removed]");
    expect(read("STACK CARTONS ONTO THE PALLET.")).toContain("[removed]");
  });
});

// The start form joins its four optional details to the description as "Label: answer" paragraphs (owner, 2026-12-07).
// The fallback takes a capitalised word that does not follow a full stop for a name, so the form ends each part in one
// (`composeJobDescription`): the labels survive the off position.
describe("the name check switched off: a composed description keeps its labels", () => {
  const answers = { handles: "bath towels, up to 3 lb, all dry", where: "from the cart by the door to the table", often: "about 300 an hour, two shifts", unusual: "stained pieces set aside" };

  it("for each kind's labels, with each starter and a box sentence typed with no full stop", () => {
    const boxes = [...JOB_EXAMPLES.map(example => example.starter), "Fold towels"];
    for (const kind of PILOT_OFFER_JOB_TYPES) {
      for (const box of boxes) {
        const out = read(composeJobDescription(box, answers, kind));
        expect(out, `${kind} / ${box}`).not.toContain("[removed]");
        for (const label of jobDetailLabels(kind)) expect(out, `${kind} / ${label}`).toContain(label);
      }
    }
  });

  it("with only some details filled", () => {
    const out = read(composeJobDescription("Sort mixed items into the right bin or tote.", { unusual: "damaged items", often: "600 an hour" }));
    expect(out).not.toContain("[removed]");
    expect(out).toContain("How often, and for how long");
    expect(out).toContain("Anything unusual");
  });
});
