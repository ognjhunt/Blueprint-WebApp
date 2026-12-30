/**
 * Shared Terms of Service / Privacy Policy acceptance contract.
 *
 * Used by the buyer/site-operator webapp signup UI (to gate submission) and by
 * the server inbound-request route (to persist a server-derived consent record).
 *
 * Audit finding R047: buyers and site operators must accept Terms/Privacy at
 * signup, and that acceptance must be recorded server-side with the version and
 * timestamp derived on the server rather than trusting a client-only flag.
 *
 * Bump these versions whenever the published Terms or Privacy documents change
 * so new signups record consent against the current revision.
 *
 * A version's date is its effective date, and it may be in the future: the
 * owner decided on 2026-10-15 that an update is published ahead of time with
 * notice, and the previous version stays in force until the new date. The
 * previous versions below are frozen at /terms/previous and /privacy/previous.
 *
 * Owner, 2026-11-02: the corrected documents (D-16: people are not removed from
 * job footage; faces are blurred only in the frames sent to World Labs) take
 * effect at once instead of on November 15. Every job with footage was the
 * owner's own, and the corrected text is the accurate one.
 */
/*
 * 2026-11-12 (owner: "sharing is the service"; PACKAGE_D D1.2). The new version says a started job is shared with the
 * deployment companies Blueprint approves. It takes effect at once, as the 2026-11-02 correction did, and it replaces
 * the version published ahead as 2026-11-25.1 before that version took effect. Its text keeps everything 2026-11-25.1
 * changed (the filming visits retired) and adds the sharing.
 *
 * Who it binds, and how: a person accepts it only by an act of their own, never by continuing to use the Service.
 * - A site starting a job from the release accepts it under the start form's line (recorded in `terms_acceptance`).
 * - A site with an older job accepts it by agreeing to recording statement v4 on the job's page, which records it on the
 *   job (`server/utils/jobSharedListing.ts`). Until then the job keeps what it was promised: it is not shown to any
 *   company, and its stored acceptance stays as it is under its own version id.
 * - A signed-in account whose recorded acceptance is 2026-11-02.1 or 2026-11-25.1 is asked to accept the current
 *   versions the next time it is checked (`acceptedVersionsAreCurrent` is false for them; `server/routes/workspace.ts`).
 * The permission to share a job never rests on the Terms alone: it rests on recording statement v4.
 * (Owner, 2026-12-02: the one exception is what Terms 2026-11-02.1 and 2026-11-25.1 themselves authorized, an
 * anonymized job card: an older job whose stored acceptance is one of them, with its card authorized and not hidden, is
 * listed as that card only, never more; `server/utils/olderJobCard.ts`.)
 */
/*
 * 2026-11-12, later the same day (owner: "if they want to talk to 1 that should be fine if they want to go through the
 * steps with 8 that should be fine"). Version 2026-11-12.2 removes one sentence from the Terms, "You can ask for up to
 * three introductions for each job.", and changes nothing else. It takes effect at once, as 2026-11-12.1 did. The text of
 * 2026-11-12.1 is frozen at `client/src/pages/TermsPrevious.tsx` (/terms/previous). The Privacy Policy shares the version
 * id, so it moves to 2026-11-12.2 with its text unchanged: Privacy 2026-11-12.1 and 2026-11-12.2 are the same words
 * (the same `Privacy.tsx`, same digest).
 *
 * Who it binds, and how, exactly as for 2026-11-12.1: only by an act of the person's own.
 * - A site starting a job from this release accepts it under the start form's line.
 * - A signed-in account whose recorded acceptance is 2026-11-12.1 (or older) is asked to accept the current versions the
 *   next time it is checked (`acceptedVersionsAreCurrent` is false for it; `server/routes/workspace.ts`).
 * - A deployment company whose access record holds 2026-11-12.1 sees the Terms prompt and presses "I agree" again
 *   (`server/utils/companyTerms.ts`); until then `companyMaySeeJobs` is false for it.
 */
/*
 * 2026-11-13 (owner decision 1 of 2026-11-13: Anthropic may process a site's job like OpenAI, for jobs started under the
 * new version only). Privacy Policy 2026-11-13.1 changes its AI rows and its "AI in the Service" paragraph and nothing
 * else: Anthropic's row reads like OpenAI's for jobs started and requests sent under it (with "may": Anthropic is not
 * first anywhere until a paid test passes), Google Gemini's row says it receives the job description with the footage,
 * and the row of the provider no longer used (DeepSeek) leaves. It takes effect at once. Its text of 2026-11-12.2 is
 * frozen at `client/src/pages/PrivacyPrevious.tsx` (/privacy/previous), and the 2026-11-02.1 page byte for byte at
 * `PrivacyEarlier.tsx` (not routed).
 *
 * The Terms do not change: they keep 2026-11-12.2 (planner, 2026-11-13: nobody is asked to agree again to text that
 * did not change). From here on the Terms and the Privacy Policy have their own ids.
 *
 * Who it binds, and how:
 * - Nobody is asked to agree again. It changes only what may happen to jobs started and requests sent from now on, so
 *   an account or a deployment company that accepted Terms 2026-11-12.2 with Privacy 2026-11-12.2 keeps everything it
 *   had (`acceptedVersionsAreCurrent`: a Privacy-only change gates nothing; a Terms change still does).
 * - A site starting a job from this release accepts Terms 2026-11-12.2 and Privacy 2026-11-13.1 under the start form's
 *   line, recorded as two versions; that job is under Privacy 2026-11-13.1.
 * - A job started earlier keeps what it was promised: the data-class gate reads the Privacy version recorded when the
 *   job was started (`server/agents/runtime.ts`), and a later acceptance on the job's page does not move it.
 */
/*
 * 2026-11-17 (owner: "idc about face blurring - please find where this comes from and remove it."). Terms and Privacy
 * Policy 2026-11-17.1 no longer promise face blurring: for a job started under them, the frames sent to World Labs are
 * not blurred. A job started under an earlier Privacy version keeps the blurring that was promised to it; the Pipeline
 * decides by the version recorded on the job (`privacy_version_at_submission`, sent in the grant as
 * `privacy_policy_version`), so a job started from a form opened before this release stays under the version it showed.
 * The documents share the id. They take effect at once (owner, 2026-11-17), with no advance email: the owner was told
 * that Terms section 12 and the Privacy Policy's "Changes to this policy" promise account holders an email before a
 * material change takes effect, and chose this. The text of Terms 2026-11-12.2 is frozen at `TermsPrevious.tsx`
 * (/terms/previous) and of Privacy 2026-11-13.1 at `PrivacyPrevious.tsx` (/privacy/previous); the pages that were there
 * (Terms 2026-11-12.1, Privacy 2026-11-12.2) are kept byte for byte at `TermsOlder.tsx` and `PrivacyOlder.tsx` (not
 * routed).
 *
 * Who it binds, and how:
 * - Nobody is asked to agree again (owner, 2026-11-17: earlier acceptances keep counting). The change concerns only
 *   jobs started from now on, so an account or a deployment company that accepted Terms 2026-11-12.2 with Privacy
 *   2026-11-12.2 or 2026-11-13.1 keeps everything it had: `EARLIER_TERMS_VERSIONS_STILL_COUNTING` and
 *   `EARLIER_PRIVACY_VERSIONS_STILL_COUNTING` list those versions for 2026-11-17.1, and `companyMaySeeJobs` stays true.
 * - A site starting a job from this release accepts Terms and Privacy 2026-11-17.1 under the start form's line; that
 *   job is under Privacy 2026-11-17.1 and its frames are not blurred.
 * - A job started earlier keeps its recorded version and its blurring; a later acceptance does not move it.
 */
/*
 * 2026-11-19 (owner: the early trial dropped on 2026-11-14; permission to update the Privacy Policy and Terms given on
 * 2026-11-19). Terms and Privacy Policy 2026-11-19.1 no longer say Blueprint runs, keeps or shares an early trial of
 * robot software or its result: the uses, the sharing sentence (both documents), the retention row, the Service
 * description, the bounded-estimate sentence, the site's license and the free-beta cost line lose it, and nothing else
 * changes in meaning. One sentence on each page is reworded so its meaning stays: "a job started under an earlier
 * version" of the Privacy Policy (still blurred for World Labs) now says "a version ... published before November 17,
 * 2026", because under 2026-11-19.1 "an earlier version" would take in 2026-11-17.1, whose jobs are not blurred. The
 * documents share the id and take effect at once, as 2026-11-12.1, 2026-11-13.1 and 2026-11-17.1 did.
 *
 * The texts are frozen as before, and the chain moves one place: Terms and Privacy 2026-11-17.1 are frozen at
 * `TermsPrevious.tsx` and `PrivacyPrevious.tsx` (/terms/previous, /privacy/previous); the pages that were there (Terms
 * 2026-11-12.2, Privacy 2026-11-13.1) are kept byte for byte at `TermsOlder.tsx` and `PrivacyOlder.tsx`; the pages that
 * were at those (Terms 2026-11-12.1, Privacy 2026-11-12.2) are kept byte for byte at `TermsFormer.tsx` and
 * `PrivacyFormer.tsx`, a slot added the same way because `*Earlier.tsx` already holds 2026-11-02.1. None of these is
 * routed but the previous pages. Same digests as before the move: each kept page is the same bytes.
 *
 * No advance email. Terms section 12 and the Privacy Policy's "Changes to this policy" promise account holders an email
 * before a material change takes effect. This version only narrows: Blueprint stops one use of a site's footage and
 * stops sharing one item with deployment companies, and the Terms already let a beta feature be withdrawn (section
 * 1). Nobody gains an obligation or loses a right, and no data is used or shared in a new way, so there is nothing to
 * give notice of before it takes effect: it is not a material change in the sense those promises protect.
 *
 * Who it binds, and how:
 * - Nobody is asked to agree again: every Terms and Privacy version that counted before still counts
 *   (`EARLIER_TERMS_VERSIONS_STILL_COUNTING`, `EARLIER_PRIVACY_VERSIONS_STILL_COUNTING`), so accounts keep what they
 *   had and `companyMaySeeJobs` stays true for every deployment company that could see jobs.
 * - A job's listing does not read these versions: it rests on recording statement 2026-11-12.v4
 *   (`server/utils/jobSharedListing.ts`), whose words do not change (they never named the early trial). No job is
 *   hidden and no site is asked to accept anything again.
 * - A site starting a job from this release accepts Terms and Privacy 2026-11-19.1 under the start form's line; a job
 *   started earlier keeps its recorded version (and, before 2026-11-17.1, its blurring).
 * - Footage: 2026-11-19.1 promises no blurring, as 2026-11-17.1 does. The Pipeline decides by the version recorded on
 *   the job (`NO_FACE_BLUR_PRIVACY_VERSIONS` in BlueprintCapturePipeline `atlas_privacy_screen.py`) and blurs any
 *   version it does not list, so it must list 2026-11-19.1 too; until it does, a job started under it is blurred.
 */
/*
 * 2026-11-21 (owner, 2026-11-21: the launch-copy legal edits approved). Terms and Privacy Policy 2026-11-21.1 correct
 * the documents to match what the Service already does, and change nothing it does:
 * - they disclose the questions already sent after an introduction: both sides are asked what happened up to three
 *   times, 14, 45 and 90 days after it (`OUTCOME_QUESTION_DAYS`, `server/utils/jobOutcomeGate.ts`), and the answers are
 *   recorded on the job;
 * - they drop what is retired or never reached a site: the refund and pre-beta balance clauses (no outside customer
 *   ever bought a balance; the /refunds page leaves and redirects to /terms), Blueprint filming visits (no outside site
 *   had one), the phone line and voice assistant (none exists: Twilio sends texts only, ElevenLabs is not used) and
 *   restricted areas a site marks (sites cannot mark them);
 * - they say "job" for "task", "job description" for "job brief", name the answers by their labels
 *   (`COMPANY_RESPONSE_LABELS`, `client/src/lib/companyResponses.ts`: Interested, Not a fit, Need more details, Tested
 *   it: can do, Tested it: cannot yet), and drop the "review" and "evaluation" wording, since no person reviews a job
 *   and Blueprint tests no robot;
 * - they say what the Service already does where they said otherwise: a job is shared once it has its video; a site
 *   withdraws from the job's page; a site reads a company's reason with its name and contact details taken out; a site
 *   whose introduced company drops out can ask for another introduction itself (no person reviews a replacement); a
 *   person accepts a change that asks something new only by agreeing to it (Terms section 11, section 12 before).
 * The retention row for site footage does not change: no scheduled deletion exists, so no period is stated. The money
 * sentence "Blueprint charges no fee for and takes no percentage of any pilot or deployment." stays word for word. The
 * documents share the id and take effect at once, as 2026-11-12.1, 2026-11-13.1, 2026-11-17.1 and 2026-11-19.1 did.
 *
 * The texts are frozen as before, and the chain moves one place: Terms and Privacy 2026-11-19.1 are frozen at
 * `TermsPrevious.tsx` and `PrivacyPrevious.tsx` (/terms/previous, /privacy/previous); 2026-11-17.1 moves to
 * `TermsOlder.tsx` and `PrivacyOlder.tsx`; Terms 2026-11-12.2 and Privacy 2026-11-13.1 move to `TermsFormer.tsx` and
 * `PrivacyFormer.tsx`; Terms 2026-11-12.1 and Privacy 2026-11-12.2 move to `TermsPrior.tsx` and `PrivacyPrior.tsx`, a
 * slot added the same way `*Former.tsx` was, because `*Earlier.tsx` already holds 2026-11-02.1. The slots run Previous,
 * Older, Former, Prior, Earlier, newest first. None of these is routed but the previous pages. Same digests as before
 * the move: each kept page is the same bytes.
 *
 * No advance email. Terms section 12 (section 11 from this version) and the Privacy Policy's "Changes to this policy"
 * promise account holders an email before a material change takes effect. The owner was told so and chose, on
 * 2026-11-21, to publish at once without an advance email, as with 2026-11-17.1.
 *
 * Who it binds, and how:
 * - Nobody is asked to agree again: every Terms and Privacy version that counted before still counts
 *   (`EARLIER_TERMS_VERSIONS_STILL_COUNTING`, `EARLIER_PRIVACY_VERSIONS_STILL_COUNTING`), so accounts keep what they
 *   had and `companyMaySeeJobs` stays true for every deployment company that could see jobs. A company's reason
 *   reaches a site under the line it gave its answer under (`company-response-2026-11-12`), not under the Terms.
 * - A job's listing does not read these versions: it rests on recording statement 2026-11-12.v4
 *   (`server/utils/jobSharedListing.ts`), whose words do not change. No job is hidden and no site is asked to accept
 *   anything again.
 * - A site starting a job from this release accepts Terms and Privacy 2026-11-21.1 under the start form's line; a form
 *   opened before the release records the 2026-11-19.1 pair it showed (`PAIRS_A_PAGE_SHOWED`), and a job started
 *   earlier keeps its recorded version (and, before 2026-11-17.1, its blurring).
 * - Footage: 2026-11-21.1 promises no blurring, as 2026-11-17.1 and 2026-11-19.1 do. The Pipeline decides by the version
 *   recorded on the job (`NO_FACE_BLUR_PRIVACY_VERSIONS` in BlueprintCapturePipeline `atlas_privacy_screen.py`) and
 *   blurs any version it does not list, so it lists 2026-11-21.1 (and 2026-11-22.1, should the release land after
 *   midnight UTC); until that is deployed, a job started under it is blurred.
 */
/*
 * 2026-11-23 (owner, 2026-11-23: "yes to the privacy wording"). Privacy Policy 2026-11-23.1 changes one sentence and
 * nothing else: the Location row's second sentence, "A deployment company sees the country of the job, not the address
 * you typed.", becomes "A deployment company sees the city, state and country of the job, not the address you typed."
 * A job recorded under recording statement 2026-11-23.v6 shows a company the job's city and state
 * (`RECORDING_VERSION_PLACE_LEVEL`, `server/utils/teamJobAccess.ts`); a job recorded under an earlier statement still
 * shows the country alone. It takes effect at once, as 2026-11-13.1 did. The Terms do not change: they keep 2026-11-21.1.
 *
 * The Privacy texts are frozen as before, and the Privacy chain moves one place: 2026-11-21.1 is frozen at
 * `PrivacyPrevious.tsx` (/privacy/previous); 2026-11-19.1 moves to `PrivacyOlder.tsx`, 2026-11-17.1 to
 * `PrivacyFormer.tsx`, 2026-11-13.1 to `PrivacyPrior.tsx`, and 2026-11-12.2 to `PrivacyPast.tsx`, a slot added the same
 * way `*Prior.tsx` was, because `*Earlier.tsx` already holds 2026-11-02.1. The Privacy slots run Previous, Older,
 * Former, Prior, Past, Earlier, newest first. The Terms slots do not move. None of these is routed but the previous
 * pages. Same digests as before the move: each kept page is the same bytes.
 *
 * Advance email: the Privacy Policy's "Changes to this policy" promises account holders an email before a material
 * change takes effect. The change applies only to jobs started under the new sentence; whether it is material, and any
 * email, is the owner's decision. No email is sent by code.
 *
 * Who it binds, and how:
 * - Nobody is asked to agree again: every Privacy version that counted before still counts
 *   (`EARLIER_PRIVACY_VERSIONS_STILL_COUNTING`), so accounts keep what they had and `companyMaySeeJobs` stays true for
 *   every deployment company that could see jobs.
 * - A site starting a job from this release accepts Terms 2026-11-21.1 and Privacy 2026-11-23.1 under the start form's
 *   line; a form opened before the release records the 2026-11-21.1 pair it showed (`PAIRS_A_PAGE_SHOWED`).
 * - Footage: 2026-11-23.1 promises no blurring, as every version from 2026-11-17.1 does; the Pipeline compares the
 *   recorded version with 2026-11-17.1, so a job under 2026-11-23.1 is not blurred.
 */
