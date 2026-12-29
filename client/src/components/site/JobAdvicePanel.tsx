import { useMeasuredView } from "@/lib/useMeasuredView";
import { measure, measurementHeaders, measureResponse } from "@/lib/visitMetrics";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { withAppCheckHeader } from "@/lib/appCheck";
import { POSTING_OPEN } from "@/lib/client-env";
import { JOB_CHECK_NEEDS_WORDS } from "@/lib/publicCopy";
import { withCsrfHeader } from "@/lib/csrf";
import { fetchRetryingCsrf } from "@/lib/csrfFetch";
import { reviewBudgetMs, ADVICE_VERSION, enoughToCheck, noContactShapes, type CheckSource, type JobAdvice } from "@/lib/jobAdvice";
import { currentEmailLink, useLinkNotice } from "./JobCheckNotice";
import { isUntouchedExample, type TabStarter } from "@/lib/jobExamples";
import { dropHomeVideo, heldHomeVideo, homeCheck, homeTabStarter, homeVideoLost, takeHomeCheck, takeHomeVideo } from "@/lib/jobLink";
import { CHECKING_WITH_VIDEO, CHECK_WITH_VIDEO, CHECK_WITH_VIDEO_FAILED, REMOVE_VIDEO, jobCheckVideoLine, type JobCheckVideoProblem, type JobCheckVideoProgress } from "@/lib/jobCheckVideo";
import { jobKindLabel } from "@/lib/jobDetailKinds";
import type { Check } from "@/lib/jobCheck";
import type { OfferJobType } from "@/lib/pilotOffers";

// Both protections are required independently. Only start these reads on an
// actual submission, after the contact checks, never while the user is typing.
async function reviewHeaders(source: CheckSource) {
  const [csrf, attestation] = await Promise.all([
    withCsrfHeader({ "Content-Type": "application/json", "X-Job-Check-Source": source }),
    withAppCheckHeader({}),
  ]);
  return { ...csrf, ...attestation };
}

type Status = "idle" | "busy" | "slow" | "failed" | "timeout" | "local" | "short" | "done";
/**
 * What the server says it did with the video a check was sent (`X-Job-Check-Video`): made the answer with it ("used"),
 * could not get at it just now ("unavailable": it still has it), or does not hold a reading of it at all ("none").
 */
function videoAnswer(response: { headers?: { get?(name: string): string | null } }): "used" | "unavailable" | "none" {
  const said = response.headers?.get?.("X-Job-Check-Video");
  return said === "used" || said === "unavailable" ? said : "none";
}
/** Whether the person is part-way through typing something: an answer on the page is never swapped under that. */
function typing() {
  const field = document.activeElement;
  return (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) && field.value.trim().length > 0;
}

