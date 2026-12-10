/** A public job's slug in its address (`/jobs/j-<32 hex>`). Its own file: the router reads it on every page, and `publicJobs.ts` pulls in the job-detail code. */
export const PUBLIC_JOB_SLUG = /^j-[a-f0-9]{32}$/;
