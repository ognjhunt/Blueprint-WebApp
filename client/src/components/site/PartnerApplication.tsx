import { useEffect, useRef, useState } from "react";
import { PRIVACY_URL } from "@/lib/legalAcceptance";
import { applyForEarlyAccess, EarlyAccessApplicationError } from "@/lib/robotTeamAccess";
import { companyJobReturnPath } from "@/lib/authReturnPath";
import { applicantWebsiteWithScheme } from "@/lib/companyApplicant";
import { claimArrivalRef, currentClaimKey } from "@/lib/claimListing";
import { notJoinedByClaimKey } from "@/data/companiesNotJoined";

/**
 * The saved access request: the same lines for every address (owner, 2026-12-02; what happens next, 2026-12-14). The form is unsigned, so the page
 * never says whether an address applied before, was approved or declined; the address's own inbox gets the link to follow
 * the application (or an approved company's sign-in link), and that page says where it stands
 * (`/partners/application/:token`). Nothing of how approval works (owner, 2026-12-01: "basically internal/TMI").
 */
export const APPLICATION_SAVED_LINES = "We've emailed you a link to follow it. We check that your company deploys robots; if it "
  + "does, we email you a link to accept the Terms and see every listed job.";

/** A listing's website as the form takes it: its host name alone ("www.co.bot"), not the page the list quotes. */
function websiteOf(address: string): string {
  try { return new URL(address).hostname; } catch { return ""; }
}

/**
 * Above the fields when the request starts from a job (site audit, 2026-12-17): the saved request's email links to follow
 * it (`APPLICATION_SAVED_LINES`), and an approved company's sign-in link and invitation return it to the job it came from
 * (`returnToJob`, read by `companySignInLink.ts` and `accountInvitations.ts`).
 */
export const FROM_JOB_NOTE = "You're requesting access to see this job. We'll email you a link to follow your request, and bring you back "
  + "to the job once you're approved.";
/**
 * Above the fields when the request claims a listed company (`?claim=`, `claimListing.ts`): the request is reviewed like any
 * other, whose check ties the work email to the company's website (`companyCheck.ts`). Approval changes nothing on the
 * listing itself (the list is our own, `companiesNotJoined.ts`), so the line says how to correct it.
 */
export const claimNote = (company: string) => `You're claiming ${company}'s listing. We check that your work email matches the `
  + "company's website before we approve your request. To correct the listing, email hello@tryblueprint.io.";

/** What the form starts with: a declined company's own application, on its page, to apply again. */
export type PartnerApplicationInitial = Partial<{ name: string; email: string; company: string; website: string }>;

/**
 * The one application a deployment company sends to see jobs (on `/partners`; `/contact/robot-team` points here). Four
 * fields: your name, work email, company and company website. Nothing is agreed here; the signed-in agreement before
 * the first job is what counts (`companyTerms.ts`).
 */
