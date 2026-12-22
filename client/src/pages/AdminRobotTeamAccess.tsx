import { useEffect, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { StaffDisclosure, StaffShell } from "@/components/admin/StaffShell";
import { useAuth } from "@/contexts/AuthContext";
import { withCsrfHeader } from "@/lib/csrf";
import { withFirebaseAuthHeaders } from "@/lib/firebaseAuthHeaders";
import { APPROVED_COMPANIES_SEE, COMPANY_CHECK_OWNER_LINE, companyCheckReasonWords, domainTieWords, type CompanyCheck } from "@/lib/companyCheck";

type Application = {
  id: string;
  name: string;
  email: string;
  company: string;
  partnerRole?: "deployment" | "technology" | null;
  supportedSystems?: string | null;
  website: string | null;
  /** Asked on applications before 2026-11-23 only; kept so old applications stay readable. */
  robot?: string | null;
  workWanted?: string | null;
  region?: string | null;
  pilotPackage?: string | null;
  testSite?: string | null;
  source?: "application" | "invite";
  fit?: {
    checks: Array<{ id: string; label: string; passed: boolean; detail: string }>;
    clearFit: boolean;
    listedTaskCount: number;
  } | null;
  status: "applied" | "approved" | "declined";
  appliedAtIso: string;
  decidedAtIso: string | null;
  decidedBy: string | null;
  decisionNote: string | null;
  /** A decline's note written for the company: its application page shows it (owner, 2026-12-02). */
  noteForCompany?: boolean;
  /** Earlier decisions, kept when a declined company applied again (owner, 2026-12-02). */
  decisionHistory?: Array<{ status: "approved" | "declined"; decidedAtIso: string | null; decisionNote?: string | null }> | null;
  /** The automatic check on a new application (owner direction 2026-11-23). */
  companyCheck?: CompanyCheck | null;
  /** The latest 90-day re-check of a company the rule approved (`recheckApprovedCompanies`). */
  companyRecheck?: (CompanyCheck & { failuresInARow?: number }) | null;
  /** An approved deployment company that has not got in yet: its emailed set-up link (`approvedCompanyLinks.ts`). */
  approvalLink?: { notYetIn: true; lastLinkAtIso: string | null; lapsesAtIso: string | null; lapsed: boolean | null } | null;
  /** Each send of the approval email with a fresh link: the owner's "Send a new link", or the one reminder. */
  linkSends?: Array<{ atIso: string; by: "owner" | "reminder"; actor?: string | null }> | null;
};

export const APPROVED_NOT_IN_YET = "Approved, not in yet";
export const SEND_A_NEW_LINK = "Send a new link";

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

/** When the company's emailed set-up link lapses, or that it has; said plainly when it is not on record. */
export function approvalLinkLine(link: NonNullable<Application["approvalLink"]>): string {
  if (!link.lastLinkAtIso || !link.lapsesAtIso) return "When its set-up link lapses is not on record.";
  return link.lapsed ? `Set-up link emailed ${when(link.lastLinkAtIso)}. It lapsed ${when(link.lapsesAtIso)}.`
    : `Set-up link emailed ${when(link.lastLinkAtIso)}. It lapses ${when(link.lapsesAtIso)}.`;
}

/** One line of the link history. */
export function linkSendLine(send: NonNullable<Application["linkSends"]>[number]): string {
  return send.by === "reminder" ? `${when(send.atIso)}: reminder with a new link sent automatically`
    : `${when(send.atIso)}: new link sent${send.actor ? ` by ${send.actor}` : ""}`;
}

/** The latest re-check: still passes, or what no longer does. Access is never changed by it; the owner decides. */
function CompanyRecheckSummary({ check }: { check: CompanyCheck & { failuresInARow?: number } }) {
  return <div className="staff-note" aria-label="Re-check">
    <p><strong>Re-check, {when(check.checkedAtIso)}:</strong> {check.outcome === "approved" ? "Still passes the published rule."
      : "No longer passes the published rule. Access is unchanged until you decide."}</p>
    {check.reasons.length ? <ul className="staff-list">{check.reasons.map(reason => <li key={reason}>{companyCheckReasonWords(reason)}</li>)}</ul> : null}
  </div>;
}

/** What the automatic check found, so the one-press decision has its reasoning in front of it. */
function CompanyCheckSummary({ check }: { check: CompanyCheck }) {
  return <div className="staff-check-summary" aria-label="Automatic check">
    <p><strong>Automatic check:</strong> {check.outcome === "approved" ? "Check passed." : "Needs you."}{" "}
      <span className="staff-muted">{when(check.checkedAtIso)}</span></p>
    {/* How the work email is tied to the website (owner, 2026-12-02): the same domain, the website naming it, or a redirect. */}
    {domainTieWords(check.domainTie) ? <p>{domainTieWords(check.domainTie)}</p> : null}
    {check.reasons.length ? <ul className="staff-list">{check.reasons.map(reason => <li key={reason}>{companyCheckReasonWords(reason)}</li>)}</ul> : null}
    {check.modelReason ? <p><span className="staff-muted">The model's reading ({check.modelAnswer ?? "no answer"}): </span>{check.modelReason}</p> : null}
    {check.evidenceQuote ? <figure className="staff-figure-quote"><figcaption className="staff-muted">On the website:</figcaption>
      <blockquote className="staff-quote">“{check.evidenceQuote}”</blockquote></figure> : null}
  </div>;
}

/** Historical application rows are untrusted even after new intake validation. */
function ApplicationWebsite({ value }: { value: string | null }) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol === "https:" || url.protocol === "http:") {
      return <a href={url.href} rel="noreferrer noopener" target="_blank">{value}</a>;
    }
  } catch { /* Keep an invalid historical value readable without making it a link. */ }
  return <span>{value}</span>;
}

