import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { withAppCheckHeader } from "@/lib/appCheck";
import { withCsrfHeader } from "@/lib/csrf";
import { reviewBudgetMs, ADVICE_VERSION, safeAdviceText, type CheckSource, type JobAdvice } from "@/lib/jobAdvice";
import { currentEmailLink, JobCheckNotice } from "./JobCheckNotice";
import { isUntouchedExample } from "@/lib/jobExamples";
import { takeHomeCheck, takeHomeVideo } from "@/lib/jobLink";
import { jobCheckVideoLine, type JobCheckVideoProgress } from "@/lib/jobCheckVideo";
import { jobKindLabel } from "@/lib/jobDetailKinds";
import type { Check } from "@/lib/jobCheck";
import type { OfferJobType } from "@/lib/pilotOffers";

type Status = "idle" | "busy" | "slow" | "failed" | "timeout" | "local" | "done";

// A home press covers just the words typed there. Never add saved answers or
// earlier calculator edits to that request. Later edits need their own press.
export function useJobReview(ready: boolean, enabled: boolean, words: string, revision: string,
  task: string, description: string, onReviewed: (result: JobAdvice) => void) {
  const [status, setStatus] = useState<Status>("idle");
  const active = useRef<AbortController | null>(null);
  // A video chosen in the home box (owner, 2026-12-20). It goes up beside the first check and never holds it back; once
  // read, its id rides with every later check from this page.
  const [video, setVideo] = useState<JobCheckVideoProgress | null>(null);
  const videoId = useRef<string>();
  const sending = useRef<AbortController | null>(null);
  const live = useRef({ revision, check: (_input: string, _source: CheckSource) => Promise.resolve() });
  const exampleOnly = task === description && isUntouchedExample(words);
  const checking = status === "busy" || status === "slow";
  useLayoutEffect(() => {
    setStatus("idle");
    return () => {
      active.current?.abort();
      active.current = null;
    };
  }, [revision, enabled]);
  useLayoutEffect(() => {
    if (!ready) return;
    const home = takeHomeCheck();
    const file = takeHomeVideo();
    if (enabled && home && home === words) {
      void check(description, "home");
      if (file && !exampleOnly) void sendVideo(file, revision);
    }
  }, [ready]);
  // A send still going when the page goes away is stopped.
  useEffect(() => () => sending.current?.abort(), []);
  useEffect(() => {
    if (status !== "busy") return;
    const delay = window.setTimeout(() => setStatus(current => current === "busy" ? "slow" : current), 4000);
    return () => window.clearTimeout(delay);
  }, [status]);

  /**
   * Send the video and wait for it to be read, then run the check once more with it: after the first check has answered,
   * and only if the words are still the ones that press sent. Changed words wait for their own press, which carries it.
   */
  async function sendVideo(file: File, pressed: string) {
    const controller = new AbortController();
    sending.current = controller;
    const { sendJobCheckVideo } = await import("@/lib/jobCheckVideoSend");
    const sent = await sendJobCheckVideo(file, { signal: controller.signal, onProgress: step => { if (!controller.signal.aborted) setVideo(step); } });
    if (controller.signal.aborted) return;
    if ("problem" in sent) return setVideo({ phase: "unread", problem: sent.problem });
    videoId.current = sent.id;
    setVideo({ phase: "read", included: false });
    while (active.current && !controller.signal.aborted) await new Promise(resolve => window.setTimeout(resolve, 150));
    if (!controller.signal.aborted && live.current.revision === pressed) void live.current.check(description, "video");
  }

  async function check(input: string, source: CheckSource) {
    if (!enabled || exampleOnly || active.current) return;
    if (!safeAdviceText(input)) return setStatus("local");
    const controller = new AbortController();
    const { signal } = controller;
    active.current = controller;
    setStatus("busy");
    const timeout = window.setTimeout(() => {
      controller.abort();
      active.current = null;
      setStatus("timeout");
    }, reviewBudgetMs(input) + 3000);
    signal.addEventListener("abort", () => window.clearTimeout(timeout), { once: true });
    try {
      const { containsContactDetails, identifyingDetailsRemoved } = await import("@/lib/contactRedaction");
      if (signal.aborted) return;
      if (containsContactDetails(input) || identifyingDetailsRemoved(input, { names: [], contacts: [], addresses: [] })) {
        setStatus("local");
        return;
      }
      const headers = await withAppCheckHeader(await withCsrfHeader({
        "Content-Type": "application/json", "X-Job-Check-Source": source,
      }, { refresh: true }));
      // A video that has been read goes with this check, by its id. None, and the request is as it always was.
      const sentVideo = videoId.current;
      if (signal.aborted) return;
      const response = await fetch("/api/job-check", {
        method: "POST", headers, cache: "no-store", referrerPolicy: "no-referrer", signal,
        body: JSON.stringify({ consent: ADVICE_VERSION, task: input, emailLink: currentEmailLink(), video: sentVideo }),
      });
      if (signal.aborted) return;
      if (response.status === 504) return setStatus("timeout");
      if (!response.ok) throw new Error();
      const result: JobAdvice = await response.json();
      if (!result.facts && (!result.capability || !result.question)) throw new Error();
      if (!signal.aborted) {
        onReviewed(result);
        setStatus("done");
        if (sentVideo) setVideo({ phase: "read", included: true });
      }
    } catch {
      if (!signal.aborted) setStatus("failed");
    } finally {
      window.clearTimeout(timeout);
      if (active.current === controller) active.current = null;
    }
  }
  live.current = { revision, check };
  return { status, checking, exampleOnly, video,
    run: () => void check(task, status === "failed" || status === "timeout" ? "retry" : "post"),
    recheck: () => void check(task, "clarification") };
}

