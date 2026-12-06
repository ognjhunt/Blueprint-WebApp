import { useEffect, useRef, useState, type FormEvent } from "react";
import { ExternalLink, Plus, X } from "lucide-react";
import { Link } from "wouter";
import { AppShell } from "@/components/blueprint/app/AppShell";
import { SEO } from "@/components/SEO";
import { useAuth } from "@/contexts/AuthContext";
import { withFirebaseAuthHeaders } from "@/lib/firebaseAuthHeaders";
import { withCsrfHeader } from "@/lib/csrf";
import { CHARGE_MODELS, CHARGE_MODEL_LABELS, COMPANY_RESPONSE_STATEMENT, COMPANY_START_LABELS,
  COMPANY_START_WINDOWS, ESTIMATE_LABEL, type ChargeModel, type CompanyStartWindow } from "@/lib/companyResponses";
import { typedEstimate } from "@/pages/CompanyJob";
import { CompanyMark } from "@/components/site/CompanyMark";
import { websiteHost } from "@/lib/companyMark";
import {
  AUTO_INTRODUCE_CURRENT_LABEL, AUTO_INTRODUCE_CURRENT_VERSION, autoIntroduceIsOffered, BOOKING_LINK_HINT, BOOKING_LINK_LABEL, BOOKING_LINK_REFUSED, BOOKING_URL_MAX, PILOT_HOURS_LIMITS, PILOT_HOURS_LIMIT_LABELS, PILOT_OFFER_FORM_HEADING, PILOT_OFFER_FORM_LEAD, PILOT_OFFER_JOB_TYPES,
  PILOT_OFFER_JOB_TYPE_LABELS, PILOT_OFFER_MARK_LINE, PILOT_OFFER_NONE_YET, PILOT_OFFER_PAUSED, PILOT_OFFER_PUBLISHED, PILOT_SIZE_LIMITS,
  PILOT_RATE_LIMITS, PILOT_RATE_LIMIT_LABELS, PAYS_ONCE_AT_RATE_COMPANY, type PilotRateLimit,
  PILOT_SIZE_LIMIT_LABELS, PILOT_WEEKS_MAX, PILOT_WEEKS_MIN, SITE_PROVIDES, SITE_PROVIDES_LABELS, US_STATE_CODES, US_STATE_NAMES,
  acceptedBookingUrl, pilotOfferStatementLists, type OfferJobType, type PilotHoursLimit, type PilotOfferView, type PilotSizeLimit,
  type SiteProvides, ROBOT_RUN_LABELS, ROBOT_RUN_MODES, robotRunOf, type RobotRun, PAYS_AS, PILOT_MONTH_HOURS_MAX, PILOT_MONTH_HOURS_MIN,
  PILOT_PAY_KINDS, SET_UP_AS, isPilotMonthHours, type PilotPayKind,
} from "@/lib/pilotOffers";
import {
  PAST_WORK_LINE_MAX_CHARS, PAST_WORK_MAX, PAST_WORK_URL_MAX_CHARS, PAST_WORK_YEAR_MIN, PAST_WORK_YEAR_REFUSED, PROFILE_REFUSAL_SENTENCES,
  ROBOT_KINDS_SHOWN, ROBOT_KIND_LABELS, ROBOT_MODEL_MAX_CHARS, ROBOT_MODELS_MAX, acceptedOwnSiteUrl, companyPagePath, pastWorkYearOk,
  offerRobotKinds, robotKindsOf, type RobotKind,
} from "@/lib/companyProfiles";
import { RobotIcon } from "@/components/site/RobotDrawing";
import { JobDrawing } from "@/components/site/TaskThumbnail";
import { offerJobTypeDrawing } from "@/lib/jobDrawings";
import "@/components/workspace/offer-form.css";

