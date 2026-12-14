import { useState } from 'react';
import type { UpdatePreferences, UpdatePreferencesInput } from '@/types/updatePreferences';

/** Which new jobs a deployment company is emailed about, and how (owner-approved, 2026-11-30; finding C-18). */
export const JOB_EMAIL_JOBS_LEGEND = 'Which new jobs';
export const JOB_EMAIL_EVERY = 'Every new job';
export const JOB_EMAIL_FITS = 'Only jobs that fit my deployment offer';
export const JOB_EMAIL_DIGEST = 'Daily digest instead of one email per job';
/** Said while the company has no published offer: it gets every new job, and why. */
export const JOB_EMAIL_NO_OFFER = 'With no published offer, you get every new job.';
export const PUBLISH_OFFER_LINK = 'Publish your deployment offer';
/** The third choice (the "first yes" design, 2026-12-14): jobs that match the company's job preferences (`jobPreferences.ts`). */
export const JOB_EMAIL_MATCHES = 'Only jobs that match my job preferences';
/** Said while the company has chosen it with no job preferences saved: it gets every new job, and why. */
export const JOB_EMAIL_NO_PREFERENCES = 'With no job preferences saved, you get every new job.';
export const SET_PREFERENCES_LINK = 'Set your job preferences';
type JobEmailJobs = NonNullable<UpdatePreferencesInput['jobEmailJobs']>;

/**
 * The email switches. The job-email ones show only to a deployment company: sites never get new-job emails. Besides the
 * job-email switch, a company chooses every new job or only jobs that fit its deployment offer, and one email a day
 * instead of one per job (owner-approved, 2026-11-30). `offerPublished`: whether it has a published offer (null while
 * unknown); without one it gets every job, and the form says so under its choice. `preferencesSaved`: whether it has job
 * preferences saved (null while unknown); without them the third choice gets every job, and the form says so.
 */
type FormProps = {
  preferences?: UpdatePreferences | null; pending: boolean; save: (input: UpdatePreferencesInput) => void; jobEmails: boolean;
  offerPublished?: boolean | null; preferencesSaved?: boolean | null;
};
export function UpdatePreferencesForm(props: FormProps) {
  // A saved choice read later starts the form again from it.
  return <PreferencesForm key={props.preferences?.updatedAtIso ?? 'none'} {...props} />;
}

function PreferencesForm({ preferences, pending, save, jobEmails, offerPublished = null, preferencesSaved = null }: FormProps) {
  const [jobs, setJobs] = useState<JobEmailJobs>(preferences?.jobEmailJobs ?? 'every');
  return <form className="ws-form ws-section ws-email-choices ws-settings-part" aria-labelledby="ws-emails-heading" onSubmit={event => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    save({ newsletter: data.get('newsletter') === 'on',
      newJobAlerts: jobEmails ? data.get('newJobAlerts') === 'on' : preferences?.newJobAlerts ?? true,
      ...(jobEmails ? { jobEmailJobs: jobs, jobEmailDigest: data.get('jobEmailDigest') === 'on' } : {}) });
  }}>
    <h2 id="ws-emails-heading">Emails</h2>
    <label className="ws-check"><input type="checkbox" name="newsletter" defaultChecked={preferences?.newsletter ?? false} /> Blueprint news and updates</label>
    {jobEmails && <label className="ws-check"><input type="checkbox" name="newJobAlerts" defaultChecked={preferences?.newJobAlerts ?? true} /> Email me about each new job</label>}
    {jobEmails && <fieldset className="ws-job-email-choice">
      <legend>{JOB_EMAIL_JOBS_LEGEND}</legend>
      {/* Bench's choice cards (2026-12-11): the answers side by side, the chosen one ringed. */}
      <div className="cw-choices">
        <label><input type="radio" name="jobEmailJobs" value="every" checked={jobs === 'every'} onChange={() => setJobs('every')} /> {JOB_EMAIL_EVERY}</label>
        <label><input type="radio" name="jobEmailJobs" value="fits_offer" checked={jobs === 'fits_offer'} onChange={() => setJobs('fits_offer')} /> {JOB_EMAIL_FITS}</label>
        <label><input type="radio" name="jobEmailJobs" value="fits_preferences" checked={jobs === 'fits_preferences'}
          onChange={() => setJobs('fits_preferences')} /> {JOB_EMAIL_MATCHES}</label>
      </div>
      {jobs === 'fits_offer' && offerPublished === false && <p className="ws-note" role="note">{JOB_EMAIL_NO_OFFER}{' '}
        <a className="ws-link" href="/settings/deployment-offer">{PUBLISH_OFFER_LINK}</a></p>}
      {jobs === 'fits_preferences' && preferencesSaved === false && <p className="ws-note" role="note">{JOB_EMAIL_NO_PREFERENCES}{' '}
        <a className="ws-link" href="#job-preferences">{SET_PREFERENCES_LINK}</a></p>}
    </fieldset>}
    {jobEmails && <label className="ws-check"><input type="checkbox" name="jobEmailDigest" defaultChecked={preferences?.jobEmailDigest === true} /> {JOB_EMAIL_DIGEST}</label>}
    <p className="ws-muted">Emails about your account and your jobs still come. Unsubscribe anytime.</p>
    <button className="ws-primary cw-btn-wide" disabled={pending}>{pending ? 'Saving…' : 'Save email choices'}</button>
  </form>;
}
