import { DeploymentsAgreedLine } from "@/components/site/DeploymentsAgreedLine";
import { StandsBehindLine } from "@/components/site/RecordBlocks";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, CircleAlert, CircleCheck, CircleHelp, CircleX, Clock, ExternalLink, MessageCircle, Send, Zap, type LucideIcon } from "lucide-react";
import { withCsrfHeader } from "@/lib/csrf";
import { BareButton } from "@/components/bare/Bare";
import { INTRODUCTION_REQUEST_STATEMENT_VERSION, SITE_PROOF_REQUIRED, SITE_PROOF_REQUIRED_CODE, introduceSentence,
  isIntroductionStatementVersion } from "@/lib/siteIntroductions";
import {
  ACCEPT_OFFER_BUSY, ACCEPT_OFFER_LABEL, ANSWER_SPEED_LINES, NOT_COMMITTED_LINE, INTRODUCES_AT_ONCE_TAG, PILOT_ACCEPTED_PENDING, PILOT_ACCEPT_REFUSED_LINE, PILOT_CONFIRMED_PENDING, PILOT_NOT_MADE_LINE, PILOT_OFFERS_HEADING, PILOT_OFFERS_LEAD, PILOT_OFFERS_NONE, PILOT_OFFERS_NONE_NO_COMPANY, PILOT_OFFERS_NOT_CHECKED,
  PILOT_QUESTION_LINE, PILOT_REFUSED_LINE, PILOT_REQUEST_FAILED, PILOT_REQUEST_REFUSAL_SENTENCES, REQUEST_PILOT_LABEL,
  companyMarkUrl, isPilotRequestRefusal, pilotConfirmedLine, pilotDeclinedLine, pilotNoAnswerLine, pilotOfferedLine, pilotOffersUnderApplicants,
  pilotRequestedLine, pilotSaidNotAFitLine, pilotUnknownLine,
  type PilotOfferTerms, type PilotRequestState, type SitePilotOffer, type SitePilotOffers,
} from "@/lib/pilotOffers";
import { PilotSheet } from "@/components/site/PilotSheet";
import { PilotTerms } from "@/components/site/PilotTerms";
import { CompanyMark } from "@/components/site/CompanyMark";
import { websiteHost } from "@/lib/companyMark";
// Downloaded when the page first shows them (`jobPageLaterSections.ts`).
import { CompanyProfile, ProofRefusal } from "@/components/site/jobPageLaterSections";
import { afterLoaded, loadingOf } from "@/lib/laterSection";
import { BACK_TO_JOB, COMPANY_PROFILE_LOAD_FAILED, sanitizeCompanyProfile, type CompanyProfileView } from "@/lib/companyProfiles";
import { onOpenCompanyProfile } from "@/lib/companyProfileOpener";
import { SITE_OFFERS_SECTION, offersUnderApplicants } from "@/lib/jobPageSections";
import type { SiteCompanyActivity } from "@/lib/companyResponses";

/** The mark beside where a request stands. Decoration: the line says it in words. */
const STATE_ICONS: Readonly<Record<PilotRequestState, LucideIcon>> = { requested: Clock, question: MessageCircle, declined: CircleX,
  confirmed: CircleCheck, refused: CircleAlert, offered: Send, ended: CircleAlert };


/** Where one request stands, in one line. */
function requestLine(offer: SitePilotOffer): string | null {
  const request = offer.request;
  // Not asked for, and the company said Not a fit on the job (S2-5): this line in place of the button.
  if (!request) return offer.notAFit ? pilotSaidNotAFitLine(offer.notAFit.reason) : null;
  const sent = request.origin === "company";
  switch (request.state) {
    case "requested": return request.requestedAtIso ? pilotRequestedLine(request.requestedAtIso) : null;
    case "offered": return request.offeredAtIso ? pilotOfferedLine(request.offeredAtIso) : null;
    case "question": return PILOT_QUESTION_LINE;
    case "declined": return pilotDeclinedLine(request.reason);
    case "confirmed": return request.introducedAtIso ? pilotConfirmedLine(request.introducedAtIso)
      : sent ? PILOT_ACCEPTED_PENDING : PILOT_CONFIRMED_PENDING;
    case "refused": return sent ? PILOT_ACCEPT_REFUSED_LINE : PILOT_REFUSED_LINE;
    // Asked, and the company did not answer in time (X-5): the request ended; the site can ask another company.
    case "ended": return pilotNoAnswerLine(offer.company.name);
  }
  return null;
}