/*
 * 2026-11-23, later the same day (owner, 2026-11-23: "yes, update both"). Terms and Privacy Policy 2026-11-23.2 say what
 * a site sees of a deployment company's answer given under the answer line `company-response-2026-11-23`: a company
 * applies to a job (the answer labelled Apply; the site sees it as Applied, where the documents said Interested), the site
 * sees the company's name and website with each answer and its reason, with the company's contact details taken out,
 * and the site accepts the companies it wants to meet. Only then does the site get the company's contact details, and
 * the company the site's name, address and contact details. An answer given before November 23, 2026 stays under an
 * alias ("Company A"). The sentences that change, and nothing else:
 * - both documents' company sentence (`COMPANY_ALIAS_SENTENCE`, renamed `COMPANY_APPLICATION_SENTENCE`) becomes "A site
 *   sees your company's name and website with each answer you give and the reason you give, with your contact details
 *   taken out. It gets your contact details only when it accepts your application, after you applied or answered Tested
 *   it: can do. Answers you gave before November 23, 2026 stay under an alias.";
 * - the Privacy Policy's paragraph for deployment companies: "When a site asks for an introduction, we give you the
 *   site's name, address and contact details." becomes "When a site accepts your application, we give you ...";
 * - the Privacy Policy's "Who we share it with": "A site's name, address and contact details go to a company only when
 *   the site asks for an introduction to it, and the site then receives the company's name and contact details." becomes
 *   "A site sees a company's name and website with each answer the company gives (an answer given before November 23,
 *   2026 stays under an alias). A site's name, address and contact details go to a company only when the site accepts
 *   it, and the site then receives the company's contact details.";
 * - the Terms name the answers by their new labels: "can answer Apply, Not a fit or Need more details." (section 1) and
 *   "can answer each one: Apply, Not a fit or Need more details." (section 4);
 * - Terms section 3: "A deployment company's answer reaches you under an alias. When you ask for an introduction to a
 *   company that answered Interested or Tested it: can do, we give it ..." becomes "A deployment company's answer reaches
 *   you with its name and website, with its contact details taken out. An answer given before November 23, 2026 reaches
 *   you under an alias. When you accept a company that applied or answered Tested it: can do, we give it ...";
 * - the replacement sentence (`REPLACEMENT_SENTENCE`, and `pilotReplacementPolicy` with it) becomes "If a company you
 *   were introduced to drops out, you can accept another company that applied or answered Tested it: can do."
 * Every other sentence stays word for word, the sharing promises with them: `CONTACT_DETAILS_SENTENCE` still says "unless
 * you ask for an introduction to it", which accepting a company is, and the sentences about what happens after an
 * introduction stay. The documents share the id and take effect at once, as 2026-11-21.1 did.
 *
 * The texts are frozen as before, and both chains move one place. Terms 2026-11-21.1 is frozen at `TermsPrevious.tsx`
 * (/terms/previous); 2026-11-19.1 moves to `TermsOlder.tsx`, 2026-11-17.1 to `TermsFormer.tsx`, 2026-11-12.2 to
 * `TermsPrior.tsx`, and 2026-11-12.1 to `TermsPast.tsx`, a slot added the way `PrivacyPast.tsx` was. Privacy 2026-11-23.1
 * is frozen at `PrivacyPrevious.tsx` (/privacy/previous); 2026-11-21.1 moves to `PrivacyOlder.tsx`, 2026-11-19.1 to
 * `PrivacyFormer.tsx`, 2026-11-17.1 to `PrivacyPrior.tsx`, 2026-11-13.1 to `PrivacyPast.tsx`, and 2026-11-12.2 to
 * `PrivacyBygone.tsx`, a slot added the same way. `*Earlier.tsx` keeps 2026-11-02.1. The Terms slots run Previous,
 * Older, Former, Prior, Past, Earlier, and the Privacy slots Previous, Older, Former, Prior, Past, Bygone, Earlier, newest
 * first. None of these is routed but the previous pages. Same digests as before the move: each kept page is the same
 * bytes.
 *
 * Advance email: Terms section 11 and the Privacy Policy's "Changes to this policy" promise account holders an email
 * before a material change takes effect. The owner chose to publish at once (owner, 2026-11-23: "yes, update both");
 * no email is sent by code.
 *
 * Who it binds, and how:
 * - Nobody is asked to agree again: every Terms and Privacy version that counted before still counts
 *   (`EARLIER_TERMS_VERSIONS_STILL_COUNTING`, `EARLIER_PRIVACY_VERSIONS_STILL_COUNTING`), so accounts keep what they
 *   had and `companyMaySeeJobs` stays true for every deployment company that could see jobs. A company's name reaches a
 *   site only under the answer line it gave its answer under (`company-response-2026-11-23`), not under the Terms, the
 *   same rule as for a company's reason (`company-response-2026-11-12`): an answer given under an earlier line stays
 *   under an alias.
 * - A job's listing does not read these versions: it rests on the recording statement (2026-11-12.v4 or later,
 *   `server/utils/jobSharedListing.ts`), whose words do not change. No job is hidden and no site is asked to accept
 *   anything again.
 * - A site starting a job from this release accepts Terms and Privacy 2026-11-23.2 under the start form's line; a form
 *   opened before the release records the pair it showed (Terms 2026-11-21.1 with Privacy 2026-11-23.1, or an earlier
 *   pair; `PAIRS_A_PAGE_SHOWED`), and a job started earlier keeps its recorded version (and, before 2026-11-17.1, its
 *   blurring).
 * - Footage: 2026-11-23.2 promises no blurring, as every version from 2026-11-17.1 does. The Pipeline needs no change: it
 *   compares the recorded version with 2026-11-17.1 (`FIRST_NO_FACE_BLUR_PRIVACY_VERSION`, `is_no_face_blur_version` in
 *   BlueprintCapturePipeline `atlas_privacy_screen.py`, which also refuses a version dated after tomorrow UTC), so a job
 *   under 2026-11-23.2 is not blurred.
 */
/*
 * 2026-11-23, later again the same day (owner, 2026-11-23: "yes build it this way"). A deployment company that applies
 * to a job may now give, with its answer, how it charges (a one-time purchase, a monthly subscription, per hour, or per
 * task or item) and, if it wants, an estimate range in US dollars. Terms 2026-11-23.3 add two sentences about that
 * estimate and change nothing else:
 * - Terms section 3, for sites, after the sentences on how a company's answer reaches the site: "An estimate a
 *   deployment company gives with its answer is its own, given before a site visit. It is not a quote, and Blueprint
 *   does not check or guarantee it.";
 * - Terms section 4, for deployment companies, after the sentence on what a site sees of an answer
 *   (`COMPANY_APPLICATION_SENTENCE`, which stays word for word and the same constant as the Privacy Policy's): "If you
 *   give an estimate with your answer, the site sees it as an estimate before a site visit, not a quote."
 * Blueprint states no price of its own: the estimate is the company's, shown only on the site's job page (never in an
 * email or on a public page), labelled "Estimate before a site visit. Not a quote." The money sentence "Blueprint
 * charges no fee for and takes no percentage of any pilot or deployment." stays word for word. It takes effect at once,
 * as 2026-11-23.2 did (the owner's choice).
 *
 * The Privacy Policy does not change: it keeps 2026-11-23.2 (as the Terms kept 2026-11-21.1 when only the Privacy Policy
 * changed to 2026-11-23.1).
 *
 * The Terms texts are frozen as before, and the Terms chain moves one place: 2026-11-23.2 is frozen at
 * `TermsPrevious.tsx` (/terms/previous); 2026-11-21.1 moves to `TermsOlder.tsx`, 2026-11-19.1 to `TermsFormer.tsx`,
 * 2026-11-17.1 to `TermsPrior.tsx`, 2026-11-12.2 to `TermsPast.tsx`, and 2026-11-12.1 to `TermsBygone.tsx`, a slot added
 * the way `TermsPast.tsx` was, and named as `PrivacyBygone.tsx` is, because `*Earlier.tsx` already holds 2026-11-02.1.
 * The Terms slots now run, like the Privacy slots, Previous, Older, Former, Prior, Past, Bygone, Earlier, newest first.
 * The Privacy slots do not move. None of these is routed but the previous pages. Same digests as before the move: each
 * kept page is the same bytes.
 *
 * Advance email: Terms section 11 promises account holders an email before a material change takes effect. The owner
 * chose to publish at once, as for 2026-11-23.2; no email is sent by code.
 *
 * Who it binds, and how:
 * - Nobody is asked to agree again: every Terms version that counted before still counts
 *   (`EARLIER_TERMS_VERSIONS_STILL_COUNTING`), so accounts keep what they had and `companyMaySeeJobs` stays true for
 *   every deployment company that could see jobs. An estimate reaches a site only under the answer line it was given
 *   under (`company-response-2026-11-23.2`, which tells the company the site sees its estimate), not under the Terms, as
 *   a company's name (`company-response-2026-11-23`) and its reason (`company-response-2026-11-12`) already do: the site
 *   sees no estimate with an answer given under an earlier line.
 * - A job's listing does not read these versions: it rests on the recording statement (2026-11-12.v4 or later,
 *   `server/utils/jobSharedListing.ts`), whose words do not change. No job is hidden and no site is asked to accept
 *   anything again.
 * - A site starting a job from this release accepts Terms 2026-11-23.3 and Privacy 2026-11-23.2 under the start form's
 *   line; a form opened before the release records the pair it showed (Terms and Privacy 2026-11-23.2, or an earlier
 *   pair; `PAIRS_A_PAGE_SHOWED`), and a job started earlier keeps its recorded versions.
 * - Footage: unaffected. The Pipeline decides blurring by the Privacy version recorded on the job, and the Privacy
 *   version does not change, so a job started under Privacy 2026-11-23.2 is not blurred.
 */
/*
 * 2026-11-23, a fourth time the same day (owner, 2026-11-23: approved adding exactly this one sentence). The Pipeline is
 * starting to put 3D models from public libraries (Google Scanned Objects, NVIDIA SimReady) into the simulation a
 * deployment company downloads. Those models are under CC BY 4.0, which forbids adding terms that restrict a
 * recipient's use (section 2(a)(5)(B)), and Blueprint does not own them; the Terms say Blueprint owns the simulations
 * and their files, and that a company may use a job only to decide whether it can do it. Terms 2026-11-23.4 add one
 * sentence (`LIBRARY_MODEL_SENTENCE`) and change nothing else: in section 6 (Ownership), right after "Blueprint owns the
 * Service, our software, and the simulations, their files and the reports we create, subject to the rights these Terms
 * give you, including a site's right to withdraw its job.", in the same paragraph, so that it covers everyone, the
 * section for deployment companies included: "A model in a simulation that comes from a public library stays under that
 * library's license, named in the simulation's README: Blueprint does not own it, and these Terms do not restrict it."
 * It states no price, amount or currency. It takes effect at once, as 2026-11-23.3 did.
 *
 * The Privacy Policy does not change: it keeps 2026-11-23.2, and no Privacy page moves.
 *
 * The Terms texts are frozen as before, and the Terms chain moves one place: 2026-11-23.3 is frozen at
 * `TermsPrevious.tsx` (/terms/previous); 2026-11-23.2 moves to `TermsOlder.tsx`, 2026-11-21.1 to `TermsFormer.tsx`,
 * 2026-11-19.1 to `TermsPrior.tsx`, 2026-11-17.1 to `TermsPast.tsx`, 2026-11-12.2 to `TermsBygone.tsx`, and 2026-11-12.1
 * to `TermsLapsed.tsx`, a slot added the way `TermsBygone.tsx` was, because `*Earlier.tsx` already holds 2026-11-02.1.
 * The Terms slots now run Previous, Older, Former, Prior, Past, Bygone, Lapsed, Earlier, newest first, one place further
 * down than the Privacy slots. None of these is routed but the previous pages. Same digests as before the move: each
 * kept page is the same bytes.
 *
 * Advance email: Terms section 11 promises account holders an email before a material change takes effect. This version
 * only loosens: it says Blueprint does not own those models and lifts the Terms' restrictions from them, and asks
 * nothing new of anyone. No email is sent by code.
 *
 * Who it binds, and how:
 * - Nobody is asked to agree again: it only loosens restrictions, so every Terms version that counted before still counts
 *   (`EARLIER_TERMS_VERSIONS_STILL_COUNTING`), accounts keep what they had and `companyMaySeeJobs` stays true for every
 *   deployment company that could see jobs. It is not in `LEGAL_VERSIONS_THAT_ASK_AGAIN`: it changes what a company may do
 *   with a job only by restricting less, so an earlier acceptance binds no company to anything it did not agree to.
 * - A job's listing does not read these versions: it rests on the recording statement (2026-11-12.v4 or later,
 *   `server/utils/jobSharedListing.ts`), whose words do not change. No job is hidden and no site is asked to accept
 *   anything again.
 * - A site starting a job from this release accepts Terms 2026-11-23.4 and Privacy 2026-11-23.2 under the start form's
 *   line; a form opened before the release records the pair it showed (Terms 2026-11-23.3 with Privacy 2026-11-23.2, or
 *   an earlier pair; `PAIRS_A_PAGE_SHOWED`), and a job started earlier keeps its recorded versions.
 * - Footage: unaffected. The Pipeline decides blurring by the Privacy version recorded on the job, and the Privacy
 *   version does not change, so a job started under Privacy 2026-11-23.2 is not blurred.
 */
/*
 * 2026-11-25 (owner, 2026-11-25: "approve terms"). Our first look stays with the site: a deployment company's job page
 * and its payload no longer carry it (owner, 2026-11-25). And a company answers Apply, Not a fit or Need more details:
 * its form no longer offers "Tested it: can do" or "Tested it: cannot yet" (owner, 2026-11-25; the early trial was
 * dropped on 2026-11-14), while a tested answer stored before still reads, and a stored "Tested it: can do" can still be
 * accepted (`INTRODUCIBLE_RESPONSE_STATES`, `client/src/lib/companyResponses.ts`). Terms and Privacy Policy 2026-11-25.2
 * say so, and change nothing else:
 * - the sharing sentence (`SHARING_SENTENCE`, the same constant on both pages) no longer lists "our first look at which
 *   robots fit" in what a site's job shares: "... the simulation we build from it, and what counts as the job done.";
 *   the Privacy Policy's "Who we share it with" drops "and our first look" from what companies receive in the same way.
 *   The job packet the Terms describe (section 1) still holds the first look: the site still gets it;
 * - the Terms no longer say a company can also answer Tested it: can do or Tested it: cannot yet once the simulation
 *   can be downloaded (section 1 and section 4);
 * - "a company that applied or answered Tested it: can do" becomes "a company that applied" where a site accepts a company
 *   (`REPLACEMENT_SENTENCE`, and `pilotReplacementPolicy` with it, and section 3), and the company's sentence
 *   (`COMPANY_APPLICATION_SENTENCE`, the same constant on both pages) keeps a stored tested answer in a short clause,
 *   because it says when, and only when, a company's contact details go: "after you applied (or answered Tested it: can
 *   do, an answer we no longer offer)". No date: the code accepts a stored "Tested it: can do" whenever it was given.
 * The documents share the id and take effect at once, as 2026-11-23.2 did. The id is 2026-11-25.2, not 2026-11-25.1:
 * 2026-11-25.1 is the version published ahead on 2026-11-11 and replaced before it took effect
 * (`ANNOUNCED_SUPERSEDED_VERSION`), whose acceptances are asked again; reusing it would make them count.
 *
 * The texts are frozen as before, and both chains move one place. Terms 2026-11-23.4 is frozen at `TermsPrevious.tsx`
 * (/terms/previous); 2026-11-23.3 moves to `TermsOlder.tsx`, 2026-11-23.2 to `TermsFormer.tsx`, 2026-11-21.1 to
 * `TermsPrior.tsx`, 2026-11-19.1 to `TermsPast.tsx`, 2026-11-17.1 to `TermsBygone.tsx`, 2026-11-12.2 to `TermsLapsed.tsx`
 * and 2026-11-12.1 to `TermsExpired.tsx`, a slot added the way `TermsLapsed.tsx` was. Privacy 2026-11-23.2 is frozen at
 * `PrivacyPrevious.tsx` (/privacy/previous); 2026-11-23.1 moves to `PrivacyOlder.tsx`, 2026-11-21.1 to
 * `PrivacyFormer.tsx`, 2026-11-19.1 to `PrivacyPrior.tsx`, 2026-11-17.1 to `PrivacyPast.tsx`, 2026-11-13.1 to
 * `PrivacyBygone.tsx` and 2026-11-12.2 to `PrivacyLapsed.tsx`, a slot added the way `TermsLapsed.tsx` was.
 * `*Earlier.tsx` keeps 2026-11-02.1. The Terms slots run Previous, Older, Former, Prior, Past, Bygone, Lapsed, Expired,
 * Earlier, and the Privacy slots Previous, Older, Former, Prior, Past, Bygone, Lapsed, Earlier, newest first. None of
 * these is routed but the previous pages. Same digests as before the move: each kept page is the same bytes.
 *
 * Advance email: Terms section 11 and the Privacy Policy's "Changes to this policy" promise account holders an email
 * before a material change takes effect. This version only narrows: a company receives one item fewer and is offered two
 * answers fewer, which the beta allows (Terms section 1: features may change, be limited, or be withdrawn), and it asks
 * nothing new of anyone. Whether it is material, and any email, is the owner's decision; no email is sent by code.
 *
 * Who it binds, and how:
 * - Nobody is asked to agree again: every Terms and Privacy version that counted before still counts
 *   (`EARLIER_TERMS_VERSIONS_STILL_COUNTING`, `EARLIER_PRIVACY_VERSIONS_STILL_COUNTING`), so accounts keep what they
 *   had and `companyMaySeeJobs` stays true for every deployment company that could see jobs. It is not in
 *   `LEGAL_VERSIONS_THAT_ASK_AGAIN`: it asks nothing new of a company and adds nothing it may or must do with a job; a
 *   company whose stored "Tested it: can do" a site accepts agreed to that exchange under the Terms it accepted and under
 *   its answer line, and the new sentence still names it.
 * - A job's listing does not read these versions: it rests on the recording statement (2026-11-12.v4 or later,
 *   `server/utils/jobSharedListing.ts`), whose words do not change and never named the first look ("We share your job,
 *   including this video and the simulation we build from it ..."). Sharing less than a site agreed to needs no new
 *   statement. No job is hidden and no site is asked to accept anything again.
 * - A site starting a job from this release accepts Terms and Privacy 2026-11-25.2 under the start form's line; a form
 *   opened before the release records the pair it showed (Terms 2026-11-23.4 with Privacy 2026-11-23.2, or an earlier
 *   pair; `PAIRS_A_PAGE_SHOWED`), and a job started earlier keeps its recorded versions.
 * - Footage: 2026-11-25.2 promises no blurring, as every version from 2026-11-17.1 does. The Pipeline needs no change: it
 *   compares the recorded version with 2026-11-17.1 (`is_no_face_blur_version` in BlueprintCapturePipeline
 *   `atlas_privacy_screen.py`), so a job under 2026-11-25.2 is not blurred.
 */
