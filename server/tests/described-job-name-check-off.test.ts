// @vitest-environment node
/**
 * The off position of a described job's name check (`BLUEPRINT_DESCRIBED_JOB_NAME_CHECK=off`), as AGENTS.md describes it
 * (stress test lanes F and A, F-12 and A-14; owner, 2026-11-29: say plainly what it misses and what it takes out). Pure
 * functions, no model: the rule-based reading a company then gets (`describedJobWordsForCompany`), and the guide's words
 * about it, so the guide stays true to the code.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { describedJobWordsForCompany } from "../utils/describedJob";

const NONE = { names: [], addresses: [], contacts: [] };
const read = (text: string) => describedJobWordsForCompany(text, NONE);
/** The paragraph of AGENTS.md that says what the off position does, joined onto one line. */
const guide = readFileSync(path.resolve(__dirname, "../../AGENTS.md"), "utf8").replace(/\s+/g, " ");

describe("the name check switched off: what the rule-based screening alone misses", () => {
  it("a name typed in lower case, a name in a script written without capitals, and a lone name first in a sentence", () => {
    expect(read("Stack cartons for harbor fresh onto the pallet.")).toContain("harbor fresh");
    expect(read("Ask 王芳 about the boxes.")).toContain("王芳");
    expect(read("Ask مريم about the boxes.")).toContain("مريم");
    expect(read("Maria stacks the boxes.")).toContain("Maria");
    for (const words of ["a name typed in lower case", "a name in a script written without capitals", "a lone name first in a sentence"])
      expect(guide, words).toContain(words);
  });
});

describe("the name check switched off: what the rule-based screening alone takes out", () => {
  it("German nouns and words in capitals, as if they were names, which the guide says is the fallback's cost", () => {
    expect(read("Jeden versiegelten Karton vom Band auf die Palette stapeln.")).toContain("[removed]");
    expect(read("STACK CARTONS ONTO THE PALLET.")).toContain("[removed]");
    expect(guide).toContain("German nouns and words in capitals");
    expect(guide).toContain("a missed name is the worse error");
  });
});