/**
 * The site's press on one offer and what it leads to, for the offers that fit and for an offer in its company's card under
 * Applicants (`ApplicantOffer`): one route (`/pilot-requests`, `requestPilot`), the introduction sentence true for this
 * job and the version it records, the revision of the terms the card shows, and where each press left the offer.
 */
export type OfferPressOutcome = "sent" | "proof_required" | "failed" | "busy";
export function useOfferPress(token: string, pilot: SitePilotOffers, onChanged?: () => void) {
  // A described job not listed yet (owner, 2026-11-29): the offers that fit, no button until companies can see the job.
  const waiting = pilot.waitingForListing === true;
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [requested, setRequested] = useState<Record<string, string>>({});
  // After Accept on a sent offer, or a press on the offer of a company that introduces at once: where the press left it
  // (the introduction made, when, or being emailed; or not made, with the route's sentence why). Each place words it.
  const [results, setAccepted] = useState<Record<string, { state: "confirmed" | "refused"; introducedAtIso?: string; error?: string;
    /** The request as the page read it when pressed. */
    seen: string }>>({});
  // A press's result gives way to a later read that says how the request ended: what the server says then is newer.
  const accepted = Object.fromEntries(Object.entries(results).filter(([offerRef, result]) => {
    const request = pilot.offers.find(offer => offer.offerRef === offerRef)?.request;
    return !(request && (request.state === "confirmed" || request.state === "refused") && JSON.stringify(request) !== result.seen);
  }));
  const [statementOverride, setStatementOverride] = useState<string | null>(null);
  // The card whose button was just pressed: the line that replaces its button takes focus (the button the keyboard was
  // on is gone; stress test lane H, 2026-11-29).
  const focusLineOf = useRef<string | null>(null);
  const takeFocus = (offerRef: string) => (line: HTMLParagraphElement | null) => {
    if (line && focusLineOf.current === offerRef) { focusLineOf.current = null; line.focus(); }
  };
  const shown = isIntroductionStatementVersion(pilot.introductionStatementVersion) ? pilot.introductionStatementVersion
    : INTRODUCTION_REQUEST_STATEMENT_VERSION;
  const statementVersion = statementOverride ?? shown;
  /** The press; what it came to, for a caller that presses for the site (`PickedCompanyBanner`). */
  async function request(offerRef: string): Promise<OfferPressOutcome> {
    if (busy) return "busy";
    // The revision of the terms this card shows: an offer the company changed since is refused, and the job read again.
    const pressedOn = pilot.offers.find(offer => offer.offerRef === offerRef);
    const offerRevision = pressedOn?.revision, seen = JSON.stringify(pressedOn?.request);
    setBusy(offerRef); setErrors(current => ({ ...current, [offerRef]: "" }));
    try {
      const response = await fetch(`/api/site-task-brief/${encodeURIComponent(token)}/pilot-requests`, {
        method: "POST", headers: await withCsrfHeader({ "Content-Type": "application/json" }), referrerPolicy: "no-referrer",
        // The version of the sentence shown under the button: pressing it is the agreement that sentence records.
        body: JSON.stringify({ offerRef, statementVersion, ...(offerRevision ? { offerRevision } : {}) }),
      });
      const result = await response.json().catch(() => null);
      // This browser has not opened a link we emailed for the job (owner, 2026-11-30): said under this card's button,
      // nothing recorded, so the job is not read again and the button stays.
      if (result?.code === SITE_PROOF_REQUIRED_CODE) {
        // Said with the code's form, which is downloaded on demand: once its code is in (at once after the page's idle fetch).
        await loadingOf([ProofRefusal]);
        setErrors(current => ({ ...current, [offerRef]: SITE_PROOF_REQUIRED }));
        return "proof_required";
      }
      if (!response.ok || result?.ok !== true) {
        setErrors(current => ({ ...current, [offerRef]: isPilotRequestRefusal(result?.reason)
          ? PILOT_REQUEST_REFUSAL_SENTENCES[result.reason as keyof typeof PILOT_REQUEST_REFUSAL_SENTENCES] : PILOT_REQUEST_FAILED }));
        if (result?.reason === "statement_not_current" && isIntroductionStatementVersion(result?.statementVersion))
          setStatementOverride(result.statementVersion);
        if (response.status === 409) onChanged?.();
        return "failed";
      }
      focusLineOf.current = offerRef;
      if (result.introduced === true) setAccepted(current => ({ ...current, [offerRef]: { state: "confirmed", seen,
        ...(typeof result.introducedAtIso === "string" ? { introducedAtIso: result.introducedAtIso } : {}) } }));
      else if (result.introduced === false) setAccepted(current => ({ ...current, [offerRef]: { state: "refused", seen,
        ...(typeof result.error === "string" && result.error ? { error: result.error } : {}) } }));
      else setRequested(current => ({ ...current, [offerRef]: String(result.requestedAtIso ?? new Date().toISOString()) }));
      onChanged?.();
      return "sent";
    } catch { setErrors(current => ({ ...current, [offerRef]: PILOT_REQUEST_FAILED })); return "failed"; }
    finally { setBusy(null); }
  }
  /** Everything one card shows of where the offer stands; the company's page reads the same (spec 10). */
  function cardOf(offer: SitePilotOffer) {
    const pressed = accepted[offer.offerRef];
    const pressedLine = !pressed ? null : pressed.state === "confirmed"
      ? (pressed.introducedAtIso ? pilotConfirmedLine(pressed.introducedAtIso) : PILOT_ACCEPTED_PENDING) : pressed.error ?? PILOT_ACCEPT_REFUSED_LINE;
    const line = pressedLine ?? requestLine(offer) ?? (requested[offer.offerRef] ? pilotRequestedLine(requested[offer.offerRef]) : null);
    const unknown = offer.unknown.map(fact => pilotUnknownLine(fact, offer.offer, offer.weightPartly === true))
      .filter((text): text is string => Boolean(text));
    const sheet = offer.request?.sheet;
    const state: PilotRequestState | null = pressed ? pressed.state
      : offer.request?.state ?? (offer.notAFit ? "declined" : requested[offer.offerRef] ? "requested" : null);
    const StateIcon = state ? STATE_ICONS[state] : null;
    // A sent offer that still waits: its line, and the button to accept it.
    const offered = state === "offered";
    // An introduction cancelled for a reason it may be made again after: its line, and the same button again.
    const again = !pressed && state === "refused" && offer.request?.retry === true;
    const accepts = offered || (again && offer.request?.origin === "company");
    const button = !waiting && (!line || offered || again);
    return { pressed, line, unknown, sheet, state, StateIcon, button, accepts };
  }
  /**
   * The card's one button with the introduction sentence under it, word for word: the card and the company's page share
   * it. `accept`: the press makes the meeting at once, as in a card under Applicants (`ApplicantOffer`). Beside "Agree to
   * meet", a line of its own after that sentence (first-yes design, 2026-12-14), never part of it.
   */
  function actionOf(offer: SitePilotOffer, accept = false) {
    const accepts = accept || cardOf(offer).accepts;
    return <div className="pilot-offer-action"><BareButton onClick={() => void request(offer.offerRef)} disabled={busy !== null}
      helper={introduceSentence(offer.company.name, statementVersion)}>
      {busy === offer.offerRef ? (accepts ? ACCEPT_OFFER_BUSY : "Asking…") : accepts ? ACCEPT_OFFER_LABEL : REQUEST_PILOT_LABEL}</BareButton>
      {accepts && <p className="bare-helper pilot-offer-not-committed">{NOT_COMMITTED_LINE}</p>}</div>;
  }
  /** The refusal of a press, beside its button: next to the 6-digit code field where the page can take one (S-2). */
  function errorOf(offer: SitePilotOffer): ReactNode {
    const error = errors[offer.offerRef];
    return error ? (error === SITE_PROOF_REQUIRED ? <ProofRefusal className="pilot-offer-error" action={cardOf(offer).accepts ? "accept" : "meet"}
      retry={async () => { await request(offer.offerRef); }} />
      : <p className="pilot-offer-error" role="alert">{error}</p>) : null;
  }
  // `statementVersion`: the version `request` would send, so a caller that presses for the site can check it first.
  return { waiting, busy, errors, accepted, requested, takeFocus, request, cardOf, actionOf, errorOf, statementVersion };
}

