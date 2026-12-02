/**
 * The words of an older job listed as its anonymized job card only (owner, 2026-12-02; `server/utils/olderJobCard.ts`):
 * a job whose own agreement (the card clause of the Terms it accepted, or description statement v5) covered a card and
 * nothing more. Companies read its description (name-screened), its kind and the country; never its video, a simulation
 * or its answers. One list, read by the pages and the job summary, and by their tests. The site's one email about it is
 * built in `server/utils/olderJobAgreementEmail.ts`.
 *
 * These are not recorded statements: nothing is agreed by reading them. The agreement that shares the job in full is the
 * current statement on the job's own page ("Agree and send my job", "Post my job"), shown word for word there.
 */

/** On the company's job page, where the video would be, and in the job summary a company downloads. */
export const JOB_CARD_ONLY_LINE = "This is a job card without a video. The site shared its description, the kind of job and the country.";
/** The Find jobs card's tag. */
export const JOB_CARD_TAG = "Job card, no video";

/** On the site's own job page, while its job is listed as a card. */
export const SITE_CARD_STATUS = "Posted as a job card";
export const SITE_CARD_LINE = "Approved companies see your description, the kind of job and the country. Nothing else.";
/** Under it, before the agreement that shares the job in full. */
export const SITE_CARD_AGREE_LINE = "To share your job in full, agree below.";