/*
 * 2026-11-29 (owner, 2026-11-29: "update the terms and privacy to match what's live"; DRAFT for the owner to read before
 * it is published). The Service changed a great deal after 2026-11-25.2, and Terms and Privacy Policy 2026-11-29.1 say
 * what is live at this commit. They change only what describes the Service and what is done with people's information;
 * every clause that allocates risk or rights (warranties, liability, indemnity, governing law, termination, ownership,
 * payment, eligibility) stays word for word, and so do the money sentence, `CONTACT_DETAILS_SENTENCE`,
 * `COMPANY_USE_SENTENCE`, `WITHDRAWAL_SENTENCE`, `OLDER_JOB_SENTENCE`, `REPLACEMENT_SENTENCE` and
 * `LIBRARY_MODEL_SENTENCE`. What changes, on both pages unless said:
 * - a job is posted from its description (owner, 2026-11-29): a sentence, the place, an email and a few answers; a video
 *   is optional (Terms section 1, the Privacy Policy's "Site footage");
 * - the sharing sentence (`SHARING_SENTENCE`, the same constant on both pages) no longer says a job is shared "once it has
 *   its video": it names what a job with no video shares (the description after an automated check that is designed to take
 *   names, addresses and contact details out of it, the answers, the kind of job, the city and state), and the video and any
 *   simulation only if there is one;
 * - a new sentence says when a job with no video is shared (`NO_VIDEO_JOB_SENTENCE`: description authority
 *   `2026-11-29.v7`, a site in the United States, a proven poster, a description held back while it holds a contact
 *   detail or a street address; `server/utils/describedJob.ts`), and one what a company looking at one of a site's listed
 *   jobs is shown of the site's other jobs (`OTHER_JOBS_SENTENCE`; `server/utils/sitePoster.ts`);
 * - a company can ask for a video (one email to the site, no company named; `server/utils/videoAsks.ts`) and for a
 *   simulation on a job with a video (`server/utils/simulationRequest.ts`) (Terms section 1);
 * - deployment offers (owner, 2026-11-28): one standing offer per company, seen by a site whose job fits it on paper; the
 *   site asks and the company confirms, or the company sends and the site accepts, and the second press is the
 *   introduction; a company may choose to be introduced as soon as a site asks; a booking link reaches a site only
 *   through an introduction (Terms sections 1, 3 and 4, the Privacy Policy's collection, use, sharing and company annex).
 *   `COMPANY_APPLICATION_SENTENCE` names these introductions beside an accepted application;
 * - what an introduction gives the company is said as `siteDetailsOf` gives it (`server/utils/jobIntroductions.ts`, since
 *   2026-11-24): the site's email, the place it gave and any name it gave, where the documents said "name, address and
 *   contact details";
 * - company pages and the public list (spec 10; offer statement `deployment-offer-2026-11-28.2`): what is public, that
 *   the icon is fetched from the company's website and kept, the counts kept of introductions and of what sites marked,
 *   and that a company's terms are not public (Terms section 4, the Privacy Policy's company annex);
 * - automated steps on people's words: the name check on what a site or a company writes, now for a job with no video too
 *   (`free_text_redaction`), the job's summary line (`job_summary_line`), a company's question turned into one asked of
 *   sites (`job_brief_lesson`) and the website check on a company's application (`company_website_check`) (the Privacy
 *   Policy's "How we use it", "AI in the Service" and OpenAI's row; the Terms say the summary line in section 3);
 * - "We record each introduction made for your company as a billable event. Nothing is charged today, and no price has
 *   been set." (Terms section 4; the owner's wording, 2026-11-29, in place of "Nothing is charged today.").
 * The owner also chose, on 2026-11-29, that the automated name check is described as "designed to take" names and contact
 * details out, not as taking them out: no automated check is perfect, and the documents make no promise it is.
 * Not described, because it is not live: text alerts (built, off), any early trial (dropped 2026-11-14), filming visits
 * (retired). Twilio's row stays as it was (it sends the filming link a site asks to be texted, `filmLinkHandoff.ts`).
 * The documents share the id and would take effect at once, as 2026-11-25.2 did; that is the owner's decision.
 *
 * The texts are frozen as before, and both chains move one place. Terms 2026-11-25.2 is frozen at `TermsPrevious.tsx`
 * (/terms/previous); 2026-11-23.4 moves to `TermsOlder.tsx`, 2026-11-23.3 to `TermsFormer.tsx`, 2026-11-23.2 to
 * `TermsPrior.tsx`, 2026-11-21.1 to `TermsPast.tsx`, 2026-11-19.1 to `TermsBygone.tsx`, 2026-11-17.1 to `TermsLapsed.tsx`,
 * 2026-11-12.2 to `TermsExpired.tsx` and 2026-11-12.1 to `TermsRetired.tsx`, a slot added the way `TermsExpired.tsx` was.
 * Privacy 2026-11-25.2 is frozen at `PrivacyPrevious.tsx` (/privacy/previous); 2026-11-23.2 moves to `PrivacyOlder.tsx`,
 * 2026-11-23.1 to `PrivacyFormer.tsx`, 2026-11-21.1 to `PrivacyPrior.tsx`, 2026-11-19.1 to `PrivacyPast.tsx`, 2026-11-17.1
 * to `PrivacyBygone.tsx`, 2026-11-13.1 to `PrivacyLapsed.tsx` and 2026-11-12.2 to `PrivacyExpired.tsx`, a slot added the
 * way `TermsExpired.tsx` was. `*Earlier.tsx` keeps 2026-11-02.1. The Terms slots run Previous, Older, Former, Prior,
 * Past, Bygone, Lapsed, Expired, Retired, Earlier, and the Privacy slots Previous, Older, Former, Prior, Past, Bygone,
 * Lapsed, Expired, Earlier, newest first. None of these is routed but the previous pages. Same digests as before the
 * move: each kept page is the same bytes. `provider-privacy.ts` follows the Privacy pages to their slots.
 *
 * Provider rows: 2026-11-29.1 rewords one row, OpenAI's, to name the steps above that already run on OpenAI's API, and
 * keeps the kinds of data it names exactly as 2026-11-21.1 to 2026-11-25.2 did (`AI_ROWS_2026_11_29`): it permits
 * exactly what they permit. No row of an earlier version changes, so nothing is loosened for an earlier job.
 *
 * Advance email: Terms section 11 and the Privacy Policy's "Changes to this policy" promise account holders an email
 * before a material change takes effect. Unlike 2026-11-19.1 and 2026-11-25.2 this version does not only narrow: it
 * describes sharing and processing that were added since 2026-11-25.2. Whether it is material, whether to email first,
 * and when it takes effect are the owner's decisions; no email is sent by code.
 *
 * Who it binds, and how (facts for the owner, who decides materiality, notice and re-agreement):
 * - Nobody is asked to agree again by default: every Terms and Privacy version that counted before still counts
 *   (`EARLIER_TERMS_VERSIONS_STILL_COUNTING`, `EARLIER_PRIVACY_VERSIONS_STILL_COUNTING`), so accounts keep what they had
 *   and `companyMaySeeJobs` stays true for every deployment company that could see jobs. It is not in
 *   `LEGAL_VERSIONS_THAT_ASK_AGAIN`. That list must hold a version that changes what a deployment company may do with a
 *   job; this one does not change it (`COMPANY_USE_SENTENCE` stays word for word).
 * - What asks something new of a site, and the recorded statement that already took the site's agreement to it:
 *   - a job with no video shared with approved companies (its description, answers, kind of job, city and state):
 *     description authority `2026-11-29.v7` ("We share your job, your answers and the city and state it is in with robot
 *     deployment companies we've approved."), the only statement that lists such a job; a job under v3 or v5 is listed
 *     only once its site agrees to v7 on its page;
 *   - a video, when added: recording rights `2026-11-23.v6` (or `2026-11-12.v4` for older jobs), unchanged;
 *   - the introduction a site's press on "Request this deployment" or "Accept this offer" makes: the introduction sentence
 *     beside the button (`introduction-request-2026-11-24`, or `-2026-11-12` for a job holding a name), the same as Accept;
 *   - a company told the site has other listed jobs, and the jobs shown side by side: none. No statement a site agreed to
 *     names it; the site's job page says it once (owner, 2026-11-28). Nothing identifying is shown;
 *   - the summary line beside the site's words: none. No statement names it; the site can remove it;
 *   - the name check on a job with no video: none needed for consent (it only takes out), but it is a new use of the
 *     site's words by a model provider; the Privacy Policy now names it.
 * - What asks something new of a deployment company, and the recorded statement that already took its agreement:
 *   - its offer shown to sites, its public listing (name, website, icon, jobs, places, robots, past work, counts), the
 *     icon fetched and kept, the booking link given only through an introduction, and being introduced as soon as a site
 *     asks: the offer statement it agrees to when it publishes (`deployment-offer-2026-11-28.1`, which names the icon and
 *     the automatic introduction but no listing; `deployment-offer-2026-11-28.2`, which also names the listing, robots and
 *     past work). A company under `.1` is not listed;
 *   - its Confirm on a site's request: its response line (`company-response-2026-11-25.1`; `company-response-2026-12-01.1` from 2026-12-01), as for any Apply;
 *   - the counts shown on its public page ("On Blueprint": introductions, site visits, deployments agreed): none. Neither
 *     offer statement names them;
 *   - each introduction recorded (as a billable event in the code; the page says only that it is recorded): none. No
 *     statement names it; no price is stated or charged;
 *   - the name check on its words, the question made from its answer, and the check of its website: none. No statement
 *     names them; the Privacy Policy now does.
 * - A site starting a job from this release accepts Terms and Privacy 2026-11-29.1 under the start form's line; a form
 *   opened before the release records the pair it showed (Terms and Privacy 2026-11-25.2, or an earlier pair;
 *   `PAIRS_A_PAGE_SHOWED`), and a job started earlier keeps its recorded versions, and the provider rows of the version
 *   it was started under.
 * - Footage: 2026-11-29.1 promises no blurring, as every version from 2026-11-17.1 does. The Pipeline needs no change: it
 *   compares the recorded version with 2026-11-17.1 (`is_no_face_blur_version` in BlueprintCapturePipeline
 *   `atlas_privacy_screen.py`, which also refuses a version dated after tomorrow UTC), so a job under 2026-11-29.1 is not
 *   blurred. Its ARTISAN step lists the Privacy versions under which a job may go to Anthropic
 *   (`PRIVACY_POLICY_VERSIONS` in `artisan_provider_choice.py`: 2026-11-13.1, 2026-11-17.1, 2026-11-18.1); 2026-11-29.1 is
 *   not listed, as 2026-11-19.1 to 2026-11-25.2 are not, so such a job stays off Anthropic there unless the typed consent
 *   is present: stricter, not looser.
 */
/*
 * 2026-12-01 (owner, 2026-12-01: "go with recs"). Terms and Privacy Policy 2026-12-01.1 make exactly two kinds of change
 * to 2026-11-29.1, and the Terms one more sentence (owner, 2026-12-01, "lets go with your recs": section 1 says a company
 * may publish up to three standing deployment offers, one for each kind of job, as live since 2026-11-30, and the second
 * press "means the site and the company have agreed to meet"), and nothing else. Every clause that allocates risk or rights (warranties, liability, indemnity,
 * governing law, termination, ownership, payment, eligibility) stays word for word, and so do `SHARING_SENTENCE`,
 * `COMPANY_USE_SENTENCE`, `WITHDRAWAL_SENTENCE`, `OLDER_JOB_SENTENCE`, `NO_VIDEO_JOB_SENTENCE`, `OTHER_JOBS_SENTENCE`,
 * `LIBRARY_MODEL_SENTENCE` and the money sentence.
 * 1. "Meet", never "introduction" (owner, 2026-12-01; `client/tests/meetWords.guard.test.ts`, which now reads both
 *    current pages). Every sentence of the two current pages that said "introduction", "introduced" or "introductions"
 *    says "agree to meet" instead, with the same meaning, parties, timing and promise: `CONTACT_DETAILS_SENTENCE` and
 *    `COMPANY_APPLICATION_SENTENCE` on both pages; in the Terms `REPLACEMENT_SENTENCE` (and `pilotReplacementPolicy` with
 *    it), the second press, the questions asked after, what each side is given through a deployment offer, the company
 *    that chose to meet as soon as a site asks, the count on a company's public page, the booking link and the billable
 *    event (sections 1, 3 and 4); in the Privacy Policy what we collect and keep, how we use it, the annex row "After
 *    agreeing to meet", the company and site annexes, the retention row and who we share it with. What is recorded,
 *    given and counted does not change: what the code calls an introduction (`requestIntroduction`, one billable event
 *    each) is what the pages now call agreeing to meet.
 * 2. One new use, in the Privacy Policy only (owner, 2026-12-01: approved, on by default; the model lane
 *    `site_company_research`, on OpenAI, and on Anthropic when OpenAI is not configured). When a site gives a work email,
 *    Blueprint reads the public website at that email's domain (the model reads only that page and its host, never
 *    anything the site wrote or gave us) and keeps a short private note of what it says about the business: its name,
 *    industry, what it makes or does, its rough size and the places it names, to check that the site is an operating
 *    business and to inform Blueprint's own work. The note is never shown to a deployment company. It is named in "What
 *    we collect" (from public sources), "How we use it", OpenAI's and Anthropic's rows and "AI in the Service". The
 *    business name found is used to take that name out of what companies read, which the use "to take names and contact
 *    details out of what a site or a deployment company writes" already names.
 *
 * The texts are frozen as before, and both chains move one place. Terms 2026-11-29.1 is frozen at `TermsPrevious.tsx`
 * (/terms/previous); 2026-11-25.2 moves to `TermsOlder.tsx`, 2026-11-23.4 to `TermsFormer.tsx`, 2026-11-23.3 to
 * `TermsPrior.tsx`, 2026-11-23.2 to `TermsPast.tsx`, 2026-11-21.1 to `TermsBygone.tsx`, 2026-11-19.1 to `TermsLapsed.tsx`,
 * 2026-11-17.1 to `TermsExpired.tsx`, 2026-11-12.2 to `TermsRetired.tsx` and 2026-11-12.1 to `TermsOutdated.tsx`, a slot
 * added the way `TermsRetired.tsx` was. Privacy 2026-11-29.1 is frozen at `PrivacyPrevious.tsx` (/privacy/previous);
 * 2026-11-25.2 moves to `PrivacyOlder.tsx`, 2026-11-23.2 to `PrivacyFormer.tsx`, 2026-11-23.1 to `PrivacyPrior.tsx`,
 * 2026-11-21.1 to `PrivacyPast.tsx`, 2026-11-19.1 to `PrivacyBygone.tsx`, 2026-11-17.1 to `PrivacyLapsed.tsx`, 2026-11-13.1
 * to `PrivacyExpired.tsx` and 2026-11-12.2 to `PrivacyRetired.tsx`, a slot added the way `PrivacyExpired.tsx` was, under
 * the Terms slot's name. `*Earlier.tsx` keeps 2026-11-02.1. The Terms slots run Previous, Older, Former, Prior, Past,
 * Bygone, Lapsed, Expired, Retired, Outdated, Earlier, and the Privacy slots Previous, Older, Former, Prior, Past, Bygone,
 * Lapsed, Expired, Retired, Earlier, newest first. None of these is routed but the previous pages. Same digests as before
 * the move: each kept page is the same bytes. `provider-privacy.ts` follows the Privacy pages to their slots.
 *
 * Provider rows: 2026-12-01.1 rewords two rows, OpenAI's and Anthropic's, to add "reading the public website of the
 * company a site's work email names" (`AI_ROWS_2026_12_01`), and keeps the kinds of data they name exactly as 2026-11-21.1
 * to 2026-11-29.1 did: it permits exactly what they permit, and no row of an earlier version changes. The gate binds kinds
 * of data, not uses: a page and its host are `public_material`, which both rows name under every version, so this use is
 * not bound to a job's Privacy version (owner, 2026-12-01; as `company_website_check` is not).
 *
 * Effective at once, as 2026-11-25.2 and 2026-11-29.1 were; no email is sent by code. Terms section 11 and the Privacy
 * Policy's "Changes to this policy" promise account holders an email before a material change takes effect. Change 1
 * changes no meaning; whether change 2 is material, and whether to email, is the owner's decision.
 *
 * Who it binds, and how:
 * - Nobody is asked to agree again and nobody loses access: every Terms and Privacy version that counted before still
 *   counts (`EARLIER_TERMS_VERSIONS_STILL_COUNTING`, `EARLIER_PRIVACY_VERSIONS_STILL_COUNTING`), and `companyMaySeeJobs`
 *   stays true for every deployment company that could see jobs. It is not in `LEGAL_VERSIONS_THAT_ASK_AGAIN`: it does not
 *   change what a deployment company may do with a job (`COMPANY_USE_SENTENCE` stays word for word).
 * - Change 1 asks nothing new of anyone: the same presses agree to the same thing under the same recorded statements (the
 *   sentence beside the button, the response line, the offer statements), whose words do not change here.
 * - Change 2 asks nothing of a site and shares nothing: no statement a site agreed to names it; the Privacy Policy now does.
 * - A site starting a job from this release accepts Terms and Privacy 2026-12-01.1 under the start form's line; a form
 *   opened before the release records the pair it showed (Terms and Privacy 2026-11-29.1, or an earlier pair;
 *   `PAIRS_A_PAGE_SHOWED`), and a job started earlier keeps its recorded versions, and the provider rows of the version
 *   it was started under.
 * - Footage: 2026-12-01.1 promises no blurring, as every version from 2026-11-17.1 does. The Pipeline needs no change: it
 *   compares the recorded version with 2026-11-17.1 (`is_no_face_blur_version` in BlueprintCapturePipeline
 *   `atlas_privacy_screen.py`), so a job under 2026-12-01.1 is not blurred; its ARTISAN step does not list 2026-12-01.1
 *   (`PRIVACY_POLICY_VERSIONS` in `artisan_provider_choice.py`), as it does not list 2026-11-19.1 to 2026-11-29.1:
 *   stricter, not looser.
 */
/*
 * 2026-12-01, later the same day (owner, 2026-12-01: "i approve"). The owner found the first sentence of the company
 * section's money line internal. Terms 2026-12-01.2 replace its two sentences, "We record each time your company and a
 * site agree to meet as a billable event. Nothing is charged today, and no price has been set." (section 4), with "Blueprint
 * does not charge companies today, and no price has been set.", and change nothing else. The new sentence states no
 * amount, currency or date. The code does not change: each agreement to meet is still recorded as a billable event
 * (`requestIntroduction`, `server/utils/billableEvents.ts`); the Terms no longer say so. No recorded statement a company
 * agreed to names the billable event, so none changes. Every other sentence stays word for word: `SHARING_SENTENCE`,
 * `CONTACT_DETAILS_SENTENCE`, `COMPANY_USE_SENTENCE`, `WITHDRAWAL_SENTENCE`, `OLDER_JOB_SENTENCE`,
 * `NO_VIDEO_JOB_SENTENCE`, `OTHER_JOBS_SENTENCE`, `REPLACEMENT_SENTENCE` (and `pilotReplacementPolicy` with it),
 * `COMPANY_APPLICATION_SENTENCE`, `LIBRARY_MODEL_SENTENCE`, "Free for sites.", the money sentence and every clause that
 * allocates risk or rights.
 *
 * The Privacy Policy does not change: it keeps 2026-12-01.1, and no Privacy page moves (as it kept 2026-11-23.2 beside
 * Terms 2026-11-23.3 and 2026-11-23.4). It still says "We keep a record of each time a site and a company agree to meet."
 *
 * The Terms texts are frozen as before, and the Terms chain moves one place: 2026-12-01.1 is frozen at
 * `TermsPrevious.tsx` (/terms/previous); 2026-11-29.1 moves to `TermsOlder.tsx`, 2026-11-25.2 to `TermsFormer.tsx`,
 * 2026-11-23.4 to `TermsPrior.tsx`, 2026-11-23.3 to `TermsPast.tsx`, 2026-11-23.2 to `TermsBygone.tsx`, 2026-11-21.1 to
 * `TermsLapsed.tsx`, 2026-11-19.1 to `TermsExpired.tsx`, 2026-11-17.1 to `TermsRetired.tsx`, 2026-11-12.2 to
 * `TermsOutdated.tsx` and 2026-11-12.1 to `TermsObsolete.tsx`, a slot added the way `TermsOutdated.tsx` was.
 * `*Earlier.tsx` keeps 2026-11-02.1. The Terms slots run Previous, Older, Former, Prior, Past, Bygone, Lapsed, Expired,
 * Retired, Outdated, Obsolete, Earlier, newest first, one place further down than the Privacy slots. None of these is
 * routed but the previous pages. Same digests as before the move: each kept page is the same bytes. The past-versions
 * list marks Terms 2026-12-01.1 as replaced the same day.
 *
 * Effective at once, as 2026-12-01.1 was; no email is sent by code. Terms section 11 promises account holders an email
 * before a material change takes effect. This version asks nothing new of anyone and adds no promise; whether it is
 * material, and whether to email, is the owner's decision.
 *
 * Who it binds, and how:
 * - Nobody is asked to agree again and nobody loses access: every Terms version that counted before still counts
 *   (`EARLIER_TERMS_VERSIONS_STILL_COUNTING`), and `companyMaySeeJobs` stays true for every deployment company that
 *   could see jobs. It is not in `LEGAL_VERSIONS_THAT_ASK_AGAIN`: it does not change what a deployment company may do
 *   with a job (`COMPANY_USE_SENTENCE` stays word for word).
 * - A site starting a job from this release accepts Terms 2026-12-01.2 and Privacy 2026-12-01.1 under the start form's
 *   line; a form opened before the release records the pair it showed (Terms and Privacy 2026-12-01.1, or an earlier
 *   pair; `PAIRS_A_PAGE_SHOWED`), and a job started earlier keeps its recorded versions.
 * - Footage: unaffected. The Pipeline decides blurring by the Privacy version recorded on the job, and the Privacy
 *   version does not change.
 */