/** "Deployment company", "Technology provider", and how it came in, in plain words. */
function kindLine(application: Application): string {
  return [application.partnerRole === "deployment" ? "Deployment company" : application.partnerRole === "technology" ? "Technology provider" : null,
    application.source === "invite" ? "invited by you" : null,
    application.decidedBy?.startsWith("auto:") ? "auto-approved" : null,
    `applied ${when(application.appliedAtIso)}`]
    .filter(Boolean).join(" · ").replace(/^a/, "A");
}

/** The one status tag on a card. */
function StatusTag({ application }: { application: Application }) {
  if (application.status === "applied") return <span className="staff-tag staff-tag-wait">Waiting</span>;
  if (application.status === "declined") return <span className="staff-tag staff-tag-stop">Declined</span>;
  if (application.approvalLink) return <span className="staff-tag staff-tag-wait">{APPROVED_NOT_IN_YET}</span>;
  return <span className="staff-tag staff-tag-good">Approved</span>;
}

type Library = {
  listedTaskCount: number | null;
  autoApproveMinimumTasks: number | null;
  gated?: boolean;
};

/** The application the Slack bell links to (`?application=<id>`), if any. */
function linkedApplicationId(): string | null {
  const id = new URLSearchParams(window.location.search).get("application");
  return id && /^[a-f0-9]{64}$/.test(id) ? id : null;
}

/**
 * The outbound path: after a call, grant access to that email directly. The
 * link it sends only works for that verified address, so it cannot be passed
 * on like an invite code.
 */
