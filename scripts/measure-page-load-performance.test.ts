// @vitest-environment node
import { describe, expect, it } from "vitest";

import { answeredAsExpected, measurementPassed } from "./measure-page-load-performance";

const page = (routePath: string, status: number | null, medianReadyMs = 10) => ({ routePath, status, medianReadyMs });

describe("a page counts as fast only when it is the page", () => {
  it("fails a server that answers every address with an error, however fast", () => {
    for (const status of [500, 503, null]) for (const routePath of ["/", "/jobs/:id", "(404 fallback)"])
      expect(measurementPassed(page(routePath, status), 50), `${routePath} ${status}`).toBe(false);
  });

  it("expects a plain page to load, and the not-found address to be not found", () => {
    expect(answeredAsExpected(page("/pricing", 200))).toBe(true);
    expect(answeredAsExpected(page("/pricing", 404))).toBe(false);
    expect(answeredAsExpected(page("(404 fallback)", 404))).toBe(true);
    expect(answeredAsExpected(page("(404 fallback)", 200))).toBe(false);
  });

  it("lets an address with a made-up name load or be not found", () => {
    expect(answeredAsExpected(page("/jobs/:id", 200))).toBe(true);
    expect(answeredAsExpected(page("/jobs/:id", 404))).toBe(true);
  });

  it("still fails a page that loads too slowly", () => {
    expect(measurementPassed(page("/", 200, 50), 50)).toBe(true);
    expect(measurementPassed(page("/", 200, 51), 50)).toBe(false);
  });
});
