/**
 * Stress test 2026-12-03, matrix part 4: the quick questions while the job brief is written (brief 3e, invariant 7).
 * The brief lands after 0 s, 2.5 s and 10 s, never (off), or its provider fails. Each case posts the same job on the
 * real start form at 390 px and walks its taps: the first question within 3 s of the post, the count never backwards,
 * the step ends, and the job page opens.
 *   flock /tmp/blueprint-audit-emulators.lock npx -y firebase-tools@13.35.1 emulators:exec --only firestore,storage,auth \
 *     --project demo-blueprint-reliability --config firebase.json \
 *     "npx playwright test --config playwright.qa-stress.config.ts e2e/qa-stress/qa-matrix-4-brief.spec.ts --trace off"
 */
import { expect, test } from "@playwright/test";
import { ORIGIN } from "../helpers/journey";
import { finding, newWatch, postRow, save, walkTaps } from "./qa-matrix-lib";
import type { MatrixRow } from "./qa-matrix-data";

test.describe.configure({ mode: "default", timeout: 240_000 });

const CASES = [
  { id: "brief-0s", query: "on=1&delayMs=0" },
  { id: "brief-2500ms", query: "on=1&delayMs=2500" },
  { id: "brief-10s", query: "on=1&delayMs=10000" },
  { id: "brief-never", query: "on=0" },
  { id: "brief-fails", query: "on=1&delayMs=1000&fail=1" },
] as const;

for (const item of CASES) {
  for (const taps of ["all", "skip"] as const) {
    test(`${item.id}, taps ${taps}`, async ({ browser, request }) => {
      expect((await request.post(`${ORIGIN}/api/reliability/job-brief?${item.query}`)).ok()).toBe(true);
      const row: MatrixRow = { id: `${item.id}-${taps}`, group: "kind", viewport: "390", taps, expect: "listed", place: { label: "Austin, TX", city: "Austin", state: "TX" },
        text: "Move totes from the end of the conveyor to the cart. Totes are about 20 lb." } as MatrixRow;
      const watch = newWatch();
      const posted = await postRow(browser, row, watch);
      await walkTaps(posted);
      const page = posted.page;
      await expect(page.getByRole("heading", { level: 1, name: "Your job" }).or(page.locator(".dj-posted h1")).first()).toBeVisible({ timeout: 30_000 });
      const out = { id: row.id, timings: posted.timings, noQuestions: posted.noQuestions ?? false, taps: posted.taps, watch };
      save(row.id, "result.json", out);
      finding(row.id, "7-first-question-under-3s", (posted.timings.firstQuestionMs ?? 99_999) < 3000, posted.timings);
      finding(row.id, "3e-count-never-backwards", !posted.taps.backwards, posted.taps);
      finding(row.id, "8-no-page-error", watch.pageErrors.length === 0 && watch.serverErrors.length === 0, watch);
      await posted.context.close();
      await request.post(`${ORIGIN}/api/reliability/job-brief?on=0`);
    });
  }
}
