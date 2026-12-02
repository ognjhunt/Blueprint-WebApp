import { useEffect, useRef, useState } from "react";
import { ArrowLeft, CircleAlert, CircleCheck, CircleHelp, CircleX, Clock, ExternalLink, MessageCircle, Send, Zap, type LucideIcon } from "lucide-react";
import { withCsrfHeader } from "@/lib/csrf";
import { BareButton } from "@/components/bare/Bare";
import { INTRODUCTION_REQUEST_STATEMENT_VERSION, SITE_PROOF_REQUIRED, SITE_PROOF_REQUIRED_CODE, introduceSentence,
  isIntroductionStatementVersion } from "@/lib/siteIntroductions";
import { ProofRefusal } from "@/components/site/ProofCode";
import {
  ACCEPT_OFFER_LABEL, INTRODUCES_AT_ONCE_TAG, PILOT_ACCEPTED_PENDING, PILOT_ACCEPT_REFUSED_LINE, PILOT_CONFIRMED_PENDING, PILOT_OFFERS_HEADING, PILOT_OFFERS_LEAD, PILOT_OFFERS_NONE, PILOT_OFFERS_NONE_NO_COMPANY, PILOT_OFFERS_NOT_CHECKED,
  PILOT_QUESTION_LINE, PILOT_REFUSED_LINE, PILOT_REQUEST_FAILED, PILOT_REQUEST_REFUSAL_SENTENCES, REQUEST_PILOT_LABEL,
  companyMarkUrl, isPilotRequestRefusal, pilotConfirmedLine, pilotDeclinedLine, pilotNoAnswerLine, pilotOfferedLine, pilotRequestedLine,
  pilotSaidNotAFitLine, pilotUnknownLine,
  type PilotRequestState, type SitePilotOffer, type SitePilotOffers,
} from "@/lib/pilotOffers";
import { PilotSheet } from "@/components/site/PilotSheet";
import { PilotTerms } from "@/components/site/PilotTerms";
import { CompanyMark } from "@/components/site/CompanyMark";
import { websiteHost } from "@/lib/companyMark";
import { CompanyProfile } from "@/components/site/CompanyProfile";
import { BACK_TO_JOB, COMPANY_PROFILE_LOAD_FAILED, sanitizeCompanyProfile, type CompanyProfileView } from "@/lib/companyProfiles";
import { onOpenCompanyProfile } from "@/lib/companyProfileOpener";
import { SITE_OFFERS_SECTION } from "@/lib/jobPageSections";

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
 * "Deployment offers that fit your job" (owner, 2026-11-28), above Applicants on the site's job page, once the job is listed
 * for companies. Each offer is one card in the job page's card style (owner, 2026-11-28: "each one should have at least a
 * thumbnail"; 2026-12-01: tidier spacing, no stray lines): a header row with the company's mark (its own website icon when
 * Blueprint serves one, else its initials, `CompanyMark`), name and website; the offer's four terms as a facts grid, labels
 * above values (`PilotTerms`, `layout="grid"`); what the site provides and the facts the match could not check in small
 * print; and a footer with one button and its sentence beside it. The sentence beside the button is the
 * introduction sentence true for this job, word for word (`introduceSentence`): if the company confirms, that is what is
 * given. The press records its version. An offer the company sent first reads "Offered to you" with "Accept this offer":
 * the same press, under the same sentence, and the introduction is made at once.
 *
 * A video is optional (owner, 2026-11-29): nothing here asks for one before asking a company (stress test J-24). A job not
 * listed yet (`waitingForListing`) shows the offers that fit with no button until companies can see it. An offer whose
 * company said Not a fit on the job (`notAFit`, S2-5) has no button: "Said not a fit", with its cleared reason, instead.
 */