/*
 * 2026-12-08 (owner, 2026-12-08: "yes update the terms too", answering "Want a new Terms version that says the service is
 * free for everyone?"; the whole platform is free for sites and for deployment companies, owner decision of 2026-12-05).
 * Terms 2026-12-08.1 change one sentence: the item "Free for sites." in section 3 (the site section) becomes "Free for
 * sites and for deployment companies.", and nothing else changes. Section 4 keeps "Blueprint does not charge companies
 * today, and no price has been set." The code does not change: each agreement to meet is still recorded as a billable
 * event. Every other sentence stays word for word, `SHARING_SENTENCE`, `CONTACT_DETAILS_SENTENCE`,
 * `COMPANY_USE_SENTENCE`, `WITHDRAWAL_SENTENCE`, `OLDER_JOB_SENTENCE`, `NO_VIDEO_JOB_SENTENCE`, `OTHER_JOBS_SENTENCE`,
 * `REPLACEMENT_SENTENCE` (and `pilotReplacementPolicy` with it), `COMPANY_APPLICATION_SENTENCE`, `LIBRARY_MODEL_SENTENCE`,
 * the money sentence and every clause that allocates risk or rights. The older Terms keep "Free for sites." word for word.
 *
 * The Privacy Policy does not change: it keeps 2026-12-01.1, and no Privacy page moves.
 *
 * The Terms texts are frozen as before, and the Terms chain moves one place: 2026-12-01.2 is frozen at
 * `TermsPrevious.tsx` (/terms/previous); 2026-12-01.1 moves to `TermsOlder.tsx`, 2026-11-29.1 to `TermsFormer.tsx`,
 * 2026-11-25.2 to `TermsPrior.tsx`, 2026-11-23.4 to `TermsPast.tsx`, 2026-11-23.3 to `TermsBygone.tsx`, 2026-11-23.2 to
 * `TermsLapsed.tsx`, 2026-11-21.1 to `TermsExpired.tsx`, 2026-11-19.1 to `TermsRetired.tsx`, 2026-11-17.1 to
 * `TermsOutdated.tsx`, 2026-11-12.2 to `TermsObsolete.tsx` and 2026-11-12.1 to `TermsDefunct.tsx`, a slot added the way
 * `TermsObsolete.tsx` was. `*Earlier.tsx` keeps 2026-11-02.1. The Terms slots run Previous, Older, Former, Prior, Past,
 * Bygone, Lapsed, Expired, Retired, Outdated, Obsolete, Defunct, Earlier, newest first. None of these is routed but the
 * previous pages. Same digests as before the move: each kept page is the same bytes. The past-versions list says Terms
 * 2026-12-01.2 was replaced on December 8.
 *
 * Effective at once, as 2026-12-01.2 was; no email is sent by code. Terms section 11 promises account holders an email
 * before a material change takes effect. This version asks nothing new of anyone and adds no promise; whether it is
 * material, and whether to email, is the owner's decision.
 *
 * Who it binds, and how:
 * - Nobody is asked to agree again and nobody loses access: every Terms version that counted before still counts
 *   (`EARLIER_TERMS_VERSIONS_STILL_COUNTING`), and `companyMaySeeJobs` stays true for every deployment company that
 *   could see jobs. It is not in `LEGAL_VERSIONS_THAT_ASK_AGAIN`: it does not change what a deployment company may do
 *   with a job (`COMPANY_USE_SENTENCE` stays word for word).
 * - A site starting a job from this release accepts Terms 2026-12-08.1 and Privacy 2026-12-01.1 under the start form's
 *   line; a form opened before the release records the pair it showed (Terms 2026-12-01.2 or an earlier pair beside
 *   Privacy 2026-12-01.1 or earlier; `PAIRS_A_PAGE_SHOWED`), and a job started earlier keeps its recorded versions.
 * - Footage: unaffected. The Pipeline decides blurring by the Privacy version recorded on the job, and the Privacy
 *   version does not change.
 */
/*
 * 2026-12-09 (owner, 2026-12-09: "go ahead and implement it in FULL from first principles/questioning everything and new
 * wording"; cut before it went live to what is built, owner, 2026-12-09: "i dont want to overbuild/overcomplicate our
 * website/service - only exactly what is needed to solve our core problem/niche at first" and "yes park those and finish
 * the deployment record screens"). Terms and Privacy 2026-12-09.1 carry, in one version, the words for:
 * - The deployment record and a company's profile: a company's page shows its record on Blueprint and what it states
 *   about insurance, safety, repairs, remote operation and camera footage, as its own statement; a deployment agreed on
 *   Blueprint can be marked and a problem reported on the job's page, and each side is asked once how it went. A
 *   company's page shows only a count of what sites answered about working with it again, once three have answered, and a
 *   company's answer about a site is shown to nobody.
 * - Two AI readings: a company may ask us to read its public website to draft its offer for it to check, and answers to
 *   our questions are read out of the words a site wrote.
 * The OpenAI row of the providers table names the offer draft (`AI_ROWS_2026_12_09` in
 * `server/agents/provider-privacy.ts`) and keeps the kinds of data it names; no other row changes. Every other sentence
 * stays word for word: `SHARING_SENTENCE`, `CONTACT_DETAILS_SENTENCE`, `COMPANY_USE_SENTENCE`, `WITHDRAWAL_SENTENCE`,
 * `OLDER_JOB_SENTENCE`, `NO_VIDEO_JOB_SENTENCE`, `OTHER_JOBS_SENTENCE`, `REPLACEMENT_SENTENCE` (and
 * `pilotReplacementPolicy` with it), `COMPANY_APPLICATION_SENTENCE`, `LIBRARY_MODEL_SENTENCE`, "Free for sites and for
 * deployment companies.", the money sentences and every clause that allocates risk or rights. The new words state no
 * amount or price.
 *
 * The texts are frozen as before, and both chains move one place. Terms 2026-12-08.1 is frozen at `TermsPrevious.tsx`
 * (/terms/previous); 2026-12-01.2 moves to `TermsOlder.tsx`, 2026-12-01.1 to `TermsFormer.tsx`, 2026-11-29.1 to
 * `TermsPrior.tsx`, 2026-11-25.2 to `TermsPast.tsx`, 2026-11-23.4 to `TermsBygone.tsx`, 2026-11-23.3 to `TermsLapsed.tsx`,
 * 2026-11-23.2 to `TermsExpired.tsx`, 2026-11-21.1 to `TermsRetired.tsx`, 2026-11-19.1 to `TermsOutdated.tsx`,
 * 2026-11-17.1 to `TermsObsolete.tsx`, 2026-11-12.2 to `TermsDefunct.tsx` and 2026-11-12.1 to `TermsOutmoded.tsx`, a slot
 * added the way `TermsDefunct.tsx` was. Privacy 2026-12-01.1 is frozen at `PrivacyPrevious.tsx` (/privacy/previous);
 * 2026-11-29.1 moves to `PrivacyOlder.tsx`, 2026-11-25.2 to `PrivacyFormer.tsx`, 2026-11-23.2 to `PrivacyPrior.tsx`,
 * 2026-11-23.1 to `PrivacyPast.tsx`, 2026-11-21.1 to `PrivacyBygone.tsx`, 2026-11-19.1 to `PrivacyLapsed.tsx`,
 * 2026-11-17.1 to `PrivacyExpired.tsx`, 2026-11-13.1 to `PrivacyRetired.tsx` and 2026-11-12.2 to `PrivacyOutdated.tsx`, a
 * slot added under the Terms slot's name. `*Earlier.tsx` keeps 2026-11-02.1. The Terms slots run Previous, Older, Former,
 * Prior, Past, Bygone, Lapsed, Expired, Retired, Outdated, Obsolete, Defunct, Outmoded, Earlier, and the Privacy slots
 * Previous, Older, Former, Prior, Past, Bygone, Lapsed, Expired, Retired, Outdated, Earlier, newest first. None of these
 * is routed but the previous pages. Same digests as before the move: each kept page is the same bytes.
 * `provider-privacy.ts` follows the Privacy pages to their slots. The past-versions lists say Terms 2026-12-08.1 and
 * Privacy 2026-12-01.1 were replaced on December 9.
 *
 * Effective at once, as 2026-12-08.1 was; no email is sent by code. Terms section 11 and the Privacy Policy's "Changes to
 * this policy" promise account holders an email before a material change takes effect; whether this version is
 * material, and whether to email, is the owner's decision.
 *
 * Who it binds, and how:
 * - Nobody is asked to agree again and nobody loses access: every Terms and Privacy version that counted before still
 *   counts (`EARLIER_TERMS_VERSIONS_STILL_COUNTING`, `EARLIER_PRIVACY_VERSIONS_STILL_COUNTING`), and `companyMaySeeJobs`
 *   stays true for every deployment company that could see jobs, Terms 2026-12-08.1 beside Privacy 2026-12-01.1
 *   included. It is not in `LEGAL_VERSIONS_THAT_ASK_AGAIN`: it changes nothing a company may do with a job
 *   (`COMPANY_USE_SENTENCE` stays word for word), and everything new it shows about a company rests on a press the
 *   company makes afterwards (the offer statement it publishes under, its own statements, its final-terms press), so no
 *   company is asked again.
 * - A site starting a job from this release accepts Terms and Privacy 2026-12-09.1 under the start form's line; a form
 *   opened before the release records the pair it showed (Terms 2026-12-08.1 beside Privacy 2026-12-01.1, or an earlier
 *   pair; `PAIRS_A_PAGE_SHOWED`), and a job started earlier keeps the provider rows of the version it was started under.
 * - The Pipeline needs no change: its ARTISAN step does not list 2026-12-09.1 (`PRIVACY_POLICY_VERSIONS` in
 *   BlueprintCapturePipeline `artisan_provider_choice.py`), and a version it does not list keeps a job on the stricter
 *   provider rule; its face-blur rule (`is_no_face_blur_version`, `atlas_privacy_screen.py`) accepts any version from
 *   2026-11-17.1 on, so a job under 2026-12-09.1 is not blurred, as the Privacy Policy promises.
 */
/*
 * 2026-12-15 (owner, 2026-12-15, "publish now"; the choices are recorded in
 * `docs/legal/terms-and-privacy-fullshift-draft-2026-12-15.md`). Terms and Privacy 2026-12-15.1 rename the company: the
 * documents call it Fullshift, "doing business as Fullshift" (option 1B: the legal entity, Blueprint Robotics, Inc.,
 * stays the party), name the website "at tryblueprint.io or any address we move it to" (2B, so moving the site needs no
 * new version), and nobody is asked to agree again (3A). Nothing else changes: every right, promise, limit, provider and
 * date stays word for word, `SHARING_SENTENCE`, `CONTACT_DETAILS_SENTENCE`, `COMPANY_USE_SENTENCE`,
 * `WITHDRAWAL_SENTENCE`, `OLDER_JOB_SENTENCE`, `NO_VIDEO_JOB_SENTENCE`, `OTHER_JOBS_SENTENCE`, `REPLACEMENT_SENTENCE` (and
 * `pilotReplacementPolicy` with it), `COMPANY_APPLICATION_SENTENCE` and `LIBRARY_MODEL_SENTENCE` apart from the name. The
 * pages write "Fullshift" as a literal; they do not read `BRAND.name`, because the digest pins the file's bytes. The
 * provider rows do not change (`AI_ROWS_2026_12_09` in `server/agents/provider-privacy.ts` serves both).
 *
 * The texts are frozen as before, and both chains move one place. Terms 2026-12-09.1 is frozen at `TermsPrevious.tsx`
 * (/terms/previous) and Privacy 2026-12-09.1 at `PrivacyPrevious.tsx` (/privacy/previous), both under the name
 * Blueprint, word for word: they are the agreements as people accepted them. Every older page moves one slot down, byte
 * for byte: Terms 2026-12-08.1 to `TermsOlder.tsx`, 2026-12-01.2 to `TermsFormer.tsx`, 2026-12-01.1 to `TermsPrior.tsx`,
 * 2026-11-29.1 to `TermsPast.tsx`, 2026-11-25.2 to `TermsBygone.tsx`, 2026-11-23.4 to `TermsLapsed.tsx`, 2026-11-23.3 to
 * `TermsExpired.tsx`, 2026-11-23.2 to `TermsRetired.tsx`, 2026-11-21.1 to `TermsOutdated.tsx`, 2026-11-19.1 to
 * `TermsObsolete.tsx`, 2026-11-17.1 to `TermsDefunct.tsx`, 2026-11-12.2 to `TermsOutmoded.tsx` and 2026-11-12.1 to
 * `TermsArchaic.tsx`, a slot added the way `TermsOutmoded.tsx` was; Privacy 2026-12-01.1 to `PrivacyOlder.tsx`,
 * 2026-11-29.1 to `PrivacyFormer.tsx`, 2026-11-25.2 to `PrivacyPrior.tsx`, 2026-11-23.2 to `PrivacyPast.tsx`, 2026-11-23.1
 * to `PrivacyBygone.tsx`, 2026-11-21.1 to `PrivacyLapsed.tsx`, 2026-11-19.1 to `PrivacyExpired.tsx`, 2026-11-17.1 to
 * `PrivacyRetired.tsx`, 2026-11-13.1 to `PrivacyOutdated.tsx` and 2026-11-12.2 to `PrivacyObsolete.tsx`, a slot added
 * under the Terms slot's name. `*Earlier.tsx` keeps 2026-11-02.1. The Terms slots run Previous, Older, Former, Prior,
 * Past, Bygone, Lapsed, Expired, Retired, Outdated, Obsolete, Defunct, Outmoded, Archaic, Earlier, and the Privacy slots
 * Previous, Older, Former, Prior, Past, Bygone, Lapsed, Expired, Retired, Outdated, Obsolete, Earlier, newest first. None
 * of these is routed but the previous pages. Same digests as before the move: each kept page is the same bytes.
 * `provider-privacy.ts` follows the Privacy pages to their slots. The past-versions lists say Terms 2026-12-09.1 and
 * Privacy 2026-12-09.1 were replaced on December 15.
 *
 * Effective at once, as 2026-12-09.1 was; no email is sent by code. The name change is not material (Terms section 11,
 * the Privacy Policy's "Changes to this policy"): it asks nothing new of anyone. A courtesy email to account holders is
 * the owner's decision.
 *
 * Who it binds, and how:
 * - Nobody is asked to agree again and nobody loses access: every Terms and Privacy version that counted before still
 *   counts (`EARLIER_TERMS_VERSIONS_STILL_COUNTING`, `EARLIER_PRIVACY_VERSIONS_STILL_COUNTING`), and `companyMaySeeJobs`
 *   stays true for every deployment company that could see jobs, Terms 2026-12-09.1 beside Privacy 2026-12-09.1
 *   included. It is not in `LEGAL_VERSIONS_THAT_ASK_AGAIN`: it changes nothing a company may do with a job
 *   (`COMPANY_USE_SENTENCE` stays word for word).
 * - A site starting a job from this release accepts Terms and Privacy 2026-12-15.1 under the start form's line; a form
 *   opened before the release records the pair it showed (Terms 2026-12-09.1 beside Privacy 2026-12-09.1, or an earlier
 *   pair; `PAIRS_A_PAGE_SHOWED`), and a job started earlier keeps the provider rows of the version it was started under.
 * - The Pipeline needs no change, for the reasons the 2026-12-09.1 note gives: its ARTISAN step does not list
 *   2026-12-15.1 (`PRIVACY_POLICY_VERSIONS` in BlueprintCapturePipeline `artisan_provider_choice.py`), and a version it
 *   does not list keeps a job on the stricter provider rule; its face-blur rule (`is_no_face_blur_version`,
 *   `atlas_privacy_screen.py`) accepts any version from 2026-11-17.1 on, so a job under 2026-12-15.1 is not blurred, as
 *   the Privacy Policy promises.
 */
/*
 * 2026-12-16 (owner, 2026-12-16: "yes approve the terms sentence"; the wording and choices are recorded in
 * `docs/legal/terms-rates-before-posting-2026-12-16.md`). Terms 2026-12-16.1 change one sentence of the company section
 * (section 4): "Your terms are shown only to a site whose job fits your offer." becomes "Your terms are shown to a site
 * whose job fits your offer. If you publish under the current offer statement, anyone who describes a job of a kind you
 * take also sees them, before or after they post it." Nothing else changes: every other sentence stays word for word,
 * `SHARING_SENTENCE`, `CONTACT_DETAILS_SENTENCE`, `COMPANY_USE_SENTENCE`, `WITHDRAWAL_SENTENCE`, `OLDER_JOB_SENTENCE`,
 * `NO_VIDEO_JOB_SENTENCE`, `OTHER_JOBS_SENTENCE`, `REPLACEMENT_SENTENCE` (and `pilotReplacementPolicy` with it),
 * `COMPANY_APPLICATION_SENTENCE`, `LIBRARY_MODEL_SENTENCE`, the money sentences and every clause that allocates risk or
 * rights. The new sentence states no amount or price. It goes with offer statement `deployment-offer-2026-12-16.6`
 * (owner, 2026-12-16: "new one"; `client/src/lib/pilotOffers.ts`): a company's terms reach a person who has described a
 * job but not posted it only when the company published its offer under that statement
 * (`pilotOfferStatementShowsBeforePosting`, read from the statement's own words). An offer published under `.5` or
 * earlier stays as its own statement says until its company publishes again.
 *
 * The Privacy Policy does not change: it keeps 2026-12-15.1, and no Privacy page moves.
 *
 * The Terms texts are frozen as before, and the Terms chain moves one place: 2026-12-15.1 is frozen at
 * `TermsPrevious.tsx` (/terms/previous), word for word; every older page moves one slot down, byte for byte: 2026-12-09.1
 * to `TermsOlder.tsx`, 2026-12-08.1 to `TermsFormer.tsx`, 2026-12-01.2 to `TermsPrior.tsx`, 2026-12-01.1 to
 * `TermsPast.tsx`, 2026-11-29.1 to `TermsBygone.tsx`, 2026-11-25.2 to `TermsLapsed.tsx`, 2026-11-23.4 to
 * `TermsExpired.tsx`, 2026-11-23.3 to `TermsRetired.tsx`, 2026-11-23.2 to `TermsOutdated.tsx`, 2026-11-21.1 to
 * `TermsObsolete.tsx`, 2026-11-19.1 to `TermsDefunct.tsx`, 2026-11-17.1 to `TermsOutmoded.tsx`, 2026-11-12.2 to
 * `TermsArchaic.tsx` and 2026-11-12.1 to `TermsAntiquated.tsx`, a slot added the way `TermsArchaic.tsx` was.
 * `*Earlier.tsx` keeps 2026-11-02.1. The Terms slots run Previous, Older, Former, Prior, Past, Bygone, Lapsed, Expired,
 * Retired, Outdated, Obsolete, Defunct, Outmoded, Archaic, Antiquated, Earlier, newest first. None of these is routed
 * but the previous pages. Same digests as before the move: each kept page is the same bytes. The past-versions list
 * says Terms 2026-12-15.1 were replaced on December 16.
 *
 * Effective at once, as 2026-12-15.1 was; no email is sent by code (owner, 2026-12-16: published the way the 2026-12-15
 * update was). Terms section 11 promises account holders an email before a material change takes effect; this version
 * asks nothing new of anyone: what it describes reaches a company only through a statement the company presses itself.
 *
 * Who it binds, and how:
 * - Nobody is asked to agree again and nobody loses access: every Terms version that counted before still counts
 *   (`EARLIER_TERMS_VERSIONS_STILL_COUNTING`), and `companyMaySeeJobs` stays true for every deployment company that
 *   could see jobs. It is not in `LEGAL_VERSIONS_THAT_ASK_AGAIN`: it changes nothing a company may do with a job
 *   (`COMPANY_USE_SENTENCE` stays word for word), and the wider showing of a company's terms rests on the offer
 *   statement it presses afterwards, not on the Terms.
 * - A site starting a job from this release accepts Terms 2026-12-16.1 and Privacy 2026-12-15.1 under the start form's
 *   line; a form opened before the release records the pair it showed (Terms and Privacy 2026-12-15.1, or an earlier
 *   pair; `PAIRS_A_PAGE_SHOWED`), and a job started earlier keeps its recorded versions.
 * - Footage and the Pipeline: unaffected. The Pipeline decides by the Privacy version recorded on the job, and the
 *   Privacy version does not change.
 */
