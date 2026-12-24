import { useEffect, useRef, useState, type FormEvent } from "react";
import { withAppCheckHeader } from "@/lib/appCheck";
import { withCsrfHeader } from "@/lib/csrf";
import { jobKindLabel } from "@/lib/jobDetailKinds";
import type { MatchDetails } from "@/lib/matchDetails";
import { US_STATE_NAMES, type OfferJobType } from "@/lib/pilotOffers";
import { CITY_MAX, cleanCity, validCity, type Criterion } from "@/lib/taskUpdates";
import { stageLabels, type Milestone } from "@/lib/researchDesk";
import { MatchFields, matchingFields, openInvalidSections, type Watch } from "./MatchFields";

type SavedAnswers = {
  kind: OfferJobType;
  task: string;
  city?: string;
  state?: string;
  details?: MatchDetails;
  criterion?: Criterion;
  editToken: string;
  reference?: string;
  offer?: Offer;
  offers?: Offer[];
};
type Offer = { company: string; summary: string; version: string; slug: string; stage?: Milestone };

async function request(action: "open-edit" | "details" | "introduction", body: object) {
  return fetch(`/api/task-updates/${action}`, {
    method: "POST",
    credentials: "same-origin",
    referrerPolicy: "no-referrer",
    cache: "no-store",
    headers: await withAppCheckHeader(await withCsrfHeader({ "Content-Type": "application/json" }, { refresh: true })),
    body: JSON.stringify(body),
  });
}

