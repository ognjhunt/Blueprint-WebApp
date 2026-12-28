import { expect, it, vi } from "vitest";
import { measure } from "@/lib/visitMetrics";

const linkStep = vi.hoisted(() => vi.fn());
vi.mock("@/lib/linkActivity", () => ({ linkStep }));

it("hands a private link the steps a form reports, on a page website analytics never measures", () => {
  window.history.replaceState(null, "", "/#private");
  for (const name of ["page_view", "job_typing", "check_clicked", "check_result", "result_visible", "signup_shown"] as const) measure(name);
  expect(linkStep.mock.calls.map(call => call[0])).toEqual(["typed", "pressed", "result"]);
});