// Only show explicit figures from this job while the assessment is pending.
function JobSnapshot({ check }: { check?: Check }) {
  if (!check || check.conflict) return null;
  const { people } = check.figures;
  const known = [
    people && (people === 1 ? "1 person" : `${people} people`),
    check.hours && `${check.hours}-hour shift`,
    check.retainCrew && "Keeping current staff",
  ].filter(Boolean);
  return known.length ? <p className="dj-known">{known.join(" · ")}</p> : null;
}

type PanelProps = {
  check?: Check;
  clarify?: (answer: string) => string | void; status: Status; run: () => void; advice?: JobAdvice;
  kind: OfferJobType | null; onKind: (kind: OfferJobType) => void;
};

/** The result panel, and under it one line saying where a video added on the home page stands (owner, 2026-12-20). */
export function JobAdvicePanel({ video, ...panel }: PanelProps & { video?: JobCheckVideoProgress | null }) {
  return <>
    <AdvicePanel {...panel} />
    {video && <p className="dj-video" role="status">{jobCheckVideoLine(video)}</p>}
  </>;
}

function AdvicePanel({ status, run, advice, kind, onKind, clarify, check }: PanelProps) {
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState("");
  function submitAnswer() {
    if (answer.trim()) setError(clarify?.(answer.trim()) || "");
  }
  const failed = status === "failed" || status === "timeout";
  if (status === "busy" || status === "slow") return <div className="dj-advice" role="status">
    <strong className="dj-thinking">{status === "slow" ? "Still checking your job…" : "Checking your job…"}</strong>
    <JobSnapshot check={check} />
  </div>;
  if (status === "local") return <p className="bare-helper" role="status">Basic estimate only. Check the description for contact details or addresses and try again.</p>;
  const clarification = advice?.question && clarify && <div className="dj-clarify">
      <label>{advice.uncertain && advice.question}
        <input aria-label={advice.question} className="bare-input" placeholder={advice.uncertain ? undefined : "Optional"} value={answer} onChange={e => { setAnswer(e.target.value); setError(""); }}
          onKeyDown={e => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              submitAnswer();
            }
          }} />
      </label>
      {error && <p role="alert">{error}</p>}
      {answer.trim() && <>
        <button type="button" className="dj-chip" onClick={submitAnswer}>Update answer</button>
        <small><JobCheckNotice /></small>
      </>}
    </div>;
  if (advice) return <div className="dj-advice" aria-live="polite">
    {advice.approach || advice.limitation ? <p>{[advice.approach, advice.limitation].filter(Boolean).join(" ")}</p> :
      advice.capability && <p>We haven’t confirmed whether a robot can {advice.capability}.</p>}
    {clarification && (advice.uncertain ? clarification : <details className="dj-refine">
      <summary>{advice.question}</summary>
      {clarification}
    </details>)}
    {advice.kind && advice.kind !== kind && advice.kind !== "other" &&
      <button type="button" className="dj-skip" onClick={() => onKind(advice.kind!)}>
        Check as {jobKindLabel(advice.kind)}
      </button>}
  </div>;
  return <div className="dj-advice">
    {failed && <JobSnapshot check={check} />}
    {failed && <p role="status">Your description is saved in this tab. You can retry or request a private update.</p>}
    <button className="dj-chip" type="button" aria-describedby="ai-notice" onClick={run}>
      {failed ? "Try again" : "Check my job"}
    </button>
    <p id="ai-notice"><JobCheckNotice /></p>
  </div>;
}
