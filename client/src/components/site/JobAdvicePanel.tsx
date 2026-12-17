import { useEffect, useRef, useState } from "react";
import { withAppCheckHeader } from "@/lib/appCheck";
import { withCsrfHeader } from "@/lib/csrf";
import { reviewBudgetMs, factLabels, ADVICE_NOTICE, ADVICE_VERSION, safeAdviceText, type JobAdvice } from "@/lib/jobAdvice";
import { JOB_EXAMPLES } from "@/lib/jobExamples";
import { jobKindLabel } from "@/lib/jobDetailKinds";
import type { OfferJobType } from "@/lib/pilotOffers";

// Keyed to the current assessment. A change aborts the old request and never
// sends the revised description without a new press.
export function JobAdvicePanel({ task, description, kind, onKind, onReviewed }: {
  task: string; description: string; kind: OfferJobType | null; onKind: (kind: OfferJobType) => void; onReviewed?: (review: JobAdvice) => void;
}) {
  const [status, setStatus] = useState<"idle" | "busy" | "slow" | "failed">("idle");
  const checking = status === "busy" || status === "slow";
  const [advice, setAdvice] = useState<JobAdvice | null>(null);
  const active = useRef<AbortController | null>(null);
  const timer = useRef<number>();
  useEffect(() => () => {
    active.current?.abort();
    window.clearTimeout(timer.current);
  }, []);
  useEffect(() => {
    if (status !== "busy") return;
    const delay = window.setTimeout(() => setStatus(current => current === "busy" ? "slow" : current), 4000);
    return () => window.clearTimeout(delay);
  }, [status]);
  if (task === description && JOB_EXAMPLES.some(item => item.starter === description)) return null;
  if (!safeAdviceText(task) || !safeAdviceText(description)) return <p className="bare-helper">Your check stays local. To use AI, review the length and remove contact details, pay or links from the description.</p>;

  async function check() {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setStatus("busy");
    const timeout = timer.current = window.setTimeout(() => {
      controller.abort();
      active.current = null;
      setStatus("failed");
    }, reviewBudgetMs(task) + 3000);
    try {
      // The full redactor uses newer regexp syntax. Keep it off the initial
      // iPhone path. If it cannot load, keep the entire check local.
      const { containsContactDetails, identifyingDetailsRemoved } = await import("@/lib/contactRedaction");
      if (containsContactDetails(task) || identifyingDetailsRemoved(task, { names: [], contacts: [], addresses: [] })) {
        if (!controller.signal.aborted) setStatus("failed");
        return;
      }
      if (controller.signal.aborted) return;
      const headers = await withAppCheckHeader(await withCsrfHeader({ "Content-Type": "application/json" }, { refresh: true }));
      if (controller.signal.aborted) return;
      const response = await fetch("/api/job-check", {
        method: "POST", headers, cache: "no-store", referrerPolicy: "no-referrer", signal: controller.signal,
        body: JSON.stringify({ consent: ADVICE_VERSION, task }),
      });
      if (!response.ok) throw new Error();
      const result: JobAdvice = await response.json();
      if (!result.facts && (!result.test || !result.question)) throw new Error();
      if (!controller.signal.aborted) {
        setStatus("idle");
        setAdvice(result);
        if (result.facts) onReviewed?.(result);
      }
    } catch {
      if (!controller.signal.aborted) setStatus("failed");
    } finally {
      window.clearTimeout(timeout);
      if (active.current === controller) active.current = null;
    }
  }

  return <div className="dj-advice" aria-live="polite">
    {advice ? <>
      {advice.test ? <><strong>What to test · AI suggestion</strong>
        <p>{advice.test}</p></> : <p>AI found the steps but couldn’t suggest a test that covers your answer.</p>}
      {advice.question && <p>{advice.question}</p>}
      {advice.facts && <details open={!advice.test || undefined}>
        <summary>Review what AI understood</summary>
        {advice.uncertain && <p>The type of work is uncertain. Check the category above.</p>}
        {Object.entries(factLabels).map(([field, label]) => {
          const items = advice.facts![field as keyof typeof factLabels];
          return items.length ? <p key={field}><strong>{label}</strong> · {items.join(field === "steps" ? " → " : " · ")}</p> : null;
        })}
        {advice.facts.retained && <p>Keeping staff · {advice.facts.retained}</p>}
        {advice.facts.secondary.length > 0 && <p>Other priorities · {advice.facts.secondary.join(", ")}</p>}
        <p>Edit the job or choose a different priority above to change the assessment.</p>
      </details>}
      {advice.kind && advice.kind !== kind && advice.kind !== "other" &&
        <button type="button" className="dj-skip" onClick={() => onKind(advice.kind!)}>
          Check as {jobKindLabel(advice.kind)}
        </button>}
    </> : <>
      <strong>What should a robot demonstrate?</strong>
      <p id="ai-task">{task}</p>
      <p id="ai-notice">{ADVICE_NOTICE}</p>
      <button className="dj-chip" type="button" disabled={checking} aria-busy={checking}
        aria-describedby="ai-task ai-notice" onClick={check}>
        {checking ? "Checking the steps…" : status === "failed" ? "Try AI again" : "Check these steps with AI"}
      </button>
      {status === "slow" && <p>Still checking. You can keep reviewing your estimate while you wait.</p>}
      {status === "failed" && <p>AI couldn’t check this right now. Your estimate and private updates still work.</p>}
    </>}
  </div>;
}