/*
 * 2026-12-23, later the same day (owner: "Yes, legally renamed", and "Yes, with Inc." to the name Fullshift Robotics,
 * Inc.). Terms and Privacy 2026-12-23.2 name the company by its new registered name in the opening sentence, the "By post"
 * line and the page's description, and change nothing else: every other word stays, "doing business as Fullshift"
 * included. The company is the same one under a new name, so an agreement made under the old name carries on with it.
 *
 * The new pages read `COMPANY.registeredName`. Every kept page reads `COMPANY.legalName`, which stays "Blueprint Robotics,
 * Inc.": it is the name those versions were agreed under, and changing it would rewrite them without failing a digest.
 *
 * The texts are frozen as before, and both chains move one place: Terms 2026-12-16.1 to `TermsPrevious.tsx`
 * (/terms/previous) and Privacy 2026-12-23.1 to `PrivacyPrevious.tsx` (/privacy/previous), word for word; every older page
 * one slot down, byte for byte, as the constants below say. New last slots: `TermsAncient.tsx` (2026-11-12.1) and
 * `PrivacyOutmoded.tsx` (2026-11-12.2). `provider-privacy.ts` follows the Privacy pages, and its rows do not change.
 *
 * Effective at once, as 2026-12-15.1 was; no email is sent by code: like that name change, this is not a material change
 * (Terms section 11, the Privacy Policy's "Changes to this policy").
 *
 * Who it binds, and how:
 * - Nobody is asked to agree again and nobody loses access: every version that counted before still counts
 *   (`EARLIER_TERMS_VERSIONS_STILL_COUNTING`, `EARLIER_PRIVACY_VERSIONS_STILL_COUNTING`), and it is not in
 *   `LEGAL_VERSIONS_THAT_ASK_AGAIN`.
 * - A site starting a job from this release accepts Terms and Privacy 2026-12-23.2; a form opened before it records the pair
 *   it showed (`PAIRS_A_PAGE_SHOWED`), and a job started earlier keeps its recorded versions.
 * - Website measurement keeps the date it started on (`US_MEASUREMENT_PRIVACY_VERSION`, `measurementConsent.ts`).
 * - The Pipeline needs no change: a version it does not list keeps a job on the stricter provider rule, its face-blur rule
 *   accepts any version from 2026-11-17.1 on, and the task context leaves this version out as it does 2026-12-23.1
 *   (`websiteTaskContext.ts`).
 */
/**
 * The id of the 2026-11-17 Terms and Privacy Policy, the first versions that do not promise face blurring, and the one
 * place it is written in code and tests.
 */
export const NO_FACE_BLUR_VERSION = "2026-11-17.1";
/**
 * The id of the 2026-11-19 Terms and Privacy Policy (no early trial), and the one place it is written in code and
 * tests.
 */
export const NO_EARLY_TRIAL_VERSION = "2026-11-19.1";
/**
 * The id of the 2026-11-21 Terms and Privacy Policy (the launch-copy corrections), and the one place it is written in
 * code and tests: if the release slips past midnight UTC, change it here (and the date the pinned test expects the
 * pages to print).
 */
export const LAUNCH_COPY_VERSION = "2026-11-21.1";
/**
 * The id of the 2026-11-23 Privacy Policy (a company sees the city, state and country of a job), and the one place it
 * is written in code and tests.
 */
export const CITY_STATE_PRIVACY_VERSION = "2026-11-23.1";
/**
 * The id of the second 2026-11-23 Terms and Privacy Policy (a company applies; a site sees its name and website and
 * accepts it), and the one place it is written in code and tests: if the release slips past midnight UTC, change it
 * here (and the date the pinned tests expect the pages to print).
 */
export const COMPANY_APPLICATION_VERSION = "2026-11-23.2";
/**
 * The id of the third 2026-11-23 Terms (a deployment company's estimate is its own, not a quote; the Privacy Policy keeps
 * 2026-11-23.2), and the one place it is written in code and tests: if the release slips past midnight UTC, change it
 * here (and the date the pinned tests expect the page to print).
 */
export const COMPANY_ESTIMATE_TERMS_VERSION = "2026-11-23.3";
/**
 * The id of the fourth 2026-11-23 Terms (a model in a simulation from a public library stays under its own license;
 * Blueprint does not own it and the Terms do not restrict it; the Privacy Policy keeps 2026-11-23.2), and the one place it
 * is written in code and tests: if the release slips past midnight UTC, change it here (and the date the pinned tests
 * expect the page to print, and, since the previous Terms would then not be replaced the same day, `replacedSameDay` on
 * the previous Terms in `client/src/components/site/LegalVersionNotes.tsx` and the list its test expects).
 */
export const LIBRARY_MODEL_TERMS_VERSION = "2026-11-23.4";
/**
 * The id of the 2026-11-25 Terms and Privacy Policy (our first look stays with the site; a company answers Apply, Not a
 * fit or Need more details), and the one place it is written in code and tests: if the release slips past midnight UTC,
 * change it here to 2026-11-26.1 (and the date and id the pinned tests and `e2e/privacy-pages.spec.ts` expect the pages to
 * print). Not 2026-11-25.1: that id is `ANNOUNCED_SUPERSEDED_VERSION`.
 */
export const NO_TESTED_ANSWER_VERSION = "2026-11-25.2";
/**
 * The id of the 2026-11-29 Terms and Privacy Policy (the documents say what is live: a job posted from its description,
 * deployment offers, company pages, the automated steps on people's words), and the one place it is written in code and
 * tests. If the release slips past midnight UTC, change it here to the day it ships, as "<that date>.1" (for example
 * 2026-11-30.1); then change the date and id the pinned tests and `e2e/privacy-pages.spec.ts` expect the pages to print
 * ("November 29, 2026" in `legalPages.pinned.test.ts`, `legal-free-beta.test.ts`, `LegalVersionNotes.test.tsx` and the
 * e2e spec). Nothing else names it: the digests, the slots, `PAIRS_A_PAGE_SHOWED` and `provider-privacy.ts` read this
 * constant.
 */
export const DESCRIBE_FIRST_VERSION = "2026-11-29.1";
/**
 * The id of the 2026-12-01 Terms and Privacy Policy (pages say "meet", never "introduction"; the Privacy Policy names
 * reading the public website at a site's work email's domain), and the one place it is written in code and tests. If the
 * release slips past midnight UTC, change it here to the day it ships, as "<that date>.1"; then change the date and id the
 * pinned tests and `e2e/privacy-pages.spec.ts` expect the pages to print ("December 1, 2026" in `legalPages.pinned.test.ts`,
 * `legal-free-beta.test.ts`, `LegalVersionNotes.test.tsx` and the e2e spec). Nothing else names it: the digests, the
 * slots, `PAIRS_A_PAGE_SHOWED` and `provider-privacy.ts` read this constant.
 */
export const MEET_WORDS_VERSION = "2026-12-01.1";
/**
 * The id of the second 2026-12-01 Terms (the company section's money line says "Blueprint does not charge companies
 * today, and no price has been set." in place of the billable-event sentence; the Privacy Policy keeps 2026-12-01.1), and
 * the one place it is written in code and tests. If the release slips past midnight UTC, change it here to the day it
 * ships, as "<that date>.1"; then change the date and id the pinned tests and `e2e/privacy-pages.spec.ts` expect the page
 * to print, and, since the previous Terms would then not be replaced the same day, `replacedSameDay` on the previous Terms
 * in `client/src/components/site/LegalVersionNotes.tsx` and the list its test and the e2e spec expect.
 */
export const NO_CHARGE_TERMS_VERSION = "2026-12-01.2";
/**
 * The id of the 2026-12-08 Terms (the site section says "Free for sites and for deployment companies." where it said
 * "Free for sites."; the Privacy Policy keeps 2026-12-01.1), and the one place it is written in code and tests. If the
 * release slips past midnight UTC, change it here to the day it ships, as "<that date>.1"; then change the date and id the
 * pinned tests and `e2e/privacy-pages.spec.ts` expect the page to print ("December 8, 2026"), and the comment in
 * `client/src/components/site/LegalVersionNotes.tsx` and the list its test and the e2e spec expect that says when
 * 2026-12-01.2 was replaced.
 */
export const FREE_FOR_ALL_TERMS_VERSION = "2026-12-08.1";
/**
 * The id of the 2026-12-09 Terms and Privacy Policy (a company's record and statements on Blueprint, a deployment followed
 * on Blueprint, an offer drafted from a company's website, answers read from a site's words), and the one place it is
 * written in code and tests. If the release slips past midnight UTC, change it here to the day it ships, as
 * "<that date>.1"; then change the date and id the pinned tests and `e2e/privacy-pages.spec.ts` expect the pages to print
 * ("December 9, 2026"), the comments in `client/src/components/site/LegalVersionNotes.tsx` and the lists its test and the
 * e2e spec expect that say when 2026-12-08.1 and 2026-12-01.1 were replaced.
 */
export const DEPLOYMENT_RECORD_VERSION = "2026-12-09.1";
/**
 * The id of the 2026-12-15 Terms and Privacy Policy (the documents call the company Fullshift, "doing business as
 * Fullshift", and name the website "at tryblueprint.io or any address we move it to"; nothing else changes), and the one
 * place it is written in code and tests. If the release slips past midnight UTC, change it here to the day it ships, as
 * "<that date>.1"; then change the date the pinned tests and `e2e/privacy-pages.spec.ts` expect the pages to print
 * ("December 15, 2026"), the comments in `client/src/components/site/LegalVersionNotes.tsx` and the lists its test and the
 * e2e spec expect that say when 2026-12-09.1 was replaced.
 */
export const FULLSHIFT_NAME_VERSION = "2026-12-15.1";
/**
 * The id of the 2026-12-16 Terms (owner, 2026-12-16, "yes approve the terms sentence": the company section says that,
 * under the current offer statement, anyone who describes a job of a kind a company takes also sees its terms, before or
 * after they post it; the Privacy Policy keeps 2026-12-15.1), and the one place it is written in code and tests. If the
 * release slips past midnight UTC, change it here to the day it ships, as "<that date>.1"; then change the date the
 * pinned tests and `e2e/privacy-pages.spec.ts` expect the page to print ("December 16, 2026"), the comment in
 * `client/src/components/site/LegalVersionNotes.tsx` and the list its test and the e2e spec expect that say when
 * 2026-12-15.1 was replaced.
 */
export const RATES_BEFORE_POSTING_TERMS_VERSION = "2026-12-16.1";
/**
 * The id of the 2026-12-23 Privacy Policy (owner, 2026-12-22: website analytics and Meta advertising measurement start on
 * for visitors in the United States, who can turn them off; everyone else is still asked; the Terms keep 2026-12-16.1), and
 * the one place it is written in code and tests. If the release slips past midnight UTC, change it here to the day it
 * ships, as "<that date>.1"; then change the date in `MeasurementNotice.tsx`, the date
 * the pinned tests and `e2e/privacy-pages.spec.ts` expect the page to print ("December 23, 2026"), and the comment in
 * `client/src/components/site/LegalVersionNotes.tsx` that says when 2026-12-15.1 was replaced.
 */
export const US_MEASUREMENT_PRIVACY_VERSION = "2026-12-23.1";
/**
 * The id of the second 2026-12-23 Privacy Policy and of the Terms with it (owner, 2026-12-23: the company is legally renamed
 * Fullshift Robotics, Inc.; the documents name it and nothing else changes), and the one place it is written in code and
 * tests. If the release slips past midnight UTC, change it here to the day it ships, as "<that date>.1"; then change the
 * date and id the pinned tests and `e2e/privacy-pages.spec.ts` (`CURRENT`) expect the pages to print, and, since Privacy
 * 2026-12-23.1 would then not be replaced the same day, `replacedSameDay` on the previous Privacy Policy in
 * `client/src/components/site/LegalVersionNotes.tsx` and the lists its test expects.
 */
export const REGISTERED_NAME_VERSION = "2026-12-23.2";
/*
 * 2026-12-24 (owner: "collect approximate country, state and city with appropriate privacy disclosures", and, to send
 * fewer emails, stop promising one for every change). Terms and Privacy Policy 2027-01-02.1:
 * - "Cookies and similar technologies" gains one paragraph: while website analytics is on, the IP address gives the
 *   country, state and city of a visit, looked up on our own servers and kept with the visit record for 30 days without
 *   the address, and it also tells people from automated visits.
 * - "Changes to this policy" and Terms section 11 promise a notice on the website (`LegalUpdateBanner`) before a material
 *   change takes effect, in place of an email.
 * - Both documents stop describing a simulation as something we build (owner, 2026-12-24: "Switch simulation off", then, shown
 *   every changed sentence before and after, "Approve wording & email"). A video is for deployment companies to look at. The Privacy Policy says in one
 *   new row, "Simulations", what happened to footage used for one, how long a built one is kept and that a withdrawal removes
 *   it. Meta, World Labs and Vast.ai stay listed, only for simulations started before January 2, 2027. A site shares less and
 *   keeps every promise it had, and a company may still do with a simulation it saved what it could before.
 *   Added in place, before this version was released anywhere, so nobody accepted it without these words.
 * Nothing else changes. Published ahead, as on 2026-10-15: published on 2026-12-24, in force from January 2, 2027
 * (`legalEffectiveAtMs`, 08:00 UTC). Until then 2026-12-23.2 applies, the notice says so, and no place is collected
 * (`server/utils/visitOrigin.ts`).
 *
 * Email: the promise in force until January 2 covers these changes, so one last email to account holders is owed before
 * then, covering all three (owner: "One last email", its words and recipients approved 2026-12-24; notice id
 * `legal-2027-01-02-location-and-notices-v1`). No code sends it: a person runs `npm run email:account-notice`. Sent on
 * 2026-12-24.
 *
 * On January 2, with no deploy: the notice goes away and the pages say the new versions replaced 2026-12-23.2. What new
 * acceptances record does not change (the published versions, from the day they are published), nobody is asked to agree
 * again, and every version that counted still counts. (Since 2026-12-28 what this note says of January 2 holds only
 * for the Terms and for the place of a visit: Privacy 2026-12-28.1, PERSONAL_LINKS_PRIVACY_VERSION, is already in force.)
 *
 * Both chains move one place: the 2026-12-23.2 pages are frozen at `*Previous.tsx`, and every older page one slot down,
 * byte for byte, with `TermsPrimeval.tsx` (2026-11-12.1) and `PrivacyArchaic.tsx` (2026-11-12.2) the new last slots
 * before `*Earlier.tsx`. `provider-privacy.ts` follows the Privacy pages: the provider rows lose the simulation and permit
 * the same kinds of data (`AI_ROWS_2027_01_02`). The task context leaves
 * this version out, as it does 2026-12-23.1 (`websiteTaskContext.ts`). The Pipeline blurs a job whose version is dated
 * after tomorrow UTC, so until December 31 a job started under this version is blurred there: stricter, not looser.
 */
/**
 * The id of the first 2027-01-02 Privacy Policy (approximate location of a visit), and the one place
 * it is written in code and tests. It is also when the place of a visit starts to be collected, which is still so although
 * 2026-12-28.1 is now the published Privacy Policy. To move the date, change it
 * here; then the date in `MeasurementNotice.tsx` and `CookieConsent.tsx`, the date the Privacy Policy says simulations were
 * built before (and `AI_ROWS_2027_01_02`), and the dates the tests and `e2e/privacy-pages.spec.ts` expect the pages to print
 * ("January 2, 2027").
 */
export const VISIT_LOCATION_PRIVACY_VERSION = "2027-01-02.1";
/**
 * The id of the second 2027-01-02 Privacy Policy (owner, 2026-12-24: "Approve the new sentence"). In "Site footage", "A video
 * is optional and is for deployment companies to look at." becomes "A video on a posted job is optional and is for deployment
 * companies to look at.", because a video added to the check on the home page is never shown to a company
 * (`jobCheckVideo.ts`). Nothing else changes, and the Terms keep 2027-01-02.1: their sentence is already about a posted job.
 *
 * 2027-01-02.1 was public for a few hours and new acceptances recorded it, so its page is not edited: its text is frozen at
 * `client/src/pages/PrivacyAnnouncedLocation.tsx` (not routed). It never took effect, so 2026-12-23.2 stays the previous
 * version and no other page moves. Unlike 2026-11-25.1, it still counts, and nobody is asked again. It never took effect
 * either: PERSONAL_LINKS_PRIVACY_VERSION replaced it on 2026-12-28. Its text is frozen at
 * `client/src/pages/PrivacyAnnouncedVideo.tsx` (not routed), so this id does not move again.
 */
export const POSTED_VIDEO_PRIVACY_VERSION = "2027-01-02.2";
/**
 * The id of the 2026-12-28 Privacy Policy (owner, 2026-12-28: see who used an outreach link; in force the same day). It
 * adds what we record when a personal link we email is used, what we keep from a job check (owed since 2026-12-21), and it
 * corrects one sentence about advertising measurement. It takes effect the day it is published, replacing 2027-01-02.2
 * before that version took effect, and keeps everything that version said. 2026-12-23.2 stays the previous version and no
 * page moves a slot; the 2027-01-02.2 page is frozen at `client/src/pages/PrivacyAnnouncedVideo.tsx`. The Terms do not
 * change: 2027-01-02.1 still takes effect on January 2, so until then only the Terms are announced. Nobody is asked to
 * agree again. The page says how an approximate place is worked out, but none is collected before
 * VISIT_LOCATION_PRIVACY_VERSION's date (`server/utils/visitOrigin.ts`).
 */
export const PERSONAL_LINKS_PRIVACY_VERSION = "2026-12-28.1";
/** The id of the 2027-01-02 Terms: the same id and date as Privacy 2027-01-02.1. */
export const WEBSITE_NOTICE_TERMS_VERSION = VISIT_LOCATION_PRIVACY_VERSION;
/**
 * Owner, 2026-12-29: the website and contact addresses only. New forms use the addresses verified on fullshift.us.
 * Terms 2027-01-02.1 were announced and superseded before January 2. The new revision keeps that effective date.
 * Privacy 2026-12-28.1 was already in force. Both earlier texts and every prior acceptance remain on record.
 * The personal-link and visit-location dates, disclosure decisions and provider permissions do not move.
 */
export const CONTACT_TERMS_VERSION = "2027-01-02.3";
export const CONTACT_PRIVACY_VERSION = "2026-12-29.1";
export const TERMS_VERSION = CONTACT_TERMS_VERSION;
export const PRIVACY_VERSION = CONTACT_PRIVACY_VERSION;
/**
 * Published ahead on 2026-11-11 for November 25 and replaced before it took effect. Acceptances recorded under it keep
 * it; its text is frozen at `client/src/pages/TermsAnnounced.tsx` and `PrivacyAnnounced.tsx` (not routed). It no
 * longer counts as current.
 */
export const ANNOUNCED_SUPERSEDED_VERSION = "2026-11-25.1";

/**
 * The versions in force until TERMS_VERSION / PRIVACY_VERSION take effect.
 *
 * 2026-11-11 revision (owner: Blueprint filming visits retired): the visit
 * offer leaves the Terms and the Privacy Policy. Following the 2026-10-15
 * convention it is published ahead with a future effective date, so the
 * notice Terms section 12 promises can be given before it takes effect. The
 * date is a placeholder for the owner to confirm; no notice is sent by code.
 */
