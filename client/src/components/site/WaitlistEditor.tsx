import { useEffect, useRef, useState, type FormEvent } from "react";
import { withAppCheckHeader } from "@/lib/appCheck";
import { withCsrfHeader } from "@/lib/csrf";
import { jobKindLabel } from "@/lib/jobDetailKinds";
import type { MatchDetails } from "@/lib/matchDetails";
import { US_STATE_NAMES, type OfferJobType } from "@/lib/pilotOffers";
import { CITY_MAX, cleanCity, validCity, type Criterion } from "@/lib/taskUpdates";
import { MatchFields, matchingFields, type Watch } from "./MatchFields";

type SavedAnswers = {
  kind: OfferJobType;
  task: string;
  city?: string;
  state?: string;
  details?: MatchDetails;
  criterion?: Criterion;
  editToken: string;
};

async function request(action: "open-edit" | "details", body: object) {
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
      const { kind, task, city, state, details, criterion, editToken }: SavedAnswers = await response.json();
      if (typeof task !== "string" || typeof editToken !== "string" || !editToken) throw new Error();
      setAnswers({ kind, task, city, state, details, criterion, editToken });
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
      setMessage("Your answers were saved.");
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
      <form method="post" autoComplete="off" onSubmit={save} onChange={() => setMessage("")}>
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