function InviteTeam({ onInvited, send }: {
  onInvited: () => Promise<void>;
  send: (body: Record<string, unknown>) => Promise<Response>;
}) {
  const [state, setState] = useState<"idle" | "sending" | "queued" | "sent" | "needs_attention" | "error">("idle");
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const read = (key: string) => String(data.get(key) ?? "").trim();
    setState("sending");
    try {
      const response = await send({
        name: read("name"), email: read("email"), company: read("company"),
        ...(read("note") ? { note: read("note") } : {}),
      });
      if (!response.ok) throw new Error(String(response.status));
      const body = (await response.json()) as { notificationStatus?: "queued" | "sent" | "needs_attention" };
      setState(body.notificationStatus ?? "needs_attention");
      form.reset();
      await onInvited();
    } catch {
      setState("error");
    }
  }
  return (
    <StaffDisclosure summary="Invite a team you spoke with">
      <p className="staff-muted">Grants access to that work email and queues the sign-up email. Use it after a call.</p>
      <form className="staff-form staff-form-two" onSubmit={submit} aria-label="Invite a team">
        <label className="staff-field">Name<input name="name" required maxLength={120} /></label>
        <label className="staff-field">Work email<input name="email" type="email" required maxLength={320} /></label>
        <label className="staff-field">Company<input name="company" required maxLength={160} /></label>
        <label className="staff-field">What they want to test (internal)<input name="note" maxLength={2000} /></label>
        <div className="staff-actions">
          <button type="submit" className="staff-button-second" disabled={state === "sending"}>{state === "sending" ? "Sending…" : "Invite"}</button>
          <span role="status" className="staff-muted">
            {state === "queued" ? "Approval saved. Sign-up email queued." : state === "sent" ? "Approval saved. Sign-up email sent."
              : state === "needs_attention" ? "Approval saved. Invitation delivery needs attention; check the outbox before retrying."
                : state === "error" ? "The invitation could not be confirmed. Retry safely; an existing approval is preserved." : ""}
          </span>
        </div>
      </form>
    </StaffDisclosure>
  );
}

type RuleTrialStep = { step: string; ok: boolean; detail: string };
const RULE_TRIAL_STEP_NAMES: Record<string, string> = {
  domain: "Work email at the website's domain", website: "Website read", still_on_domain: "Still the company's own after redirects",
  tie: "Work email tied to the website", email_domain: "The work email's domain read", page_text: "Text on the home page", day_share: "Today's trial runs", model: "Model: does it deploy robots?", quote: "Model's quote on the page",
};

/**
 * Try the automatic rule once on a domain and a website you type (outreach gap 1, 2026-11-27), before a real applicant
 * meets it. Nothing is recorded: no application, no approval, no email. One model call, at most ten trials a day.
 */
export function TryCompanyRule({ send }: { send: (body: Record<string, unknown>) => Promise<Response> }) {
  const [state, setState] = useState<"idle" | "running" | "done" | "error">("idle");
  const [result, setResult] = useState<{ check: CompanyCheck; steps: RuleTrialStep[] } | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setState("running"); setResult(null); setFailure(null);
    try {
      const response = await send({ emailDomain: String(data.get("emailDomain") ?? "").trim(), website: String(data.get("website") ?? "").trim() });
      const body = await response.json().catch(() => ({})) as { check?: CompanyCheck; steps?: RuleTrialStep[]; error?: string };
      if (!response.ok || !body.check) throw new Error(body.error || "The rule could not run just now. Try again shortly.");
      setResult({ check: body.check, steps: body.steps ?? [] });
      setState("done");
    } catch (error) {
      setFailure(error instanceof Error ? error.message : "The rule could not run just now. Try again shortly.");
      setState("error");
    }
  }
  return (
    <StaffDisclosure summary="Try the automatic rule">
      <p className="staff-muted">Runs the rule once, as an application meets it. Nothing is recorded: no application, no approval, no email. It makes one model call; at most ten trials a day, apart from applicants' checks.</p>
      <form className="staff-form staff-form-two" onSubmit={submit} aria-label="Try the automatic rule">
        <label className="staff-field">Work email domain<input name="emailDomain" required maxLength={320} placeholder="company.com" /></label>
        <label className="staff-field">Website<input name="website" required maxLength={2048} placeholder="https://company.com" /></label>
        <div className="staff-actions">
          <button type="submit" className="staff-button-second" disabled={state === "running"}>{state === "running" ? "Running…" : "Run the rule"}</button>
          {failure ? <span role="alert" className="staff-alert">{failure}</span> : null}
        </div>
      </form>
      {result ? <div aria-label="Rule trial result">
        <p>{result.check.outcome === "approved" ? "The check would pass. You still decide on access."
          : `The rule would leave this company to you.${result.check.reasons.length ? ` ${result.check.reasons.map(companyCheckReasonWords).join(" ")}` : ""}`}</p>
        <ol className="staff-list staff-steps">
          {result.steps.map(step => <li key={step.step}>{step.ok ? "✓" : "✗"} {RULE_TRIAL_STEP_NAMES[step.step] ?? step.step}: {step.detail}</li>)}
        </ol>
      </div> : null}
    </StaffDisclosure>
  );
}