/**
 * "Deployment offers that fit your job" (owner, 2026-11-28), above Applicants on the site's job page, once the job is listed
 * for companies. Each offer is one card in the job page's card style (owner, 2026-11-28: "each one should have at least a
 * thumbnail"; 2026-12-01: tidier spacing, no stray lines): a header row with the company's mark (its own website icon when
 * Fullshift serves one, else its initials, `CompanyMark`), name and website; the offer's four terms as a facts grid, labels
 * above values (`PilotTerms`, `layout="grid"`); what the site provides and the facts the match could not check in small
 * print; and a footer with one button and its sentence beside it. The sentence beside the button is the
 * introduction sentence true for this job, word for word (`introduceSentence`): if the company confirms, that is what is
 * given. The press records its version. An offer the company sent first reads "Offered to you" with "Agree to meet":
 * the same press, under the same sentence, and the introduction is made at once.
 *
 * A video is optional (owner, 2026-11-29): nothing here asks for one before asking a company (stress test J-24). A job not
 * listed yet (`waitingForListing`) shows the offers that fit with no button until companies can see it. An offer whose
 * company said Not a fit on the job (`notAFit`, S2-5) has no button: "Said not a fit", with its cleared reason, instead.
 *
 * One card per company (walk 2026-12-02, F3): an offer its company's card under Applicants carries (`offerOfApplicant`:
 * the company sent it, was asked for it, or applied while it fits) is drawn there (`ApplicantOffer`) and left out here;
 * when that is every offer that fits, the section says they are under Applicants.
 */