// A home press covers just the words typed there. Never add saved answers or
// earlier calculator edits to that request. Later edits need their own press.
// `words` is the job as the page holds it (the box's words and each answer under it); `typed` is the box alone.
export function useJobReview(ready: boolean, enabled: boolean, words: string, revision: string,
  task: string, description: string, onReviewed: (result: JobAdvice) => void, typed: string = words) {
  const [status, setStatus] = useState<Status>("idle");
  /** The sentences the last press would not send, shown back to the person. They never leave the page. */
  const [refused, setRefused] = useState<string[]>([]);
  const active = useRef<AbortController | null>(null);
  // A video chosen in the home box (owner, 2026-12-20). It goes up beside the first check and never holds it back or
  // spoils it; once read, its id rides with every later check from this page until the person takes it back.
  const [video, setVideo] = useState<JobCheckVideoProgress | null>(null);
  /** The video as later checks send it: set once it has been read. */
  const videoId = useRef<string>();
  /** The video as the server holds it, from the moment the upload answered: what "Remove video" deletes. */
  const storedId = useRef<string>();
  const sending = useRef<AbortController | null>(null);
  /** The quiet second check, while it is out. */
  const quiet = useRef<AbortController | null>(null);
  /** A check that carries only the video to an answer already shown: out, and whether the person pressed for it. */
  const [adding, setAdding] = useState<"no" | "quiet" | "pressed" | "failed">("no");
  /** The last check that answered: what it sent, for which words, and whether the server used the video. */
  const answered = useRef<{ input: string; revision: string; withVideo: boolean } | null>(null);
  const live = useRef({ revision, onReviewed, enabled });
  live.current = { revision, onReviewed, enabled };
  const [tabPreview, setTabPreview] = useState<{ key: TabStarter; revision: string }>();
  const tabStarter = tabPreview?.revision === revision ? tabPreview.key : undefined;
  const exampleOnly = task === description && (!!tabStarter || isUntouchedExample(words));
  const checking = status === "busy" || status === "slow";
  useLayoutEffect(() => {
    setStatus("idle");
    setAdding("no");
    setTabPreview(previous => previous?.revision === revision ? previous : undefined);
    return () => {
      active.current?.abort();
      active.current = null;
      // The words changed: an answer on its way for the old ones is no longer wanted.
      quiet.current?.abort();
    };
  }, [revision, enabled]);
  // Where a video stands before any check has run to carry it.
  useLayoutEffect(() => {
    if (!ready) return;
    if (heldHomeVideo()) setVideo({ phase: "waiting" });
    else if (homeVideoLost()) setVideo({ phase: "lost" });
  }, [ready]);
  // The home press runs one check, the first time the page can run one, and only for the words still in the box.
  const offered = useRef(false);
  useLayoutEffect(() => {
    if (!ready || !enabled || offered.current) return;
    const home = homeCheck();
    if (!home) return;
    offered.current = true;
    if (home !== typed.trim()) return;
    // An untouched example is never sent: its words are in the box to add to, and a video waits for that check.
    const key = homeTabStarter();
    if (key) {
      if (home === words.trim()) setTabPreview({ key, revision });
      return void takeHomeCheck();
    }
    if (isUntouchedExample(home)) return void takeHomeCheck();
    void check(home === words.trim() ? description : home.replace(/\s+/g, " "), "home");
  }, [ready, enabled, typed]);
  // A send or a quiet check still going when the page goes away is stopped.
  useEffect(() => () => { sending.current?.abort(); quiet.current?.abort(); }, []);
  useEffect(() => {
    if (status !== "busy") return;
    const delay = window.setTimeout(() => setStatus(current => current === "busy" ? "slow" : current), 4000);
    return () => window.clearTimeout(delay);
  }, [status]);

  /**
   * Send the video and wait for it to be read. Then, once any check on its way has answered, check once more with it:
   * quietly, with the words of the last check that answered, and only if those are still the words on the page and no
   * check has carried the video yet. Anything else waits for the person's own press, which carries it.
   */
  async function sendVideo(file: File) {
    const controller = new AbortController();
    sending.current = controller;
    let sent: { id: string } | { problem: JobCheckVideoProblem };
    try {
      const { sendJobCheckVideo } = await import("@/lib/jobCheckVideoSend");
      sent = await sendJobCheckVideo(file, { signal: controller.signal, onStored: id => { storedId.current = id; },
        onProgress: step => { if (!controller.signal.aborted) setVideo(step); } });
    } catch {
      // The part of the page that sends videos could not be loaded, or broke: the answer from the words stands.
      sent = { problem: "failed" };
    }
    if (controller.signal.aborted) return;
    if ("problem" in sent) return setVideo({ phase: "unread", problem: sent.problem });
    videoId.current = storedId.current = sent.id;
    setVideo({ phase: "read", included: false });
    while (active.current && !controller.signal.aborted) await new Promise(resolve => window.setTimeout(resolve, 150));
    const last = answered.current;
    if (controller.signal.aborted || !last || last.withVideo || last.revision !== live.current.revision) return;
    // Not while checks are off for the page (the person has moved on to a company), and not under someone typing.
    if (!live.current.enabled || typing()) return;
    void checkWithVideo(last.input, last.revision, sent.id);
  }

  /**
   * The second check, with the video: made quietly once the video is read, or by the person's press on "Check with my
   * video". It never touches the page's check state: the first answer stays on the page while this one is out, and stays
   * for good unless this one comes back made with the video (review, 2026-12-20: a failed second check had replaced a
   * good answer with a failed one).
   */
  async function checkWithVideo(input: string, forRevision: string, id: string, pressed = false) {
    const controller = new AbortController();
    quiet.current?.abort();
    quiet.current = controller;
    setAdding(pressed ? "pressed" : "quiet");
    let failed = false;
    const timeout = window.setTimeout(() => controller.abort(), reviewBudgetMs(input) + 3000);
    try {
      const headers = await reviewHeaders("video");
      if (controller.signal.aborted) return;
      failed = true;
      const response = await fetchRetryingCsrf("/api/job-check", {
        method: "POST", headers: { ...headers, ...measurementHeaders("check") }, cache: "no-store", referrerPolicy: "no-referrer", signal: controller.signal,
        body: JSON.stringify({ consent: ADVICE_VERSION, task: input, emailLink: currentEmailLink(), video: id }),
      });
      if (controller.signal.aborted || !response.ok) return;
      const result: JobAdvice = await response.json();
      if (!result.facts && (!result.capability || !result.question)) return;
      // The page moved on while this was out (new words, or the person's own check): leave what it shows.
      if (controller.signal.aborted || active.current || live.current.revision !== forRevision || videoId.current !== id) return;
      // Unasked, an answer is never swapped under someone typing, or once checks are off for the page.
      if (!pressed && (!live.current.enabled || typing())) return void (failed = false);
      const said = videoAnswer(response);
      // The server still has the video but could not get at it for this check: it goes with the next one.
      if (said === "unavailable") return;
      failed = false;
      if (said !== "used") return dropVideo();
      live.current.onReviewed(result);
      answered.current = { input, revision: forRevision, withVideo: true };
      setVideo({ phase: "read", included: true });
    } catch {
      // The answer from the words stands; the video goes with the person's next check.
    } finally {
      window.clearTimeout(timeout);
      if (quiet.current === controller) {
        quiet.current = null;
        setAdding(pressed && failed ? "failed" : "no");
      }
    }
  }

  // The answer on the page is the last one that came back for these words, and the video read since is not in it.
  const last = answered.current;
  const checkAgain = video?.phase === "read" && !video.included && !checking && adding !== "quiet" && last?.revision === revision
    ? { busy: adding === "pressed", failed: adding === "failed",
      run: () => { if (videoId.current) void checkWithVideo(last.input, last.revision, videoId.current, true); } }
    : undefined;

  /** The server answered without the video (it no longer holds a reading of it): say so and stop sending it. */
  function dropVideo() {
    videoId.current = undefined;
    setVideo({ phase: "unread", problem: "unread" });
  }

  /** The person takes the video back: nothing more is sent or checked with it, and the server is asked to delete it. */
  function removeVideo() {
    dropHomeVideo();
    const id = storedId.current;
    videoId.current = storedId.current = undefined;
    sending.current?.abort();
    quiet.current?.abort();
    setVideo({ phase: "removed" });
    if (id) void import("@/lib/jobCheckVideoSend").then(({ removeJobCheckVideo }) => removeJobCheckVideo(id)).catch(() => undefined);
  }

  /** A new job takes nothing over from the last one: a video still waiting goes with it no further. */
  function forgetWaitingVideo() {
    dropHomeVideo();
    setVideo(current => current?.phase === "waiting" || current?.phase === "lost" ? null : current);
  }

  async function check(input: string, source: CheckSource) {
    if (!enabled || active.current) return;
    if (source !== "home") measure("check_clicked");
    if (exampleOnly) return;
    if (!noContactShapes(input)) {
      measure("check_local");
      setRefused([]);
      setStatus("local");
      // The quick screen does not say which words: find them, with the detectors too.
      void import("@/lib/contactRedaction").then(detectors => setRefused(refusedSentences(input, detectors))).catch(() => undefined);
      return;
    }
    if (!enoughToCheck(input)) {
      measure("check_local");
      setStatus("short");
      return;
    }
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
      const detectors = await import("@/lib/contactRedaction");
      if (signal.aborted) return;
      if (holdsDetail(input, detectors)) {
        measure("check_local");
        setRefused(refusedSentences(input, detectors));
        setStatus("local");
        return;
      }
      const headers = await reviewHeaders(source);
      // A video that has been read goes with this check, by its id. None, and the request is as it always was.
      const sentVideo = videoId.current;
      if (signal.aborted) return;
      // The first check that goes out uses the home press up and takes its video with it.
      takeHomeCheck();
      const file = takeHomeVideo();
      const request = fetchRetryingCsrf("/api/job-check", {
        method: "POST", headers: { ...headers, ...measurementHeaders("check") }, cache: "no-store", referrerPolicy: "no-referrer", signal,
        body: JSON.stringify({ consent: ADVICE_VERSION, task: input, emailLink: currentEmailLink(), video: sentVideo }),
      });
      // Beside the check, never ahead of it.
      if (file) void sendVideo(file);
      const response = await request;
      if (signal.aborted) return;
      if (response.status === 504) return setStatus("timeout");
      if (!response.ok) throw new Error();
      const result: JobAdvice = await response.json();
      if (!result.facts && (!result.capability || !result.question)) throw new Error();
      if (!signal.aborted) {
        onReviewed(result);
        measureResponse(response);
        measure("check_result");
        setStatus("done");
        // The server says whether it used the video: the page claims it only then.
        const said = sentVideo ? videoAnswer(response) : "none";
        const withVideo = said === "used";
        answered.current = { input, revision, withVideo };
        if (sentVideo && videoId.current === sentVideo) {
          if (withVideo) setVideo({ phase: "read", included: true });
          else if (said === "unavailable") setVideo({ phase: "read", included: false });
          else dropVideo();
        }
      }
    } catch {
      if (!signal.aborted) setStatus("failed");
    } finally {
      window.clearTimeout(timeout);
      if (active.current === controller) active.current = null;
    }
  }
  return { status, refused, checking, exampleOnly, tabStarter, video, checkAgain, removeVideo, forgetWaitingVideo,
    run: () => void check(task, status === "failed" || status === "timeout" ? "retry" : "post"),
    send: (source: CheckSource) => void check(task, source) };
}