/** The Terms in force before 2027-01-02.1 are 2026-12-23.2. */
export const PREVIOUS_TERMS_VERSION = REGISTERED_NAME_VERSION;
/** The policy in force before the address change. Privacy 2026-12-23.2 is kept in PrivacyRegistered.tsx. */
export const PREVIOUS_PRIVACY_VERSION = PERSONAL_LINKS_PRIVACY_VERSION;
/** The Terms that were "previous" until 2027-01-02.1 (version 2026-12-16.1): kept byte for byte at
 * `client/src/pages/TermsOlder.tsx`, not routed. */
export const OLDER_TERMS_VERSION = RATES_BEFORE_POSTING_TERMS_VERSION;
/** The Privacy Policy that was "previous" until 2027-01-02.1 (version 2026-12-23.1): kept byte for byte at
 * `client/src/pages/PrivacyOlder.tsx`, not routed. */
export const OLDER_PRIVACY_VERSION = US_MEASUREMENT_PRIVACY_VERSION;
/** The Terms that were "older" until 2027-01-02.1 (version 2026-12-15.1): kept byte for byte at
 * `client/src/pages/TermsFormer.tsx`, not routed. */
export const FORMER_TERMS_VERSION = FULLSHIFT_NAME_VERSION;
/** The Privacy Policy that was "older" until 2027-01-02.1 (version 2026-12-15.1): kept byte for byte at
 * `client/src/pages/PrivacyFormer.tsx`, not routed. */
export const FORMER_PRIVACY_VERSION = FULLSHIFT_NAME_VERSION;
/** The Terms that were "former" until 2027-01-02.1 (version 2026-12-09.1): kept byte for byte at
 * `client/src/pages/TermsPrior.tsx`, not routed. */
export const PRIOR_TERMS_VERSION = DEPLOYMENT_RECORD_VERSION;
/** The Privacy Policy that was "former" until 2027-01-02.1 (version 2026-12-09.1): kept byte for byte at
 * `client/src/pages/PrivacyPrior.tsx`, not routed. */
export const PRIOR_PRIVACY_VERSION = DEPLOYMENT_RECORD_VERSION;
/** The Terms that were "prior" until 2027-01-02.1 (version 2026-12-08.1): kept byte for byte at
 * `client/src/pages/TermsPast.tsx`, not routed. */
export const PAST_TERMS_VERSION = FREE_FOR_ALL_TERMS_VERSION;
/** The Privacy Policy that was "prior" until 2027-01-02.1 (version 2026-12-01.1): kept byte for byte at
 * `client/src/pages/PrivacyPast.tsx`, not routed. */
export const PAST_PRIVACY_VERSION = MEET_WORDS_VERSION;
/** The Terms that were "past" until 2027-01-02.1 (version 2026-12-01.2): kept byte for byte at
 * `client/src/pages/TermsBygone.tsx`, not routed. */
export const BYGONE_TERMS_VERSION = NO_CHARGE_TERMS_VERSION;
/** The Privacy Policy that was "past" until 2027-01-02.1 (version 2026-11-29.1): kept byte for byte at
 * `client/src/pages/PrivacyBygone.tsx`, not routed. */
export const BYGONE_PRIVACY_VERSION = DESCRIBE_FIRST_VERSION;
/** The Terms that were "bygone" until 2027-01-02.1 (version 2026-12-01.1): kept byte for byte at
 * `client/src/pages/TermsLapsed.tsx`, not routed. */
export const LAPSED_TERMS_VERSION = MEET_WORDS_VERSION;
/** The Privacy Policy that was "bygone" until 2027-01-02.1 (version 2026-11-25.2): kept byte for byte at
 * `client/src/pages/PrivacyLapsed.tsx`, not routed. */
export const LAPSED_PRIVACY_VERSION = NO_TESTED_ANSWER_VERSION;
/** The Terms that were "lapsed" until 2027-01-02.1 (version 2026-11-29.1): kept byte for byte at
 * `client/src/pages/TermsExpired.tsx`, not routed. */
export const EXPIRED_TERMS_VERSION = DESCRIBE_FIRST_VERSION;
/** The Privacy Policy that was "lapsed" until 2027-01-02.1 (version 2026-11-23.2): kept byte for byte at
 * `client/src/pages/PrivacyExpired.tsx`, not routed. */
export const EXPIRED_PRIVACY_VERSION = COMPANY_APPLICATION_VERSION;
/** The Terms that were "expired" until 2027-01-02.1 (version 2026-11-25.2): kept byte for byte at
 * `client/src/pages/TermsRetired.tsx`, not routed. */
export const RETIRED_TERMS_VERSION = NO_TESTED_ANSWER_VERSION;
/** The Privacy Policy that was "expired" until 2027-01-02.1 (version 2026-11-23.1): kept byte for byte at
 * `client/src/pages/PrivacyRetired.tsx`, not routed. */
export const RETIRED_PRIVACY_VERSION = CITY_STATE_PRIVACY_VERSION;
/** The Terms that were "retired" until 2027-01-02.1 (version 2026-11-23.4): kept byte for byte at
 * `client/src/pages/TermsOutdated.tsx`, not routed. */
export const OUTDATED_TERMS_VERSION = LIBRARY_MODEL_TERMS_VERSION;
/** The Privacy Policy that was "retired" until 2027-01-02.1 (version 2026-11-21.1): kept byte for byte at
 * `client/src/pages/PrivacyOutdated.tsx`, not routed. */
export const OUTDATED_PRIVACY_VERSION = LAUNCH_COPY_VERSION;
/** The Terms that were "outdated" until 2027-01-02.1 (version 2026-11-23.3): kept byte for byte at
 * `client/src/pages/TermsObsolete.tsx`, not routed. */
export const OBSOLETE_TERMS_VERSION = COMPANY_ESTIMATE_TERMS_VERSION;
/** The Privacy Policy that was "outdated" until 2027-01-02.1 (version 2026-11-19.1): kept byte for byte at
 * `client/src/pages/PrivacyObsolete.tsx`, not routed. */
export const OBSOLETE_PRIVACY_VERSION = NO_EARLY_TRIAL_VERSION;
/** The Terms that were "obsolete" until 2027-01-02.1 (version 2026-11-23.2): kept byte for byte at
 * `client/src/pages/TermsDefunct.tsx`, not routed. */
export const DEFUNCT_TERMS_VERSION = COMPANY_APPLICATION_VERSION;
/** The Privacy Policy that was "obsolete" until 2027-01-02.1 (version 2026-11-17.1): kept byte for byte at
 * `client/src/pages/PrivacyDefunct.tsx`, not routed. */
export const DEFUNCT_PRIVACY_VERSION = NO_FACE_BLUR_VERSION;
/** The Terms that were "defunct" until 2027-01-02.1 (version 2026-11-21.1): kept byte for byte at
 * `client/src/pages/TermsOutmoded.tsx`, not routed. */
export const OUTMODED_TERMS_VERSION = LAUNCH_COPY_VERSION;
/** The Privacy Policy that was "defunct" until 2027-01-02.1 (version 2026-11-13.1): kept byte for byte at
 * `client/src/pages/PrivacyOutmoded.tsx`, not routed. */
export const OUTMODED_PRIVACY_VERSION = "2026-11-13.1";
/** The Terms that were "outmoded" until 2027-01-02.1 (version 2026-11-19.1): kept byte for byte at
 * `client/src/pages/TermsArchaic.tsx`, not routed. */
export const ARCHAIC_TERMS_VERSION = NO_EARLY_TRIAL_VERSION;
/** The Terms that were "archaic" until 2027-01-02.1 (version 2026-11-17.1): kept byte for byte at
 * `client/src/pages/TermsAntiquated.tsx`, not routed. */
export const ANTIQUATED_TERMS_VERSION = NO_FACE_BLUR_VERSION;
/** The Terms that were "antiquated" until 2027-01-02.1 (version 2026-11-12.2): kept byte for byte at
 * `client/src/pages/TermsAncient.tsx`, not routed. */
export const ANCIENT_TERMS_VERSION = "2026-11-12.2";
/** The Terms that were "ancient" until 2027-01-02.1 (version 2026-11-12.1): kept byte for byte at
 * `client/src/pages/TermsPrimeval.tsx`, not routed. */
export const PRIMEVAL_TERMS_VERSION = "2026-11-12.1";
/** The Privacy Policy that was "outmoded" until 2027-01-02.1 (version 2026-11-12.2): kept byte for byte at
 * `client/src/pages/PrivacyArchaic.tsx`, not routed. The `PrivacyArchaic.tsx` slot sits between
 * `PrivacyOutmoded.tsx` and `PrivacyEarlier.tsx`, named after the Terms slot. */
export const ARCHAIC_PRIVACY_VERSION = "2026-11-12.2";
/** The Privacy Policy that was "previous" until 2026-11-13.1: kept byte for byte at `client/src/pages/PrivacyEarlier.tsx`, not routed. */
export const EARLIER_PRIVACY_VERSION = "2026-11-02.1";
/** The Terms that were "previous" until 2026-11-12.2: kept byte for byte at `client/src/pages/TermsEarlier.tsx`, not routed. */
export const EARLIER_TERMS_VERSION = "2026-11-02.1";

/**
 * SHA-256 of each legal page's source file, pinned to the version above it. A change to a page's text needs a new
 * version approved by the owner; `client/tests/legalPages.pinned.test.ts` fails on any byte change until both the
 * version and this digest are updated together.
 */
export const LEGAL_PAGE_DIGESTS = {
  "client/src/pages/TermsAnnouncedWebsite.tsx": { version: WEBSITE_NOTICE_TERMS_VERSION, sha256: "d859db3795cb15c8ce454ae953fb4cd26c5c44f1767f1217b974fb357a4e2e2c" },
  "client/src/pages/PrivacyRegistered.tsx": { version: REGISTERED_NAME_VERSION, sha256: "401002005ac36838292b00c225fb8264161aaaf54c62572fb411fe0bca4ed4de" },
  "client/src/pages/Terms.tsx": { version: TERMS_VERSION, sha256: "74483305674b3f07a22d64ad84e490a629dfb6853ffcba4a485dacb8179870aa" },
  "client/src/pages/Privacy.tsx": { version: PRIVACY_VERSION, sha256: "1f92c991ec92c11a45f6634c90c534ee110bc4dcd76736dd832d297f4588fbd3" },
  "client/src/pages/TermsAnnounced.tsx": { version: ANNOUNCED_SUPERSEDED_VERSION, sha256: "2a56699800d45d0ce2d63598021799a7abbc3027612b1cdfaaf9c0c98cf2cd97" },
  "client/src/pages/PrivacyAnnounced.tsx": { version: ANNOUNCED_SUPERSEDED_VERSION, sha256: "ae47ecfdb9bbf404ac0d070c02816d2a99f7d4460616e8b06435fbbcb3f115f9" },
  "client/src/pages/PrivacyAnnouncedLocation.tsx": { version: VISIT_LOCATION_PRIVACY_VERSION, sha256: "da50b720f6b618a7cf6d8a6e01ce20679047d38dc432229f77866af30b161015" },
  "client/src/pages/PrivacyAnnouncedVideo.tsx": { version: POSTED_VIDEO_PRIVACY_VERSION, sha256: "f2ed79bbf90f08b064c28e2d2b29264486d062b13be2200bf1b90033cada4b0d" },
  "client/src/pages/TermsPrevious.tsx": { version: PREVIOUS_TERMS_VERSION, sha256: "4897106c350fc4c4a963a4b7d2f5ae3c0a1d42da2720083844609324a04f60a8" },
  "client/src/pages/TermsOlder.tsx": { version: OLDER_TERMS_VERSION, sha256: "fc42d157a5be8142e15f545a424ebc02c027aaeba310abfd0e0e1476d74c40c9" },
  "client/src/pages/TermsFormer.tsx": { version: FORMER_TERMS_VERSION, sha256: "add04a6b2f97dc64b91ce39fa5350be06a04252a15fc40e0584d7a998697bda1" },
  "client/src/pages/TermsPrior.tsx": { version: PRIOR_TERMS_VERSION, sha256: "2866ccf696178f81ccfc3f6acfd50f2ebc7c96217c2fa7e70196623940adee89" },
  "client/src/pages/TermsPast.tsx": { version: PAST_TERMS_VERSION, sha256: "7028bb3943c775f540c4612767f05433e2f8999416d40f8f117ba160838e33a1" },
  "client/src/pages/TermsBygone.tsx": { version: BYGONE_TERMS_VERSION, sha256: "776b8f9b0f79a72c28efc639c98719b4b6dc08b21357eddb301aed3ae7bdbad6" },
  "client/src/pages/TermsLapsed.tsx": { version: LAPSED_TERMS_VERSION, sha256: "cc8e5af239a68fd6c2588bc6b1d23b9a9e2b51e5e8e87818532cd363bca95e65" },
  "client/src/pages/TermsExpired.tsx": { version: EXPIRED_TERMS_VERSION, sha256: "b4d3060cf5923fd81e6926f6c59fda95bbebc50604ecd1a778707f91e5dce969" },
  "client/src/pages/TermsRetired.tsx": { version: RETIRED_TERMS_VERSION, sha256: "1151d1e951e682dc66e72ebbdf6fed110811998345ecee0b1eac14dfc108b27b" },
  "client/src/pages/TermsOutdated.tsx": { version: OUTDATED_TERMS_VERSION, sha256: "0b1354dee41a50061742c523651afe6b6ce29ba517a24ae6c1da773ad3d7a2cb" },
  "client/src/pages/TermsObsolete.tsx": { version: OBSOLETE_TERMS_VERSION, sha256: "a95e0acdbc1904fa35ccf991a432a3202e854a374050d183fb1ba7f43628c1d1" },
  "client/src/pages/TermsDefunct.tsx": { version: DEFUNCT_TERMS_VERSION, sha256: "546909384564aa1bc1a0aee7a56abc63fa347f1a7fc2ed00b2e7e7cd0a870b4b" },
  "client/src/pages/TermsOutmoded.tsx": { version: OUTMODED_TERMS_VERSION, sha256: "c34a330db07e8bebb525d5459a3eb86fb01b49e90a0af65b64e4f5b403bfe4dd" },
  "client/src/pages/TermsArchaic.tsx": { version: ARCHAIC_TERMS_VERSION, sha256: "9febe464cf76b6e77b03c72c6f48464c1611dcfb35203d54e600b09d42ad1771" },
  "client/src/pages/TermsAntiquated.tsx": { version: ANTIQUATED_TERMS_VERSION, sha256: "cb7276aa54fa2044a391900ce89ac1a23c64a0a088bbc7b2de4104390d6135c9" },
  "client/src/pages/TermsAncient.tsx": { version: ANCIENT_TERMS_VERSION, sha256: "6370c9c16803d758afa2348c619f300747ee20e66fb420ff5cd88fd29256b231" },
  "client/src/pages/TermsPrimeval.tsx": { version: PRIMEVAL_TERMS_VERSION, sha256: "ccb2fb154ddab8e8c052c5870ca13084e461d4f2815c2eb8c7f5454ffbc12f27" },
  "client/src/pages/TermsEarlier.tsx": { version: EARLIER_TERMS_VERSION, sha256: "37a4885464a275f5236ed3dd0edee9b148bbeea9bdc80b6ab7f7b9a4dfb8d7bb" },
  "client/src/pages/PrivacyPrevious.tsx": { version: PREVIOUS_PRIVACY_VERSION, sha256: "35fe64918aa19ed9a070915886c93791051917d6db85a935156f02e09e00d143" },
  "client/src/pages/PrivacyOlder.tsx": { version: OLDER_PRIVACY_VERSION, sha256: "e2f8b4b705c5d99d2825da3567fbf8da24cb1141f9aedae7f95719bf67b20213" },
  "client/src/pages/PrivacyFormer.tsx": { version: FORMER_PRIVACY_VERSION, sha256: "91c17cb93ffc24246025f7a8371db0682b29c3f91fcd2d9c07a8df825bdd50ef" },
  "client/src/pages/PrivacyPrior.tsx": { version: PRIOR_PRIVACY_VERSION, sha256: "76e7530988918b0e74239ee6d3be41d2704ed8f1173c73c9ec28d3bf311db3c1" },
  "client/src/pages/PrivacyPast.tsx": { version: PAST_PRIVACY_VERSION, sha256: "972eb16c4d43b3c9df38bf693e71688e7c7c59bb09febf141492ac6ff4f598c0" },
  "client/src/pages/PrivacyBygone.tsx": { version: BYGONE_PRIVACY_VERSION, sha256: "d62b61b733fc57316972b8992f82db981d9fc94b822c9796e9ccdd56f2d91dd2" },
  "client/src/pages/PrivacyLapsed.tsx": { version: LAPSED_PRIVACY_VERSION, sha256: "2af4424c001d4f94b883ff40e630009c4ad3ed576d6eeb1a3fca451ad77c4ea1" },
  "client/src/pages/PrivacyExpired.tsx": { version: EXPIRED_PRIVACY_VERSION, sha256: "e07d8b3459933c9914f35b03d8bd95c8177296227a50c3038fe5d837ebaac4b9" },
  "client/src/pages/PrivacyRetired.tsx": { version: RETIRED_PRIVACY_VERSION, sha256: "8ee31f21a7e98349814556e889de7f610114df60b3c06cbffa128cc274b784b4" },
  "client/src/pages/PrivacyOutdated.tsx": { version: OUTDATED_PRIVACY_VERSION, sha256: "ffda6e2de60e1a97f79321a688482a477bc4c01ff2c3c0923698b350e7917e93" },
  "client/src/pages/PrivacyObsolete.tsx": { version: OBSOLETE_PRIVACY_VERSION, sha256: "4bea76fcde690b85752bd60bf7396a270d369921e698dab056b683d561922ccf" },
  "client/src/pages/PrivacyDefunct.tsx": { version: DEFUNCT_PRIVACY_VERSION, sha256: "dd1cf7021b9bcd521dd82d75051649d6a1ec176580d74f22b3870cb9de8db229" },
  "client/src/pages/PrivacyOutmoded.tsx": { version: OUTMODED_PRIVACY_VERSION, sha256: "cc64b063dc906beb69ba2e7ddcdd02cadaf2e27e86c0b59157478cc038eb8099" },
  "client/src/pages/PrivacyArchaic.tsx": { version: ARCHAIC_PRIVACY_VERSION, sha256: "c2a859cb17b3b54629e4b88545a3c950e842f85c4a52d0a2652943fe749e895f" },
  "client/src/pages/PrivacyEarlier.tsx": { version: EARLIER_PRIVACY_VERSION, sha256: "cad7fcac5cc1ec468ab74471a13a5e61a208b697deafd97b4039f01ab38eab3c" },
} as const;
/** The versions the digests above were recorded against; a version bump without a new digest fails the same test. */
export const LEGAL_PAGE_DIGEST_VERSIONS = {
  terms: "2027-01-02.3", privacy: "2026-12-29.1", previousTerms: "2026-12-23.2", previousPrivacy: "2026-12-28.1",
  announcedWebsiteTerms: "2027-01-02.1", registeredPrivacy: "2026-12-23.2",
  olderTerms: "2026-12-16.1", olderPrivacy: "2026-12-23.1", formerTerms: "2026-12-15.1", formerPrivacy: "2026-12-15.1",
  priorTerms: "2026-12-09.1", priorPrivacy: "2026-12-09.1", pastTerms: "2026-12-08.1", pastPrivacy: "2026-12-01.1",
  bygoneTerms: "2026-12-01.2", bygonePrivacy: "2026-11-29.1", lapsedTerms: "2026-12-01.1", lapsedPrivacy: "2026-11-25.2",
  expiredTerms: "2026-11-29.1", expiredPrivacy: "2026-11-23.2", retiredTerms: "2026-11-25.2", retiredPrivacy: "2026-11-23.1",
  outdatedTerms: "2026-11-23.4", outdatedPrivacy: "2026-11-21.1", obsoleteTerms: "2026-11-23.3", obsoletePrivacy: "2026-11-19.1",
  defunctTerms: "2026-11-23.2", defunctPrivacy: "2026-11-17.1", outmodedTerms: "2026-11-21.1", outmodedPrivacy: "2026-11-13.1",
  archaicTerms: "2026-11-19.1", antiquatedTerms: "2026-11-17.1", ancientTerms: "2026-11-12.2", primevalTerms: "2026-11-12.1", archaicPrivacy: "2026-11-12.2", announced: "2026-11-25.1", announcedLocationPrivacy: "2027-01-02.1", announcedVideoPrivacy: "2027-01-02.2",
  earlierTerms: "2026-11-02.1", earlierPrivacy: "2026-11-02.1",
} as const;

