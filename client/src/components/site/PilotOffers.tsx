import { useState } from "react";
import { CircleAlert, CircleCheck, CircleHelp, CircleX, Clock, ExternalLink, MessageCircle, Send, type LucideIcon } from "lucide-react";
import { withCsrfHeader } from "@/lib/csrf";
import { BareButton } from "@/components/bare/Bare";
import { INTRODUCTION_REQUEST_STATEMENT_VERSION, introduceSentence, isIntroductionStatementVersion } from "@/lib/siteIntroductions";
import {
  ACCEPT_OFFER_LABEL, PILOT_ACCEPTED_PENDING, PILOT_ACCEPT_REFUSED_LINE, PILOT_CONFIRMED_PENDING, PILOT_OFFERS_HEADING, PILOT_OFFERS_LEAD, PILOT_OFFERS_NONE, PILOT_OFFERS_NOT_CHECKED,
  PILOT_QUESTION_LINE, PILOT_REFUSED_LINE, PILOT_REQUEST_FAILED, PILOT_REQUEST_REFUSAL_SENTENCES, REQUEST_PILOT_LABEL,
  isPilotRequestRefusal, pilotConfirmedLine, pilotDeclinedLine, pilotOfferedLine, pilotRequestedLine, pilotUnknownLine,
  type PilotRequestState, type SitePilotOffer, type SitePilotOffers,
} from "@/lib/pilotOffers";
import { PilotSheet } from "@/components/site/PilotSheet";
import { PilotTerms } from "@/components/site/PilotTerms";

/** The mark beside where a request stands. Decoration: the line says it in words. */
const STATE_ICONS: Readonly<Record<PilotRequestState, LucideIcon>> = { requested: Clock, question: MessageCircle, declined: CircleX,
  confirmed: CircleCheck, refused: CircleAlert, offered: Send };

/** A website as a site reads it on a card: its host, without "www."; the address itself when it does not parse. */
function hostOf(website: string): string {
  try { return new URL(website).host.replace(/^www\./, ""); } catch { return website; }
}

/** Where one request stands, in one line. */
function requestLine(offer: SitePilotOffer): string | null {
  const request = offer.request;
  if (!request) return null;
  const sent = request.origin === "company";
  switch (request.state) {
    case "requested": return request.requestedAtIso ? pilotRequestedLine(request.requestedAtIso) : null;
    case "offered": return request.offeredAtIso ? pilotOfferedLine(request.offeredAtIso) : null;
    case "question": return PILOT_QUESTION_LINE;
    case "declined": return pilotDeclinedLine(request.reason);
    case "confirmed": return request.introducedAtIso ? pilotConfirmedLine(request.introducedAtIso)
      : sent ? PILOT_ACCEPTED_PENDING : PILOT_CONFIRMED_PENDING;
    case "refused": return sent ? PILOT_ACCEPT_REFUSED_LINE : PILOT_REFUSED_LINE;
  }
  return null;
}

/**
 * "Deployment offers that fit your job" (owner, 2026-11-28), above Applicants on the site's job page, once the job is listed
 * for companies. Each offer is a card to take in at a glance: the company's name and website, the offer's terms as
 * tiles (`PilotTerms`), the facts the match could not check, and one button. The sentence under the button is the
 * introduction sentence true for this job, word for word (`introduceSentence`): if the company confirms, that is what is
 * given. The press records its version. An offer the company sent first reads "Offered to you" with "Accept this offer":
 * the same press, under the same sentence, and the introduction is made at once.
 */