export function PilotOffers({ token, pilot, onChanged, noCompanyCanSee = false, activity = null }: { token: string; pilot: SitePilotOffers;
  onChanged?: () => void;
  /** Listed, but no approved company may see jobs yet (`sharing.noCompanyCanSee`): "companies can still see it" is not true. */
  noCompanyCanSee?: boolean;
  /**
   * The page's Applicants (`SiteCompanyActivity`): an offer its company's card there carries (`offerOfApplicant`) is shown
   * in that card, never here as well (walk 2026-12-02, F3). Pass the same activity Applicants is given.
   */
  activity?: SiteCompanyActivity | null }) {
  const { waiting, errors, takeFocus, cardOf, actionOf, errorOf } = useOfferPress(token, pilot, onChanged);
  // One card per company (walk 2026-12-02, F3): an offer its company's card under Applicants carries is shown there only.
  const underApplicants = offersUnderApplicants(activity, pilot);
  const listed = pilot.offers.filter(offer => !underApplicants.has(offer.offerRef));
  // Spec 10: the company's page, opened from its name on a card or on an applicant row, over the job page.
  const [open, setOpen] = useState<string | null>(null);
  const [profiles, setProfiles] = useState<Record<string, CompanyProfileView | "failed">>({});
  const opener = useRef<HTMLElement | null>(null);
  const backButton = useRef<HTMLButtonElement | null>(null);
  const openRef = useRef<(offerRef: string) => void>(() => undefined);
  openRef.current = (offerRef: string) => {
    if (!pilot.offers.some(offer => offer.offerRef === offerRef)) return;
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    // The company's page is downloaded on demand: it opens once its code is in (at once after the page's idle fetch).
    afterLoaded([CompanyProfile], () => setOpen(offerRef));
    if (profiles[offerRef] && profiles[offerRef] !== "failed") return;
    fetch(`/api/site-task-brief/${encodeURIComponent(token)}/offer-profiles/${encodeURIComponent(offerRef)}`, { referrerPolicy: "no-referrer" })
      .then(response => response.ok ? response.json() : null)
      .then(body => setProfiles(current => ({ ...current, [offerRef]: sanitizeCompanyProfile(body?.profile) ?? "failed" })))
      .catch(() => setProfiles(current => ({ ...current, [offerRef]: "failed" })));
  };
  useEffect(() => onOpenCompanyProfile(offerRef => openRef.current(offerRef)), []);
  const close = () => { setOpen(null); opener.current?.focus?.(); };
  useEffect(() => {
    if (!open) return;
    backButton.current?.focus();
    // A modal dialog keeps the keyboard inside it: Tab from its last control goes to its first, Shift+Tab the other way
    // (stress test lane H, 2026-11-29: Tab walked out to the job page behind).
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") { close(); return; }
      if (event.key !== "Tab") return;
      const dialog = backButton.current?.closest<HTMLElement>("[role=dialog]");
      if (!dialog) return;
      const controls = Array.from(dialog.querySelectorAll<HTMLElement>("a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex='-1'])"));
      if (!controls.length) return;
      const first = controls[0], last = controls[controls.length - 1];
      const at = document.activeElement;
      if (event.shiftKey ? (at === first || !dialog.contains(at)) : (at === last || !dialog.contains(at))) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    };
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = overflow; };
  }, [open]);
  /** The company's page over the job page: its header and more, the card's terms, and the card's own button or line. */
  function profilePanel(offerRef: string) {
    const offer = pilot.offers.find(entry => entry.offerRef === offerRef);
    if (!offer) return null;
    const loaded = profiles[offerRef];
    const { line, state, StateIcon, button, sheet } = cardOf(offer);
    const markUrl = offer.mark ? companyMarkUrl(token, offer.offerRef, offer.mark.digest) : undefined;
    const profile: CompanyProfileView = loaded && loaded !== "failed" ? loaded
      : { name: offer.company.name, website: offer.company.website, domainChecked: false, listed: false, standsBehind: {}, ...(markUrl ? { markUrl } : {}) };
    // An offer its company's card under Applicants carries is pressed there, behind this page, and nowhere else (F3).
    const action = underApplicants.has(offerRef) ? <p className="bare-helper">{pilotOffersUnderApplicants(1)}</p> : <>
      {line && StateIcon && <p className={`pilot-status pilot-status-${state}`} role="status"><StateIcon size={15} aria-hidden="true" />{line}</p>}
      {button && actionOf(offer)}
      {errorOf(offer)}
    </>;
    return <div className="cp-overlay" onClick={event => { if (event.target === event.currentTarget) close(); }}>
      <div className="cp-drawer" role="dialog" aria-modal="true" aria-labelledby="cp-name">
        <div className="cp-drawer-bar">
          <button type="button" ref={backButton} className="cp-back" onClick={close}><ArrowLeft size={16} aria-hidden="true" />{BACK_TO_JOB}</button>
        </div>
        {loaded === "failed" && <p className="cp-load-failed" role="alert">{COMPANY_PROFILE_LOAD_FAILED}</p>}
        {loaded === undefined && <p className="cp-loading" role="status">Loading…</p>}
        <CompanyProfile profile={profile} headingLevel={2} action={action}
          terms={<>{sheet ? <PilotSheet sheet={sheet} /> : <PilotTerms terms={offer.offer.terms} label={`${offer.company.name}'s terms`} />}
            {/* The page covers the section's own line: a company's figure read here says it too (stress test 2026-11-29). */}
            <p className="bare-helper">{PILOT_OFFERS_NOT_CHECKED}</p></>} />
      </div>
    </div>;
  }
  // "Approved companies can still see your job" is not true of a draft: with nothing that fits, the section is not shown.
  if (waiting && pilot.offers.length === 0) return null;
  // `offers`: the stable id an email about an offer links to (owner, 2026-11-30; X-8).
  return <section id={SITE_OFFERS_SECTION} className="site-answer-section site-pilot-offers jp-section" aria-labelledby="site-job-pilot-offers">
    <h2 id="site-job-pilot-offers" className="jp-section-title" tabIndex={-1}>{PILOT_OFFERS_HEADING}</h2>
    {pilot.offers.length === 0 ? <p className="bare-helper jp-section-lead">{noCompanyCanSee ? PILOT_OFFERS_NONE_NO_COMPANY : PILOT_OFFERS_NONE}</p>
    // Every offer that fits is in its company's card under Applicants (F3): said, so the section is never empty or untrue.
    : listed.length === 0 ? <p className="bare-helper jp-section-lead">{pilotOffersUnderApplicants(pilot.offers.length)}</p> : <>
      <p className="bare-helper jp-section-lead">{PILOT_OFFERS_LEAD}</p>
      <ul className="site-job-company-entries jp-offers" aria-label="Deployment offers">
        {listed.map(offer => {
          const { pressed, line, unknown, sheet, state, StateIcon, button, accepts } = cardOf(offer);
          void pressed; void accepts;
          // One card (owner, 2026-12-01): a header row (the company's mark, name and website), the facts grid with labels
          // above values, what the site provides, and a footer with where the request stands or the button and the
          // sentence that says what pressing it shares, side by side on a wide screen.
          const foot = Boolean(line && StateIcon) || button || Boolean(errors[offer.offerRef]);
          return <li key={offer.offerRef} className={`pilot-offer jp-offer${sheet ? " pilot-offer-introduced" : ""}${button ? " pilot-offer-has-action" : ""}`}>
            {/* After the introduction the sheet below holds the terms as of the request: they are not shown twice. */}
            <OfferCardFace name={offer.company.name} website={offer.company.website}
              markSrc={offer.mark ? companyMarkUrl(token, offer.offerRef, offer.mark.digest) : null}
              introducesAtOnce={offer.introducesAtOnce && !offer.request && !offer.notAFit} answersWithin={offer.answersWithin}
              onOpen={() => openRef.current(offer.offerRef)} terms={sheet ? null : offer.offer.terms} unknown={sheet ? [] : unknown} />
            <DeploymentsAgreedLine deployments={offer.deployments} />
            <StandsBehindLine standsBehind={offer.standsBehind} />
            {foot && <div className="jp-offer-foot">
              {line && StateIcon && <p className={`pilot-status pilot-status-${state}`} role="status" tabIndex={-1} ref={takeFocus(offer.offerRef)}>
                <StateIcon size={15} aria-hidden="true" />{line}</p>}
              {button && actionOf(offer)}
              {/* Refused for lack of the emailed link's proof: the 6-digit code field and "Email me a code" where the page can take one (S-2). */}
              {errorOf(offer)}
            </div>}
            {sheet && <PilotSheet sheet={sheet} />}
          </li>;
        })}
      </ul>
      <p className="bare-helper jp-section-note">{PILOT_OFFERS_NOT_CHECKED}</p>
    </>}
    {open && profilePanel(open)}
  </section>;
}