export function PilotOffers({ token, pilot, onChanged, noCompanyCanSee = false }: { token: string; pilot: SitePilotOffers;
  onChanged?: () => void;
  /** Listed, but no approved company may see jobs yet (`sharing.noCompanyCanSee`): "companies can still see it" is not true. */
  noCompanyCanSee?: boolean }) {
  // A described job not listed yet (owner, 2026-11-29): the offers that fit, no button until companies can see the job.
  const waiting = pilot.waitingForListing === true;
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [requested, setRequested] = useState<Record<string, string>>({});
  // After Accept on a sent offer, or a press on the offer of a company that introduces at once: the line the press led
  // to and where it stands (the introduction made or being emailed, or the reason it was not).
  const [accepted, setAccepted] = useState<Record<string, { line: string; state: PilotRequestState }>>({});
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
  // Spec 10: the company's page, opened from its name on a card or on an applicant row, over the job page.
  const [open, setOpen] = useState<string | null>(null);
  const [profiles, setProfiles] = useState<Record<string, CompanyProfileView | "failed">>({});
  const opener = useRef<HTMLElement | null>(null);
  const backButton = useRef<HTMLButtonElement | null>(null);
  const openRef = useRef<(offerRef: string) => void>(() => undefined);
  openRef.current = (offerRef: string) => {
    if (!pilot.offers.some(offer => offer.offerRef === offerRef)) return;
    opener.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setOpen(offerRef);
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
  async function request(offerRef: string) {
    if (busy) return;
    // The revision of the terms this card shows: an offer the company changed since is refused, and the job read again.
    const offerRevision = pilot.offers.find(offer => offer.offerRef === offerRef)?.revision;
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
        setErrors(current => ({ ...current, [offerRef]: SITE_PROOF_REQUIRED }));
        return;
      }
      if (!response.ok || result?.ok !== true) {
        setErrors(current => ({ ...current, [offerRef]: isPilotRequestRefusal(result?.reason)
          ? PILOT_REQUEST_REFUSAL_SENTENCES[result.reason as keyof typeof PILOT_REQUEST_REFUSAL_SENTENCES] : PILOT_REQUEST_FAILED }));
        if (result?.reason === "statement_not_current" && isIntroductionStatementVersion(result?.statementVersion))
          setStatementOverride(result.statementVersion);
        if (response.status === 409) onChanged?.();
        return;
      }
      focusLineOf.current = offerRef;
      if (result.introduced === true) setAccepted(current => ({ ...current, [offerRef]: { state: "confirmed",
        line: typeof result.introducedAtIso === "string" ? pilotConfirmedLine(result.introducedAtIso) : PILOT_ACCEPTED_PENDING } }));
      else if (result.introduced === false) setAccepted(current => ({ ...current, [offerRef]: { state: "refused",
        line: typeof result.error === "string" && result.error ? result.error : PILOT_ACCEPT_REFUSED_LINE } }));
      else setRequested(current => ({ ...current, [offerRef]: String(result.requestedAtIso ?? new Date().toISOString()) }));
      onChanged?.();
    } catch { setErrors(current => ({ ...current, [offerRef]: PILOT_REQUEST_FAILED })); }
    finally { setBusy(null); }
  }
  /** Everything one card shows of where the offer stands; the company's page reads the same (spec 10). */
  function cardOf(offer: SitePilotOffer) {
    const pressed = accepted[offer.offerRef];
    const line = pressed?.line ?? requestLine(offer) ?? (requested[offer.offerRef] ? pilotRequestedLine(requested[offer.offerRef]) : null);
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
  /** The card's one button with the introduction sentence under it, word for word: the card and the company's page share it. */
  function actionOf(offer: SitePilotOffer) {
    const { accepts } = cardOf(offer);
    return <div className="pilot-offer-action"><BareButton onClick={() => void request(offer.offerRef)} disabled={busy !== null}
      helper={introduceSentence(offer.company.name, statementVersion)}>
      {busy === offer.offerRef ? (accepts ? "Accepting…" : "Asking…") : accepts ? ACCEPT_OFFER_LABEL : REQUEST_PILOT_LABEL}</BareButton></div>;
  }
  /** The company's page over the job page: its header and more, the card's terms, and the card's own button or line. */
  function profilePanel(offerRef: string) {
    const offer = pilot.offers.find(entry => entry.offerRef === offerRef);
    if (!offer) return null;
    const loaded = profiles[offerRef];
    const { line, state, StateIcon, button, sheet } = cardOf(offer);
    const markUrl = offer.mark ? companyMarkUrl(token, offer.offerRef, offer.mark.digest) : undefined;
    const profile: CompanyProfileView = loaded && loaded !== "failed" ? loaded
      : { name: offer.company.name, website: offer.company.website, domainChecked: false, listed: false, ...(markUrl ? { markUrl } : {}) };
    const action = <>
      {line && StateIcon && <p className={`pilot-status pilot-status-${state}`} role="status"><StateIcon size={15} aria-hidden="true" />{line}</p>}
      {button && actionOf(offer)}
      {errors[offer.offerRef] && (errors[offer.offerRef] === SITE_PROOF_REQUIRED
        ? <ProofRefusal className="pilot-offer-error" action={cardOf(offer).accepts ? "accept" : "meet"} />
        : <p className="pilot-offer-error" role="alert">{errors[offer.offerRef]}</p>)}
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
    {pilot.offers.length === 0 ? <p className="bare-helper jp-section-lead">{noCompanyCanSee ? PILOT_OFFERS_NONE_NO_COMPANY : PILOT_OFFERS_NONE}</p> : <>
      <p className="bare-helper jp-section-lead">{PILOT_OFFERS_LEAD}</p>
      <ul className="site-job-company-entries jp-offers" aria-label="Deployment offers">
        {pilot.offers.map(offer => {
          const { pressed, line, unknown, sheet, state, StateIcon, button, accepts } = cardOf(offer);
          void pressed; void accepts;
          // One card (owner, 2026-12-01): a header row (the company's mark, name and website), the facts grid with labels
          // above values, what the site provides, and a footer with where the request stands or the button and the
          // sentence that says what pressing it shares, side by side on a wide screen.
          const foot = Boolean(line && StateIcon) || button || Boolean(errors[offer.offerRef]);
          return <li key={offer.offerRef} className={`pilot-offer jp-offer${sheet ? " pilot-offer-introduced" : ""}${button ? " pilot-offer-has-action" : ""}`}>
            <div className="jp-offer-head">
              <CompanyMark name={offer.company.name} size={40} src={offer.mark ? companyMarkUrl(token, offer.offerRef, offer.mark.digest) : null} />
              <div className="pilot-offer-id">
                <div className="pilot-offer-name">
                  {/* Spec 10: the company's name opens its page. */}
                  <h3><button type="button" className="pilot-offer-profile-link jp-offer-name" onClick={() => openRef.current(offer.offerRef)}
                    aria-haspopup="dialog">{offer.company.name}</button></h3>
                  {offer.introducesAtOnce && !offer.request && !offer.notAFit && <span className="pilot-offer-tag"><Zap size={13} aria-hidden="true" />{INTRODUCES_AT_ONCE_TAG}</span>}
                </div>
                {offer.company.website && <a className="pilot-offer-website" href={offer.company.website} target="_blank"
                  rel="noreferrer noopener">{websiteHost(offer.company.website)}<ExternalLink size={12} aria-hidden="true" /></a>}
              </div>
            </div>
            {/* After the introduction the sheet below holds the terms as of the request: they are not shown twice. */}
            {!sheet && <PilotTerms terms={offer.offer.terms} label={`${offer.company.name}'s terms`} layout="grid" />}
            {!sheet && unknown.length > 0 && <ul className="pilot-unknown" aria-label="Not checked yet">
              {unknown.map(text => <li key={text}><CircleHelp size={13} aria-hidden="true" />{text}</li>)}
            </ul>}
            {foot && <div className="jp-offer-foot">
              {line && StateIcon && <p className={`pilot-status pilot-status-${state}`} role="status" tabIndex={-1} ref={takeFocus(offer.offerRef)}>
                <StateIcon size={15} aria-hidden="true" />{line}</p>}
              {button && actionOf(offer)}
              {/* Refused for lack of the emailed link's proof: the 6-digit code field and "Email me a code" where the page can take one (S-2). */}
              {errors[offer.offerRef] && (errors[offer.offerRef] === SITE_PROOF_REQUIRED
                ? <ProofRefusal className="pilot-offer-error" action={cardOf(offer).accepts ? "accept" : "meet"} />
                : <p className="pilot-offer-error" role="alert">{errors[offer.offerRef]}</p>)}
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

export default PilotOffers;