type Detectors = Pick<typeof import("@/lib/contactRedaction"), "containsContactDetails" | "identifyingDetailsRemoved">;
const holdsDetail = (words: string, { containsContactDetails, identifyingDetailsRemoved }: Detectors) =>
  containsContactDetails(words) || identifyingDetailsRemoved(words, { names: [], contacts: [], addresses: [] });
/** The sentences that hold what stopped a check, three at most. None when no one sentence holds it. */
function refusedSentences(input: string, detectors: Detectors) {
  return input.replace(/([.!?])\s+/g, "$1\n").split("\n")
    .filter(sentence => sentence.trim() && (!noContactShapes(sentence) || holdsDetail(sentence, detectors))).slice(0, 3);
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
  resultSummary?: string;
  check?: Check; refused?: string[];
  clarify?: (answer: string) => string | void; status: Status; run: () => void; advice?: JobAdvice;
  kind: OfferJobType | null; onKind: (kind: OfferJobType) => void;
};

type VideoProps = {
  video?: JobCheckVideoProgress | null; onRemoveVideo?: () => void;
  /** Present while the answer shown did not have the video that has been read. */
  checkAgain?: { busy: boolean; failed: boolean; run: () => void };
};

/**
 * The result panel, and under it one line saying where a video added on the home page stands (owner, 2026-12-20). While
 * the video is in play the line ends with "Remove video", which takes it out of every later check and deletes it.
 */
