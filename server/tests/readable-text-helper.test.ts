// @vitest-environment node
import { describe, expect, it } from "vitest";
import { withoutLinkTokens } from "./helpers/readableText";

describe("withoutLinkTokens (the word guards' text)", () => {
  it("takes out a link's random token and nothing a person reads", () => {
    const token = "eyJlbWFpbCI6Im9wc0BleGFtcGxl.OEMpilotPrice1000abcdefghijABCDEFGHIJ0123456789_-x";
    const text = `Our price is $5 for the OEM pilot.\nOpen: https://tryblueprint.io/signup/business?invitation=${token}\n`
      + `See https://tryblueprint.io/pricing and https://tryblueprint.io/jobs/vendor-integrator.`;
    const read = withoutLinkTokens(text);
    expect(read).not.toContain(token);
    expect(read).toContain("https://tryblueprint.io/signup/business?invitation=<token>");
    // The words, and each link's readable path, are all still there for the guards.
    expect(read).toContain("Our price is $5 for the OEM pilot.");
    expect(read).toContain("https://tryblueprint.io/pricing");
    expect(read).toContain("https://tryblueprint.io/jobs/vendor-integrator.");
  });

  it("stops a link at an escaped newline in stored JSON, so the words after it are still read", () => {
    const stored = JSON.stringify({ body: "https://tryblueprint.io/a?t=AAAAAAAAAAAAAAAAAAAAAAAAAAAA\nThe price" });
    expect(withoutLinkTokens(stored)).toContain("\\nThe price");
  });
});
