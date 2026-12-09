import { useEffect, useRef, useState } from "react";
import { JobFacts } from "@/components/site/JobFacts";
import { SiteFacts, type SaveStatus } from "@/components/site/SiteFacts";
import {
  JOB_FACTS_MORE_HEADING, MATTER_LEAD_OFFERS, MORE_QUESTIONS_ANSWERED, SITE_FACTS_MORE_HEADING, SITE_JOB_FACT_KEYS, isSpaceJobFactKey, moreQuestionsSummary, sanitizeJobFacts,
  type JobFactKey, type JobFacts as JobFactsValue, type JobReading,
} from "@/lib/jobFacts";
import type { SiteJobBrief } from "@/lib/jobBrief";
import { fitFactOf, fitQuestionKeys, jobPageQuestions, slotAnswersOf, type TapQuestion } from "@/lib/adaptiveTaps";
import { questionsThatMatter, type MatterOffer } from "@/lib/questionsThatMatter";


/**
 * The site's questions on its job page (spec 2026-12-09, part J; owner, 2026-12-09: "only the few questions that matter for
 * the offers that fit, with the rest folded away"). Both paths of the page render it where they rendered `JobFacts` and
 * `SiteFacts`.
 *
 * Open: the questions the offers that fit are waiting on (`questionsThatMatter`, at most three), the fit ones in `JobFacts`
 * one at a time, the space ones in `SiteFacts`, under one line saying why when they come from the offers. With no offer
 * waiting on anything, the first three unanswered fit questions, as before. Folded: every other question, the business
 * questions, the brief's own and the rest about the site, under one quiet line that counts those not answered. Nothing is
 * removed and nothing is required.
 *
 * The open list is worked out once per mount, and again only when the set of fitting offers changes, so a save never
 * reorders the page under the site's finger. The fold stays mounted while closed (an answer, a skip or a half-typed number
 * stays), and opens by itself when a save inside it starts or fails, and stays open while one runs.
 */
export function JobQuestions({ token, facts, onSaved, taskFamily, reading = null, brief = null, startDate = false, offers,
  askJob = true, askSite = true }: {
  token: string; facts?: unknown; onSaved?: (facts: JobFactsValue) => void; taskFamily?: string;
  reading?: JobReading | null; brief?: SiteJobBrief | null; startDate?: boolean;
  /** The deployment offers that fit the job, as the page has them (`companyStatus.pilotOffers.offers`). */
  offers?: readonly (MatterOffer & { offerRef?: string })[] | null;
  /** Whether the job's quick questions are asked here (`JobFacts`). */
  askJob?: boolean;
  /** Whether the questions about the site are asked here (`SiteFacts`). */
  askSite?: boolean;
}) {
  // The answers as stored, from the page's read or the newest save in either block, so each block sees the other's.
  const [current, setCurrent] = useState<unknown>(facts);
  const factsKey = JSON.stringify(sanitizeJobFacts(facts));
  useEffect(() => { setCurrent(facts); }, [factsKey]);
  const saved = (next: JobFactsValue) => { setCurrent(next); onSaved?.(next); };
  const answers = slotAnswersOf(current);
  const named = reading ?? brief?.reading ?? null;

  // The open list: at mount, and again only when the set of fitting offers changes, or one of them stops waiting (it turns
  // Not a fit, or its request is declined, ended or refused), so the lead never says an offer waits when none does.
  const offersKey = JSON.stringify((offers ?? []).map((offer, index) =>
    `${offer.offerRef ?? String(index)}:${offer.notAFit ? "not_a_fit" : offer.request?.state ?? ""}`).sort());
  const work = () => askJob || askSite ? questionsThatMatter({ offers,
    fitKeys: askJob ? fitQuestionKeys({ taskFamily, reading: named, brief, answers }) : [], answers, space: askSite })
    : { keys: [], fromOffers: false };
  const [open, setOpen] = useState(work);
  const workedFor = useRef(offersKey);
  useEffect(() => {
    if (workedFor.current === offersKey) return;
    workedFor.current = offersKey;
    setOpen(work());
  }, [offersKey]);

  const openFit = open.keys.filter(key => !isSpaceJobFactKey(key));
  const openSpace = open.keys.filter(isSpaceJobFactKey);
  // A fit question is open by the fact it answers, whichever way it is asked (a weight as a range or as a typed number).
  const factOf = (key: JobFactKey) => fitFactOf(key) ?? key;
  const openFacts = new Set(openFit.map(factOf));
  const isOpen = (question: TapQuestion) => question.kind === "catalog" && openFacts.has(factOf(question.key));
  // The open block asks them in the order the offers wait on them, most offers first.
  const openInOrder = (asked: TapQuestion[]) => openFit.flatMap(key =>
    asked.filter(question => question.kind === "catalog" && factOf(question.key) === factOf(key)).slice(0, 1));
  const all = askJob ? jobPageQuestions({ taskFamily, reading: named, brief, answers, startDate }) : [];
  const inFold = all.filter(question => !isOpen(question));
  const siteInFold: readonly JobFactKey[] = askSite ? SITE_JOB_FACT_KEYS.filter(key => !openSpace.includes(key)) : [];
  const left = inFold.filter(question => !answers[question.slot]).length + siteInFold.filter(key => !answers[key]).length;

  // The fold stays mounted while closed; it opens by itself when a save inside it starts or fails.
  const [foldOpen, setFoldOpen] = useState(false);
  const [busy, setBusy] = useState<{ job: SaveStatus; site: SaveStatus }>({ job: "idle", site: "idle" });
  const saving = busy.job === "saving" || busy.site === "saving";
  // A save starting or failing inside opens it; while one runs it stays open. Once it has failed the site may close it again.
  useEffect(() => {
    if ([busy.job, busy.site].some(status => status === "saving" || status === "error")) setFoldOpen(true);
  }, [busy.job, busy.site]);

  const lead = open.fromOffers ? MATTER_LEAD_OFFERS : null;
  const shared = { token, facts: current as never, onSaved: saved };
  const jobProps = { ...shared, taskFamily, reading, brief, startDate };
  const fitOpen = askJob && openFit.length > 0;
  return <>
    {fitOpen && <JobFacts {...jobProps} questions={openInOrder} lead={lead} />}
    {askSite && openSpace.length > 0 && <SiteFacts {...shared} only={openSpace} lead={fitOpen ? null : lead} />}
    {(inFold.length > 0 || siteInFold.length > 0) && <details className="jp-more-questions" data-testid="job-questions-more"
      open={foldOpen} onToggle={event => {
        const next = event.currentTarget.open;
        setFoldOpen(next || saving);
        if (!next && saving) event.currentTarget.open = true;
      }}>
      <summary className="jp-more-questions-summary" aria-disabled={saving || undefined}>{left > 0 ? moreQuestionsSummary(left) : MORE_QUESTIONS_ANSWERED}</summary>
      {inFold.length > 0 && <JobFacts {...jobProps} questions={asked => asked.filter(question => !isOpen(question))} testId="job-facts-more"
        heading={JOB_FACTS_MORE_HEADING} quietSave weRead={!fitOpen} onStatus={status => setBusy(was => ({ ...was, job: status }))} />}
      {siteInFold.length > 0 && <SiteFacts {...shared} exclude={openSpace} heading={SITE_FACTS_MORE_HEADING} testId="site-facts-more"
        onStatus={status => setBusy(was => ({ ...was, site: status }))} />}
    </details>}
  </>;
}

export default JobQuestions;