/**
 * The date printed from a version. The pages print their effective date
 * from the same constant acceptance records, so the date a visitor reads is
 * always the version they accept.
 */
export function legalEffectiveDate(version: string): string {
  return new Date(legalEffectiveAtMs(version)).toLocaleDateString("en-US", {
    year: "numeric", month: "long", day: "numeric", timeZone: "UTC",
  });
}

/**
 * When a version takes effect: 08:00 UTC on its date, which is midnight Pacific
 * standard time, so the switch is never early anywhere in the continental US.
 */
export function legalEffectiveAtMs(version: string): number {
  const [year, month, day] = version.split("-").map(Number);
  return Date.UTC(year, month - 1, day, 8);
}

/** True while the published Terms or Privacy Policy are announced but not yet in force. */
export function legalUpdatePending(nowMs = Date.now()): boolean {
  return nowMs < Math.max(legalEffectiveAtMs(TERMS_VERSION), legalEffectiveAtMs(PRIVACY_VERSION));
}

export const TERMS_URL = "/terms";
export const PRIVACY_URL = "/privacy";
export const PREVIOUS_TERMS_URL = "/terms/previous";
export const PREVIOUS_PRIVACY_URL = "/privacy/previous";

export interface LegalAcceptanceRecord<TAcceptedAt = unknown> {
  accepted_terms: boolean;
  terms_version: string;
  privacy_version: string;
  terms_url: string;
  privacy_url: string;
  accepted_at: TAcceptedAt;
  accepted_from_ip_hash: string | null;
}

/**
 * Whether an accepted Terms/Privacy pair still counts. New acceptances record
 * the published versions (the signer has seen their date). While an update is
 * announced but not yet in force, an acceptance of the versions in force also
 * counts, so nobody is asked to accept documents early.
 */
/**
 * For a Privacy Policy version, the earlier versions whose acceptance, recorded beside the current Terms, still
 * counts. An earlier version may be listed ONLY when the newer version changes nothing for existing accounts: its
 * changes concern only jobs started and requests sent from then on, so nobody needs to agree again (2026-11-13.1
 * replaced 2026-11-12.2 that way). Keyed by the version that decided it. A new PRIVACY_VERSION with no entry here keeps
 * counting what counted for PREVIOUS_PRIVACY_VERSION (audit G-13), unless it is listed in `LEGAL_VERSIONS_THAT_ASK_AGAIN`;
 * `client/tests/legalAcceptance.privacy-current.test.ts` pins the result.
 */
const EARLIER_PRIVACY_VERSIONS_STILL_COUNTING: Readonly<Record<string, readonly string[]>> = {
  "2026-11-13.1": ["2026-11-12.2"],
  // 2026-11-17.1 changes only what happens to jobs started under it (no face blurring); every version that counted
  // beside the current Terms before it still counts (owner, 2026-11-17: earlier acceptances keep counting).
  [NO_FACE_BLUR_VERSION]: ["2026-11-13.1", "2026-11-12.2"],
  // 2026-11-19.1 only narrows (no early trial: one use and one shared item fewer); every version that counted beside
  // the current Terms before it still counts, and nobody is asked again.
  [NO_EARLY_TRIAL_VERSION]: [NO_FACE_BLUR_VERSION, "2026-11-13.1", "2026-11-12.2"],
  // 2026-11-21.1 corrects the policy to what the Service already does and asks nothing new (owner, 2026-11-21); every
  // version that counted beside the current Terms before it still counts, and nobody is asked again.
  [LAUNCH_COPY_VERSION]: [NO_EARLY_TRIAL_VERSION, NO_FACE_BLUR_VERSION, "2026-11-13.1", "2026-11-12.2"],
  // 2026-11-23.1 changes one sentence, about what a company sees of a job started under it (owner, 2026-11-23); every
  // version that counted beside the current Terms before it still counts, and nobody is asked again.
  [CITY_STATE_PRIVACY_VERSION]: [LAUNCH_COPY_VERSION, NO_EARLY_TRIAL_VERSION, NO_FACE_BLUR_VERSION, "2026-11-13.1", "2026-11-12.2"],
  // 2026-11-23.2 says what a site sees of an answer given under the answer line `company-response-2026-11-23` (a
  // company's name and website) and that a site accepts a company (owner, 2026-11-23); the line, not the policy, lets the
  // name reach a site, so every version that counted beside the current Terms before it still counts, and nobody is
  // asked again.
  [COMPANY_APPLICATION_VERSION]: [CITY_STATE_PRIVACY_VERSION, LAUNCH_COPY_VERSION, NO_EARLY_TRIAL_VERSION, NO_FACE_BLUR_VERSION,
    "2026-11-13.1", "2026-11-12.2"],
  // 2026-11-25.2 only narrows (owner, 2026-11-25): our first look is no longer among what a company receives, and a
  // company is offered no tested answer. Every version that counted beside the current Terms before it still counts,
  // and nobody is asked again.
  [NO_TESTED_ANSWER_VERSION]: [COMPANY_APPLICATION_VERSION, CITY_STATE_PRIVACY_VERSION, LAUNCH_COPY_VERSION, NO_EARLY_TRIAL_VERSION,
    NO_FACE_BLUR_VERSION, "2026-11-13.1", "2026-11-12.2"],
  // 2026-11-29.1 says what is live (owner, 2026-11-29: "update the terms and privacy to match what's live"). A job keeps
  // the Privacy version it was started under, and the new steps rest on the statements that took their agreement
  // (description authority 2026-11-29.v7, the offer statements, the introduction sentence). By default every version
  // that counted beside the current Terms before it still counts, and nobody is asked again; the facts for deciding
  // otherwise are in the 2026-11-29 note above.
  [DESCRIBE_FIRST_VERSION]: [NO_TESTED_ANSWER_VERSION, COMPANY_APPLICATION_VERSION, CITY_STATE_PRIVACY_VERSION, LAUNCH_COPY_VERSION,
    NO_EARLY_TRIAL_VERSION, NO_FACE_BLUR_VERSION, "2026-11-13.1", "2026-11-12.2"],
  // 2026-12-01.1 says "agree to meet" for an introduction, with the same meaning, and names one new use: reading the
  // public website at a site's work email's domain, kept with Blueprint (owner, 2026-12-01: "go with recs"). It asks
  // nothing new of an account. Every version that counted beside the current Terms before it still counts, and nobody is
  // asked again, as for 2026-11-25.2 and 2026-11-29.1 (the 2026-12-01 note above).
  [MEET_WORDS_VERSION]: [DESCRIBE_FIRST_VERSION, NO_TESTED_ANSWER_VERSION, COMPANY_APPLICATION_VERSION, CITY_STATE_PRIVACY_VERSION,
    LAUNCH_COPY_VERSION, NO_EARLY_TRIAL_VERSION, NO_FACE_BLUR_VERSION, "2026-11-13.1", "2026-11-12.2"],
  // 2026-12-09.1 says what a company's record on Blueprint shows, what we keep of a deployment agreed on Blueprint, and two
  // AI readings: an offer drafted from a company's website and answers read from a site's words (owner, 2026-12-09). A job
  // keeps the Privacy version it was started under, and what it describes for a company rests on a press the company
  // makes afterwards (the offer statement, its own statements, its final-terms press). Every version that counted beside
  // the current Terms before it still counts, and nobody is asked again (the 2026-12-09 note above).
  [DEPLOYMENT_RECORD_VERSION]: [MEET_WORDS_VERSION, DESCRIBE_FIRST_VERSION, NO_TESTED_ANSWER_VERSION, COMPANY_APPLICATION_VERSION,
    CITY_STATE_PRIVACY_VERSION, LAUNCH_COPY_VERSION, NO_EARLY_TRIAL_VERSION, NO_FACE_BLUR_VERSION, "2026-11-13.1", "2026-11-12.2"],
  // 2026-12-15.1 is a change of name only: the documents call the company Fullshift, "doing business as Fullshift", and
  // name the website "at tryblueprint.io or any address we move it to" (owner, 2026-12-15). Nothing a person agreed to
  // changes, so every version that counted beside the current Terms before it still counts, and nobody is asked again.
  [FULLSHIFT_NAME_VERSION]: [DEPLOYMENT_RECORD_VERSION, MEET_WORDS_VERSION, DESCRIBE_FIRST_VERSION, NO_TESTED_ANSWER_VERSION,
    COMPANY_APPLICATION_VERSION, CITY_STATE_PRIVACY_VERSION, LAUNCH_COPY_VERSION, NO_EARLY_TRIAL_VERSION, NO_FACE_BLUR_VERSION,
    "2026-11-13.1", "2026-11-12.2"],
  // 2026-12-23.1 says that website analytics and Meta advertising measurement start on for a visitor in the United States
  // (owner, 2026-12-22). It is about our public pages: it changes nothing we do with an account, a job or footage, and
  // measurement never rests on an acceptance. Every version that counted beside the current Terms before it still counts,
  // and nobody is asked again.
  [US_MEASUREMENT_PRIVACY_VERSION]: [FULLSHIFT_NAME_VERSION, DEPLOYMENT_RECORD_VERSION, MEET_WORDS_VERSION, DESCRIBE_FIRST_VERSION,
    NO_TESTED_ANSWER_VERSION, COMPANY_APPLICATION_VERSION, CITY_STATE_PRIVACY_VERSION, LAUNCH_COPY_VERSION, NO_EARLY_TRIAL_VERSION,
    NO_FACE_BLUR_VERSION, "2026-11-13.1", "2026-11-12.2"],
  // 2026-12-23.2 names the company Fullshift Robotics, Inc., its registered name since it was legally renamed (owner,
  // 2026-12-23), and changes nothing else. The company is the same one: every version that counted beside the current Terms
  // before it still counts, and nobody is asked again.
  [REGISTERED_NAME_VERSION]: [US_MEASUREMENT_PRIVACY_VERSION, FULLSHIFT_NAME_VERSION, DEPLOYMENT_RECORD_VERSION, MEET_WORDS_VERSION,
    DESCRIBE_FIRST_VERSION, NO_TESTED_ANSWER_VERSION, COMPANY_APPLICATION_VERSION, CITY_STATE_PRIVACY_VERSION, LAUNCH_COPY_VERSION,
    NO_EARLY_TRIAL_VERSION, NO_FACE_BLUR_VERSION, "2026-11-13.1", "2026-11-12.2"],
  // 2027-01-02.1 says that an approximate place is worked out from a website visit's IP address (owner, 2026-12-24), which
  // rests on the visitor's own analytics choice, never on an acceptance, and that we no longer build simulations from footage
  // (owner, 2026-12-24), so footage is used for less and reaches fewer providers than a site agreed to. Every version that
  // counted beside the current Terms before it still counts, and nobody is asked again.
  [VISIT_LOCATION_PRIVACY_VERSION]: [REGISTERED_NAME_VERSION, US_MEASUREMENT_PRIVACY_VERSION, FULLSHIFT_NAME_VERSION,
    DEPLOYMENT_RECORD_VERSION, MEET_WORDS_VERSION, DESCRIBE_FIRST_VERSION, NO_TESTED_ANSWER_VERSION, COMPANY_APPLICATION_VERSION,
    CITY_STATE_PRIVACY_VERSION, LAUNCH_COPY_VERSION, NO_EARLY_TRIAL_VERSION, NO_FACE_BLUR_VERSION, "2026-11-13.1", "2026-11-12.2"],
  // 2027-01-02.2 says in one sentence that the video companies look at is one on a posted job (owner, 2026-12-24: "Approve the
  // new sentence"): what we do does not change. Every version that counted beside the current Terms before it still counts,
  // 2027-01-02.1 included, and nobody is asked again.
  [POSTED_VIDEO_PRIVACY_VERSION]: [VISIT_LOCATION_PRIVACY_VERSION, REGISTERED_NAME_VERSION, US_MEASUREMENT_PRIVACY_VERSION,
    FULLSHIFT_NAME_VERSION, DEPLOYMENT_RECORD_VERSION, MEET_WORDS_VERSION, DESCRIBE_FIRST_VERSION, NO_TESTED_ANSWER_VERSION,
    COMPANY_APPLICATION_VERSION, CITY_STATE_PRIVACY_VERSION, LAUNCH_COPY_VERSION, NO_EARLY_TRIAL_VERSION, NO_FACE_BLUR_VERSION,
    "2026-11-13.1", "2026-11-12.2"],
  // 2026-12-28.1 says what we record when a personal link we email is used and what a job check keeps (owner, 2026-12-28).
  // It is about our website and our own outreach: it changes nothing a deployment company may do with a job, and recording
  // a link's use rests on the visitor's own analytics choice, never on an acceptance. Every version that counted beside the
  // current Terms before it still counts, 2027-01-02.1 and 2027-01-02.2 included, and nobody is asked again.
  [PERSONAL_LINKS_PRIVACY_VERSION]: [POSTED_VIDEO_PRIVACY_VERSION, VISIT_LOCATION_PRIVACY_VERSION, REGISTERED_NAME_VERSION,
    US_MEASUREMENT_PRIVACY_VERSION, FULLSHIFT_NAME_VERSION, DEPLOYMENT_RECORD_VERSION, MEET_WORDS_VERSION, DESCRIBE_FIRST_VERSION,
    NO_TESTED_ANSWER_VERSION, COMPANY_APPLICATION_VERSION, CITY_STATE_PRIVACY_VERSION, LAUNCH_COPY_VERSION, NO_EARLY_TRIAL_VERSION,
    NO_FACE_BLUR_VERSION, "2026-11-13.1", "2026-11-12.2"],
  // A change of contact details keeps every previously accepted version.
  [CONTACT_PRIVACY_VERSION]: [PERSONAL_LINKS_PRIVACY_VERSION, POSTED_VIDEO_PRIVACY_VERSION, VISIT_LOCATION_PRIVACY_VERSION, REGISTERED_NAME_VERSION,
    US_MEASUREMENT_PRIVACY_VERSION, FULLSHIFT_NAME_VERSION, DEPLOYMENT_RECORD_VERSION, MEET_WORDS_VERSION, DESCRIBE_FIRST_VERSION,
    NO_TESTED_ANSWER_VERSION, COMPANY_APPLICATION_VERSION, CITY_STATE_PRIVACY_VERSION, LAUNCH_COPY_VERSION, NO_EARLY_TRIAL_VERSION,
    NO_FACE_BLUR_VERSION, "2026-11-13.1", "2026-11-12.2"],
};

/**
 * Terms or Privacy versions that ask everyone again (audit G-13, owner decision pending): an earlier acceptance does not
 * count for them. A version that changes what a deployment company may do with a job MUST be listed here, or its
 * acceptance would bind companies that never agreed to it. Any other new version keeps counting earlier acceptances.
 */
export const LEGAL_VERSIONS_THAT_ASK_AGAIN: ReadonlySet<string> = new Set<string>([]);

/**
 * The versions that count beside `version`: its own entry when one is written; else, unless it asks again, the
 * previous version and what counted for that one; else only itself.
 */
export function versionsStillCounting(version: string, previous: string,
  earlier: Readonly<Record<string, readonly string[]>>, asksAgain: ReadonlySet<string> = LEGAL_VERSIONS_THAT_ASK_AGAIN): Set<string> {
  const decided = earlier[version];
  if (decided) return new Set([version, ...decided]);
  if (asksAgain.has(version) || previous === version) return new Set([version]);
  return new Set([version, previous, ...(earlier[previous] ?? [])]);
}

export const PRIVACY_VERSIONS_CURRENT_WITH_TERMS: ReadonlySet<string> =
  versionsStillCounting(PRIVACY_VERSION, PREVIOUS_PRIVACY_VERSION, EARLIER_PRIVACY_VERSIONS_STILL_COUNTING);

/**
 * For a Terms version, the earlier Terms versions whose acceptance still counts. Until 2026-11-17.1 every Terms change
 * asked everyone again; an earlier version may be listed ONLY when the newer Terms change nothing for existing accounts
 * and deployment companies: their changes concern only jobs started from then on. Keyed by the version that decided it.
 * A new TERMS_VERSION with no entry here keeps counting what counted for PREVIOUS_TERMS_VERSION (audit G-13), unless it
 * is listed in `LEGAL_VERSIONS_THAT_ASK_AGAIN` (then everyone, deployment companies included, is asked again;
 * `server/utils/companyTerms.ts`); `client/tests/legalAcceptance.terms-current.test.ts` pins the result.
 */
