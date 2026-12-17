import { useEffect, useRef, useState } from "react";
import { withAppCheckHeader } from "@/lib/appCheck";
import { withCsrfHeader } from "@/lib/csrf";
import { ADVICE_NOTICE, ADVICE_VERSION, safeAdviceText, type JobAdvice } from "@/lib/jobAdvice";
import { JOB_EXAMPLES } from "@/lib/jobExamples";
import { jobKindLabel } from "@/lib/jobDetailKinds";
import type { OfferJobType } from "@/lib/pilotOffers";

// Keyed to the current assessment. A change aborts the old request and never
// sends the revised description without a new press.
export function JobAdvicePanel({ task, description, kind, onKind }: {
  task: string; description: string; kind: OfferJobType | null; onKind: (kind: OfferJobType) => void;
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
  if ((task === description && JOB_EXAMPLES.some(item => item.starter === description)) || !safeAdviceText(task) || !safeAdviceText(description)) return null;

  async function check() {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setStatus("busy");
    const timeout = timer.current = window.setTimeout(() => {
      controller.abort();
      active.current = null;
      setStatus("failed");
    }, 11000);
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
      if (!result.question || !result.test) throw new Error();
      if (!controller.signal.aborted) {
        setStatus("idle");
        setAdvice(result);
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
      <strong>What to test · AI suggestion</strong>
      <p>{advice.test}</p>
      <p>{advice.question}</p>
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
