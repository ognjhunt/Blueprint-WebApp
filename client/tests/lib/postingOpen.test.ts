import { afterEach, expect, it, vi } from "vitest";

/** Posting stays off unless the build is told otherwise in one exact way (owner, 2026-12-21). */
afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

async function wording(value: string | undefined) {
  vi.resetModules();
  vi.stubEnv("VITE_POSTING_OPEN", value);
  const [{ POSTING_OPEN }, copy] = await Promise.all([import("@/lib/client-env"), import("@/lib/publicCopy")]);
  return { open: POSTING_OPEN, action: copy.SITE_ACTION, steps: copy.HOW_STEPS.map(step => step.title), cards: copy.TRUST_CARDS.map(card => card.title) };
}

it.each([undefined, "", "0", "true", "yes", " 1"])("is off when VITE_POSTING_OPEN is %j", async value => {
  expect(await wording(value)).toEqual({
    open: false, action: "Check my job",
    steps: ["Describe your job", "See what’s possible and what it could cost", "Hear when a company could help"],
    cards: ["Your check stays private", "You choose who to meet", "Free for sites and for deployment companies."],
  });
});

it("brings back posting and its own words when it is \"1\"", async () => {
  expect(await wording("1")).toEqual({
    open: true, action: "Post a job",
    steps: ["Describe your job", "See what’s possible and what it could cost", "Find a company or get notified"],
    cards: ["Your identity stays private", "Only approved companies see your job", "Free for sites and for deployment companies."],
  });
});
