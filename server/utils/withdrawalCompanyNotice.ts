/**
 * The deletion notice the Terms and Privacy Policy promise (review M4; planner, 2026-11-12, 18:00Z): when a site's
 * withdrawal is first recorded, ONE email to EVERY company the job was sent to (its standing `companySends` rows) or
 * that opened it (its `companyViews` rows: a company approved after the send finds the job in Find jobs), whatever
 * that company's state now (suspended, Terms not accepted, a technology partner), asking it to delete any copy it
 * saved. The Terms promise "any company that saved a copy" (audit M-01). Outbox kind `job_withdrawn_company`, one row per job and company
 * (idempotency key `{requestId}:job_withdrawn_company:{companyId}`).
 *
 * It carries nothing of the site: no name, address, contact or the site's own sentence. Only the date the job was sent
 * and the job's category title as companies saw it (`listingDetailsForSentence`): a closed category, never free text.
 * It is a notice, not an update, so it is sent whatever the company's optional-updates choice is. At dispatch
 * (`withdrawalNoticeIsCurrent`) it is checked only that the job was sent to or opened by that company.
 *
 * The rows are planned inside the withdrawal's own transaction (`recordWebsiteCaptureWithdrawal`): all reads first,
 * then the writes, so the notice is as durable as the withdrawal itself.
 */
import { dbAdmin as db } from "../../client/src/lib/firebaseAdmin";
import { jobTitleForDisplay, storedAnonymizedOpportunityDraft } from "../../client/src/types/taskBrowse";
import { listingDetailsForSentence } from "./taskListingDetails";
import { momentInWords, SERVER_ZONE } from "../../client/src/lib/dateWords";
import { siteWalkthroughIdentity } from "./siteWalkthrough";
import { SIMULATION_READY_NOTICE_FIELD, simulationWasOpenToCompanies } from "./simulationReadyNoticeMarker";
import { simulationOn } from "../../client/src/lib/simulationRequest";

export const WITHDRAWAL_COMPANY_KIND = "job_withdrawn_company";
export const withdrawalCompanyKey = (requestId: string, companyId: string) => `${requestId}:${WITHDRAWAL_COMPANY_KIND}:${companyId}`;
export const WITHDRAWAL_COMPANY_SUBJECT = "A job you were sent has been withdrawn";
/**
 * The ask the Terms promise ("we ask any company that saved a copy to delete it"), for any copy: a job posted from its
 * description has no video, but a company may have saved its job summary (the PDF on the job's page). A simulation is
 * named only for a job whose simulation a company could have downloaded (owner, 2026-12-24: simulation is switched off).
 */
export const DELETE_YOUR_COPY = "If you saved any copy of it, such as its job summary or its video, delete your copy now.";
export const DELETE_YOUR_COPY_WITH_SIMULATION =
  "If you saved any copy of it, such as its job summary, its video or its simulation, delete your copy now.";
/** The job is named as Find jobs and its page name it (`jobTitleForDisplay`), never by a stored "… opportunity" title. */
// Every copy a company could have saved, as the Terms promise ("we ask any company that saved a copy to delete it"): the
// job summary, the PDF of the job's page offered for every job, and the video when the job has one. A job
// posted from its description has neither of those (stress test 2026-11-29, lane G).
export const withdrawalCompanyBody = (date: string, title: string, simulation = false) =>
  `A site has withdrawn a job you were sent on ${date}: ${jobTitleForDisplay(title)}. It is no longer listed in Find jobs. `
  + (simulation ? DELETE_YOUR_COPY_WITH_SIMULATION : DELETE_YOUR_COPY);
/** For a company that opened the job without being sent it: the same notice, saying when it opened the job. */
export const WITHDRAWAL_COMPANY_OPENED_SUBJECT = "A job you opened has been withdrawn";
export const withdrawalCompanyOpenedBody = (date: string, title: string, simulation = false) =>
  `A site has withdrawn a job you opened on ${date}: ${jobTitleForDisplay(title)}. It is no longer listed in Find jobs. `
  + (simulation ? DELETE_YOUR_COPY_WITH_SIMULATION : DELETE_YOUR_COPY);

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
type Tx = FirebaseFirestore.Transaction;

/** Use the same closed category that companies see on the job. */
export function categoryTitleOf(record: Record<string, any> | null | undefined, sentence?: string | null): string {
  const title = record?.public_task_listing?.details?.title;
  const stored = storedAnonymizedOpportunityDraft(title);
  return listingDetailsForSentence(stored, sentence).title;
}

/** "November 12, 2026", from an ISO instant; never a raw value. */
function dateInWords(iso: string): string {
  return momentInWords(iso, { year: "numeric", month: "long", day: "numeric" }, SERVER_ZONE) ?? "an earlier date";
}

/** Whether a company could have downloaded this job's simulation: its ready marker, unless it was delivered while the
 * simulation was switched off and none was open before it; else, with no marker or with simulation on again, a package
 * stored for its current capture. Reads only. */