/** "Applied again; declined on <date>.", for an application whose company was declined before (owner, 2026-12-02). */
function appliedAgainLine(application: Pick<Application, "decisionHistory" | "status">): string | null {
  if (application.status !== "applied") return null;
  const declined = [...(application.decisionHistory ?? [])].reverse().find(entry => entry?.status === "declined");
  if (!declined) return null;
  const at = Date.parse(String(declined.decidedAtIso ?? ""));
  return `Applied again; declined on ${Number.isFinite(at) ? new Date(at).toLocaleDateString() : "an earlier date"}.`;
}

/** The decline's one question: a note for the company, shown on its own application page and never in the email. */
const DECLINE_NOTE_PROMPT = "Note for the company (optional). It is shown on its application page, never in the email.";

/**
 * Robot-team early access. Approving grants the task library to that verified
 * email and sends one email with the next step; declining sends one fixed email
 * saying the company can apply again. The same two presses come in the owner's
 * email as one-press links.
 */
export default function AdminRobotTeamAccess() {
  const { currentUser } = useAuth();
  const queryClient = useQueryClient();
  // The last invitation link asked for, and the application it is for: it is shown on that company's card alone.
  const [invitation, setInvitation] = useState<{ id: string; url: string } | null>(null);
  const [updating, setUpdating] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const query = useQuery({
    queryKey: ["admin-robot-team-access"],
    enabled: Boolean(currentUser),
    queryFn: async () => {
      const response = await fetch("/api/admin/robot-team-access", {
        credentials: "include",
        headers: await withFirebaseAuthHeaders(currentUser, await withCsrfHeader({})),
      });
      if (!response.ok) throw new Error(`Could not load applications (${response.status})`);
      return response.json() as Promise<{ applications: Application[]; count: number; library?: Library }>;
    },
  });

  const linkedId = linkedApplicationId();
  useEffect(() => {
    if (!linkedId || !query.data) return;
    document.getElementById(`application-${linkedId}`)?.scrollIntoView({ block: "start" });
  }, [linkedId, query.data]);

  async function sendInvite(body: Record<string, unknown>) {
    return fetch("/api/admin/robot-team-access/invites", {
      method: "POST",
      credentials: "include",
      headers: await withFirebaseAuthHeaders(currentUser, await withCsrfHeader({ "Content-Type": "application/json" })),
      body: JSON.stringify(body),
    });
  }

  async function sendRuleTrial(body: Record<string, unknown>) {
    return fetch("/api/admin/robot-team-access/rule-trial", {
      method: "POST",
      credentials: "include",
      headers: await withFirebaseAuthHeaders(currentUser, await withCsrfHeader({ "Content-Type": "application/json" })),
      body: JSON.stringify(body),
    });
  }

  async function refreshInvitation(application: Application) {
    setError(null);
    setInvitation(null);
    try {
      const response = await fetch(`/api/admin/robot-team-access/${application.id}/invitation`, { method: "POST", credentials: "include", headers: await withFirebaseAuthHeaders(currentUser, await withCsrfHeader({})) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not refresh the invitation.");
      setInvitation({ id: application.id, url: data.invitationUrl });
    } catch (failure) { setError(failure instanceof Error ? failure.message : "Could not refresh the invitation."); }
  }

  const [linkNote, setLinkNote] = useState<{ id: string; text: string } | null>(null);
  async function sendNewLink(application: Application) {
    setUpdating(application.id);
    setError(null);
    setLinkNote(null);
    try {
      const response = await fetch(`/api/admin/robot-team-access/${encodeURIComponent(application.id)}/new-link`, {
        method: "POST", credentials: "include", headers: await withFirebaseAuthHeaders(currentUser, await withCsrfHeader({})) });
      const data = await response.json().catch(() => ({})) as { error?: string; sent?: boolean; alreadyQueued?: boolean };
      if (!response.ok) throw new Error(data.error || "The new link could not be sent.");
      setLinkNote({ id: application.id, text: data.sent ? "New link queued. The send is recorded below."
        : "A new link already went in the last minute. Nothing more was sent." });
      await queryClient.invalidateQueries({ queryKey: ["admin-robot-team-access"] });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The new link could not be sent.");
    } finally {
      setUpdating(null);
    }
  }

  async function decide(application: Application, status: "approved" | "declined") {
    // Approve is one press. Decline asks for an optional note for the company (its application page shows it).
    const note = status === "approved" ? "" : window.prompt(DECLINE_NOTE_PROMPT, "");
    if (note === null) return;
    setUpdating(application.id);
    setError(null);
    try {
      const response = await fetch(`/api/admin/robot-team-access/${encodeURIComponent(application.id)}/decision`, {
        method: "POST",
        credentials: "include",
        headers: await withFirebaseAuthHeaders(currentUser, await withCsrfHeader({ "Content-Type": "application/json" })),
        body: JSON.stringify({ status, ...(note.trim() ? { note: note.trim() } : {}) }),
      });
      if (!response.ok) throw new Error(`The decision was not saved (${response.status})`);
      await queryClient.invalidateQueries({ queryKey: ["admin-robot-team-access"] });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The decision was not saved");
    } finally {
      setUpdating(null);
    }
  }

  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const all = query.data?.applications ?? [];
  const term = search.trim().toLowerCase();
  const applications = all.filter(application => {
    if (status === "invited" ? !application.approvalLink : status !== "all" && application.status !== status) return false;
    return !term || [application.company, application.name, application.email, application.website]
      .some(value => value?.toLowerCase().includes(term));
  });
  const waiting = applications.filter(application => application.status === "applied");
  const notInYet = applications.filter(application => application.status === "approved" && application.approvalLink);
  const decided = applications.filter(application => application.status === "declined" || (application.status === "approved" && !application.approvalLink));
  const busy = (application: Application) => updating === application.id;
  const saving = (application: Application) => <>
    {busy(application) ? <span className="staff-muted" role="status">Saving…</span> : null}
    {linkNote?.id === application.id ? <span role="status" className="staff-muted">{linkNote.text}</span> : null}
    {invitation?.id === application.id ? <span role="status" className="staff-muted">
      <a href={invitation.url}>Open approved account invitation</a> · valid for seven days</span> : null}
  </>;

  return (
    <StaffShell current="companies">
      <header>
        <h1>Company applications</h1>
        <a href="/companies">Robot companies directory</a>
        <details className="staff-disclosure staff-disclosure-quiet">
          <summary>How review works</summary>
          <p className="staff-muted">
            Is this a real robot deployment company? If so, press Approve. {COMPANY_CHECK_OWNER_LINE} {APPROVED_COMPANIES_SEE}
          </p>
        </details>
      </header>

      {error ? <p className="staff-alert" role="alert">{error}</p> : null}
      {query.isLoading ? <p className="staff-muted staff-group">Loading applications…</p> : null}
      {query.error ? <p className="staff-alert staff-group">{(query.error as Error).message}</p> : null}
      {!query.isLoading && !query.error && !all.length ? <p className="staff-muted staff-group">No applications yet.</p> : null}

      {all.length > 0 && <div className="staff-form staff-form-two staff-group">
        <label className="staff-field">Search applications
          <input type="search" placeholder="Company, name, email or website" value={search} onChange={event => setSearch(event.target.value)} />
        </label>
        <label className="staff-field">Status
          <select value={status} onChange={event => setStatus(event.target.value)}>
            <option value="all">All statuses</option>
            <option value="applied">Waiting for you</option>
            <option value="approved">Approved</option>
            <option value="invited">Approved, not signed in yet</option>
            <option value="declined">Declined</option>
          </select>
        </label>
      </div>}
      {all.length > 0 && !applications.length && <p role="status" className="staff-note">No matching applications.</p>}

      <div aria-label="Early-access applications" role="region">
        {waiting.length ? <ApplicationGroup title="Waiting for you" count={waiting.length}>
          {waiting.map(application => <ApplicationCard key={application.id} application={application} linked={application.id === linkedId}>
            <div className="staff-actions">
              <button type="button" className="staff-button" disabled={busy(application)} onClick={() => void decide(application, "approved")}>Approve</button>
              <button type="button" className="staff-button-second" disabled={busy(application)} onClick={() => void decide(application, "declined")}>Decline</button>
              {saving(application)}
            </div>
          </ApplicationCard>)}
        </ApplicationGroup> : null}

        {notInYet.length ? <ApplicationGroup title="Approved, not signed in yet" count={notInYet.length}>
          {notInYet.map(application => <ApplicationCard key={application.id} application={application} linked={application.id === linkedId}>
            <div className="staff-actions">
              <button type="button" className="staff-button" disabled={busy(application)} onClick={() => void sendNewLink(application)}>{SEND_A_NEW_LINK}</button>
              <button type="button" className="staff-button-second" onClick={() => void refreshInvitation(application)}>Get invitation link</button>
              {saving(application)}
            </div>
            <p><button type="button" className="staff-text-button" disabled={busy(application)}
              onClick={() => void decide(application, "declined")}>Decline this company</button></p>
          </ApplicationCard>)}
        </ApplicationGroup> : null}

        {decided.length ? <ApplicationGroup title="Decided" count={decided.length} compact>
          {decided.map(application => <DecidedRow key={application.id} application={application} linked={application.id === linkedId}>
            <ApplicationDetails application={application} />
            <div className="staff-actions">
              {application.status === "approved" ? <>
                <button type="button" className="staff-text-button" onClick={() => void refreshInvitation(application)}>Get invitation link</button>
                <button type="button" className="staff-text-button" disabled={busy(application)}
                  onClick={() => void decide(application, "declined")}>Decline this company</button>
              </> : <button type="button" className="staff-text-button" disabled={busy(application)}
                onClick={() => void decide(application, "approved")}>Approve this company</button>}
              {saving(application)}
            </div>
          </DecidedRow>)}
        </ApplicationGroup> : null}
      </div>

      {/* Drawn once the applications are known, so the list growing in does not push these down (they are not painted before). */}
      {query.isLoading ? null : <div className="staff-section">
        <InviteTeam send={sendInvite} onInvited={() => queryClient.invalidateQueries({ queryKey: ["admin-robot-team-access"] })} />
        <TryCompanyRule send={sendRuleTrial} />
        <p><button type="button" className="staff-text-button" onClick={() => void query.refetch()}>Refresh the applications</button></p>
      </div>}
    </StaffShell>
  );
}

function ApplicationGroup({ title, count, compact = false, children }: { title: string; count: number; compact?: boolean; children: ReactNode }) {
  return <section className="staff-group" aria-label={title}>
    <h2>{title} <span className="staff-count">{count}</span></h2>
    <div className={compact ? "staff-cards staff-cards-compact" : "staff-cards"}>{children}</div>
  </section>;
}

/** The first lines of a card: who, the kind of applicant, the email and the website. */
function ApplicationHead({ application }: { application: Application }) {
  // The tag sits beside the name (under it when the line is full), as on a decided row.
  return <div className="staff-card-head">
    <div className="staff-compact-line">
      <h3 className="staff-card-title">{application.name} · {application.company}</h3>
      <StatusTag application={application} />
    </div>
    <p className="staff-card-sub">{kindLine(application)}</p>
    <p className="staff-card-sub">{application.email}{application.website ? <> · <ApplicationWebsite value={application.website} /></> : null}</p>
  </div>;
}

/** What the owner needs to decide, and what has happened since. */
function ApplicationDetails({ application }: { application: Application }) {
  const facts: Array<[string, ReactNode]> = [];
  // The application is four fields since 2026-11-23; an older one still shows what it said.
  if (application.robot) facts.push([application.partnerRole === "technology" ? "System" : "What they deploy", application.robot]);
  if (application.workWanted) facts.push([application.partnerRole === "technology" ? "Work to assess" : "Jobs they can do", application.workWanted]);
  if (application.region) facts.push(["Region", application.region]);
  const again = appliedAgainLine(application);
  if (again) facts.push(["Before", again]);
  const older: Array<[string, string]> = [];
  if (application.supportedSystems) older.push(["Supported systems", application.supportedSystems]);
  if (application.pilotPackage) older.push([application.partnerRole === "deployment" ? "Delivery and support notes"
    : application.partnerRole === "technology" ? "Access and evaluation notes" : "A typical first deployment (private, indicative)", application.pilotPackage]);
  if (application.testSite) older.push(["Site they would test at", application.testSite]);
  const checks = application.fit?.checks.filter(check => check.id !== "open_tasks_in_region") ?? [];
  return <>
    {facts.length ? <dl className="staff-facts">{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl> : null}
    {application.companyCheck ? <CompanyCheckSummary check={application.companyCheck} /> : null}
    {checks.length ? <ul className="staff-list staff-steps" aria-label="Work email and website">
      {checks.map(check => <li key={check.id}>{check.passed ? "✓" : "✗"} {check.label}: {check.detail}</li>)}
    </ul> : null}
    {application.companyRecheck ? <CompanyRecheckSummary check={application.companyRecheck} /> : null}
    {older.length ? <div className="staff-older">
      <h4 className="staff-older-title">From the older application form</h4>
      <dl className="staff-facts">{older.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    </div> : null}
    {application.approvalLink ? <p aria-label="Set-up link">{approvalLinkLine(application.approvalLink)}</p> : null}
    {application.linkSends?.length ? <div aria-label="Link sends">
      <p className="staff-muted">Link sends</p>
      <ul className="staff-list">{application.linkSends.map(send => <li key={`${send.atIso}-${send.by}`}>{linkSendLine(send)}</li>)}</ul>
    </div> : null}
    {application.decisionNote ? <p className="staff-note">{application.noteForCompany ? <span className="staff-muted">Shown to the company: </span> : null}
      {application.decisionNote}{application.decidedBy ? ` (${application.decidedBy})` : ""}</p> : null}
  </>;
}

/** An application still to act on: open, with its actions. */
function ApplicationCard({ application, linked, children }: { application: Application; linked: boolean; children: ReactNode }) {
  return <article className="staff-card" id={`application-${application.id}`} aria-current={linked ? "true" : undefined}>
    <ApplicationHead application={application} />
    <ApplicationDetails application={application} />
    {children}
  </article>;
}

/** A decided application: one compact row that opens; it opens by itself when the link names it. */
function DecidedRow({ application, linked, children }: { application: Application; linked: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(linked);
  useEffect(() => { if (linked) setOpen(true); }, [linked]);
  return <details className="staff-compact" id={`application-${application.id}`} aria-current={linked ? "true" : undefined}
    open={open} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>
      <span className="staff-compact-main">
        <span className="staff-compact-line"><span className="staff-compact-name">{application.name} · {application.company}</span>
          <StatusTag application={application} /></span>
        <span className="staff-compact-kind">{kindLine(application)}</span>
      </span>
    </summary>
    <div className="staff-compact-body">
      <p className="staff-card-sub">{application.email}{application.website ? <> · <ApplicationWebsite value={application.website} /></> : null}</p>
      {children}
    </div>
  </details>;
}
