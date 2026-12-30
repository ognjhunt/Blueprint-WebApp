import { useState, useSyncExternalStore } from "react";
import { X } from "lucide-react";
import { COMPANY } from "@/data/company";
import {
  ANCIENT_TERMS_VERSION,
  ANTIQUATED_TERMS_VERSION,
  ARCHAIC_PRIVACY_VERSION,
  ARCHAIC_TERMS_VERSION,
  BYGONE_PRIVACY_VERSION,
  BYGONE_TERMS_VERSION,
  DEFUNCT_PRIVACY_VERSION,
  DEFUNCT_TERMS_VERSION,
  EARLIER_PRIVACY_VERSION,
  EARLIER_TERMS_VERSION,
  EXPIRED_PRIVACY_VERSION,
  EXPIRED_TERMS_VERSION,
  FORMER_PRIVACY_VERSION,
  FORMER_TERMS_VERSION,
  LAPSED_PRIVACY_VERSION,
  LAPSED_TERMS_VERSION,
  OBSOLETE_PRIVACY_VERSION,
  OBSOLETE_TERMS_VERSION,
  OLDER_PRIVACY_VERSION,
  OLDER_TERMS_VERSION,
  OUTDATED_PRIVACY_VERSION,
  OUTDATED_TERMS_VERSION,
  OUTMODED_PRIVACY_VERSION,
  OUTMODED_TERMS_VERSION,
  REGISTERED_NAME_VERSION,
  PREVIOUS_PRIVACY_URL,
  PREVIOUS_PRIVACY_VERSION,
  PREVIOUS_TERMS_URL,
  PREVIOUS_TERMS_VERSION,
  PRIMEVAL_TERMS_VERSION,
  PRIOR_PRIVACY_VERSION,
  PAST_PRIVACY_VERSION,
  PAST_TERMS_VERSION,
  PRIOR_TERMS_VERSION,
  PRIVACY_URL,
  PRIVACY_VERSION,
  RETIRED_PRIVACY_VERSION,
  RETIRED_TERMS_VERSION,
  TERMS_URL,
  TERMS_VERSION,
  legalEffectiveAtMs,
  legalEffectiveDate,
} from "@/lib/legalAcceptance";

/**
 * How the Terms and Privacy Policy say which version is in force.
 *
 * Owner decision (2026-10-15): an update is published with a future effective
 * date, the previous version stays in force until then, and a site banner
 * announces it. No code sends an email about it.
 */
type LegalDocument = "terms" | "privacy";

const noChanges = () => () => {};

/**
 * True while this document's published version is announced but not yet in force. A public page is built ahead of the date
 * (`scripts/prerender.tsx`) and may be opened after it, so taking up its markup reads what that markup says
 * (`data-legal-pending`), and the clock straight after: the notice goes away on its date with no deploy, and React keeps
 * the page instead of drawing it again.
 */
function usePending(version: string): boolean {
  const now = () => Date.now() < legalEffectiveAtMs(version);
  const built = () => typeof document === "undefined" ? now() : document.querySelector(`[data-legal-pending~="${version}"]`) !== null;
  return useSyncExternalStore(noChanges, now, built);
}

const documents = {
  terms: {
    name: "Terms",
    verb: { future: "take", past: "took" },
    current: { version: TERMS_VERSION, url: TERMS_URL },
    previous: { version: PREVIOUS_TERMS_VERSION, url: PREVIOUS_TERMS_URL },
    email: COMPANY.contacts.legal,
  },
  privacy: {
    name: "Privacy Policy",
    verb: { future: "takes", past: "took" },
    current: { version: PRIVACY_VERSION, url: PRIVACY_URL },
    previous: { version: PREVIOUS_PRIVACY_VERSION, url: PREVIOUS_PRIVACY_URL },
    email: COMPANY.contacts.privacy,
  },
} as const;

/**
 * Every version before the current one that this repository keeps, newest first (launch copy g-047, Terms and Privacy
 * 2026-11-21.1): a site's job keeps the Privacy version it was started under, so a site can see which version was in
 * force when. Only the previous version is routed; the older pages are kept byte for byte and their page shells print
 * the previous slot's date, so they are listed by date, not linked. Versions before 2026-11-02.1 are not kept here.
 */