async function couldDownloadSimulation(tx: Tx, requestId: string, record: Record<string, any> | undefined): Promise<boolean> {
  const marker = record?.[SIMULATION_READY_NOTICE_FIELD];
  if (simulationWasOpenToCompanies(marker)) return true;
  if (marker && !simulationOn()) return false;
  if (!db) return false;
  const { captureId } = siteWalkthroughIdentity(requestId, record ?? {});
  return Boolean((await tx.get(db.collection("captureUploadSessions").doc(captureId))).data()?.company_simulation);
}

/**
 * Reads only (call before the transaction's first write): the outbox rows to create, one per company the job was
 * sent to or that opened it, that has no row yet. The caller creates them with `tx.set(row.ref, row.data)`.
 */
export async function planWithdrawalCompanyNotices(tx: Tx, requestId: string, record: Record<string, any> | undefined):
  Promise<Array<{ ref: FirebaseFirestore.DocumentReference; data: Record<string, unknown> }>> {
  if (!db) return [];
  const store = db;
  // Every send of the job (a job is sent to each approved company once; the bound is far above any real count).
  const sends = await tx.get(store.collection("inboundRequests").doc(requestId).collection("companySends").limit(5000));
  const firstSent = new Map<string, string>();
  for (const send of sends.docs) {
    const row = send.data();
    if (typeof row.companyId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(row.companyId) || row.voidedAtIso) continue;
    const at = typeof row.sentAtIso === "string" ? row.sentAtIso : "";
    const earlier = firstSent.get(row.companyId);
    if (earlier === undefined || (at && at < earlier)) firstSent.set(row.companyId, at);
  }
  // Every company that opened the job (a company approved after the send was never on the send list).
  const views = await tx.get(store.collection("inboundRequests").doc(requestId).collection("companyViews").limit(5000));
  const firstOpened = new Map<string, string>();
  for (const view of views.docs) {
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(view.id) || firstSent.has(view.id)) continue;
    const at = view.data()?.openedAtIso;
    firstOpened.set(view.id, typeof at === "string" ? at : "");
  }
  if (firstSent.size === 0 && firstOpened.size === 0) return [];
  const { buildOutboxEntry, CAPTURE_OUTBOX_COLLECTION } = await import("./captureOutbox");
  // The brief's sentence, read only to choose the closed category a job shared before its sentence existed now shows.
  const brief = (await tx.get(store.collection("siteTaskBriefs").doc(requestId))).data();
  const title = categoryTitleOf(record, typeof brief?.summary === "string" ? brief.summary : null);
  const simulation = await couldDownloadSimulation(tx, requestId, record);
  const planned: Array<{ ref: FirebaseFirestore.DocumentReference; data: Record<string, unknown> }> = [];
  const notices = [...[...firstSent.entries()].map(([companyId, at]) => ({ companyId, at, opened: false })),
    ...[...firstOpened.entries()].map(([companyId, at]) => ({ companyId, at, opened: true }))]
    .sort((a, b) => a.companyId.localeCompare(b.companyId));
  for (const { companyId, at, opened } of notices) {
    const company = (await tx.get(store.collection("robotTeamAccess").doc(companyId))).data();
    const to = typeof company?.email === "string" ? company.email.trim().toLowerCase() : "";
    if (!EMAIL.test(to)) continue;
    const ref = store.collection(CAPTURE_OUTBOX_COLLECTION).doc(withdrawalCompanyKey(requestId, companyId));
    if ((await tx.get(ref)).exists) continue;
    planned.push({ ref, data: buildOutboxEntry({ idempotencyKey: ref.id, requestId, kind: WITHDRAWAL_COMPANY_KIND as never, to,
      subject: opened ? WITHDRAWAL_COMPANY_OPENED_SUBJECT : WITHDRAWAL_COMPANY_SUBJECT,
      body: (opened ? withdrawalCompanyOpenedBody : withdrawalCompanyBody)(dateInWords(at), title, simulation), replyTo: "hello@tryblueprint.io" }) as unknown as Record<string, unknown> });
  }
  return planned;
}

/** The dispatch check: sent only to a company the job was sent to (a standing send) or that opened it, whatever its state. Every other kind passes. */
export async function withdrawalNoticeIsCurrent(entry: { kind: string; requestId: string; idempotencyKey?: string },
  tx?: Tx): Promise<boolean> {
  if (entry.kind !== WITHDRAWAL_COMPANY_KIND) return true;
  const prefix = `${entry.requestId}:${WITHDRAWAL_COMPANY_KIND}:`;
  const companyId = entry.idempotencyKey?.startsWith(prefix) ? entry.idempotencyKey.slice(prefix.length) : "";
  if (!companyId || !db) return false;
  const sends = db.collection("inboundRequests").doc(entry.requestId).collection("companySends").limit(5000);
  const rows = tx ? await tx.get(sends) : await sends.get();
  if (rows.docs.some(doc => doc.data()?.companyId === companyId && !doc.data()?.voidedAtIso)) return true;
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(companyId)) return false;
  const view = db.collection("inboundRequests").doc(entry.requestId).collection("companyViews").doc(companyId);
  return (tx ? await tx.get(view) : await view.get()).exists;
}
