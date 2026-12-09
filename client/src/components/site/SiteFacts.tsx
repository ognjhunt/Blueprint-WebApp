import { useEffect, useId, useRef, useState } from "react";
import { withCsrfHeader } from "@/lib/csrf";
import {
  JOB_FACT_CHOICES, JOB_FACT_QUESTIONS, JOB_FACT_WHY, SITE_FACTS_HEADING, SITE_FACTS_LEAD, SITE_JOB_FACT_KEYS, SPACE_FACTS_HEADING,
  SPACE_FACTS_LEAD, SPACE_JOB_FACT_KEYS, isSpaceJobFactKey, sanitizeJobFacts, type JobFacts as JobFactsValue,
} from "@/lib/jobFacts";

export const SITE_FACTS_NOT_SAVED = "Your answer could not be saved. Try again shortly.";
export const SITE_FACTS_SAVED = "Saved";
/** Under a question whose answer was read from the site's description (spec 2026-12-09, "AI speed-ups" A), before its words. */
export const SITE_FACTS_READ_FROM = "Read from your description:";

type SiteKey = (typeof SITE_JOB_FACT_KEYS)[number];
type Answers = Partial<Record<SiteKey, string>>;

const answersOf = (facts: unknown): Answers => {
  const clean = sanitizeJobFacts(facts);
  const answers: Answers = {};
  for (const key of SITE_JOB_FACT_KEYS) if (clean?.[key]) answers[key] = clean[key] as string;
  return answers;
};
/** The words each answer read from the description was read from (`fromDescription`); gone once the site taps its own. */
const sourcesOf = (facts: unknown): Answers => {
  const from = (sanitizeJobFacts(facts)?.fromDescription ?? {}) as Record<string, string>;
  const sources: Answers = {};
  for (const key of SITE_JOB_FACT_KEYS) if (from[key]) sources[key] = from[key];
  return sources;
};

/**
 * The five an AI-robot deployment company judges a job by (owner, 2026-12-06; `SITE_JOB_FACT_KEYS`): whether a company
 * could record at the work area, whether it could use those recordings to improve its robot, who is near the work, what
 * a mistake costs, and what kind of place it is. On the site's job page only, after posting, in a block of their own
 * under the quick questions: every question shown at once, each one tap from a fixed list, none required, a tap saves at
 * once through the quick questions' route (`/api/job-facts`) and a tap on another choice changes it. The block says that
 * companies see the answers with the job; the recording questions say an answer is not a permission, and the kind of
 * place that companies see it with the city and state. Under them, the four about the space (`SPACE_JOB_FACT_KEYS`, spec
 * 2026-12-09) in a short group of their own, headed "The space", working the same way; its lead says companies see them.
 * An answer read from the site's description (power, network, conditions: spec 2026-12-09, "AI speed-ups" A) shows as
 * pressed, with the words it was read from under its question; a tap on another choice saves it as any tap does.
 */
export function SiteFacts({ token, facts, onSaved }: { token: string; facts?: unknown; onSaved?: (facts: JobFactsValue) => void }) {
  const [answers, setAnswers] = useState<Answers>(() => answersOf(facts));
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const groupId = useId();
  // A fresh read of the job (the page polls) replaces the answers only when the stored value changed.
  const factsKey = JSON.stringify(answersOf(facts));
  useEffect(() => { setAnswers(JSON.parse(factsKey) as Answers); }, [factsKey]);
  const [sources, setSources] = useState<Answers>(() => sourcesOf(facts));
  const sourcesKey = JSON.stringify(sourcesOf(facts));
  useEffect(() => { setSources(JSON.parse(sourcesKey) as Answers); }, [sourcesKey]);

  // A save in flight, read synchronously: two presses in the same tick send one request.
  const saving = useRef(false);
  async function choose(key: SiteKey, code: string) {
    if (saving.current || answers[key] === code) return;
    saving.current = true;
    setStatus("saving");
    try {
      const response = await fetch(`/api/job-facts/${encodeURIComponent(token)}`, {
        method: "POST", headers: await withCsrfHeader({ "Content-Type": "application/json" }), referrerPolicy: "no-referrer",
        body: JSON.stringify({ key, code }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || result?.ok !== true) throw new Error("not saved");
      const stored = sanitizeJobFacts(result.jobFacts);
      setAnswers(stored ? answersOf(stored) : { ...answers, [key]: code });
      setSources(stored ? sourcesOf(stored) : { ...sources, [key]: undefined });
      if (stored) onSaved?.(stored);
      setStatus("saved");
    } catch {
      setStatus("error");
    } finally {
      saving.current = false;
    }
  }

  // One question: its words, its line when it has one, and its choices, a tap on one saving it.
  const question = (key: SiteKey) => <div key={key} role="group" aria-labelledby={`${groupId}-${key}`}
    aria-describedby={JOB_FACT_WHY[key] ? `${groupId}-${key}-why` : undefined} className="site-facts-question">
    <p id={`${groupId}-${key}`} className="site-job-fact-question">{JOB_FACT_QUESTIONS[key]}</p>
    {JOB_FACT_WHY[key] && <p id={`${groupId}-${key}-why`} className="ms-field-hint site-job-fact-why">{JOB_FACT_WHY[key]}</p>}
    {sources[key] && <p className="ms-field-hint site-job-fact-hint">{`${SITE_FACTS_READ_FROM} "${sources[key]}"`}</p>}
    <div className="site-job-fact-choices">
      {JOB_FACT_CHOICES[key].map(choice => <button key={choice.code} type="button" className="site-job-fact-choice"
        aria-pressed={answers[key] === choice.code} aria-disabled={status === "saving" || undefined}
        onClick={() => void choose(key, choice.code)}>{choice.label}</button>)}
    </div>
  </div>;

  return <section aria-labelledby={`${groupId}-heading`} className="site-job-facts jp-section" data-testid="site-facts">
    <h2 id={`${groupId}-heading`} className="site-job-facts-heading jp-section-title">{SITE_FACTS_HEADING}</h2>
    <div className="jp-card jp-facts-card">
      <p className="ms-field-hint">{SITE_FACTS_LEAD}</p>
      {SITE_JOB_FACT_KEYS.filter(key => !isSpaceJobFactKey(key)).map(question)}
      <section aria-labelledby={`${groupId}-space`} className="site-facts-space">
        <h3 id={`${groupId}-space`} className="site-facts-space-heading">{SPACE_FACTS_HEADING}</h3>
        <p className="ms-field-hint">{SPACE_FACTS_LEAD}</p>
        {SPACE_JOB_FACT_KEYS.map(question)}
      </section>
      {/* Takes no room while empty, and stays on the page so what it says is read out. */}
      <p role="status" aria-live="polite" className="ms-field-hint jp-facts-saving">
        {status === "saving" ? "Saving…" : status === "saved" ? SITE_FACTS_SAVED : ""}
      </p>
      {status === "error" && <p role="alert">{SITE_FACTS_NOT_SAVED}</p>}
    </div>
  </section>;
}

export default SiteFacts;