/** The form's own words. */
export const PILOT_FORM_SAVED = "Saved.";
export const PILOT_FORM_FAILED = "Your deployment offer could not be saved just now. Try again.";
export const PILOT_FORM_LOAD_FAILED = "Your deployment offer could not be loaded. Reload the page to try again.";
export const PILOT_FORM_PAYS_INVALID = "Enter what the site pays in US dollars, such as 1,200, with the lower amount first, or choose Nothing.";
export const PILOT_FORM_MONTH_HOURS_INVALID = `Enter the minimum hours a month as a whole number from ${PILOT_MONTH_HOURS_MIN} to ${PILOT_MONTH_HOURS_MAX}, or leave it empty.`;
export const PILOT_FORM_SET_UP_INVALID = "Enter the one-time set-up in US dollars, such as 10,000, or leave it empty.";
/** The ways the site pays, as the form names them (an option for the owner, 2026-12-06: per robot-hour and per item beside the first three). */
export const PILOT_PAY_CHOICE_LABELS: Readonly<Record<"nothing" | PilotPayKind, string>> = {
  nothing: "Nothing", once: "A one-time amount", monthly: "An amount each month", per_robot_hour: "An amount per robot-hour",
  per_item: "An amount per item (a pick, a meal, a folded piece)",
};
export const PILOT_FORM_MONTH_HOURS_LABEL = "Minimum robot-hours a month (optional)";
export const PILOT_FORM_SET_UP_LABEL = "One-time set-up, in US dollars (optional)";
export const PILOT_FORM_KINDS_REQUIRED = "Choose at least one kind of job you take.";
export const PILOT_FORM_STATES_REQUIRED = "Choose at least one state, or every US state.";
/** Spec 10: the two blocks under the offer's own fields, and the company's own page. */
/** The robots each offer uses, chosen by picture (owner, 2026-12-01). */
export const OFFER_ROBOTS_LEGEND = "Which robots do this job?";
export const OFFER_ROBOTS_HINT = "Optional. Anyone can see them on your company page.";
/** How the robot does this offer's job (an option for the owner, 2026-12-06): one optional tap, shown only to sites whose job fits. */
export const OFFER_ROBOT_RUN_LEGEND = "How does the robot do this job?";
export const OFFER_ROBOT_RUN_HINT = "Optional. Sites whose job fits see your choice with this offer.";
export const JOB_KINDS_LEGEND = "Jobs you take";
export const JOB_KINDS_HINT = "Choose at least one.";
export const ROBOT_MODELS_LEGEND = "Robot models (optional)";
export const ROBOT_MODELS_HINT = `Up to ${ROBOT_MODELS_MAX} model names, such as UR10e. Shown with all your offers.`;
export const ADD_MODEL_LABEL = "Add a model";
export const PAST_WORK_LEGEND = "Past work (optional)";
export const PAST_WORK_HINT = "Jobs you have done, on Blueprint or on your own. Say what the job was, not who it was for. Sites see it as your own claim.";
export const ADD_PAST_WORK_LABEL = "Add past work";
export const REMOVE_LABEL = "Remove";
export const PAST_WORK_LINE_LABEL = "What you did, in one line";
export const PAST_WORK_LINK_FIELD = "Link on your website (optional)";
export const YOUR_PAGE_LINK = "See your company page";
/** The fold over every field but the one required and the switch (owner, 2026-11-30; friction audit C-11). */
export const MORE_ABOUT_OFFER = "More about your offer (optional)";
/**
 * Beside Publish when a company saves a changed offer while "Agree to meet as soon as a site asks" is on (owner,
 * 2026-12-02: remove friction): checked, the same save records the switch again for the offer as changed, under the
 * switch's own version and words (the label and the response line shown under it above); unchecked, the switch turns off.
 */
export const KEEP_AGREEING_LABEL = "Keep agreeing to meet as soon as a site asks";
export const AUTO_MEET_TURNED_OFF = "Saved. \u201cAgree to meet as soon as a site asks\u201d is off now: a site that asks waits for your Confirm.";
/** Up to three offers, one per kind of job (owner, 2026-11-30): the list over the form, and its one line for offers 2 and 3. */
export const OFFERS_NAV_LABEL = "Your deployment offers";
export const ADD_ANOTHER_OFFER = "Add another offer";
export const OFFER_COMPANY_FIELDS_LINE = "Your booking link, robot models and past work are on offer 1, and go with each of your offers.";
/** The fold's groups (owner, 2026-12-01: "tidied"). */
export const MORE_GROUP_LIMITS = "What this offer takes";
export const MORE_GROUP_TERMS = "Your terms";
export const MORE_GROUP_COMPANY = "About your company";
export const MORE_GROUP_COMPANY_HINT = "Said once, here on offer 1, and shown with each of your offers.";
/** The parts of the fold a link from the company's home can open (`CompanyHome`'s checklist). */
const FOLDED_TARGETS = ["more", "booking-link", "robot-models", "past-work"];
const MAX_OFFERS = 3;
type OfferLine = { index: number; published: boolean; kinds: OfferJobType[] };
/** The offer the address names (`?offer=2` or `3`), else offer 1. */
function offerIndexOfAddress(): 1 | 2 | 3 {
  const named = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("offer");
  return named === "2" ? 2 : named === "3" ? 3 : 1;
}
const offerPath = (index: number) => index === 1 ? "/settings/deployment-offer" : `/settings/deployment-offer?offer=${index}`;

/** The smallest job an offer takes, and its own payment term (owner-approved, 2026-11-30). */
export const SMALLEST_JOB_LEGEND = "Smallest job you take";
export const SMALLEST_JOB_RATE_LABEL = "How often the job is done";
export const SMALLEST_JOB_HINT = "A job below this does not fit your offer.";
export const PAYS_ONCE_AT_RATE_HINT = "A site whose job fits reads: You pay only once it runs at the agreed rate.";

type PastWorkDraft = { kind: OfferJobType; robot: RobotKind; year: string; line: string; url: string };

type Draft = {
  kinds: OfferJobType[]; maxKg: string; maxSide: PilotSizeLimit | ""; minHours: PilotHoursLimit | ""; minRate: PilotRateLimit | "";
  paysOnceAtRate: boolean;
  allStates: boolean; states: string[]; weeks: string; pays: "nothing" | PilotPayKind; low: string; high: string;
  monthHours: string; setUp: string;
  siteProvides: SiteProvides[]; earliestStart: CompanyStartWindow; afterPilot: ChargeModel; autoIntroduce: boolean;
  bookingUrl: string; offerRobots: RobotKind[]; companyRobots: RobotKind[]; models: string[]; pastWork: PastWorkDraft[];
  robotRun: RobotRun | null;
};
const EMPTY: Draft = { kinds: [], maxKg: "", maxSide: "", minHours: "", minRate: "", paysOnceAtRate: false, allStates: true, states: [], weeks: "4", pays: "nothing",
  low: "", high: "", monthHours: "", setUp: "", siteProvides: [], earliestStart: "within_month", afterPilot: "undecided", autoIntroduce: false, bookingUrl: "",
  offerRobots: [], companyRobots: [], models: [], pastWork: [], robotRun: null };
