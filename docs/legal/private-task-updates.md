# Private task updates · draft for review

Exploration, a private request and a posted job are three separate actions. The draft permission
`task-updates-2026-12-16.draft1` is for local testing only. The published Privacy Policy and Terms stay unchanged.

## Proposed Privacy Policy wording

> **If you ask for task updates**
> You can read the examples and estimate your costs without giving us your email. Your calculator pay and
> calculations stay in your browser. If you post a job, the other numbers you edit go with the job.
>
> When you confirm a task and ask for email, we keep your email, the short description and kind of work,
> whether you used a suggestion, edited it or wrote your own, and any state or answers you give us.
> You can include a service price limit and its unit, a minimum number of good items per hour or a specific step.
> Leave names, contact details, pay and exact addresses out of your description and answers.
>
> We send a code to check your email. After you verify, designated Fullshift staff can review the work and
> your answers to decide whether new evidence or an offer is worth telling you about. We count verified
> requests internally to understand what would make the work worthwhile. Companies cannot see your request.
> It stays private and will never become a job or an introduction. We keep a record of your permission,
> when you gave it, verification and which updates we sent. We limit attempts to prevent abuse.
>
> A verification code expires within 24 hours. We mark unverified requests for deletion when they expire.
> We keep verified requests until you stop them. Use the stop code in your email at /post#stop-updates
> to stop updates and delete that request. The unsubscribe link in an update stops all optional emails.
> We keep separate suppression and abuse-prevention records so we can honor those choices and protect the service.
> If you lose your code, contact privacy@tryblueprint.io. We may need to verify your identity.

## Test one request and preview one update

For a reproducible local replay run `npx vitest run server/tests/task-updates.test.ts`. It mounts the HTTP
handlers with the repository's fake Firestore and synthetic identities. The test named “keeps one encrypted
request” walks through review, preview, a single fake delivery, replay and deletion. The browser fixture suite
uses intercepted HTTP responses and cannot supply records for staff review.

For manual testing, use the isolated answer-journey harness described in `scripts/qa/reliability-README.md`
with disposable Firestore, Storage and Auth emulators on loopback ports 8080, 9199 and 9099.
Start `node scripts/qa/answer-journey-local-app.mjs` for `demo-blueprint-reliability` on 127.0.0.1:4183.
Block external browser requests and use synthetic inputs only.

1. On /post, describe stacking cases on pallets. Choose “Email me when this changes”, TX and lower price.
   Enter 0.55 per completed item and a test email, then confirm. In the disposable emulator, the last fake
   message is in `privateTaskUpdateTestMail/{id}`. Enter its six-digit code in the same form. Keep its stop code
   separate. An anonymous receipt is the same for a new request, a duplicate, a capped address or a suppression.
   For a replacement code wait at least one minute. Five misses invalidate the challenge.
2. Use a designated verified Auth emulator account with UID `demo-task-reviewer` and the `ops` custom
   claim set to true. Use the emulator account setup in `e2e/site-answer-journey-helpers.ts` with this explicit
   localId and its signIn helper. The harness assigns only that UID to `TASK_UPDATE_REVIEWER_UIDS`.
   Get /api/csrf first. Keep its cookie and use its csrfToken in X-CSRF-Token. Include Content-Type
   application/json and Authorization Bearer with the emulator ID token on each staff POST below.
   Never put credentials or task details in URLs or logs.
3. POST `/api/task-updates/staff/review` with
   `{"kind":"palletizing","state":"TX","barrier":"price"}`. Any filter can be omitted.
   Check the task, location and criterion. Copy one returned id. The review excludes email, codes and calculator data.
4. Use a newly published test offer from an approved listed fixture company, with permission to show terms
   before posting (currently .6), the same kind, Texas coverage and a high price at or below 0.55 per item.
   See the publish fixture in the HTTP test. POST `/api/task-updates/staff/preview` with
   `{"id":"<id>","change":{"offer":"<public company slug>"}}`. Or use
   `{"id":"<id>","change":{"evidence":"<reviewed key>"}}`. The response contains subject, text and a preview
   digest. No recipient, stop code or personalized footer appears in the preview.
5. Check that the source addresses the actual step, limitations, geography and unit. A kind alone cannot
   establish that a packing offer covers mixed kits. Discard uncertain matches. For a test delivery only,
   POST the same JSON with an additional top-level `"preview":"<digest>"` to
   `/api/task-updates/staff/send-test`. It rechecks consent, verification, suppression, eligibility,
   the reviewed content and prior alerts transactionally. A 204 replaces the single fake message with
   the update and opt-out details. A 409 means skip it or review again. There is no real sender.
6. At /post#stop-updates enter the stop code and press “Stop updates and delete my request”.
   This removes both documents. Repeat review to verify removal. Discard the emulator after the test.

Only offers first published after verification and within the last 180 days qualify. Editing a listing's
profile or terms does not establish a new publication. A price check compares the top of the range or
every listed robot's hourly rate, without converting between units. A blank ceiling allows a newly published
rate in either supported unit. A lower price than a previous quote cannot be established from a blank answer.
For coverage, require a state and stated coverage. A listed peak rate cannot prove good output.
The evidence catalog in `server/utils/taskUpdateChanges.ts` intentionally starts empty. Add an entry through
source review with the actual publication date, HTTPS source, narrow summary, kind, barrier and applicable
states, exact step or measured good units per hour. Never redate old evidence or supply free-form mail through the API.

## Internal counts

Read all review pages with {} and then {"cursor":"<returned cursor>"} until cursor is null, even if a filtered
page is empty. Count distinct ids per kind and criterion.barrier (use `unspecified` when absent).
One id represents one normalized mailbox and kind. Repeat saves, pending requests, clicks, suggestions and
withdrawn records add nothing. A shared mailbox may represent several sites and one site can have several
mailboxes. Report active verified requests only, never distinct businesses. Count published jobs separately
through the existing jobs report. Do not combine the totals, publish the breakdown or provide it to companies.

## Before any launch

- Obtain owner approval for the permission, notice, retention, email classification and delivery wording.
  Publish with an effective date, advance notice to account holders for a material change, and the appropriate
  Privacy version after 2026-12-15.1. Update Privacy.tsx, legalAcceptance.ts, previous versions, acceptance
  pairs and legal pins together. Review any corresponding Terms and downstream version changes. Pin the exact
  approved request text with its own new version. Never promote test records or infer consent from posting.
- Configure field encryption, stable signing and abuse-cap secrets, Firestore denies, pending `expires_at`
  TTL and an audited reviewer assignment. Include private requests in verified privacy access and deletion
  procedures, using the keyed mailbox and kind across all kinds, and respect legal holds. Check edge logging
  for query redaction. Use generic example links only. No new campaign attributes, cookies or analytics.
- Keep the production gates closed until there is a reviewed single-recipient mail adapter with durable
  idempotency, final consent and suppression checks, opt-out handling and delivery failure recovery.
  Test withdrawal races and suppression against it. Never enable the demo mailbox on a real project.
