import { useContext, useEffect, useRef, useState } from "react";
import { clearPickedCompany, readPickedCompany, type PickedCompany } from "@/lib/describedJob";
import type { SitePilotOffers } from "@/lib/pilotOffers";
import { useOfferPress } from "@/components/site/PilotOffers";
import { EmailMeACode, ProofCodeForm } from "@/components/site/ProofCode";
import { SiteProofCodeContext } from "@/components/site/proofCodeContext";

/**
 * The company the site picked on the post page, on the job page (owner, 2026-12-16). The real "Ask to meet" needs a
 * listed job, the offer's `offerRef` and a known poster, none of which exist at the press on the post page; so the pick
 * travels in this tab's session storage (`writePickedCompany`, never the server) and this banner asks once it can:
 *
 * - offers not read yet, or the job not listed yet: it says it will ask as soon as the job is listed;
 * - the picked company's offer is among those that fit: it presses "Ask to meet" for it once, the same request the card's
 *   button makes (`useOfferPress`), then clears the pick;
 * - the press needs the 6-digit code from the job's email: the code's form, and the press once the code is right;
 * - the offer does not fit the job as posted: it says so and clears the pick;
 * - the sentence the press would record is not the one shown beside the button on the post page (the pick's
 *   `statementVersion`), or the pick has none: it does not press, clears the pick and says the site can ask from the
 *   offers on this page, where the button shows its own sentence.
 *
 * Shown only in the tab that made the pick and only on that job's page (the pick names the job's request id, which this
 * job's link carries). Never sends twice; if anything fails, the offers below stay as they are.
 */

export const pickedWaitingLine = (name: string) =>
  `We will ask ${name} to meet as soon as your job is listed. Keep this page open, or come back from the link we emailed you.`;
export const pickedAskedLine = (name: string) => `We asked ${name} to meet. When it agrees, we email you each other's contact details.`;
export const pickedCodeLine = (name: string) => `Type the code we emailed you to ask ${name} to meet.`;
export const pickedNotFitLine = (name: string) => `${name}'s offer does not fit your job as it was posted. The companies that fit are below.`;
export const pickedFailedLine = (name: string) => `We could not ask ${name} to meet just now. You can ask from the offers on this page.`;
export const pickedNotAskedLine = (name: string) => `We did not ask ${name} to meet for you. You can ask from the offers on this page.`;

/** The request id a job link was made for: read from the link's own payload, to match the pick only (it grants nothing). */
export function requestIdOfJobToken(token: string): string | null {
  try {
    const [encoded] = String(token).split(".");
    if (!encoded) return null;
    const json = atob(encoded.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(encoded.length / 4) * 4, "="));
    const payload = JSON.parse(json) as { requestId?: unknown };
    return typeof payload.requestId === "string" && payload.requestId ? payload.requestId : null;
  } catch { return null; }
}

type BannerState = "waiting" | "sending" | "asked" | "code" | "not_fit" | "failed" | "not_asked";
const NO_OFFERS: SitePilotOffers = { offers: [], introductionStatementVersion: "" };

export function PickedCompanyBanner({ token, pilot, onChanged }: { token: string; pilot: SitePilotOffers | undefined; onChanged?: () => void }) {
  // Read after the page wakes, so the first render matches a page drawn without storage.
  const [pick, setPick] = useState<PickedCompany | null>(null);
  useEffect(() => {
    const picked = readPickedCompany();
    const jobRequestId = requestIdOfJobToken(token);
    setPick(picked && jobRequestId && picked.requestId === jobRequestId ? picked : null);
  }, [token]);
  const press = useOfferPress(token, pilot ?? NO_OFFERS, onChanged);
  const proof = useContext(SiteProofCodeContext);
  const [state, setState] = useState<BannerState>("waiting");
  const pressed = useRef(false);
  const offer = pick && pilot ? pilot.offers.find(card => card.companySlug === pick.slug) ?? null : null;

  async function ask(offerRef: string) {
    // A press records the sentence it was made beside (rights). Pressed for the site only when the sentence it would
    // record is the one the site saw on the post page; otherwise the site asks from the offers, beside their own sentence.
    if (!pick?.statementVersion || pick.statementVersion !== press.statementVersion) {
      clearPickedCompany(); setState("not_asked"); return;
    }
    setState("sending");
    const outcome = await press.request(offerRef);
    if (outcome === "sent") { clearPickedCompany(); setState("asked"); }
    else if (outcome === "proof_required") setState("code");
    else if (outcome === "failed") { clearPickedCompany(); setState("failed"); }
  }

  useEffect(() => {
    if (!pick || !pilot || pilot.waitingForListing || pressed.current) return;
    pressed.current = true;
    if (!offer) { clearPickedCompany(); setState("not_fit"); return; }
    // Already asked or met (from another press): nothing more to send.
    if (offer.request) { clearPickedCompany(); setState("asked"); return; }
    void ask(offer.offerRef);
  }, [pick, pilot, offer]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!pick) return null;
  const name = pick.name;
  let body: React.ReactNode;
  switch (state) {
    case "waiting": case "sending": body = <p>{pickedWaitingLine(name)}</p>; break;
    case "asked": body = <p>{pickedAskedLine(name)}</p>; break;
    case "not_fit": body = <p>{pickedNotFitLine(name)}</p>; break;
    case "failed": body = <p>{pickedFailedLine(name)}</p>; break;
    case "not_asked": body = <p>{pickedNotAskedLine(name)}</p>; break;
    case "code": body = <>
      <p>{pickedCodeLine(name)}</p>
      <ProofCodeForm token={token} onProven={() => { proof?.onProven(); if (offer) void ask(offer.offerRef); }} />
      <EmailMeACode token={token} to={proof?.to} />
    </>; break;
  }
  return <section className="dj-picked-banner" role="status" aria-label={`Asking ${name} to meet`} data-picked-state={state}>{body}</section>;
}