function draftOf(offer: PilotOfferView | null): Draft {
  if (!offer) return EMPTY;
  const pays = offer.terms.sitePays;
  return { kinds: offer.kinds, maxKg: offer.limits.maxKg === null ? "" : String(offer.limits.maxKg), maxSide: offer.limits.maxSide ?? "",
    minHours: offer.limits.minHours ?? "", minRate: offer.limits.minRate ?? "", paysOnceAtRate: offer.terms.paysOnceAtRate === true,
    allStates: offer.limits.states === "all_us",
    states: offer.limits.states === "all_us" ? [] : offer.limits.states, weeks: String(offer.terms.weeks), pays: pays.kind,
    low: pays.kind === "nothing" ? "" : String(pays.low), high: pays.kind === "nothing" ? "" : String(pays.high),
    monthHours: pays.kind !== "nothing" && pays.minMonthHours !== undefined ? String(pays.minMonthHours) : "",
    setUp: pays.kind !== "nothing" && pays.setUp !== undefined ? String(pays.setUp) : "",
    siteProvides: offer.terms.siteProvides, earliestStart: offer.terms.earliestStart, afterPilot: offer.terms.afterPilot,
    autoIntroduce: offer.autoIntroduce === true, bookingUrl: offer.bookingUrl ?? "",
    // The robots this offer uses (owner, 2026-12-01), and the company's own robots as saved before offers had their own,
    // sent back unchanged with offer 1 so an offer that has not said its own still reads them (`offerRobotKinds`).
    offerRobots: offerRobotKinds({ robotKinds: offer.robotKinds }, offer.robots), companyRobots: robotKindsOf(offer.robots?.kinds),
    models: offer.robots?.models ?? [], robotRun: robotRunOf(offer.robotRun),
    pastWork: (offer.pastWork ?? []).map(entry => ({ kind: entry.kind, robot: entry.robot, year: String(entry.year), line: entry.line,
      url: entry.url ?? "" })) };
}
const newPastWork = (kinds: OfferJobType[]): PastWorkDraft => ({ kind: kinds[0] ?? "pick_and_place", robot: "arm",
  year: String(new Date().getFullYear()), line: "", url: "" });
const toggled = <T,>(list: T[], item: T) => list.includes(item) ? list.filter(entry => entry !== item) : [...list, item];
/** What of a draft makes the offer's revision (`pilotOfferRevision`: its kinds, limits and terms), to see a changed offer. */
const termsKey = (draft: Draft) => JSON.stringify([[...draft.kinds].sort(), draft.maxKg.trim(), draft.maxSide, draft.minHours, draft.minRate,
  draft.paysOnceAtRate, draft.allStates, draft.allStates ? [] : [...draft.states].sort(), draft.weeks.trim(), draft.pays,
  draft.pays === "nothing" ? "" : draft.low.trim(), draft.pays === "nothing" ? "" : draft.high.trim(),
  draft.pays === "per_robot_hour" ? draft.monthHours.trim() : "", draft.pays === "nothing" ? "" : draft.setUp.trim(), [...draft.siteProvides].sort(),
  draft.earliestStart, draft.afterPilot]);

/**
 * "Your deployment offer" (owner, 2026-11-28), one press from the company's home (`/app`) and from its Settings: up to
 * three standing offers, one per kind of job (owner, 2026-11-30), each published, edited or paused on its own (`?offer=2`). Only "Jobs you take" is needed; every other field is folded under "More
 * about your offer (optional)", with its default, and Publish follows the one required field (owner, 2026-11-30; C-10, C-11).
 * Closed choices and numbers only. The statement under the buttons is recorded with the offer. One switch, off by default,
 * right under "Jobs you take" (owner, 2026-12-02): "Agree to meet as soon as a site asks", with the company's response line
 * under it while it is on, word for word. Saving a changed offer while it is on asks beside Publish, checked, whether to
 * keep agreeing (`KEEP_AGREEING_LABEL`), so the switch never stops silently.
 */
export const PILOT_OFFER_SEO_TITLE = "Your deployment offer | Blueprint";
export const PILOT_OFFER_SEO_DESCRIPTION = "Your company's deployment offers, up to three: the kinds of job each takes, where it works and its own terms. A site whose job fits one sees it on its job page.";