export function PartnerApplication({ returnToJob: forJob, heading = "Request access", headingAs: Heading = "h2", intro, initial, submitLabel = "Request access" }: {
  /** The job the application was started from (a job's gated page): the approval email brings the company back to it. */
  returnToJob?: string; heading?: string; intro?: string; headingAs?: "h2" | "h3"; initial?: PartnerApplicationInitial; submitLabel?: string } = {}) {
  const [interactive, setInteractive] = useState(false);
  const [state, setState] = useState<"idle" | "sending" | "saved" | "error">("idle");
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  const savedHeading = useRef<HTMLHeadingElement>(null);
  const companyField = useRef<HTMLInputElement>(null);
  const websiteField = useRef<HTMLInputElement>(null);
  // The listing a "Request access" link under "Not on Fullshift yet" named (owner, 2026-12-16): only a key found in our
  // own list (`notJoinedByClaimKey`), read once drawn so the first draw matches the prerendered page.
  const claimed = useRef<string | null>(null);
  // What the request is for, said above the fields: a job it started from, or a listing it claims. Read once drawn.
  const [fromJob, setFromJob] = useState(false);
  const [claimedName, setClaimedName] = useState<string | null>(null);
  useEffect(() => {
    setInteractive(true);
    setFromJob(Boolean(companyJobReturnPath(forJob ?? new URLSearchParams(window.location.search).get("next"))));
    const key = currentClaimKey();
    const listing = notJoinedByClaimKey(key);
    if (!key || !listing) return;
    claimed.current = key;
    setClaimedName(listing.name);
    // Only an empty field: never what the person typed or what the form started with.
    if (companyField.current && !companyField.current.value.trim()) companyField.current.value = listing.name;
    if (websiteField.current && !websiteField.current.value.trim()) websiteField.current.value = websiteOf(listing.website);
  }, []);
  useEffect(() => { if (state === "saved") savedHeading.current?.focus(); }, [state]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    const data = new FormData(event.currentTarget);
    const returnToJob = companyJobReturnPath(forJob ?? new URLSearchParams(window.location.search).get("next"));
    const read = (key: string) => String(data.get(key) ?? "").trim();
    setState("sending");
    setError("");
    try {
      const application = {
        partnerRole: "deployment" as const,
        name: read("name"),
        email: read("email"),
        company: read("company"),
        // Typed without https:// ("example.com"), sent with it, as the server reads it too (C-6).
        website: applicantWebsiteWithScheme(read("website")),
        ...(returnToJob ? { returnToJob } : {}),
      };
      // From a listing's link: the listing is where the request came from, unless the address carries an outside tag.
      if (claimed.current) await applyForEarlyAccess(application, { fallbackRef: claimArrivalRef(claimed.current) });
      else await applyForEarlyAccess(application);
      setState("saved");
    } catch (failure) {
      setError(failure instanceof EarlyAccessApplicationError ? failure.message : "We could not confirm that your request was saved. Please try again.");
      setState("error");
    } finally {
      inFlight.current = false;
    }
  }

  if (state === "saved") return (
    <div className="ms-partner-receipt" role="status">
      <h2 ref={savedHeading} tabIndex={-1}>Your request is saved.</h2>
      <p>{APPLICATION_SAVED_LINES}</p>
    </div>
  );

  return (
    <form className="ms-form ms-partner-form b-form" onSubmit={submit} method="post" aria-label="Deployment company access request">
      <Heading className="ms-partner-form-title">{heading}</Heading>
      {intro && <p className="ms-partner-intro">{intro}</p>}
      {fromJob ? <p className="ms-form-note">{FROM_JOB_NOTE}</p> : claimedName && <p className="ms-form-note">{claimNote(claimedName)}</p>}
      <fieldset disabled={!interactive || state === "sending"}>
        <legend className="sr-only">Your company</legend>
        <div className="ms-form-row">
          <label>Your name<input name="name" autoComplete="name" maxLength={120} required defaultValue={initial?.name} /></label>
          <label>Work email<input name="email" type="email" autoComplete="email" maxLength={320} required defaultValue={initial?.email} /></label>
        </div>
        <label>Company<input ref={companyField} name="company" autoComplete="organization" maxLength={160} required defaultValue={initial?.company} /></label>
        {/* A plain text field read as a website (C-6): "example.com" is taken, never refused by the browser for its missing https://. */}
        <label>Company website<input ref={websiteField} name="website" type="text" inputMode="url" autoComplete="url" autoCapitalize="none" spellCheck={false}
          maxLength={300} required placeholder="example.com" defaultValue={initial?.website} /></label>
      </fieldset>
      {error && <p role="alert">{error} Your entries are still here. You can also <a href="mailto:hello@tryblueprint.io">contact us</a>.</p>}
      {/* The button and, beside it, the Privacy Policy: a notice, not a tick; nothing is agreed on this form (owner, 2026-11-23). */}
      <div className="ms-form-actions">
        <button className="ms-button" disabled={!interactive || state === "sending"}>{state === "sending" ? "Saving…" : submitLabel}</button>
        <a className="ms-form-note-link" href={PRIVACY_URL}>Privacy Policy</a>
      </div>
      <noscript><p>Enable JavaScript to request access, or email your name, your company and its website to <a href="mailto:hello@tryblueprint.io">hello@tryblueprint.io</a>.</p></noscript>
    </form>
  );
}