/**
 * One card per company (walk 2026-12-02, F3): the offer a company's card under Applicants carries (`offerOfApplicant`),
 * drawn inside that card, which the offers that fit then leave out. Top to bottom: where the offer stands in one line (or
 * the card's own date, `answered`, when there is no such line; none where the card's own lines already say it: the
 * company's question, its Not a fit, the meeting made, on its way or cancelled); the offer's terms as the offers that fit
 * show them, the one source of what the site pays (the application's own "Charges" and estimate are not shown beside
 * them), with the facts the fit could not check and the line that the terms are the company's own; the card's own lines
 * (`children`); the deployment sheet once they met; and the card's one press, "Agree to meet", the offer's own press
 * (`requestPilot`): the company sent its offer or applied, so the second press makes the meeting at once, by
 * `requestIntroduction` with its one billable event, under the same sentence and the same proof rule. With no press of the
 * offer's, the card's own Accept (`fallback`); never both.
 */
export function ApplicantOffer({ token, pilot, offer, met, notApprovedNow = false, answered = null, fallback = null, onChanged, children }: {
  token: string; pilot: SitePilotOffers; offer: SitePilotOffer;
  /** The card already says the meeting is made, on its way or cancelled (its company's details, or the line for each). */
  met: boolean;
  /** Fullshift's approval of the company was withdrawn since: the card says so, and offers no press. */
  notApprovedNow?: boolean;
  answered?: ReactNode; fallback?: ReactNode; onChanged?: () => void; children?: ReactNode }) {
  const { accepted, requested, takeFocus, cardOf, actionOf, errorOf } = useOfferPress(token, pilot, onChanged);
  const { unknown, sheet, state, button } = cardOf(offer);
  const pressed = accepted[offer.offerRef];
  const request = offer.request;
  // The lines of the offers that fit, without "See Applicants" or "under Applicants": this card is there.
  const line = met ? null : pressed ? (pressed.state === "confirmed" ? PILOT_ACCEPTED_PENDING : pressed.error ?? PILOT_NOT_MADE_LINE)
    : !request ? (requested[offer.offerRef] ? pilotRequestedLine(requested[offer.offerRef]) : null)
    : request.state === "requested" ? (request.requestedAtIso ? pilotRequestedLine(request.requestedAtIso) : null)
    : request.state === "offered" ? (request.offeredAtIso ? pilotOfferedLine(request.offeredAtIso) : null)
    : request.state === "refused" ? PILOT_NOT_MADE_LINE
    : request.state === "ended" ? pilotNoAnswerLine(offer.company.name)
    : null;
  const StateIcon = state ? STATE_ICONS[state] : null;
  // A company that said Not a fit after the offer was sent or asked for: its card says so; the terms are not offered.
  const terms = !sheet && state !== "declined";
  const press = button && !notApprovedNow;
  // The card's own Accept only for an offer with no press of its own that this card has not pressed: never a second
  // button for the same meeting while the page reads the job again after the offer's press.
  const fallbackShown = !press && !pressed && !requested[offer.offerRef];
  return <>
    {offer.answersWithin && <p className="pilot-offer-speed"><Clock size={13} aria-hidden="true" />{ANSWER_SPEED_LINES[offer.answersWithin]}</p>}
    {line && StateIcon ? <p className={`pilot-status pilot-status-${state}`} role="status" tabIndex={-1} ref={takeFocus(offer.offerRef)}>
      <StateIcon size={15} aria-hidden="true" />{line}</p> : answered}
    <DeploymentsAgreedLine deployments={offer.deployments} />
    {terms && <div className="site-applicant-offer">
      <PilotTerms terms={offer.offer.terms} label={`${offer.company.name}'s terms`} layout="grid" />
      {unknown.length > 0 && <ul className="pilot-unknown" aria-label="Not checked yet">
        {unknown.map(text => <li key={text}><CircleHelp size={13} aria-hidden="true" />{text}</li>)}
      </ul>}
      <p className="bare-helper">{PILOT_OFFERS_NOT_CHECKED}</p>
    </div>}
    {children}
    {sheet && <PilotSheet sheet={sheet} />}
    {press ? actionOf(offer, true) : fallbackShown ? fallback : null}
    {errorOf(offer)}
  </>;
}

