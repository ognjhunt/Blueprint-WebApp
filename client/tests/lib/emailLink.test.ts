import { afterEach, expect, it, vi } from "vitest";
import { clearEmailLink, currentEmailLink } from "@/lib/emailLink";
import * as notice from "@/components/site/JobCheckNotice";

afterEach(() => { delete window.__jobEmailLink; });

it("holds the link for its lifetime in this page only, and says when it is dropped", () => {
  expect(currentEmailLink()).toBeUndefined();
  window.__jobEmailLink = { token: "a".repeat(48), until: Date.now() + 1000 };
  expect(currentEmailLink()).toBe("a".repeat(48));
  const cleared = vi.fn();
  window.addEventListener("job-email-cleared", cleared, { once: true });
  clearEmailLink();
  expect(cleared).toHaveBeenCalledOnce();
  expect(currentEmailLink()).toBeUndefined();
  window.__jobEmailLink = { token: "b".repeat(48), until: Date.now() - 1 };
  expect(currentEmailLink()).toBeUndefined();
});

it("is the same link the notice's module hands out", () => {
  expect(notice.currentEmailLink).toBe(currentEmailLink);
  expect(notice.clearEmailLink).toBe(clearEmailLink);
});
