/** Whether a site's email about its job is still true at dispatch (`taskLifecycleNotifications.ts`). */
import {dbAdmin as db} from '../../client/src/lib/firebaseAdmin';
import {projectWebsiteCaptureRights} from './websiteCaptureRights';
import type {OutboxKind} from './captureOutbox';

/** Call inside the dispatch transaction before recording an external side effect.
 * The job's link (`task_received`) goes while the job is on record and not withdrawn; the company emails go only while
 * the job is visible to companies and what they say still stands. A read failure stays recoverable. */
export async function taskLifecycleNotificationIsCurrent(
 entry:{kind:OutboxKind;requestId:string;idempotencyKey?:string;to?:string;status?:string},
 transaction?:FirebaseFirestore.Transaction,
):Promise<boolean>{
 // "Meet {company}" (PACKAGE_E E6; planner 20:35Z, H2): one commit point. It may go only once the company's email is
 // definitely sent, and from then on it goes whatever has changed since (a withdrawal, a hold, a suspension, a stale
 // acceptance): the company holds the site's details and the site must be told who has them. Before that point the one
 // predicate decides (`siteIntroductionEmailState`). Checked first, so no later rule of this function can stop it.
 if(entry.kind==='introduction_made_site'){
  const {introductionEmailTarget,siteIntroductionEmailState}=await import('./jobIntroductionGate');
  const target=introductionEmailTarget(entry);
  if(!target)return false;
  return (await siteIntroductionEmailState(entry.requestId,target.companyId,transaction,target.attempt)).state==='go';
 }
 // "Your job needs something from you": only while that exact ask is still the job's (`siteActionNeeded.ts`).
 if(entry.kind==='site_action_needed'){
  const {siteActionNoticeIsCurrent}=await import('./siteActionNeeded');
  return siteActionNoticeIsCurrent(entry,transaction);
 }
 // One reminder while a guest's described job waits for its link (`jobLinkReminder.ts`): only while it still waits.
 if(entry.kind==='job_link_reminder'){
  const {jobLinkReminderIsCurrent}=await import('./jobLinkReminder');
  return jobLinkReminderIsCurrent(entry,transaction);
 }
 // The one email asking an older job's site to agree to the current statement (`olderJobAgreementEmail.ts`): only while
 // the job is still owed it as it was queued, to the job's own address.
 if(entry.kind==='older_job_agreement'){
  const {olderJobAgreementIsCurrent}=await import('./olderJobAgreementEmail');
  return olderJobAgreementIsCurrent(entry,transaction);
 }
 if(entry.kind!=='task_received'&&entry.kind!=='job_sent'&&entry.kind!=='company_answered')return true;
 if(!db)throw new Error('capture_notification_authority_unavailable');
 const ref=db.collection('inboundRequests').doc(entry.requestId);
 const snapshot=transaction?await transaction.get(ref):await ref.get();
 // The job is on record and not withdrawn: after a withdrawal nothing more is sent about it.
 if(!snapshot.exists||projectWebsiteCaptureRights(snapshot.data()).consent_revoked)return false;
 // The job's link goes only to the address the job holds now (stress test S-1, owner-approved 2026-11-30): a row queued to
 // an address the site has since corrected (`siteLinkEmail.ts`) is cancelled, never sent. A row with no address, or a job
 // whose address cannot be read as one, is read as before; so is a row whose earlier dispatch may have reached its address
 // (`unknown`): it is only ever re-sent under that dispatch's provider key, which sends nothing new.
 if(entry.kind==='task_received'){
  if(typeof entry.to!=='string'||entry.status==='unknown')return true;
  const {decryptFieldValue}=await import('./field-encryption');
  const current=String(await decryptFieldValue(snapshot.data()?.contact?.email??'').catch(()=>'')??'').trim().toLowerCase();
  return !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(current)||current===entry.to.trim().toLowerCase();
 }
 // A company was sent the job, or answered it (package C1): sent only while the job is visible to companies by the whole
 // sharing rule (an operator hold, a rights hold, the site closing its job or an authority end each stop these emails),
 // and while what the email says still stands (the send not voided, the answer unchanged).
 // An internal test job is visible to Blueprint's internal test company only (`internalTestCompany.ts`), the one company
 // that can answer it; the outbox lets its notice go to the internal test inbox alone.
 const {loadCompanyJobAccess}=await import('./teamJobAccess');
 const {internalTestJobAccessOptions}=await import('./internalTestCompany');
 if(!(await loadCompanyJobAccess(entry.requestId,snapshot.data()??null,transaction,internalTestJobAccessOptions(snapshot.data()))).access.listed)return false;
 if(entry.idempotencyKey===undefined)return true;
 const {companyNoticeStillTrue}=await import('./jobCompanies');
 return companyNoticeStillTrue(entry.requestId,entry.kind,entry.idempotencyKey,snapshot.data()??{},transaction);
}
