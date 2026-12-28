import { act, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { clearEmailLink, JobCheckNotice } from "@/components/site/JobCheckNotice";
import { ADVICE_NOTICE } from "@/lib/jobAdvice";
import { CHOICES_CHANGED } from "@/lib/measurementConsent";

const state = vi.hoisted(() => ({ recording: false }));
vi.mock("@/lib/linkActivity", () => ({ linkRecording: () => state.recording }));
afterEach(() => { delete window.__jobEmailLink; state.recording = false; });

it("says the personal link is watched only while it is being recorded for this visitor", () => {
  window.__jobEmailLink = { token: "a".repeat(48), until: Date.now() + 1_800_000 };
  const { container } = render(<JobCheckNotice />);
  expect(container.textContent).toBe(ADVICE_NOTICE + " We can link this check to the original email invitation.");
  act(() => { state.recording = true; window.dispatchEvent(new Event(CHOICES_CHANGED)); });
  expect(container.textContent).toBe(ADVICE_NOTICE +
    " This is your personal link. We can see when it’s used, not what you type before you send it, and we can link this check to the original email invitation.");
  act(() => clearEmailLink());
  expect(container.textContent).toBe(ADVICE_NOTICE);
});

it("says nothing about a link on an ordinary visit", () => {
  state.recording = true;
  expect(render(<JobCheckNotice />).container.textContent).toBe(ADVICE_NOTICE);
});
