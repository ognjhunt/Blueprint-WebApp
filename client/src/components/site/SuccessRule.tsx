/**
 * What counts as done (design 2026-12-14, 6; `client/src/lib/successQuestion.ts`): one box, the question worded for the
 * job, and Save. The last screen of the quick questions after posting, with "Skip for now", and its own block on the job
 * page to answer or change later.
 *
 * Saved where the job's success rule has always been, through the brief's confirm route with only `successCriteria`: the
 * site's confirmation stays. The rate and cycle time on file are sent back as they are. A refusal, such as a job with a
 * deployment agreement recorded (`pilot_scope_locked`), is said in the server's own words.
 */
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { withCsrfHeader } from "@/lib/csrf";
import { BareGrowingTextarea } from "@/components/bare/BareForm";
import { SUCCESS_RULE_DRAFTED, SUCCESS_RULE_EMPTY, SUCCESS_RULE_MAX, SUCCESS_RULE_NOT_SAVED, SUCCESS_RULE_SAVE, SUCCESS_RULE_SAVED } from "@/lib/successQuestion";
import { messageOf } from "@/lib/messageOf";

/** The job's success rule on file, as the page's brief read has it. */
export type SuccessCriteriaOnFile = { successDefinition: string | null; successRate: number | null; cycleTimeSeconds: number | null;
  unknown: boolean } | null | undefined;

/** The answer on file: none when the site said it does not know. */
export const successRuleOf = (criteria: SuccessCriteriaOnFile): string =>
  criteria && !criteria.unknown ? criteria.successDefinition?.trim() ?? "" : "";

export function SuccessRuleForm({ id, token, question, criteria, draft = null, headingLevel, onSaved, children }: {
  id: string; token: string; question: string; criteria: SuccessCriteriaOnFile;
  /**
   * The brief's draft from the site's description (design 2026-12-14), typed in the box when no answer is on file, with a
   * line saying so. Saving records it as an answer typed; until then no company reads it.
   */
  draft?: string | null;
  /** In the quick questions the question is the screen's heading; on the job page it labels the box. */
  headingLevel?: 1;
  onSaved?: (successDefinition: string) => void;
  /** Under the Save button: "Skip for now" in the quick questions. */
  children?: ReactNode }) {
  const onFile = successRuleOf(criteria);
  const offered = onFile || draft?.trim() || "";
  const [text, setText] = useState(offered);
  const [state, setState] = useState<"idle" | "saving" | "saved" | "failed">("idle");
  const [error, setError] = useState("");
  const heading = useRef<HTMLHeadingElement | null>(null);
  // A newer read of the job shows its answer while nothing here is being typed or saved.
  useEffect(() => { if (state === "idle" && text === "") setText(offered); }, [offered]);
  // The line stays while the box holds the draft as it was offered.
  const drafted = !onFile && Boolean(draft?.trim()) && text === draft?.trim() && state !== "saved";
  useEffect(() => { if (headingLevel === 1) heading.current?.focus(); }, []);
  async function save(event: FormEvent) {
    event.preventDefault();
    if (state === "saving") return;
    const answer = text.trim();
    if (!answer) { setState("failed"); setError(SUCCESS_RULE_EMPTY); return; }
    setState("saving"); setError("");
    try {
      const response = await fetch(`/api/site-task-brief/${encodeURIComponent(token)}/confirm`, {
        method: "POST", credentials: "include", headers: await withCsrfHeader({ "Content-Type": "application/json" }), referrerPolicy: "no-referrer",
        body: JSON.stringify({ confirmedBy: "site", successCriteria: { successDefinition: answer,
          successRate: criteria?.successRate ?? null, cycleTimeSeconds: criteria?.cycleTimeSeconds ?? null, unknown: false } }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || result?.ok !== true) throw new Error(typeof result?.error === "string" ? result.error : SUCCESS_RULE_NOT_SAVED);
      setText(answer);
      setState("saved");
      onSaved?.(answer);
    } catch (cause) {
      setState("failed");
      setError(messageOf(cause, SUCCESS_RULE_NOT_SAVED));
    }
  }
  return <form className="dj-success-rule" onSubmit={event => void save(event)} aria-labelledby={`${id}-question`}>
    {headingLevel === 1
      ? <div className="dj-taps-head"><h1 id={`${id}-question`} tabIndex={-1} ref={heading}>{question}</h1></div>
      : <p id={`${id}-question`} className="dj-taps-business-question">{question}</p>}
    <BareGrowingTextarea id={`${id}-box`} aria-labelledby={`${id}-question`} value={text} maxLength={SUCCESS_RULE_MAX} rows={3}
      aria-describedby={drafted ? `${id}-drafted` : undefined}
      onChange={event => { setText(event.target.value); if (state !== "saving") setState("idle"); }} />
    {drafted && <p className="dj-taps-why" id={`${id}-drafted`}>{SUCCESS_RULE_DRAFTED}</p>}
    <button type="submit" className="dj-chip dj-chip-solid dj-taps-next" disabled={state === "saving"}>
      {state === "saving" ? "Saving…" : SUCCESS_RULE_SAVE}</button>
    {state === "saved" && <p className="dj-taps-why" role="status">{SUCCESS_RULE_SAVED}</p>}
    {state === "failed" && <p className="dj-error" role="alert">{error}</p>}
    {children}
  </form>;
}