export function JobAdvicePanel({ video, onRemoveVideo, checkAgain, ...panel }: PanelProps & VideoProps) {
  return <>
    <AdvicePanel {...panel} />
    {video && <JobVideoLine video={video} onRemoveVideo={onRemoveVideo} checkAgain={panel.advice ? checkAgain : undefined} />}
  </>;
}

/** Drawn under the result, and on its own where there is no result panel: a video is never dropped without a word. */
export function JobVideoLine({ video, onRemoveVideo, checkAgain }: VideoProps & { video: JobCheckVideoProgress }) {
  const inPlay = video.phase !== "unread" && video.phase !== "removed" && video.phase !== "lost";
  return <p className="dj-video">
    <span role="status">{jobCheckVideoLine(video)}{checkAgain?.failed && ` ${CHECK_WITH_VIDEO_FAILED}`}</span>
    {checkAgain && <> <button type="button" className="dj-video-remove" disabled={checkAgain.busy} onClick={checkAgain.run}>
      {checkAgain.busy ? CHECKING_WITH_VIDEO : CHECK_WITH_VIDEO}
    </button></>}
    {inPlay && onRemoveVideo && <> <button type="button" className="dj-video-remove" onClick={onRemoveVideo}>{REMOVE_VIDEO}</button></>}
  </p>;
}