export function PilotOffers({ token, pilot, onChanged }: { token: string; pilot: SitePilotOffers; onChanged?: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [requested, setRequested] = useState<Record<string, string>>({});
  // After Accept on a sent offer: the line the press led to, the introduction being emailed or the reason it was not.
  const [accepted, setAccepted] = useState<Record<string, string>>({});
  const [statementOverride, setStatementOverride] = useState<string | null>(null);
  const shown = isIntroductionStatementVersion(pilot.introductionStatementVersion) ? pilot.introductionStatementVersion
    : INTRODUCTION_REQUEST_STATEMENT_VERSION;
  const statementVersion = statementOverride ?? shown;
  async function request(offerRef: string) {
    if (busy) return;
    setBusy(offerRef); setErrors(current => ({ ...current, [offerRef]: "" }));
    try {
      const response = await fetch(`/api/site-task-brief/${encodeURIComponent(token)}/pilot-requests`, {
        method: "POST", headers: await withCsrfHeader({ "Content-Type": "application/json" }), referrerPolicy: "no-referrer",
        // The version of the sentence shown under the button: pressing it is the agreement that sentence records.
        body: JSON.stringify({ offerRef, statementVersion }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || result?.ok !== true) {
        setErrors(current => ({ ...current, [offerRef]: isPilotRequestRefusal(result?.reason)
          ? PILOT_REQUEST_REFUSAL_SENTENCES[result.reason as keyof typeof PILOT_REQUEST_REFUSAL_SENTENCES] : PILOT_REQUEST_FAILED }));
        if (result?.reason === "statement_not_current" && isIntroductionStatementVersion(result?.statementVersion))
          setStatementOverride(result.statementVersion);
        if (response.status === 409) onChanged?.();
        return;
      }
      if (result.introduced === true) setAccepted(current => ({ ...current, [offerRef]: PILOT_ACCEPTED_PENDING }));
      else if (result.introduced === false) setAccepted(current => ({ ...current,
        [offerRef]: typeof result.error === "string" && result.error ? result.error : PILOT_ACCEPT_REFUSED_LINE }));
      else setRequested(current => ({ ...current, [offerRef]: String(result.requestedAtIso ?? new Date().toISOString()) }));
      onChanged?.();
    } catch { setErrors(current => ({ ...current, [offerRef]: PILOT_REQUEST_FAILED })); }
    finally { setBusy(null); }
  }
  return <section className="site-answer-section site-pilot-offers" aria-labelledby="site-job-pilot-offers">
    <h2 id="site-job-pilot-offers">{PILOT_OFFERS_HEADING}</h2>
    {pilot.offers.length === 0 ? <p className="bare-helper">{PILOT_OFFERS_NONE}</p> : <>
      <p className="bare-helper">{PILOT_OFFERS_LEAD}</p>
      <ul className="site-job-company-entries" aria-label="Deployment offers">
        {pilot.offers.map(offer => {
          const pressed = accepted[offer.offerRef];
          const line = pressed ?? requestLine(offer) ?? (requested[offer.offerRef] ? pilotRequestedLine(requested[offer.offerRef]) : null);
          const unknown = offer.unknown.map(fact => pilotUnknownLine(fact, offer.offer, offer.weightPartly === true))
            .filter((text): text is string => Boolean(text));
          const sheet = offer.request?.sheet;
          const state: PilotRequestState | null = pressed ? (pressed === PILOT_ACCEPTED_PENDING ? "confirmed" : "refused")
            : offer.request?.state ?? (requested[offer.offerRef] ? "requested" : null);
          const StateIcon = state ? STATE_ICONS[state] : null;
          // A sent offer that still waits: its line, and the button to accept it.
          const offered = state === "offered";
          return <li key={offer.offerRef} className="pilot-offer">
            <div className="pilot-offer-head">
              <h3>{offer.company.name}</h3>
              {offer.company.website && <a className="pilot-offer-website" href={offer.company.website} target="_blank"
                rel="noreferrer noopener">{hostOf(offer.company.website)}<ExternalLink size={13} aria-hidden="true" /></a>}
            </div>
            {/* After the introduction the sheet below holds the terms as of the request: they are not shown twice. */}
            {!sheet && <PilotTerms terms={offer.offer.terms} label={`${offer.company.name}'s terms`} />}
            {!sheet && unknown.length > 0 && <ul className="pilot-unknown" aria-label="Not checked yet">
              {unknown.map(text => <li key={text}><CircleHelp size={14} aria-hidden="true" />{text}</li>)}
            </ul>}
            {line && StateIcon && <p className={`pilot-status pilot-status-${state}`} role="status"><StateIcon size={15} aria-hidden="true" />{line}</p>}
            {(!line || offered) && <BareButton onClick={() => void request(offer.offerRef)} disabled={busy !== null}
                helper={introduceSentence(offer.company.name, statementVersion)}>
                {busy === offer.offerRef ? (offered ? "Accepting…" : "Asking…") : offered ? ACCEPT_OFFER_LABEL : REQUEST_PILOT_LABEL}</BareButton>}
            {sheet && <PilotSheet sheet={sheet} />}
            {errors[offer.offerRef] && <p role="alert">{errors[offer.offerRef]}</p>}
          </li>;
        })}
      </ul>
      <p className="bare-helper">{PILOT_OFFERS_NOT_CHECKED}</p>
    </>}
  </section>;
}

export default PilotOffers;
