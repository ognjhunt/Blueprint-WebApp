// Tells the server which step was reached on a private outreach link (owner, 2026-12-28). It keeps nothing in the
// browser, sends nothing that was typed, and makes no request at all unless the step may be recorded.
import { getCsrfToken } from "./csrf";
import { currentEmailLink } from "./emailLink";
import { linkActivityOn, type LinkStep } from "./linkActivityContract";
import { CHOICES_CHANGED, currentChoices } from "./measurementConsent";
import { automatedBrowser, prerendering } from "./staffQa";

// Each step at most once a page load. `waiting` holds what happened while the visitor's choice was pending.
const sent = new Set<LinkStep>(), waiting = new Set<LinkStep>();

// A staff browser sends too: the server files it as ours.
const mayRecord = () => linkActivityOn() && !automatedBrowser() && !prerendering();

/** Whether this visitor's steps are recorded: what the line beside the check button says depends on it. */
export function linkRecording() {
  return mayRecord() && currentChoices().analytics;
}

async function transmit(step: LinkStep) {
  for (const refresh of [false, true]) {
    const csrf = await getCsrfToken({ refresh });
    // Asked again as it leaves: a no or "start over" since then drops it.
    const link = currentEmailLink();
    if (!link || !linkRecording()) return;
    const response = await fetch("/api/link-activity", {
      method: "POST", credentials: "same-origin", referrerPolicy: "no-referrer", keepalive: true,
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
      body: JSON.stringify({ link, step }),
    });
    if (response.status !== 403) return;
  }
}

function flush() {
  if (!waiting.size) return;
  if (!currentEmailLink() || !mayRecord()) return waiting.clear();
  const choices = currentChoices();
  if (!choices.analytics) {
    // Only a pending choice holds a step. Nothing done before a yes, or after a no, is recorded later.
    if (!choices.pending) waiting.clear();
    return;
  }
  // The server fills "opened" from any later step, so it needs no request of its own.
  if (waiting.size > 1 || !waiting.has("opened")) {
    sent.add("opened");
    waiting.delete("opened");
  }
  for (const step of waiting) {
    sent.add(step);
    void transmit(step).catch(() => {});
  }
  waiting.clear();
}

export function linkStep(step: LinkStep) {
  try {
    if (sent.has(step) || !currentEmailLink()) return;
    waiting.add(step);
    flush();
  } catch { /* Recording a step cannot interrupt a form. */ }
}

/** Installed once from the browser entry point. "Opened" needs the page visible for a second: scanners rarely wait. */
export function installLinkActivity(): (() => void) | undefined {
  if (!currentEmailLink()) return;
  let timer: number | undefined;
  function visibility() {
    window.clearTimeout(timer);
    if (!document.hidden && !sent.has("opened")) timer = window.setTimeout(() => linkStep("opened"), 1000);
  }
  // A new choice sends what was pending, and times the open again for a visitor who has just said yes.
  function changed() {
    flush();
    visibility();
  }
  visibility();
  document.addEventListener("visibilitychange", visibility);
  window.addEventListener(CHOICES_CHANGED, changed);
  return () => {
    window.clearTimeout(timer);
    document.removeEventListener("visibilitychange", visibility);
    window.removeEventListener(CHOICES_CHANGED, changed);
  };
}