const EARLIER_TERMS_VERSIONS_STILL_COUNTING: Readonly<Record<string, readonly string[]>> = {
  // 2026-11-17.1 changes only what happens to jobs started under it (no face blurring), so an account or a deployment
  // company that accepted 2026-11-12.2 keeps everything it had (owner, 2026-11-17: nobody is asked to accept again, and
  // no deployment company loses access). 2026-11-12.1 and older were already asked again and stay so.
  [NO_FACE_BLUR_VERSION]: ["2026-11-12.2"],
  // 2026-11-19.1 only narrows (no early trial), so every Terms version that counted before it still counts: no account
  // or deployment company is asked again, and none loses access.
  [NO_EARLY_TRIAL_VERSION]: [NO_FACE_BLUR_VERSION, "2026-11-12.2"],
  // 2026-11-21.1 corrects the Terms to what the Service already does and asks nothing new of an account or a deployment
  // company (owner, 2026-11-21), so every Terms version that counted before it still counts: nobody is asked again, and
  // no deployment company loses access.
  [LAUNCH_COPY_VERSION]: [NO_EARLY_TRIAL_VERSION, NO_FACE_BLUR_VERSION, "2026-11-12.2"],
  // 2026-11-23.2 says what a site sees of an answer given under the answer line `company-response-2026-11-23` and that a
  // site accepts a company (owner, 2026-11-23). It asks nothing new of an account or a deployment company: a company's
  // name reaches a site only under the line it answered under, not under the Terms. So every Terms version that counted
  // before it still counts: nobody is asked again, and no deployment company loses access.
  [COMPANY_APPLICATION_VERSION]: [LAUNCH_COPY_VERSION, NO_EARLY_TRIAL_VERSION, NO_FACE_BLUR_VERSION, "2026-11-12.2"],
  // 2026-11-23.3 says that an estimate a deployment company gives with its answer is its own, given before a site
  // visit, and not a quote (owner, 2026-11-23: "yes build it this way"). It asks nothing new of an account or a
  // deployment company: an estimate reaches a site only under the answer line it was given under
  // (`company-response-2026-11-23.2`), not under the Terms, as a company's name and reason already do. So every Terms
  // version that counted before it still counts: nobody is asked again, and no deployment company loses access.
  [COMPANY_ESTIMATE_TERMS_VERSION]: [COMPANY_APPLICATION_VERSION, LAUNCH_COPY_VERSION, NO_EARLY_TRIAL_VERSION, NO_FACE_BLUR_VERSION,
    "2026-11-12.2"],
  // 2026-11-23.4 says that a model in a simulation that comes from a public library stays under that library's license,
  // and that Blueprint does not own it and the Terms do not restrict it (owner, 2026-11-23). It only loosens: it asks
  // nothing new of an account or a deployment company and binds nobody to more than they agreed to. So every Terms
  // version that counted before it still counts: nobody is asked again, and no deployment company loses access.
  [LIBRARY_MODEL_TERMS_VERSION]: [COMPANY_ESTIMATE_TERMS_VERSION, COMPANY_APPLICATION_VERSION, LAUNCH_COPY_VERSION, NO_EARLY_TRIAL_VERSION,
    NO_FACE_BLUR_VERSION, "2026-11-12.2"],
  // 2026-11-25.2 says our first look stays with the site and a company answers Apply, Not a fit or Need more details
  // (owner, 2026-11-25). It only narrows: a company receives one item fewer and is offered two answers fewer, and a
  // stored "Tested it: can do" stays one a site can accept, as the Terms a company accepted said. It asks nothing new of
  // an account or a deployment company, so every Terms version that counted before it still counts: nobody is asked
  // again, and no deployment company loses access.
  [NO_TESTED_ANSWER_VERSION]: [LIBRARY_MODEL_TERMS_VERSION, COMPANY_ESTIMATE_TERMS_VERSION, COMPANY_APPLICATION_VERSION, LAUNCH_COPY_VERSION,
    NO_EARLY_TRIAL_VERSION, NO_FACE_BLUR_VERSION, "2026-11-12.2"],
  // 2026-11-29.1 says what is live (owner, 2026-11-29). It does not change what a deployment company may do with a job
  // (`COMPANY_USE_SENTENCE` stays word for word), and what it describes for a company rests on the statements the
  // company agreed to when it did it (the offer statements, its response line). By default every Terms version that
  // counted before it still counts: nobody is asked again, and no deployment company loses access. Whether to ask again
  // is the owner's decision (the 2026-11-29 note above).
  [DESCRIBE_FIRST_VERSION]: [NO_TESTED_ANSWER_VERSION, LIBRARY_MODEL_TERMS_VERSION, COMPANY_ESTIMATE_TERMS_VERSION, COMPANY_APPLICATION_VERSION,
    LAUNCH_COPY_VERSION, NO_EARLY_TRIAL_VERSION, NO_FACE_BLUR_VERSION, "2026-11-12.2"],
  // 2026-12-01.1 says "agree to meet" for an introduction, with the same meaning, parties, timing and promise (owner,
  // 2026-12-01: "go with recs"). It does not change what a deployment company may do with a job (`COMPANY_USE_SENTENCE`
  // stays word for word) and asks nothing new of an account or a deployment company, so every Terms version that counted
  // before it still counts: nobody is asked again, and no deployment company loses access.
  [MEET_WORDS_VERSION]: [DESCRIBE_FIRST_VERSION, NO_TESTED_ANSWER_VERSION, LIBRARY_MODEL_TERMS_VERSION, COMPANY_ESTIMATE_TERMS_VERSION,
    COMPANY_APPLICATION_VERSION, LAUNCH_COPY_VERSION, NO_EARLY_TRIAL_VERSION, NO_FACE_BLUR_VERSION, "2026-11-12.2"],
  // Terms 2026-12-01.2 say "Blueprint does not charge companies today, and no price has been set." in place of the
  // billable-event sentence and change nothing else (owner, 2026-12-01: "i approve"). It does not change what a
  // deployment company may do with a job and asks nothing new of an account or a deployment company, so every Terms
  // version that counted before it still counts: nobody is asked again, and no deployment company loses access.
  [NO_CHARGE_TERMS_VERSION]: [MEET_WORDS_VERSION, DESCRIBE_FIRST_VERSION, NO_TESTED_ANSWER_VERSION, LIBRARY_MODEL_TERMS_VERSION,
    COMPANY_ESTIMATE_TERMS_VERSION, COMPANY_APPLICATION_VERSION, LAUNCH_COPY_VERSION, NO_EARLY_TRIAL_VERSION, NO_FACE_BLUR_VERSION,
    "2026-11-12.2"],
  // Terms 2026-12-08.1 say "Free for sites and for deployment companies." where they said "Free for sites." and change
  // nothing else (owner, 2026-12-08: "yes update the terms too"). It does not change what a deployment company may do
  // with a job and asks nothing new of an account or a deployment company, so every Terms version that counted before
  // it still counts: nobody is asked again, and no deployment company loses access.
  [FREE_FOR_ALL_TERMS_VERSION]: [NO_CHARGE_TERMS_VERSION, MEET_WORDS_VERSION, DESCRIBE_FIRST_VERSION, NO_TESTED_ANSWER_VERSION,
    LIBRARY_MODEL_TERMS_VERSION, COMPANY_ESTIMATE_TERMS_VERSION, COMPANY_APPLICATION_VERSION, LAUNCH_COPY_VERSION,
    NO_EARLY_TRIAL_VERSION, NO_FACE_BLUR_VERSION, "2026-11-12.2"],
  // Terms 2026-12-09.1 list a company's record and its own statements, follow a deployment agreed on Blueprint, and offer
  // to draft a company's offer from its website (owner, 2026-12-09). It does not change what a deployment company may do
  // with a job (`COMPANY_USE_SENTENCE` stays word for word), and what it shows about a company rests on a press the
  // company makes afterwards. So every Terms version that counted before it still counts: nobody is asked again, and no
  // deployment company loses access.
  [DEPLOYMENT_RECORD_VERSION]: [FREE_FOR_ALL_TERMS_VERSION, NO_CHARGE_TERMS_VERSION, MEET_WORDS_VERSION, DESCRIBE_FIRST_VERSION,
    NO_TESTED_ANSWER_VERSION, LIBRARY_MODEL_TERMS_VERSION, COMPANY_ESTIMATE_TERMS_VERSION, COMPANY_APPLICATION_VERSION,
    LAUNCH_COPY_VERSION, NO_EARLY_TRIAL_VERSION, NO_FACE_BLUR_VERSION, "2026-11-12.2"],
  // Terms 2026-12-15.1 are a change of name only (owner, 2026-12-15): the documents call the company Fullshift, "doing
  // business as Fullshift". `COMPANY_USE_SENTENCE` stays word for word and nothing a company may do changes, so every
  // Terms version that counted before it still counts: nobody is asked again, and no deployment company loses access.
  [FULLSHIFT_NAME_VERSION]: [DEPLOYMENT_RECORD_VERSION, FREE_FOR_ALL_TERMS_VERSION, NO_CHARGE_TERMS_VERSION, MEET_WORDS_VERSION,
    DESCRIBE_FIRST_VERSION, NO_TESTED_ANSWER_VERSION, LIBRARY_MODEL_TERMS_VERSION, COMPANY_ESTIMATE_TERMS_VERSION,
    COMPANY_APPLICATION_VERSION, LAUNCH_COPY_VERSION, NO_EARLY_TRIAL_VERSION, NO_FACE_BLUR_VERSION, "2026-11-12.2"],
  // Terms 2026-12-16.1 change one sentence of the company section: under the current offer statement, anyone who
  // describes a job of a kind a company takes also sees its terms (owner, 2026-12-16, "yes approve the terms sentence").
  // `COMPANY_USE_SENTENCE` stays word for word and nothing a company may do with a job changes; the wider showing rests on
  // the offer statement the company presses itself. So every Terms version that counted before it still counts: nobody
  // is asked again, and no deployment company loses access.
  [RATES_BEFORE_POSTING_TERMS_VERSION]: [FULLSHIFT_NAME_VERSION, DEPLOYMENT_RECORD_VERSION, FREE_FOR_ALL_TERMS_VERSION,
    NO_CHARGE_TERMS_VERSION, MEET_WORDS_VERSION, DESCRIBE_FIRST_VERSION, NO_TESTED_ANSWER_VERSION, LIBRARY_MODEL_TERMS_VERSION,
    COMPANY_ESTIMATE_TERMS_VERSION, COMPANY_APPLICATION_VERSION, LAUNCH_COPY_VERSION, NO_EARLY_TRIAL_VERSION, NO_FACE_BLUR_VERSION,
    "2026-11-12.2"],
  // Terms 2026-12-23.2 name the company Fullshift Robotics, Inc., its registered name since it was legally renamed (owner,
  // 2026-12-23), and change nothing else: `COMPANY_USE_SENTENCE` and every other sentence stay word for word, and the party
  // is the same company. So every Terms version that counted before it still counts: nobody is asked again, and no
  // deployment company loses access.
  [REGISTERED_NAME_VERSION]: [RATES_BEFORE_POSTING_TERMS_VERSION, FULLSHIFT_NAME_VERSION, DEPLOYMENT_RECORD_VERSION,
    FREE_FOR_ALL_TERMS_VERSION, NO_CHARGE_TERMS_VERSION, MEET_WORDS_VERSION, DESCRIBE_FIRST_VERSION, NO_TESTED_ANSWER_VERSION,
    LIBRARY_MODEL_TERMS_VERSION, COMPANY_ESTIMATE_TERMS_VERSION, COMPANY_APPLICATION_VERSION, LAUNCH_COPY_VERSION,
    NO_EARLY_TRIAL_VERSION, NO_FACE_BLUR_VERSION, "2026-11-12.2"],
  // Terms 2027-01-02.1 replace the promise of an email before a material change with a notice on the website (owner,
  // 2026-12-24) and stop offering a simulation (owner, 2026-12-24). A job shares less; what a company may do with a job, and
  // with a simulation it saved earlier, does not change, and nothing new is asked of anyone, so every Terms version that
  // counted before it still counts: nobody is asked again, and no company loses access.
  [WEBSITE_NOTICE_TERMS_VERSION]: [REGISTERED_NAME_VERSION, RATES_BEFORE_POSTING_TERMS_VERSION, FULLSHIFT_NAME_VERSION,
    DEPLOYMENT_RECORD_VERSION, FREE_FOR_ALL_TERMS_VERSION, NO_CHARGE_TERMS_VERSION, MEET_WORDS_VERSION, DESCRIBE_FIRST_VERSION,
    NO_TESTED_ANSWER_VERSION, LIBRARY_MODEL_TERMS_VERSION, COMPANY_ESTIMATE_TERMS_VERSION, COMPANY_APPLICATION_VERSION,
    LAUNCH_COPY_VERSION, NO_EARLY_TRIAL_VERSION, NO_FACE_BLUR_VERSION, "2026-11-12.2"],
  // A change of contact details keeps every previously accepted version.
  [CONTACT_TERMS_VERSION]: [WEBSITE_NOTICE_TERMS_VERSION, REGISTERED_NAME_VERSION, RATES_BEFORE_POSTING_TERMS_VERSION, FULLSHIFT_NAME_VERSION,
    DEPLOYMENT_RECORD_VERSION, FREE_FOR_ALL_TERMS_VERSION, NO_CHARGE_TERMS_VERSION, MEET_WORDS_VERSION, DESCRIBE_FIRST_VERSION,
    NO_TESTED_ANSWER_VERSION, LIBRARY_MODEL_TERMS_VERSION, COMPANY_ESTIMATE_TERMS_VERSION, COMPANY_APPLICATION_VERSION,
    LAUNCH_COPY_VERSION, NO_EARLY_TRIAL_VERSION, NO_FACE_BLUR_VERSION, "2026-11-12.2"],
};
export const TERMS_VERSIONS_CURRENT: ReadonlySet<string> =
  versionsStillCounting(TERMS_VERSION, PREVIOUS_TERMS_VERSION, EARLIER_TERMS_VERSIONS_STILL_COUNTING);

export function acceptedVersionsAreCurrent(terms: unknown, privacy: unknown, nowMs = Date.now()): boolean {
  // Each document on its own: the current version counts; while a document's update is announced but not yet in
  // force, its previous version counts too, so nobody is asked to accept a document early.
  const termsCurrent = (typeof terms === "string" && TERMS_VERSIONS_CURRENT.has(terms))
    || (nowMs < legalEffectiveAtMs(TERMS_VERSION) && terms === PREVIOUS_TERMS_VERSION);
  const privacyCurrent = (typeof privacy === "string" && PRIVACY_VERSIONS_CURRENT_WITH_TERMS.has(privacy))
    || (nowMs < legalEffectiveAtMs(PRIVACY_VERSION) && privacy === PREVIOUS_PRIVACY_VERSION);
  return termsCurrent && privacyCurrent;
}

/** The Terms and Privacy versions a form showed when the person accepted. */
export type ShownLegalVersions = { terms_version: string; privacy_version: string };

/**
 * What a form that sends the versions it showed may record: those versions, exactly, when they still count as
 * current (`acceptedVersionsAreCurrent`); otherwise null, and the route refuses as it always has. A recorded version
 * is never rewritten to the current one: a page opened before a Privacy change records the Privacy version it showed.
 */
export function shownVersionsCount(terms: unknown, privacy: unknown, nowMs = Date.now()): ShownLegalVersions | null {
  return typeof terms === "string" && typeof privacy === "string" && pageShowedPair(terms, privacy)
    && acceptedVersionsAreCurrent(terms, privacy, nowMs) ? { terms_version: terms, privacy_version: privacy } : null;
}

/**
 * The Terms/Privacy pairs a page has shown together, most recent first: the current pair, and the pairs forms showed
 * before it that still count. A form records only one of these, so a hand-made request cannot record a pair no page
 * showed (for example Terms 2026-11-12.2, which promises the face blur, beside Privacy 2026-11-17.1, which ends it for
 * the job). A new version adds the pair forms showed until then.
 */
export const PAIRS_A_PAGE_SHOWED: readonly ShownLegalVersions[] = [
  { terms_version: TERMS_VERSION, privacy_version: PRIVACY_VERSION },
  // The last pair shown before the website and inboxes moved.
  { terms_version: WEBSITE_NOTICE_TERMS_VERSION, privacy_version: PERSONAL_LINKS_PRIVACY_VERSION },
  // Forms from Privacy 2027-01-02.2 until Privacy 2026-12-28.1.
  { terms_version: WEBSITE_NOTICE_TERMS_VERSION, privacy_version: POSTED_VIDEO_PRIVACY_VERSION },
  // Forms from 2027-01-02.1 until Privacy 2027-01-02.2.
  { terms_version: WEBSITE_NOTICE_TERMS_VERSION, privacy_version: VISIT_LOCATION_PRIVACY_VERSION },
  // Forms from 2026-12-23.2 until 2027-01-02.1.
  { terms_version: REGISTERED_NAME_VERSION, privacy_version: REGISTERED_NAME_VERSION },
  // Forms from Privacy 2026-12-23.1 until 2026-12-23.2.
  { terms_version: RATES_BEFORE_POSTING_TERMS_VERSION, privacy_version: US_MEASUREMENT_PRIVACY_VERSION },
  // Forms from Terms 2026-12-16.1 until Privacy 2026-12-23.1.
  { terms_version: RATES_BEFORE_POSTING_TERMS_VERSION, privacy_version: FULLSHIFT_NAME_VERSION },
  // Forms from 2026-12-15.1 until Terms 2026-12-16.1.
  { terms_version: FULLSHIFT_NAME_VERSION, privacy_version: FULLSHIFT_NAME_VERSION },
  // Forms from 2026-12-09.1 until 2026-12-15.1.
  { terms_version: DEPLOYMENT_RECORD_VERSION, privacy_version: DEPLOYMENT_RECORD_VERSION },
  // Forms from Terms 2026-12-08.1 until 2026-12-09.1.
  { terms_version: FREE_FOR_ALL_TERMS_VERSION, privacy_version: MEET_WORDS_VERSION },
  // Forms from Terms 2026-12-01.2 until Terms 2026-12-08.1.
  { terms_version: NO_CHARGE_TERMS_VERSION, privacy_version: MEET_WORDS_VERSION },
  // Forms from 2026-12-01.1 until Terms 2026-12-01.2.
  { terms_version: MEET_WORDS_VERSION, privacy_version: MEET_WORDS_VERSION },
  // Forms from 2026-11-29.1 until 2026-12-01.1.
  { terms_version: DESCRIBE_FIRST_VERSION, privacy_version: DESCRIBE_FIRST_VERSION },
  // Forms from 2026-11-25.2 until 2026-11-29.1.
  { terms_version: NO_TESTED_ANSWER_VERSION, privacy_version: NO_TESTED_ANSWER_VERSION },
  // Forms from Terms 2026-11-23.4 until 2026-11-25.2.
  { terms_version: LIBRARY_MODEL_TERMS_VERSION, privacy_version: COMPANY_APPLICATION_VERSION },
  // Forms from Terms 2026-11-23.3 until Terms 2026-11-23.4.
  { terms_version: COMPANY_ESTIMATE_TERMS_VERSION, privacy_version: COMPANY_APPLICATION_VERSION },
  // Forms from 2026-11-23.2 until Terms 2026-11-23.3.
  { terms_version: COMPANY_APPLICATION_VERSION, privacy_version: COMPANY_APPLICATION_VERSION },
  // Forms from Privacy 2026-11-23.1 until 2026-11-23.2.
  { terms_version: LAUNCH_COPY_VERSION, privacy_version: CITY_STATE_PRIVACY_VERSION },
  // Forms from 2026-11-21.1 until Privacy 2026-11-23.1.
  { terms_version: LAUNCH_COPY_VERSION, privacy_version: LAUNCH_COPY_VERSION },
  // Forms from 2026-11-19.1 until 2026-11-21.1.
  { terms_version: NO_EARLY_TRIAL_VERSION, privacy_version: NO_EARLY_TRIAL_VERSION },
  // Forms from 2026-11-17.1 until 2026-11-19.1.
  { terms_version: NO_FACE_BLUR_VERSION, privacy_version: NO_FACE_BLUR_VERSION },
  // Forms from Privacy 2026-11-13.1 until 2026-11-17.1.
  { terms_version: "2026-11-12.2", privacy_version: "2026-11-13.1" },
  // Forms from 2026-11-12.2 until Privacy 2026-11-13.1 (and every start form that sends no versions).
  { terms_version: "2026-11-12.2", privacy_version: "2026-11-12.2" },
];
function pageShowedPair(terms: string, privacy: string) {
  return PAIRS_A_PAGE_SHOWED.some(pair => pair.terms_version === terms && pair.privacy_version === privacy);
}

/**
 * The versions every site start form showed before forms sent the versions they show (before Privacy 2026-11-13.1).
 * A start form that sends none was opened before this release, so this is what its line showed.
 */
export const START_FORM_VERSIONS_BEFORE_SENT: ShownLegalVersions = { terms_version: "2026-11-12.2", privacy_version: "2026-11-12.2" };

/** Recognize a prior server-recorded acceptance of the current documents. */
export function isCurrentLegalAcceptance(value: unknown): value is LegalAcceptanceRecord {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return record.accepted_terms === true &&
    acceptedVersionsAreCurrent(record.terms_version, record.privacy_version) &&
    record.terms_url === TERMS_URL &&
    record.privacy_url === PRIVACY_URL &&
    record.accepted_at != null;
}

/**
 * Build the persisted acceptance record. The Terms/Privacy versions and the
 * document URLs are sourced from the server-side constants above (not from the
 * client payload), and `acceptedAt` is provided by the caller (a Firestore
 * server timestamp on the real write path, an ISO string on the dev fallback).
 */
export function buildLegalAcceptanceRecord<TAcceptedAt>(params: {
  acceptedAt: TAcceptedAt;
  acceptedFromIpHash?: string | null;
  /** The versions the person was shown, when the route knows them and `shownVersionsCount` accepted them. */
  shown?: ShownLegalVersions | null;
}): LegalAcceptanceRecord<TAcceptedAt> {
  return {
    accepted_terms: true,
    terms_version: params.shown?.terms_version ?? TERMS_VERSION,
    privacy_version: params.shown?.privacy_version ?? PRIVACY_VERSION,
    terms_url: TERMS_URL,
    privacy_url: PRIVACY_URL,
    accepted_at: params.acceptedAt,
    accepted_from_ip_hash: params.acceptedFromIpHash ?? null,
  };
}