export default function PilotOfferSettings() {
  const { currentUser } = useAuth();
  const [state, setState] = useState<"loading" | "ready" | "error" | "refused">("loading");
  const [refusal, setRefusal] = useState("");
  const [offer, setOffer] = useState<PilotOfferView | null>(null);
  const [statement, setStatement] = useState<{ version: string; text: string } | null>(null);
  const [website, setWebsite] = useState<string | null>(null);
  // The company's name and website as a site sees them beside its offer, with its mark (owner, 2026-11-28).
  const [company, setCompany] = useState<{ name: string; website: string | null } | null>(null);
  // The company's own website icon as sites see it, loaded with the sign-in and shown from memory (never its server).
  const [markSrc, setMarkSrc] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  // Which of the company's up to three offers this form edits, and each in one line (owner, 2026-11-30).
  const [index] = useState(offerIndexOfAddress);
  const [offers, setOffers] = useState<OfferLine[]>([]);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  // "Keep agreeing to meet as soon as a site asks", beside Publish while it is asked (`keepAsked`): checked by default.
  const [keepAgreeing, setKeepAgreeing] = useState(true);
  // Every field but "Jobs you take" sits folded under `MORE_ABOUT_OFFER`; anything said about one of them opens it.
  const more = useRef<HTMLDetailsElement>(null);
  const openMore = () => { if (more.current) more.current.open = true; };
  useEffect(() => {
    if (!currentUser) return;
    let active = true;
    let objectUrl: string | null = null;
    (async () => {
      const response = await fetch(index > 1 ? `/api/site-worlds/pilot-offer?offer=${index}` : "/api/site-worlds/pilot-offer",
        { headers: await withFirebaseAuthHeaders(currentUser) });
      const body = await response.json().catch(() => null);
      if (!active) return;
      if (!response.ok) { setRefusal(typeof body?.error === "string" ? body.error : PILOT_FORM_LOAD_FAILED); setState("refused"); return; }
      setOffer(body?.offer ?? null); setDraft(draftOf(body?.offer ?? null)); setStatement(body?.statement ?? null);
      setOffers(Array.isArray(body?.offers) ? body.offers.filter((line: OfferLine) => Number.isInteger(line?.index) && Array.isArray(line.kinds)) : []);
      setWebsite(typeof body?.website === "string" ? body.website : null);
      setCompany(typeof body?.company?.name === "string" && body.company.name.trim() ? { name: body.company.name,
        website: typeof body.company.website === "string" ? body.company.website : null } : null);
      setState("ready");
      const digest = typeof body?.mark?.digest === "string" && /^[a-f0-9]{64}$/.test(body.mark.digest) ? body.mark.digest : null;
      if (digest && typeof URL.createObjectURL === "function") {
        // Any failure leaves the initials.
        const image = await withFirebaseAuthHeaders(currentUser)
          .then(headers => fetch(`/api/site-worlds/pilot-offer/mark?v=${digest}`, { headers }))
          .then(reply => reply.ok && (reply.headers.get("content-type") ?? "").startsWith("image/png") ? reply.blob() : null).catch(() => null);
        if (active && image) { objectUrl = URL.createObjectURL(image); setMarkSrc(objectUrl); }
      }
    })().catch(() => { if (active) setState("error"); });
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [currentUser?.uid]);

  // A link from the company's home to one part of the form (`CompanyHome`'s checklist): the fold opens when the part is in it.
  useEffect(() => {
    if (state !== "ready" || typeof window === "undefined") return;
    const target = window.location.hash.slice(1);
    if (!target) return;
    if (FOLDED_TARGETS.includes(target)) openMore();
    document.getElementById(target)?.scrollIntoView?.({ block: "start" });
  }, [state]);

  async function save(published: boolean) {
    if (!currentUser || !statement || saving) return;
    if (!draft.kinds.length) { setMessage(PILOT_FORM_KINDS_REQUIRED); return; }
    if (!draft.allStates && !draft.states.length) { openMore(); setMessage(PILOT_FORM_STATES_REQUIRED); return; }
    const range = draft.pays === "nothing" ? null : typedEstimate(PAYS_AS[draft.pays], draft.low, draft.high);
    if (draft.pays !== "nothing" && (range === null || range === "invalid")) { openMore(); setMessage(PILOT_FORM_PAYS_INVALID); return; }
    // The two optional extras: a minimum of robot-hours a month (per robot-hour only) and a one-time set-up amount.
    const hoursTyped = draft.pays === "per_robot_hour" ? draft.monthHours.normalize("NFKC").trim() : "";
    const monthHours = hoursTyped ? Number(hoursTyped.replace(/,/g, "")) : null;
    if (hoursTyped && (!/^\d[\d,]*$/.test(hoursTyped) || !isPilotMonthHours(monthHours))) { openMore(); setMessage(PILOT_FORM_MONTH_HOURS_INVALID); return; }
    const setUp = draft.pays === "nothing" ? null : typedEstimate(SET_UP_AS, draft.setUp, draft.setUp);
    if (setUp === "invalid") { openMore(); setMessage(PILOT_FORM_SET_UP_INVALID); return; }
    // The same rule as the server's (`acceptedBookingUrl`): empty removes the link.
    const bookingUrl = draft.bookingUrl.trim() ? acceptedBookingUrl(draft.bookingUrl, website) : null;
    if (index === 1 && draft.bookingUrl.trim() && !bookingUrl) { openMore(); setMessage(BOOKING_LINK_REFUSED); return; }
    // Spec 10: the robots and past work, only under a statement that lists them; the server screens every word again. They
    // are the company's own, said once, on offer 1 (owner, 2026-11-30).
    const lists = pilotOfferStatementLists(statement.version) && index === 1;
    const models = draft.models.map(model => model.trim()).filter(Boolean);
    const pastWork = draft.pastWork.filter(entry => entry.line.trim() || entry.url.trim());
    if (lists && pastWork.some(entry => !pastWorkYearOk(Number(entry.year)) || !/^\d{4}$/.test(entry.year.trim()))) { openMore(); setMessage(PAST_WORK_YEAR_REFUSED); return; }
    if (lists && pastWork.some(entry => entry.url.trim() && !acceptedOwnSiteUrl(entry.url, website))) {
      openMore(); setMessage(PROFILE_REFUSAL_SENTENCES.past_work_link); return;
    }
    const sitePays = draft.pays === "nothing" || !range || range === "invalid" ? { kind: "nothing" as const }
      : { kind: draft.pays, low: range.lowUsd, high: range.highUsd, ...(monthHours !== null ? { minMonthHours: monthHours } : {}),
        ...(setUp ? { setUp: setUp.lowUsd } : {}) };
    // On, the switch is agreed again for the offer as this save stores it, unless "Keep agreeing" was unchecked.
    const agrees = draft.autoIntroduce && (!keepAsked || keepAgreeing);
    const turnedOff = keepAsked && !keepAgreeing;
    setSaving(true); setMessage("");
    try {
      const response = await fetch("/api/site-worlds/pilot-offer", { method: "PUT", credentials: "include",
        headers: await withFirebaseAuthHeaders(currentUser, await withCsrfHeader({ "Content-Type": "application/json" })),
        body: JSON.stringify({ published, kinds: draft.kinds,
          limits: { maxKg: draft.maxKg.trim() ? Number(draft.maxKg) : null, maxSide: draft.maxSide || null,
            minHours: draft.minHours || null, states: draft.allStates ? "all_us" : draft.states,
            ...(draft.minRate ? { minRate: draft.minRate } : {}) },
          terms: { weeks: Number(draft.weeks), sitePays, siteProvides: draft.siteProvides, earliestStart: draft.earliestStart,
            afterPilot: draft.afterPilot, ...(draft.paysOnceAtRate ? { paysOnceAtRate: true } : {}) },
          statementVersion: statement.version,
          // Each offer's own robots, under a statement that lists them (owner, 2026-12-01).
          ...(pilotOfferStatementLists(statement.version) ? { robotKinds: robotKindsOf(draft.offerRobots) } : {}),
          // How the robot does the job, asked beside the robots (an option for the owner, 2026-12-06): null clears it.
          ...(pilotOfferStatementLists(statement.version) ? { robotRun: draft.robotRun } : {}),
          ...(lists ? { robots: { kinds: draft.companyRobots, models: [...new Set(models)] },
            pastWork: pastWork.map(entry => ({ kind: entry.kind, robot: entry.robot, year: Number(entry.year), line: entry.line.trim(),
              url: entry.url.trim() || null })) } : {}),
          // On, the switch is the company's Apply given in advance under its response line, shown under it: its version.
          ...(index === 1 ? { bookingUrl } : { offerIndex: index }),
          // The switch's choice is sent only while the switch is shown (`autoIntroduceIsOffered`); "Keep agreeing" unchecked
          // turns it off with this save.
          ...(autoIntroduceIsOffered() ? { autoIntroduce: agrees } : {}),
          ...(autoIntroduceIsOffered() && agrees ? { autoIntroduceStatementVersion: AUTO_INTRODUCE_CURRENT_VERSION } : {}) }) });
      const body = await response.json().catch(() => null);
      // A refusal by the server may name any field, most of them folded: the fold opens with it.
      if (!response.ok || body?.ok !== true) { openMore(); setMessage(typeof body?.error === "string" ? body.error : PILOT_FORM_FAILED); return; }
      // Saved; a past-work line that could not be checked for names yet is said so (E-3), never "Saved." alone.
      setOffer(body.offer); setDraft(draftOf(body.offer)); setKeepAgreeing(true);
      setMessage(typeof body.fieldError === "string" ? body.fieldError : turnedOff ? AUTO_MEET_TURNED_OFF : PILOT_FORM_SAVED);
      if (body.offer) setOffers(current => [...current.filter(line => line.index !== index),
        { index, published: body.offer.published === true, kinds: body.offer.kinds }].sort((a, b) => a.index - b.index));
    } catch { setMessage(PILOT_FORM_FAILED); }
    finally { setSaving(false); }
  }
  const submit = (event: FormEvent<HTMLFormElement>) => { event.preventDefault(); void save(true); };
  const set = (change: Partial<Draft>) => { setDraft(current => ({ ...current, ...change })); setMessage(""); };
  const setEntry = (index: number, change: Partial<PastWorkDraft>) =>
    set({ pastWork: draft.pastWork.map((entry, at) => at === index ? { ...entry, ...change } : entry) });
  const lists = statement ? pilotOfferStatementLists(statement.version) && index === 1 : false;
  const thisYear = new Date().getFullYear();

  const statusWords = !offer ? PILOT_OFFER_NONE_YET : offer.published ? PILOT_OFFER_PUBLISHED : PILOT_OFFER_PAUSED;
  // The switch is on for this offer, and this save would change the offer it was agreed for (its terms changed here), or the
  // agreement on record no longer acts for the offer as it stands: "Keep agreeing" is asked beside Publish.
  const keepAsked = autoIntroduceIsOffered() && offer?.autoIntroduce === true && draft.autoIntroduce
    && (termsKey(draft) !== termsKey(draftOf(offer)) || offer.autoIntroduceActs === false);
  const listsRobots = statement ? pilotOfferStatementLists(statement.version) : false;

  return <AppShell active="settings" breadcrumb={PILOT_OFFER_FORM_HEADING}>
    {/* The page's own tab title and description (owner-approved, stress test J-23): never the home page's. */}
    <SEO title={PILOT_OFFER_SEO_TITLE} description={PILOT_OFFER_SEO_DESCRIPTION} />
    <div className="of-page">
    <p className="of-back"><Link className="ws-link" href="/settings">← Settings</Link></p>
    <h1>{PILOT_OFFER_FORM_HEADING}</h1>
    {state === "loading" && <p role="status">Loading…</p>}
    {state === "error" && <p role="alert">{PILOT_FORM_LOAD_FAILED}</p>}
    {state === "refused" && <p role="alert">{refusal}</p>}
    {state === "ready" && <>
      <p className="of-lead">{PILOT_OFFER_FORM_LEAD}</p>
      {/* The company as a site sees it beside its offer: its mark, name and website, where the offer stands, its page. */}
      <div className="of-company">
        {company && <CompanyMark name={company.name} src={markSrc} size={48} />}
        <div className="of-company-text">
          {company && <strong>{company.name}</strong>}
          {company?.website && <span>{websiteHost(company.website)}</span>}
        </div>
        <p role="status" className={`of-status${offer?.published ? " of-status-on" : ""}`}>{statusWords}</p>
        {offer?.published && offer.publicSlug && pilotOfferStatementLists(offer.statementVersion) && <a className="of-page-link"
          href={companyPagePath(offer.publicSlug)} target="_blank" rel="noreferrer">{YOUR_PAGE_LINK}
          <ExternalLink size={13} aria-hidden="true" /></a>}
      </div>
      {company && markSrc && offer?.published && <p className="ws-note of-note">{PILOT_OFFER_MARK_LINE}</p>}
      {/* Each of the company's offers in one line, this one marked, and the way to another while it has fewer than three. */}
      {(offers.length > 0 || index > 1) && <nav className="ws-offer-list of-offers" aria-label={OFFERS_NAV_LABEL}><ul>
        {offers.map(line => <li key={line.index}><a href={offerPath(line.index)} aria-current={line.index === index ? "page" : undefined}>
          <span className="of-offer-picture" aria-hidden="true"><JobDrawing kind={offerJobTypeDrawing(line.kinds[0] ?? "other")} /></span>
          <span className="of-offer-words"><strong>Offer {line.index}</strong>
          <span>{line.kinds.map(kind => PILOT_OFFER_JOB_TYPE_LABELS[kind]).join(", ")}{line.published ? "" : " · Paused"}</span></span></a></li>)}
        {!offers.some(line => line.index === index) && <li><a href={offerPath(index)} aria-current="page">
          <span className="of-offer-words"><strong>Offer {index}</strong><span>New</span></span></a></li>}
        {offers.length < MAX_OFFERS && offers.some(line => line.index === index) && offers.length >= 1 && <li>
          <a className="ws-offer-add" href={offerPath(offers.length + 1)}><Plus size={14} aria-hidden="true" />{ADD_ANOTHER_OFFER}</a></li>}
      </ul></nav>}
      {index > 1 && <p className="ws-note of-note">{OFFER_COMPANY_FIELDS_LINE}</p>}
      {/* The one required field first, then the robots, then Publish; the rest folded, each with its default (owner,
          2026-11-30; C-11; robots by picture, owner 2026-12-01). A field the browser itself refuses (the weeks) opens the
          fold, so its message is never hidden. */}
      <form className="ws-form ws-section ws-pilot-offer of-form" onSubmit={submit} onInvalidCapture={openMore} aria-label={PILOT_OFFER_FORM_HEADING}>
        <div className="of-step">
          <span className="of-step-number" aria-hidden="true">1</span>
          <fieldset className="of-tiles of-job-tiles" aria-describedby="offer-kinds-hint"><legend>{JOB_KINDS_LEGEND}</legend>
            <p className="of-hint" id="offer-kinds-hint">{JOB_KINDS_HINT}</p>
            <div className="of-tile-grid">
              {PILOT_OFFER_JOB_TYPES.map(kind => <label key={kind} className="of-tile">
                <input type="checkbox" checked={draft.kinds.includes(kind)} onChange={() => set({ kinds: toggled(draft.kinds, kind) })} />
                <span className="of-tile-picture" aria-hidden="true"><JobDrawing kind={offerJobTypeDrawing(kind)} /></span>
                <span className="of-tile-label">{PILOT_OFFER_JOB_TYPE_LABELS[kind]}</span>
              </label>)}
            </div>
          </fieldset>
        </div>
        {/* The switch, right under the kinds of job (owner, 2026-12-02: the biggest friction remover, never folded away). */}
        {autoIntroduceIsOffered() && <div className="ws-auto-introduce of-auto-introduce" id="agree-to-meet">
          <label className="ws-switch"><input type="checkbox" role="switch" checked={draft.autoIntroduce}
            aria-describedby={draft.autoIntroduce ? "pilot-offer-auto-introduce" : undefined}
            onChange={() => set({ autoIntroduce: !draft.autoIntroduce })} /> {AUTO_INTRODUCE_CURRENT_LABEL}</label>
          {draft.autoIntroduce && <p className="ws-note" id="pilot-offer-auto-introduce">{COMPANY_RESPONSE_STATEMENT}</p>}
        </div>}
        {listsRobots && <div className="of-step">
          <span className="of-step-number" aria-hidden="true">2</span>
          <fieldset className="of-tiles of-robot-tiles" id="offer-robots" aria-describedby="offer-robots-hint"><legend>{OFFER_ROBOTS_LEGEND}</legend>
            <p className="of-hint" id="offer-robots-hint">{OFFER_ROBOTS_HINT}</p>
            <div className="of-tile-grid">
              {ROBOT_KINDS_SHOWN.map(kind => <label key={kind} className="of-tile of-robot-tile">
                <input type="checkbox" checked={draft.offerRobots.includes(kind)} onChange={() => set({ offerRobots: toggled(draft.offerRobots, kind) })} />
                <span className="of-tile-picture" aria-hidden="true"><RobotIcon kind={kind} /></span>
                <span className="of-tile-label">{ROBOT_KIND_LABELS[kind]}</span>
              </label>)}
            </div>
          </fieldset>
          <fieldset className="of-robot-run" id="offer-robot-run" aria-describedby="offer-robot-run-hint"><legend>{OFFER_ROBOT_RUN_LEGEND}</legend>
            <p className="of-hint" id="offer-robot-run-hint">{OFFER_ROBOT_RUN_HINT}</p>
            {/* One answer or none: pressing the chosen one again clears it. */}
            {ROBOT_RUN_MODES.map(mode => <label key={mode} className="of-run-choice">
              <input type="radio" name="offer-robot-run" value={mode} checked={draft.robotRun === mode} readOnly
                onClick={() => set({ robotRun: draft.robotRun === mode ? null : mode })} /> {ROBOT_RUN_LABELS[mode]}</label>)}
          </fieldset>
        </div>}
        <details className="ws-offer-more of-more" id="more" ref={more}>
        <summary><span className="of-more-title">{MORE_ABOUT_OFFER}</span>
          <span className="of-more-hint">Limits, where you work, your terms{index === 1 ? ", booking link and past work" : ""}</span></summary>
        <div className="ws-offer-more-fields">
        <div className="of-group">
        <h2 className="of-group-title">{MORE_GROUP_LIMITS}</h2>
        <label>Heaviest item you handle, in kg (leave empty for no limit)
          <input inputMode="decimal" value={draft.maxKg} onChange={event => set({ maxKg: event.target.value })} /></label>
        <label>Largest item you handle<select value={draft.maxSide} onChange={event => set({ maxSide: event.target.value as PilotSizeLimit | "" })}>
          <option value="">No limit</option>
          {PILOT_SIZE_LIMITS.map(code => <option key={code} value={code}>Items {PILOT_SIZE_LIMIT_LABELS[code]}</option>)}
        </select></label>
        {/* The smallest job the company takes (owner-approved, 2026-11-30): the site's own rate and hours answers. */}
        <fieldset className="ws-offer-smallest"><legend>{SMALLEST_JOB_LEGEND}</legend>
          <label>{SMALLEST_JOB_RATE_LABEL}<select value={draft.minRate} onChange={event => set({ minRate: event.target.value as PilotRateLimit | "" })}>
            <option value="">Any</option>
            {PILOT_RATE_LIMITS.map(code => <option key={code} value={code}>Jobs done {PILOT_RATE_LIMIT_LABELS[code]}</option>)}
          </select></label>
          <label>Shortest working day you take<select value={draft.minHours} onChange={event => set({ minHours: event.target.value as PilotHoursLimit | "" })}>
            <option value="">Any</option>
            {PILOT_HOURS_LIMITS.map(code => <option key={code} value={code}>Jobs that run {PILOT_HOURS_LIMIT_LABELS[code]}</option>)}
          </select></label>
          <p className="ws-note">{SMALLEST_JOB_HINT}</p>
        </fieldset>
        <fieldset><legend>Where you work</legend>
          <label><input type="checkbox" checked={draft.allStates} onChange={() => set({ allStates: !draft.allStates })} /> Every US state</label>
          {!draft.allStates && <div className="ws-checkbox-grid">{US_STATE_CODES.map(code => <label key={code}>
            <input type="checkbox" checked={draft.states.includes(code)} onChange={() => set({ states: toggled(draft.states, code) })} /> {US_STATE_NAMES[code]}
          </label>)}</div>}
        </fieldset>
        </div>
        <div className="of-group">
        <h2 className="of-group-title">{MORE_GROUP_TERMS}</h2>
        <label>First stage, in weeks<input type="number" min={PILOT_WEEKS_MIN} max={PILOT_WEEKS_MAX} step={1} required value={draft.weeks}
          onChange={event => set({ weeks: event.target.value })} /></label>
        <fieldset><legend>What the site pays for the first stage</legend>
          {(["nothing", ...PILOT_PAY_KINDS] as const).map(kind => <label key={kind}><input type="radio" name="pays" checked={draft.pays === kind}
            onChange={() => set({ pays: kind })} /> {PILOT_PAY_CHOICE_LABELS[kind]}</label>)}
          {draft.pays !== "nothing" && <div role="group" aria-label="Amount in US dollars">
            <label>From, in US dollars<input inputMode="decimal" value={draft.low} onChange={event => set({ low: event.target.value })} /></label>
            <label>To, in US dollars<input inputMode="decimal" value={draft.high} onChange={event => set({ high: event.target.value })} /></label>
            {draft.pays === "per_robot_hour" && <label>{PILOT_FORM_MONTH_HOURS_LABEL}<input inputMode="numeric" value={draft.monthHours}
              placeholder="80" onChange={event => set({ monthHours: event.target.value })} /></label>}
            <label>{PILOT_FORM_SET_UP_LABEL}<input inputMode="decimal" value={draft.setUp}
              onChange={event => set({ setUp: event.target.value })} /></label>
            <p className="ws-note">{ESTIMATE_LABEL}</p>
          </div>}
        </fieldset>
        <fieldset className="ws-option-columns"><legend>What the site provides</legend>
          {SITE_PROVIDES.map(item => <label key={item}><input type="checkbox" checked={draft.siteProvides.includes(item)}
            onChange={() => set({ siteProvides: toggled(draft.siteProvides, item) })} /> {SITE_PROVIDES_LABELS[item]}</label>)}
        </fieldset>
        <label>Earliest start<select value={draft.earliestStart} onChange={event => set({ earliestStart: event.target.value as CompanyStartWindow })}>
          {COMPANY_START_WINDOWS.map(window => <option key={window} value={window}>{COMPANY_START_LABELS[window]}</option>)}
        </select></label>
        <label>How you charge after the first stage<select value={draft.afterPilot} onChange={event => set({ afterPilot: event.target.value as ChargeModel })}>
          {CHARGE_MODELS.map(model => <option key={model} value={model}>{CHARGE_MODEL_LABELS[model]}</option>)}
        </select></label>
        {/* The company's own term (owner-approved, 2026-11-30); a site whose job fits reads it in its own words. */}
        <div className="of-check-block">
        <label className="ws-check-row"><input type="checkbox" checked={draft.paysOnceAtRate} aria-describedby="pilot-offer-rate-hint"
          onChange={() => set({ paysOnceAtRate: !draft.paysOnceAtRate })} /> {PAYS_ONCE_AT_RATE_COMPANY}</label>
        <p className="ws-note" id="pilot-offer-rate-hint">{PAYS_ONCE_AT_RATE_HINT}</p>
        </div>
        </div>
        {index === 1 && <div className="of-group">
        <h2 className="of-group-title">{MORE_GROUP_COMPANY}</h2>
        <p className="ws-note of-group-hint">{MORE_GROUP_COMPANY_HINT}</p>
        <div className="of-check-block" id="booking-link">
        <label>{BOOKING_LINK_LABEL}
          <input type="url" inputMode="url" maxLength={BOOKING_URL_MAX} value={draft.bookingUrl} aria-describedby="pilot-offer-booking-hint"
            placeholder="https://" onChange={event => set({ bookingUrl: event.target.value })} /></label>
        <p className="ws-note" id="pilot-offer-booking-hint">{BOOKING_LINK_HINT}</p>
        </div>
        {lists && <fieldset className="ws-offer-robots" id="robot-models"><legend>{ROBOT_MODELS_LEGEND}</legend>
          <div className="ws-models">
            {draft.models.map((model, index) => <div key={index} className="ws-model">
              <input aria-label={`Model ${index + 1}`} maxLength={ROBOT_MODEL_MAX_CHARS} value={model}
                onChange={event => set({ models: draft.models.map((entry, at) => at === index ? event.target.value : entry) })} />
              <button type="button" className="ws-icon-button" aria-label={`${REMOVE_LABEL} model ${index + 1}`}
                onClick={() => set({ models: draft.models.filter((_, at) => at !== index) })}><X size={16} aria-hidden="true" /></button>
            </div>)}
            {draft.models.length < ROBOT_MODELS_MAX && <button type="button" className="ws-add" onClick={() => set({ models: [...draft.models, ""] })}>
              <Plus size={15} aria-hidden="true" />{ADD_MODEL_LABEL}</button>}
            <p className="ws-note">{ROBOT_MODELS_HINT}</p>
          </div>
        </fieldset>}
        {lists && <fieldset className="ws-past-work" id="past-work"><legend>{PAST_WORK_LEGEND}</legend>
          <p className="ws-note">{PAST_WORK_HINT}</p>
          {draft.pastWork.map((entry, index) => <fieldset key={index} className="ws-past-entry">
            <legend>{`Past work ${index + 1}`}</legend>
            <div className="ws-past-row">
              <label>Kind of job<select value={entry.kind} onChange={event => setEntry(index, { kind: event.target.value as OfferJobType })}>
                {PILOT_OFFER_JOB_TYPES.map(kind => <option key={kind} value={kind}>{PILOT_OFFER_JOB_TYPE_LABELS[kind]}</option>)}</select></label>
              <label>Robot<select value={entry.robot} onChange={event => setEntry(index, { robot: event.target.value as RobotKind })}>
                {ROBOT_KINDS_SHOWN.map(kind => <option key={kind} value={kind}>{ROBOT_KIND_LABELS[kind]}</option>)}</select></label>
              <label className="ws-past-year">Year<input inputMode="numeric" maxLength={4} min={PAST_WORK_YEAR_MIN} max={thisYear} value={entry.year}
                onChange={event => setEntry(index, { year: event.target.value.replace(/\D/g, "").slice(0, 4) })} /></label>
            </div>
            <label>{PAST_WORK_LINE_LABEL}<input maxLength={PAST_WORK_LINE_MAX_CHARS} value={entry.line}
              placeholder="Palletized cartons for a beverage plant, two shifts"
              onChange={event => setEntry(index, { line: event.target.value })} /></label>
            <label>{PAST_WORK_LINK_FIELD}<input type="url" inputMode="url" maxLength={PAST_WORK_URL_MAX_CHARS} value={entry.url} placeholder="https://"
              onChange={event => setEntry(index, { url: event.target.value })} /></label>
            <button type="button" className="ws-link ws-past-remove" onClick={() => set({ pastWork: draft.pastWork.filter((_, at) => at !== index) })}>
              <X size={15} aria-hidden="true" />{REMOVE_LABEL}</button>
          </fieldset>)}
          {draft.pastWork.length < PAST_WORK_MAX && <button type="button" className="ws-add"
            onClick={() => set({ pastWork: [...draft.pastWork, newPastWork(draft.kinds)] })}><Plus size={15} aria-hidden="true" />{ADD_PAST_WORK_LABEL}</button>}
        </fieldset>}
        </div>}
        </div>
        </details>
        <div className="ws-form-actions of-actions">
          <button className="ws-primary" disabled={saving} aria-describedby="pilot-offer-statement">
            {saving ? "Saving…" : offer?.published ? "Save changes" : "Publish"}</button>
          {offer?.published && <button type="button" className="ws-link" disabled={saving} onClick={() => void save(false)}>Pause the offer</button>}
          {/* A changed offer while the switch is on: agreed again in the same save unless unchecked (owner, 2026-12-02). */}
          {keepAsked && <label className="ws-check-row of-keep-agreeing"><input type="checkbox" checked={keepAgreeing}
            aria-describedby="pilot-offer-auto-introduce" onChange={() => { setKeepAgreeing(!keepAgreeing); setMessage(""); }} />
            {KEEP_AGREEING_LABEL}</label>}
        </div>
        {statement && <p className="ws-note of-statement" id="pilot-offer-statement">{statement.text}</p>}
        {message && <p role="status" className="of-message">{message}</p>}
      </form>
    </>}
    </div>
  </AppShell>;
}