/**
 * The face of an offer's card as a site whose job fits sees it: the company's mark, name and website, the terms in their
 * grid and the facts not checked yet. The offers that fit draw it, and the offer form draws it as its preview (an option
 * for the owner, 2026-12-06, after RoboWork's preview step: "just copy the ui/ux of how robowork does it"), so the
 * preview is the card itself. With no `onOpen` the name is plain text.
 */
export function OfferCardFace({ name, website, markSrc, introducesAtOnce = false, answersWithin, onOpen, terms, unknown = [] }: {
  name: string; website?: string | null; markSrc?: string | null; introducesAtOnce?: boolean; answersWithin?: SitePilotOffer["answersWithin"];
  onOpen?: () => void;
  terms: PilotOfferTerms | null; unknown?: readonly string[] }) {
  return <>
    <div className="jp-offer-head">
      <CompanyMark name={name} size={40} src={markSrc ?? null} />
      <div className="pilot-offer-id">
        <div className="pilot-offer-name">
          {/* Spec 10: the company's name opens its page. */}
          <h3>{onOpen ? <button type="button" className="pilot-offer-profile-link jp-offer-name" onClick={onOpen}
            aria-haspopup="dialog">{name}</button> : <span className="jp-offer-name">{name}</span>}</h3>
          {introducesAtOnce && <span className="pilot-offer-tag"><Zap size={13} aria-hidden="true" />{INTRODUCES_AT_ONCE_TAG}</span>}
        </div>
        {website && <a className="pilot-offer-website" href={website} target="_blank"
          rel="noreferrer noopener">{websiteHost(website)}<ExternalLink size={12} aria-hidden="true" /></a>}
        {answersWithin && !introducesAtOnce && <p className="pilot-offer-speed"><Clock size={13} aria-hidden="true" />{ANSWER_SPEED_LINES[answersWithin]}</p>}
      </div>
    </div>
    {terms && <PilotTerms terms={terms} label={`${name}'s terms`} layout="grid" />}
    {unknown.length > 0 && <ul className="pilot-unknown" aria-label="Not checked yet">
      {unknown.map(text => <li key={text}><CircleHelp size={13} aria-hidden="true" />{text}</li>)}
    </ul>}
  </>;
}

export default PilotOffers;