const pastVersions: Record<LegalDocument, ReadonlyArray<{ version: string; url?: string; replacedSameDay?: true }>> = {
  terms: [
    // 2026-12-23.2 is replaced on January 2, 2027.
    { version: PREVIOUS_TERMS_VERSION, url: PREVIOUS_TERMS_URL },
    // 2026-12-16.1 took effect on December 16 and was replaced on December 23.
    { version: OLDER_TERMS_VERSION },
    // 2026-12-15.1 took effect on December 15 and was replaced on December 16.
    { version: FORMER_TERMS_VERSION },
    // 2026-12-09.1 took effect on December 9 and was replaced on December 15.
    { version: PRIOR_TERMS_VERSION },
    // 2026-12-08.1 took effect on December 8 and was replaced on December 9.
    { version: PAST_TERMS_VERSION },
    // 2026-12-01.2 took effect on December 1 and was replaced on December 8.
    { version: BYGONE_TERMS_VERSION },
    // 2026-12-01.1 was replaced by 2026-12-01.2 on the day it took effect.
    { version: LAPSED_TERMS_VERSION, replacedSameDay: true },
    // 2026-11-29.1 took effect on November 29 and was replaced on December 1.
    { version: EXPIRED_TERMS_VERSION },
    // 2026-11-25.2 took effect on November 25 and was replaced on November 29.
    { version: RETIRED_TERMS_VERSION },
    // 2026-11-23.4 took effect on November 23 and was replaced on November 25.
    { version: OUTDATED_TERMS_VERSION },
    // 2026-11-23.3 was replaced by 2026-11-23.4 on the day it took effect.
    { version: OBSOLETE_TERMS_VERSION, replacedSameDay: true },
    // 2026-11-23.2 was replaced by 2026-11-23.3 on the day it took effect.
    { version: DEFUNCT_TERMS_VERSION, replacedSameDay: true },
    { version: OUTMODED_TERMS_VERSION },
    { version: ARCHAIC_TERMS_VERSION },
    { version: ANTIQUATED_TERMS_VERSION },
    { version: ANCIENT_TERMS_VERSION },
    // 2026-11-12.1 was replaced by 2026-11-12.2 on the day it took effect.
    { version: PRIMEVAL_TERMS_VERSION, replacedSameDay: true },
    { version: EARLIER_TERMS_VERSION },
  ],
  privacy: [
    { version: PREVIOUS_PRIVACY_VERSION, url: PREVIOUS_PRIVACY_URL },
    // 2026-12-23.2 took effect on December 23 and was replaced on December 28.
    { version: REGISTERED_NAME_VERSION },
    // 2026-12-23.1 was replaced by 2026-12-23.2 on the day it took effect.
    { version: OLDER_PRIVACY_VERSION, replacedSameDay: true },
    // 2026-12-15.1 took effect on December 15 and was replaced on December 23.
    { version: FORMER_PRIVACY_VERSION },
    // 2026-12-09.1 took effect on December 9 and was replaced on December 15.
    { version: PRIOR_PRIVACY_VERSION },
    // 2026-12-01.1 took effect on December 1 and was replaced on December 9.
    { version: PAST_PRIVACY_VERSION },
    // 2026-11-29.1 took effect on November 29 and was replaced on December 1.
    { version: BYGONE_PRIVACY_VERSION },
    // 2026-11-25.2 took effect on November 25 and was replaced on November 29.
    { version: LAPSED_PRIVACY_VERSION },
    // 2026-11-23.2 took effect on November 23 and was replaced on November 25.
    { version: EXPIRED_PRIVACY_VERSION },
    // 2026-11-23.1 was replaced by 2026-11-23.2 on the day it took effect.
    { version: RETIRED_PRIVACY_VERSION, replacedSameDay: true },
    { version: OUTDATED_PRIVACY_VERSION },
    { version: OBSOLETE_PRIVACY_VERSION },
    { version: DEFUNCT_PRIVACY_VERSION },
    { version: OUTMODED_PRIVACY_VERSION },
    // 2026-11-12.2 has the same words as 2026-11-12.1, in force from the same day: one entry.
    { version: ARCHAIC_PRIVACY_VERSION },
    { version: EARLIER_PRIVACY_VERSION },
  ],
};

/**
 * The version id beside each date (stress test, 2026-11-24): several versions took effect on November 23, 2026, so a
 * date alone cannot tell them apart. The id is said here, in the shared notes under each page's effective date, so no
 * pinned page changes (`legalPages.pinned.test.ts` digests each page's own source file, not this one).
 */
export const versionLine = (version: string) => `Version ${version}`;