export function WaitlistEditor({ token }: { token: string }) {
  const [view, setView] = useState<"prompt" | "editing" | "expired" | "unavailable">(token ? "prompt" : "expired");
  const [answers, setAnswers] = useState<SavedAnswers>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const opening = useRef(false);
  const saving = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const errorLine = useRef<HTMLParagraphElement>(null);
  useEffect(() => { heading.current?.focus(); }, [view]);
  useEffect(() => { if (error) errorLine.current?.focus(); }, [error]);

  async function open() {
    // Once sent, a failed connection can still have used up the one-time link.
    if (opening.current) return;
    opening.current = true;
    setBusy(true);
    try {
      const response = await request("open-edit", { token });
      if (response.status === 404 || response.status === 409) return setView("expired");
      if (!response.ok) throw new Error();
      const { kind, task, city, state, details, criterion, editToken, offer, offers = offer ? [offer] : [], reference }: SavedAnswers = await response.json();
      if (typeof task !== "string" || typeof editToken !== "string" || !editToken) throw new Error();
      setAnswers({ kind, task, city, state, details, criterion, editToken, offers, reference });
      setView("editing");
    } catch {
      setView("unavailable");
    } finally {
      setBusy(false);
    }
  }

  const details = answers?.details;
  const watch: Watch = {
    clarify: () => {},
    question: details?.followUp?.question,
    baseline: details?.volume && { ...details.volume, quote: "" },
    people: details?.people,
    teamHours: details?.teamHours,
    pay: details?.wage?.hourly,
  };

  // A request is introduced to one company, so one press settles every card.
  const asked = answers?.offers?.some(offer => offer.stage);

  async function introduce(offer: Offer) {
    if (!answers || asked || saving.current) return;
    saving.current = true;
    setBusy(true);
    setError("");
    try {
      const res = await request("introduction", { token: answers.editToken, version: offer.version, requestIntroduction: true });
      if (!res.ok) throw new Error();
      setAnswers({ ...answers, offers: answers.offers?.map(item => item === offer ? { ...offer, stage: "requested" } : item) });
      setMessage("Fullshift received your request. The company hasn’t received your details.");
    } catch { setError("We couldn’t confirm this request. Reopen your answers with a fresh link to check the current offer."); }
    finally { saving.current = false; setBusy(false); }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!answers || saving.current) return;
    setMessage("");
    setError("");
    const fields = new FormData(event.currentTarget);
    const city = cleanCity(String(fields.get("city") ?? ""));
    if (city && !validCity(city)) return setError("Enter just the city name, or leave it blank.");
    saving.current = true;
    setBusy(true);
    try {
      const response = await request("details", { token: answers.editToken, city: city || null, ...matchingFields(fields, watch, answers.criterion) });
      if (response.status === 404 || response.status === 409) {
        setAnswers(undefined);
        return setView("expired");
      }
      if (response.status === 400) return setError("Check your answers and try again.");
      if (!response.ok) throw new Error();
      const { changed } = await response.json().catch(() => ({}));
      // An offer is checked against the answers, so only a change to them ends it. A meeting already asked for stands.
      const kept = changed === false ? answers.offers : answers.offers?.filter(offer => offer.stage);
      const ended = (answers.offers?.length ?? 0) - (kept?.length ?? 0);
      setAnswers({ ...answers, offers: kept });
      setMessage("Your answers were saved." + (ended > 1 ? " The earlier offers no longer apply to them."
        : ended ? " The earlier offer no longer applies to them." : ""));
    } catch {
      setError("We couldn’t confirm that your answers were saved. Try again.");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  return <section className="dj-updates" aria-labelledby="waitlist-editor-title" data-measure-ignore>
    <h1 id="waitlist-editor-title" ref={heading} tabIndex={-1}>{answers ? "Edit your saved answers" : "Your saved answers"}</h1>
    {view === "prompt" && <>
      <p>Open the answers you saved with your private request. This link works once.</p>
      <button type="button" className="dj-chip dj-chip-solid" disabled={busy} onClick={() => void open()}>
        {busy ? "Opening…" : "Open saved answers"}
      </button>
    </>}
    {(view === "expired" || view === "unavailable") && <>
      <p>{view === "expired" ? "This edit link expired or was already used." : "We couldn’t open your saved answers."}</p>
      <p>Use the stop code in your email to request a new edit link.</p>
      <a className="bare-inline-link" href="/post#stop-updates">Get a new edit link</a>
    </>}
    {view === "editing" && answers && <>
      <p><strong>{jobKindLabel(answers.kind)}</strong></p>
      <p style={{ whiteSpace: "pre-wrap" }}>{answers.task}</p>
      {!asked && (answers.offers?.length ?? 0) > 1 && <p>You can ask to meet one company for this job.</p>}
      {answers.offers?.map(offer => <div className="dj-match-card" key={offer.slug}>
        <h3>{offer.company}</h3>
        <p>{offer.summary}</p>
        <p>Confirm sustained output, staffing and local support before a trial. These are published terms, not a quote.</p>
        <a href={"/companies/" + offer.slug} target="_blank" rel="noreferrer" className="bare-inline-link">Review the company</a>
        {offer.stage ? <div><strong>{stageLabels[offer.stage]}</strong>
          {offer.stage === "requested" && <p>To arrange a conversation, <a className="bare-inline-link" href={"mailto:hello@tryblueprint.io?subject=" + encodeURIComponent("Meeting request " + answers.reference)}>write to Fullshift</a> with reference {answers.reference}. You choose what to share.</p>}</div> :
          !asked && <><p>Ask Fullshift to help you meet this team. We’ll need both sides to agree before sharing contact details. Your saved answers stay private.</p>
            <button className="dj-chip dj-chip-solid" type="button" disabled={busy} onClick={() => void introduce(offer)}>Ask to meet</button>
          </>}
      </div>)}
      <form method="post" autoComplete="off" onSubmit={save} onChange={() => setMessage("")} onInvalid={openInvalidSections}>
        <MatchFields watch={watch} suggested={answers.criterion} savedDetails={details} editing defaultExpanded busy={busy} consent={null}
          stateField={<>
            <label>Job site city (optional)<input className="bare-input" name="city" defaultValue={answers.city}
              autoCapitalize="words" maxLength={CITY_MAX} /></label>
            <label>Job state {answers.criterion?.barrier === "coverage" ? "(required)" : "(optional)"}
              <select className="bare-select" name="state" defaultValue={answers.state ?? ""} required={answers.criterion?.barrier === "coverage"}>
                <option value="">{answers.criterion?.barrier === "coverage" ? "Choose a state" : "Any state"}</option>
                {Object.entries(US_STATE_NAMES).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
              </select>
            </label>
          </>} />
        {error && <p role="alert" tabIndex={-1} ref={errorLine}>{error}</p>}
        <p role="status">{message}</p>
      </form>
    </>}
  </section>;
}