function AdvicePanel({ status, run, advice, kind, onKind, clarify, check, refused, resultSummary }: PanelProps) {
  const result = useRef<HTMLDivElement>(null);
  const linkNotice = useLinkNotice();
  useMeasuredView(result, "result_visible", !!advice && status === "done");
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState("");
  function submitAnswer() {
    if (answer.trim()) setError(clarify?.(answer.trim()) || "");
  }
  const failed = status === "failed" || status === "timeout";
  if (status === "busy" || status === "slow") return <div className="dj-advice" role="status">
    <strong className="dj-thinking">{status === "slow" ? "Still checking your job…" : "Checking your job…"}</strong>
    <p>We’re checking what a robot could handle. We may ask for one more detail.</p>
    <JobSnapshot check={check} />
  </div>;
  if (status === "short") return <p className="bare-helper" role="status">{JOB_CHECK_NEEDS_WORDS}</p>;
  if (status === "local") return <p className="bare-helper" role="status">Basic estimate only. Check the description for contact details or addresses and try again.
    {refused?.map((sentence, index) => <span key={index}> “{sentence}”</span>)}</p>;
  const needsDetail = advice?.uncertain || advice?.verdict === "unclear";
  const clarification = advice?.question && clarify && <div className="dj-clarify">
      <label>{needsDetail && advice.question}
        <input aria-label={advice.question} className="bare-input" placeholder={needsDetail ? undefined : "Optional"} value={answer} onChange={e => { setAnswer(e.target.value); setError(""); }}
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
        {linkNotice && <small>{linkNotice}</small>}
      </>}
    </div>;
  if (advice) return <div ref={result} className="dj-advice" aria-live="polite">
    {resultSummary ? <p>{resultSummary}</p> : advice.approach || advice.limitation ? <p>{[advice.approach, advice.limitation].filter(Boolean).join(" ")}</p> :
      advice.capability && <p>We haven’t confirmed whether a robot can {advice.capability}.</p>}
    {clarification && (needsDetail ? clarification : <details className="dj-refine">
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
    {failed && <p role="status">Your description is saved in this tab. Try again to check the job against measured runs.</p>}
    <button className={POSTING_OPEN ? "dj-chip" : "dj-chip dj-chip-solid"} type="button" aria-describedby={linkNotice ? "ai-notice" : undefined} data-measure-target="check_job" onClick={run}>
      {failed ? "Try again" : "Check my job"}
    </button>
    {linkNotice && <p id="ai-notice">{linkNotice}</p>}
  </div>;
}