function PastLegalVersions({ document }: { document: LegalDocument }) {
  const doc = documents[document];
  return (
    <details className="ms-legal-versions">
      <summary>Past versions</summary>
      <ul>
        {pastVersions[document].map(({ version, url, replacedSameDay }) => {
          const label = `${versionLine(version)}, effective ${legalEffectiveDate(version)}${replacedSameDay ? ", replaced the same day" : ""}`;
          return <li key={version}>{url ? <a href={url}>{label}</a> : label}</li>;
        })}
      </ul>
      <p>
        Only the previous version is online. To ask for another, or for one from before November 2, 2026, email{" "}
        <a href={`mailto:${doc.email}`}>{doc.email}</a>.
      </p>
    </details>
  );
}

/** Under the effective date of the current version. */
export function CurrentLegalVersionNote({ document }: { document: LegalDocument }) {
  const doc = documents[document];
  const pending = usePending(doc.current.version);
  const previous = <a href={doc.previous.url}>previous version</a>;
  return <>
    <p className="ms-legal-version">{versionLine(doc.current.version)}.</p>
    {pending ? (
      <p className="ms-legal-version" data-legal-pending={doc.current.version}>
        This version takes effect on {legalEffectiveDate(doc.current.version)}. Until then, the {previous} (version{" "}
        {doc.previous.version}, effective {legalEffectiveDate(doc.previous.version)}) applies.
      </p>
    ) : (
      <p className="ms-legal-version">
        This version replaced the {previous} (version {doc.previous.version}, effective {legalEffectiveDate(doc.previous.version)}).
      </p>
    )}
    <PastLegalVersions document={document} />
  </>;
}

/** Under the effective date of the frozen previous version. */
export function PreviousLegalVersionNote({ document }: { document: LegalDocument }) {
  const doc = documents[document];
  const pending = usePending(doc.current.version);
  const date = legalEffectiveDate(doc.current.version);
  return <>
    <p className="ms-legal-version">{versionLine(doc.previous.version)}.</p>
    {pending ? (
      <p className="ms-legal-version" data-legal-pending={doc.current.version}>
        This version applies until {date}, when the <a href={doc.current.url}>updated {doc.name}</a> (version{" "}
        {doc.current.version}) {doc.verb.future} effect.
      </p>
    ) : (
      <p className="ms-legal-version">
        This version applied until {date}, when the <a href={doc.current.url}>current {doc.name}</a> (version{" "}
        {doc.current.version}) {doc.verb.past} effect.
      </p>
    )}
  </>;
}

const DISMISS_KEY = "blueprint.legalUpdateNotice.dismissed";
const NOTICE_ID = `${TERMS_VERSION}|${PRIVACY_VERSION}`;

function noticeDismissed(): boolean {
  try {
    return window.localStorage.getItem(DISMISS_KEY) === NOTICE_ID;
  } catch {
    return false;
  }
}

/**
 * The site-wide notice of an announced update, shown until it takes effect. It names only what changes. On a phone it is its
 * first sentence, two lines at 320 px, so "Check my job" stays on the first screen (`e2e/site-led-public.spec.ts`); the
 * documents themselves say which version applies until then.
 */
export function LegalUpdateBanner() {
  const dismissed = useSyncExternalStore(noChanges, noticeDismissed, () => false);
  const [closed, setClosed] = useState(false);
  const terms = usePending(TERMS_VERSION), privacy = usePending(PRIVACY_VERSION);
  if (dismissed || closed || (!terms && !privacy)) return null;
  const effective = legalEffectiveAtMs(TERMS_VERSION) >= legalEffectiveAtMs(PRIVACY_VERSION) ? TERMS_VERSION : PRIVACY_VERSION;
  const names = terms && privacy ? "Terms and Privacy Policy" : terms ? "Terms" : "Privacy Policy";
  const dismiss = () => {
    try {
      window.localStorage.setItem(DISMISS_KEY, NOTICE_ID);
    } catch {
      // Storage can be blocked; the notice still closes for this page view.
    }
    setClosed(true);
  };
  return (
    <div className="legal-update-banner" role="region" aria-label={`${names} update`}
      data-legal-pending={`${terms ? TERMS_VERSION : ""} ${privacy ? PRIVACY_VERSION : ""}`.trim()}>
      <p>
        New {terms && <a href={TERMS_URL}>Terms</a>}{terms && privacy && " and "}
        {privacy && <a href={PRIVACY_URL}>Privacy Policy</a>} {terms ? "take" : "takes"} effect {legalEffectiveDate(effective)}.
        <span> Until then, the previous {terms && privacy ? "versions apply" : "version applies"}.</span>
      </p>
      <button type="button" aria-label={`Dismiss the ${names} update notice`} onClick={dismiss}>
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  );
}
