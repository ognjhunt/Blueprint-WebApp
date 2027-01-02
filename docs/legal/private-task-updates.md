# Private task updates

## Private job checks

Checking a job is a separate action from posting it, asking for email updates or
joining the roundup. Since version `job-advice-2026-12-29.1` no line about
saving is shown beside the button (owner, 2026-12-29). The Privacy Policy, from
2026-12-28.1, and the Questions page say that a check is kept, what is in it and
that it is kept for one year. That version has no text, so a check made under it
does not claim that its sender read a line. A visitor who came from a link we
emailed is still told that the check can be linked to that email.

Three earlier notices are still taken from a page loaded before a change, and a
check keeps the version it was pressed under:

- `job-advice-2026-12-21.1`: "We save your check privately for one year to
  improve job checks." "Your check" is the description, any video added to it
  (below) and the results.
- `job-advice-2026-12-20.1`: "We save your description, any video you add and
  results privately for one year to improve job checks." Taken with or without
  a video.
- `job-advice-2026-12-18.1`: "We save your description and results privately
  for one year to improve job checks." From before a check could carry a video,
  so it is taken only without one.

Each accepted `POST /api/job-check` gets a random ID in `privateJobChecks`. Staff
can use these records to understand demand and evaluate job checks. A retry
or a submitted clarification creates a new attempt. Counts measure attempts,
which can include several checks of the same job. The archive receives no
draft keystrokes, rejected submissions, account IDs, email form fields, IP
addresses or browser identifiers. There is no permission to contact anyone
or to share the records with a deployment company.

The server encrypts the complete screened task (including figures or follow-up
answers in that text) and the validated assessment separately, binding each
field to its record. A failed check retains the task and a failure category.
Raw provider responses stay out of the archive. Summary fields include the
entry point, timestamps, notice version, model and prompt version, token
counts when available, job category, state, goal, completeness indicators
and validation flags. The entry point is reported by the client.

Verified staff can open **Jobs → Job checks** to see
summaries. Opening a single row decrypts that record. Direct client access
to Firestore is denied. Keep the contents out of logs, external prompts and
test fixtures. Use invented examples to reproduce issues.

With website analytics enabled under the current notice, the server can save the
first measured paid Meta ad ID for a check, including checks without a signup.
The separate staff-only `privateJobCheckAds` record has the same random document
ID as the check, a notice version and a 30-day expiry. Reads stop at 30 days
and the archive worker purges expired links. Delete the matching link when
deleting an individual check. Never infer an ad from the task or submission time.
Linking a staff review to an ad requires separate permission at signup.

Access expires 365 days after each check. The production recovery worker deletes
expired records in batches every minute. An interrupted write can leave a pending
check. Monitor `job_check_archive_failed` by phase for storage or cleanup failures.
Storage runs alongside the review so a storage outage can leave gaps.
Stopping email updates deletes the corresponding request independently. For
a privacy request, use the approximate submission time and work description to
identify the relevant checks. Follow the existing identity and legal hold
procedure before an authorized administrator deletes the matching Firestore
documents. Never infer ownership from similar work alone.

### A video added to a check

The home page's box has an optional **Add video** button (owner, 2026-12-20).
Nothing leaves the device until the person presses **Check my job**. From the
moment a video is chosen the box shows this line, and the video is recorded
under its version, `job-check-video-2026-12-21.v1`.

> Only add video you're allowed to film and share. Companies won't see it.

The line it replaced, `job-check-video-2026-12-20.v1`, read "By adding a video,
you confirm you're allowed to film and share this work area. Companies won't see
it, and we remove the sound." A video sent under it from a page still open is
taken and recorded under that version. The sound is removed either way.

The check answers from the description first, as it does without a video. The
video is sent beside it with `POST /api/job-check/video`. When it has been read,
the check runs once more with what the video shows. A video that cannot be taken
or read never holds the answer back: the page says so and the first result
stands.

What happens to the video:

- **Taken:** MP4 or MOV, up to 150 MB and two minutes. The server checks the
  first bytes and the length, removes the sound, and stores only that copy
  without sound, under `jobCheckVideos/` in the storage bucket. The uploaded
  original is deleted from the server's disk in the same request.
- **Not a job's video:** the prefix is its own. Frame extraction and the
  Pipeline never receive it, and no deployment company can see it or its
  reading.
- **Read once:** the video model at Google reads the copy without sound against
  fixed instructions. It is asked for a summary, the steps, the items handled
  and what looks hard for a robot. It is asked for no person, name, written text
  or figure. The copy sent for reading is deleted there when the reading ends.
- **Screened and sealed:** the reading passes the same screen as a description.
  A line with contact details is dropped. What remains is encrypted with the
  video's record in `privateJobCheckVideos`; no plain field holds it.
- **Used by the check:** the reading travels beside the description. Quotes and
  figures in a result still come from the description alone.
- **Kept:** a video no check used is deleted after one day. A video a check used
  is kept as long as that check, 365 days, then deleted with its file by the
  worker that deletes expired checks.
- **Counted for cost:** `privateJobCheckVideoUsage` keeps when a reading ran,
  which model ran it and how many tokens it used, for 365 days. It holds no
  video, reading, check or visitor id, and stays when a video is deleted.
- **Staff:** a check's row says it used a video, and opening the check shows what
  the reading said. The staff pages cannot play the video.
- **Taken back:** while a video is in play, the line under the result ends with
  **Remove video**. Pressing it takes the video out of every later check from
  that page and asks the server to delete its file and record at once
  (`DELETE /api/job-check/video/:id`). If that request does not get through it
  is made once more; a video still not deleted then goes at the end of its
  time. Pressed while the video is still being sent or stored, it stops the
  upload, and the server keeps and reads nothing of it. A result already on the
  page stays.
- **Said truthfully:** the server says with each answer whether it used the
  video. The page says "This result includes your video." only then. If the
  second check fails, the first answer stays on the page untouched.
- **Out of logs:** a video is reached by its id alone, so request logs record
  `/api/job-check/video/[id]`, never the id.

Limits: 100 videos a day in all and 5 a day from one visitor
(`BLUEPRINT_JOB_CHECK_VIDEO_DAILY_LIMIT`, `BLUEPRINT_JOB_CHECK_VIDEO_VISITOR_DAILY_LIMIT`).
A video is counted once it is known to be one the box takes, before it is stored
or read, so a paid reading is never started uncounted and a refused file costs
the visitor nothing. Before any bytes are read, only the visitor's own tries are
counted, 20 a day, so empty or broken uploads from one address close nothing for
anyone else. One IPv6 allocation counts as one visitor.
Setting the daily limit to `0` turns videos off. Once the home page is idle it
asks `GET /api/public/job-check-video` whether a video can be read right now, and
takes the button away on a plain no, so a visitor is not offered a video that
could not be read. That answer is the same for every visitor and counts nothing.
`BLUEPRINT_JOB_CHECK_VIDEO_MODEL` names another reading model. The job check's
own route still has no limit.

For a privacy request, the check's `video` field names the
`privateJobCheckVideos` document; its `object` field names the file. Delete the
file, then the document, then the check.

### Personalized outreach links

In **Admin → Jobs → Job checks → Outreach links**, enter a
message label and up to 25 distinct recipients, one per line. Choose the
homepage or the job form. A suggested job is optional on the form. Use
generic text suitable for sharing since anyone with the link can read it.
Copy one link per recipient into the corresponding email. For a mail merge,
**Copy links in recipient order** gives one URL per line. Keep the input
order and confirm that the sender preserves URL fragments. Generate fresh
links for later messages. No email is sent by this tool.

The authenticated staff endpoint `POST /api/task-updates/staff/check-links`
accepts `{ "label": "First invitation", "recipients": ["manager@example.test"], "destination": "post", "suggestion": "Pack cartons." }`.
Use `"home"` without a suggestion for the homepage. The returned `links`
array follows input order. Each random fragment maps to one encrypted
recipient and message label in `privateJobEmailLinks`. The server stores a
digest of the random value as the document key. Recipient addresses and
message labels stay out of URLs, analytics, AI inputs and check documents.

The page removes the fragment before the app boots and shows an invitation
notice by the check button. The in-memory reference lasts up to 30 minutes
in the loaded page, including the homepage handoff, retries and clarifications.
Starting over or reloading the cleaned page drops it. No check is archived
on a visit alone. A submitted check can reference a valid link via its digest.
The staff list shows **Email link**. Opening that check resolves the original
recipient, label and link reference. Forwarded links carry the same attribution.
This indicates which link was used. It cannot establish delivery, identify
the submitter, authorize outreach or verify a subscription. Ordinary links
and existing mail remain unattributed.

**Who used a link.** Recording follows Privacy Policy 2026-12-28.1, which ships
in the same release, and is on from 08:00 UTC on December 28, 2026. The link's
own record keeps when it was first `opened`, `typed` in, `pressed`, shown a
`result` and `joined` the waitlist, and when it was last used. Nothing typed is
sent, and none of this enters website analytics, a vendor or a log. Nothing is
recorded when website analytics is off for that browser, or for declared bots
and scripted browsers. What someone did before allowing analytics is not sent
afterwards. Steps from a staff browser, a staff network or a copy of the site
are kept apart as `ours`: the panel shows them as **Our own test** while the
recipient has done nothing, and totals never count them. **Nothing seen yet** means nothing
was recorded, not that nothing happened. An open from a hosting network with
nothing after it shows as possibly an email scanner. The panel has a tick for
each step under each message, with totals, 50 links at a time, and a delete button
(`POST /api/task-updates/staff/links` and `/staff/link-delete`).

The mapping expires 365 days after creation, independently of any check. To
remove it earlier for an approved privacy request, delete it in the panel, or
delete the corresponding `privateJobEmailLinks` document using the check's
`emailRef`. This ends the lookup for all uses of that link, and removes its
recorded steps. Handle requests to delete checks separately.

## Match alerts and saved answers

Permission `task-waitlist-2026-12-23.v2` covers one job. Pressing the signup button saves
the request and starts alerts immediately. Checking a job alone grants no permission.
On public job results, the manager can enter task hours before submitting.
The estimate works without email. Saving a review request or match alert
includes optional answers already supplied and opens the remaining questions.
The notice under **What we save** reads

> When you sign up, Fullshift staff can review this request and email you about matches, questions and robot progress for this job. Companies won’t see your request. Stop and delete anytime.

Version `task-waitlist-2026-12-23.v1` read "email you about matches for this job". Signups under it, and
from pages opened before the change, stay active and stay limited to matches. So do the legacy requests
below. The staff list says **Agreed to match emails only** on each. Signing up again for the same job does
not widen it.

The box asks for a **Work email** and accepts any address. The staff list shows it with the request, to
signed-in staff only, and marks a one-step signup **Not confirmed**: nobody has proved they own the
address. It stays out of the change search, analytics, logs and AI providers. When you research a signup's
company by hand, give an AI tool the part after the @ and the city, never the whole address or the
person's name: the Privacy Policy covers reading the company's public website only. Never give the
address to a company without the person's agreement.

Every email about a request comes from Fullshift at `hello@fullshift.us`, and a reply goes to the same address.
The welcome email contains a private one-use edit link and a stop code. It omits
the task and answers. Use a private mailbox and check the address carefully.
Anyone with the private link can access the saved answers. The app removes the
fragment before boot and disables measurement on the private page. Only pressing
**Open saved answers** redeems the link. It expires after 24 hours. The stop code
can request a new link to the original mailbox. Neither entering the same email
again nor replaying an old link grants access to existing answers.

The day's email allowance never decides whether a signup is kept. When it is used
up, the signup is saved, its welcome takes a place in the next day with room, and
staff are told once that day. A day gives at most 80 of its 100 places to welcomes
held over, and one mailbox gets at most five a day. With no room within a week the
welcome is given up, as below. A welcome the provider does not accept is tried again for up to 23 hours.
If it is then given up, signing up again for the same job sends it once more; a
refused address is not tried again. A day keeps at most 30 signups from one network and 500 in all. Past
that the page says which limit it was and asks the person to try again tomorrow.

Older forms can finish the six-digit challenge under `task-updates-2026-12-16.v1`.
Previously verified requests retain their original permission, timestamps and stop
codes. The following notice applies to those legacy requests only.

> We’ll save this privately. Once you verify your email, Fullshift staff can review your
> request and email you about matches. Companies won’t see it. Stop and delete anytime.

This notice supplements the existing Privacy Policy for a new, voluntary service.
The acceptance pair for accounts and the job posting statement stay unchanged.
The service receives the email, reviewed task and answers, kind, suggestion source,
optional job site city, state, role and matching conditions, with consent, signup status,
abuse limits and delivery metadata. The editable description keeps up to 10,000
characters. Up to 512 additional characters carry reviewed answers and
corrections when they would overflow the description. Quoted requirements must occur in the screened description or answers.
The city and role are self-reported and stored in the encrypted request. State still controls coverage.
Staff review responsibility separately before qualifying an opportunity. City names and roles stay out of analytics and provider emails.
Managers can review or correct optional location, role, work volume, follow-up, staffing, priorities, timing, limits and notes.
Use the latest matching details when they correct the original description. If both price and pace are requested, staff must verify both.
On the public results page, the original signup tab can save additional
answers for 30 minutes via `POST /api/task-updates/estimate`. The latest
numbered set of answers wins, even when earlier requests arrive late.
The private record can include an incomplete schedule, team size, workload,
estimate goal, extra production needed and supervision needs. A new inbox
edit link exchange ends that tab’s ability to save. Failed saves are flagged
on the page. The signup survives if the estimate is left unfinished.
Cost scenarios and computed savings stay in the browser.
Current monthly wages are calculated locally from combined weekly hours and average hourly pay. The numeric wage field
is included in the encrypted private request only if the manager selects the separate, initially unchecked
`private-matching-wage-v1` permission. Fullshift staff may use it to assess affordability. It stays out of public jobs and provider emails.
Optional private details also cover equipment payment preference, monthly equipment and service budget,
weekly work available to one robot, purchase authority and what evidence or next step the site wants.
Right after a signup the public result asks about work between businesses (owner, 2027-01-02). Everybody is asked
whether they would pay another business to do this work with its robot, and up to how much a month. Somebody who would
buy or finance a robot is also asked whether they would take paid work from other businesses when it is free, for how
many hours a week and at what hourly price. The page says we don't arrange such work yet. Both are optional and can be
changed with the other answers. A price is kept only beside a yes or maybe, and outside work only beside a confirmed
choice to buy or finance. The job check never suggests these answers. Staff see them with the request and added up
without names. They are interest only. They don't let us tell another business or email somebody about other work:
ask that person first.
The job check may suggest answers from the written description. They remain marked for review until confirmed or edited.
Item, presentation and acceptance excerpts must occur in the screened job or answers.
Staff can filter decrypted requests by these details or a stated minimum pace. Missing values do not pass an active filter.
Keep these answers out of public posts, provider emails and analytics. A preference for a trial, quote or financing
does not place an order, apply for credit or extend permission to contact the site.
The original AI job check is separate and may already have processed pay included in the description.
The first save, an inbox link exchange or legacy verification gives that tab a 30-minute permission to replace optional matching details. A new exchange revokes the previous permission. Editing cannot change the mailbox, original task, roundup permission or expiration.
Use generic example links. Keep personal data out of links, logs and external AI prompts.

The welcome email gives a reference for replies. It does not ask for a role or city. That reference grants no access. The sender chooses whether to identify themselves. A reply alone does not establish a qualified facility.

## Where a setup would go

When the answer shows a setup and somebody has pressed **Request a deployment review**, the page asks one more, optional question: **Where would it go?** It takes the name of the person who receives it, their phone or email, the delivery address, when deliveries are accepted, the exact spot, the narrowest door in inches, and whether there is a power outlet and internet there. The other written answers turn a phone number or street address away. These fields are the one exception, so they have their own permission, `setup-destination-v2`, saved with the answers. The earlier `setup-destination-v1` showed the previous privacy address. Its records retain that version. The notice above the button reads

> When you save, Fullshift staff can see this and use it to check that the setup fits and can be delivered. We don’t pass it to the makers or to any other company. We keep it with your request for up to a year. To delete both sooner, use the stop code in our email or write to privacy@fullshift.us.

It is not an order. The site buys from the makers itself and no payment goes through Fullshift.

`POST /api/task-updates/destination` saves it inside the same encrypted request, under the tab's 30-minute edit permission, and only for a request that asked about a setup. A signup cannot carry it. Saving again replaces it. It changes no other answer, no staff review and no offer. Only signed-in staff see it, with the request in the review list. It stays out of the change search, emails, Slack, analytics, logs and AI providers. It is deleted with the request: by the stop code, by **Delete this new request**, or when the request expires. The saved request shown for a stop code does not include it.

When somebody asks about a setup, the staff channel gets one Slack note with the setup's title, the state if given and a link to the staff page. It holds no email, name, task or other answer. A note that fails is tried again and never affects the request.

## Optional job progress

> Also tell me about progress on this job before there’s a match. Up to once a month.

The v2 notice covers staff follow-up. The separate, unchecked permission `job-progress-v1` is also required for periodic research updates and applies only to new v2 requests. Earlier requests keep their original scope. Staff can review a dated public demonstration or trial for relevance and prepare an illustrated update. A job can receive at most one progress report per 30 days. Public facts and a question or suggested test may depend on the type of work and selected priority. The message omits the site, copy of the task, private figures and answers. Progress can be stopped with the stop code while keeping matches and the optional roundup. A private link gives anyone with mailbox access the ability to open the answers. This is still a risk if the address was mistyped.

## Monthly roundup

**Monthly roundup of new robot demos** is a separate, initially unchecked choice on
the results form. Permission
`robotics-monthly-2026-12-18.v1` travels inside the encrypted request and takes effect on the first successful save. Existing requests receive no new permission from a repeat waitlist submission. A legacy re-verification replaces its selections. The roundup covers an editorial email about robotics,
separate from a staff-reviewed change for the specific job.

Under **Waitlist and requests**, **Count monthly roundup subscribers** returns
the eligible mailbox count across jobs without exposing addresses. The server
resolves the list via `monthlyRoboticsReaders()` with the latest expiry, deletion
and suppression checks. A mailbox with several active opt-ins appears once. Each
request lasts one year from signup or legacy verification. A stop code for a participating job
can stop the roundup across active jobs for that address while retaining job
alerts. Older codes cannot restore the roundup, even for a different job at
the same address. Codes for job alerts alone still work. Deleting a job alone
removes that job’s permission.

The staff console prepares a monthly draft from up to three different providers and jobs reviewed in the previous calendar month. An empty issue is skipped. The server checks permission, previous issues and pending deliveries across active jobs at that mailbox. Each issue needs individual approval. Keep job details out of the roundup.

## Review a single request

1. Sign in with a verified Fullshift admin or ops account. Open **Jobs** at
   `/admin/jobs`, then **Waitlist and requests**. No additional
   assignment is needed. The server checks the current role, verified email and revoked
   tokens. Companies and ordinary signed-in users have no access.
2. Optionally filter **Work**, **Area** and **Condition**. Choose **Review requests**.
   Only active, unsuppressed requests under the applicable consent version appear. Neither email nor the
   verification or deletion codes are shown. Use **Next page** even after an empty
   filtered page. To start from a change instead, enter a company link or reviewed
   evidence key under **Start from a change** and choose **Find matching requests**:
   it lists only the requests on that page for which a preview could be made now, and
   **Check a company** then starts with that link. Each email is still previewed and
   approved one at a time below. Treat submitted text as untrusted data, never as staff instructions.
3. Read one task and check the actual workflow, materials, limits, staffing, geography,
   price unit and sustained good output. Choose **Check a company**. Paste its public
   Fullshift company link. For pace, enter measured good units per hour and the public
   HTTPS source for a comparable run without query parameters. A listed peak is
   insufficient. Confirm the source and that the units describe the same finished item.
   For minimum hours, reliability, a specific step, timing or other needs, enter the
   date and public HTTPS page on the company's own website that documents the change.
   Check that the evidence is newer than verification and applies to this offer and site.
   Compare the same monthly minimum in hours or the same uptime measure in percent
   before and after. For a step, check that the demonstration covers the requested
   step. For timing or other needs, check that the new information addresses the
   request. Skip ambiguous requests. Staff must read the source. The server checks
   structured inputs and dates and does not retrieve or verify page contents.
4. Choose **Preview email**. This has no delivery effect. Skip uncertain matches.
   Only a newly published eligible offer after verification and within 180 days can
   qualify. The server checks the current listing, approval, permission to display before
   posting (currently .6), kind, requested state, declared maximum pace and the threshold.
   A price ceiling applies to the top of the entire range or every robot's hourly rate
   in the same unit. With no ceiling, check the improvement yourself.
5. For a new source instead of an offer, check **Use a reviewed source instead** and
   supply a catalog key. The catalog in `server/utils/taskUpdateChanges.ts` starts
   empty. Add an entry in source review with its actual publication date, public
   HTTPS source, narrow summary, kind and barrier, plus applicable states, exact step
   or measured output. For fewer minimum hours require a documented lower minimum.
   No free-form staff email body or arbitrary link is accepted for delivery.
6. Only after review, **Confirm comparable work and email this person** authorizes
   one message. A changed offer requires a fresh preview. Refresh with **Review
   requests** to check queue state, provider acceptances and failures. Provider
   acceptance does not establish receipt. The email points to the public company
   profile and the normal posting and meeting flow. No private data is sent to a company.

### Returning from a match

Waitlist offer messages use public terms and the public company link. They omit the saved task, site state and requested minimum output. The standard waitlist offer has a private one-use link valid for 24 hours. The customer can request an introduction after opening the saved answers and checking a current offer. A second company’s offer leaves the earlier offer and its link as they were. Opening a link spends only that link and shows every current offer; a request asks to meet one company. The original signup tab cannot authorize an introduction. Staff record confirmed milestones. This does not share contact details or a job. The following seven-day review flow is for previously verified requests only.

For a verified request the default offer email includes a private review link valid for up to seven days.
Anyone with the link can read the reviewed task and company terms. Do not forward it.
The browser removes the random secret from the fragment before loading the app.
The server accepts it only in a POST body, stores a digest for lookup and checks
delivery, current consent, suppression and the unchanged listing on each read.
There is no click record. A stop deletes access. The preview shows a placeholder.
Choosing **Edit and compare** or **Continue with [company]** takes the task into the
browser draft flow. Continue selects that eligible company and skips repeat research.
A staff comparison is not a site quote or an installation booking. Posting,
verification and mutual introduction still require the usual explicit steps.

For a manual comparison, alternate comparable first offers within a task group
between the default and **Send just the public company link without a saved task**
before previewing. Never send both versions to a request. Tally provider acceptances
and independently confirmed mutual introductions in aggregate by version for the same
follow-up window. Report accepted meetings per 100 visitors only if separate visitor
denominators and outcomes are independently known for each group. Otherwise use per
100 accepted emails and mark outcomes without attribution as unknown. Do not link
private requests to public jobs or collect identifiers to fill gaps.

The same-origin staff API uses authenticated JSON POSTs with Firebase bearer token,
App Check and CSRF cookie/header under `/api/task-updates/staff/`. Review with
`review` and e.g. `{"kind":"packing_kitting","state":"TX","barrier":"pace"}`.
Preview with `preview` and
`{"id":"<request id>","change":{"offer":"<public slug>","proof":{"goodUnitsPerHour":220,"source":"https://fixture.example/run"}}}`.
Omit proof except for pace. For a lower minimum, for example, include
`"support":{"source":"https://fixture.example/terms","published":"2026-12-17","finding":{"barrier":"minimum","before":80,"now":40}}`
with the offer, using the actual publication date and the listed company's host.
Use `{"evidence":"<catalog key>"}` in place of the offer
object for a reviewed source. Never put these inputs in URLs. The send endpoint requires
the same request plus the returned preview digest and explicit comparable-work approval.

## Delivery and deletion

The normal Render web process needs production mode, a service ID, the scheduler,
Firestore, existing field encryption and stable signing keys, App Check and the
configured Resend sender. Disable test redirects and provider tracking. Previews,
local builds and E2E cannot deliver customer mail. Only the isolated demo emulators
use the fake inbox and `send-test`. Run `npx vitest run server/tests/task-updates.test.ts`
for a synthetic verification, match, preview, retry, suppression and deletion replay.
Browser fixtures intercept requests. Never test by submitting a live form.

The Firestore rules deny clients access. Each request has at most one encrypted
outgoing letter, including the unsubscribe footer. A transaction claims it and
a final check follows provider pacing. Recovery reuses identical content and
idempotency key within an hour. It cannot create matches. Investigate
`task_update_dispatch_error` without logging recipients, codes or message text.
A provider-accepted email cannot be recalled.

Local availability requires a state. Earlier requests missing it remain deletable
and cannot trigger a coverage alert. Different tasks in the same category can
receive separate codes. A duplicate waitlist submission leaves existing answers and preferences unchanged. A legacy code submission only changes the saved request after successful verification.
Changing the answers starts a new review period and keeps the sent history. An
offer the person has not answered can then be reviewed and sent to them again.
Saving or repeating the same answers changes nothing: the review, any offer and
the original verification and expiration dates are preserved.

A legacy challenge expires within 24 hours. Waitlist and verified requests expire after 365 days.
The web process removes expired records every minute in bounded batches.
Stopping takes two steps at `/post#stop-updates`. First the person enters the stop
code from any email and chooses **Show my saved request**. Waitlist requests show an expiration and management options. Verified requests also show the saved kind, task, optional city and state, matching details and condition.
This read changes nothing and never shows the email. Then **Stop updates and delete my
request** deletes the record and any queued letter; **Keep my request** leaves it.
A wrong code shows nothing about any request. The stop code is typed or pasted only and
never enters the address. The separate unsubscribe link suppresses all optional emails.
Retain suppression and abuse protections separately. For a verified privacy request
or lost code, follow the privacy team's identity checks and legal holds. Include
`privateTaskUpdates` in the lookup. For each job kind, compute `lookupKey` in
`server/utils/taskUpdates.ts` with the normalized email and kind. Include both
the legacy document with that ID and all documents whose `lookupKey` field equals
it. Never ask for a password or a verification code.

## Internal counts

A waitlist join means the server saved a new request. It does not verify inbox
ownership, prove delivery or qualify a facility. Keep the historic verification
series separate. Check welcome failures and suppressed addresses when assessing
list quality. Staff tests stay out of public reports.

With analytics enabled, `waitlist_shown` measures form views and `waitlist_joined`
records a new save. The first measured ad in a visit receives credit when the
signup source agrees. The additional review permission is needed to link a
qualified facility to the ad. A waitlist receipt never returns a browser conversion
header. With advertising allowed and server-side delivery enabled, the custom
event is `WaitlistSignup`. Only the old verification path sends `CompleteRegistration`.


Read all review pages until the cursor is null and count distinct request IDs by
kind, state and barrier (use `unspecified` when absent). Each ID represents one
normalized mailbox, kind and reviewed task. Case, extra whitespace and trailing
sentence punctuation do not distinguish tasks. A repeat save, suggestion, click
or pending challenge adds zero. A state or specific barrier can help staff match
a task, but neither proves that someone is responsible for that site.

In **Jobs → Waitlist and requests → Review opportunity**, mark only information
supported by the request. Use **Credible task** for a recurring task with a known
item. **Qualified opportunity** also needs a workflow, frequency or volume and
evidence that the requester is responsible for the site. A role selection alone cannot establish responsibility.
Check whether a robot could plausibly handle a specific physical step within the next 6–18 months.
This is a screening judgment. It does not establish that a product will be available or safe to deploy.

1. Start with arms at a station or on a mobile base. For another robot, identify the physical action.
2. Identify what must adapt between cycles, such as selecting a grasp, deciding which part to pick next
   or recovering from a miss. Fixed automation by itself is outside this outreach effort.
3. Review handling, payload, reach, pace, safety and the response to exceptions. For example, decide
   whether a person can take over damaged cartons if an arm can handle normal cartons.
4. Record whether this looks feasible today or within six months, plausible at 6–18 months, blocked
   beyond 18 months or unknown. The first two can qualify. If the evidence is incomplete, keep the
   task credible and leave the uncertain fields unknown. **Match ready** also needs a state,
   exceptions and objective. Avoid claims about deployment dates.
5. For a confirmed physical facility use **Create code for a new facility** once, then reuse that code
   on other confirmed tasks at that site. Check the other requests first. Never put an address or contact
   in a code. One person can oversee multiple facilities. Two people can represent the same site.
   When uncertain, leave the code blank and defer qualification. Review again if a manager edits the details.

The points describe completeness. Staff decide qualification. Exclude unchanged
examples, duplicates, tests and out-of-scope requests. Record only the structured
decision and evidence flags. The decision stays with the private request, clears
when matching details change, and disappears with the request. Saving a review
does not send a message or disclose anything to a provider.

The page subtotal includes match-ready requests in the qualified count. It counts
requests, which may include several jobs from the same facility. Keep these
separate from the website's opt-in session counts, published jobs and actual
introductions. Weekly new requests use the first verification when available.
Older records can have only the latest verification date.

For a manual pilot, compare compatible reviewed requests to the qualified cohort
and record a meeting outcome only when a real mutual introduction is confirmed.
Keep unknown outcomes unknown. Do not use open pixels, click identifiers or automatic joins to posted jobs.
Never publish these counts. The separate, optional facility reporting choice applies only to the
[internal campaign report](../runbooks/fullshift-website-measurement.md#qualified-facilities-by-ad).
It grants no permission to send email, contact a provider or publish a task.

## Browser examples

Synthetic Playwright captures show the [desktop task assessment](../qa/private-updates-2026-12-16/desktop.png)
and the [mobile private form](../qa/private-updates-2026-12-16/mobile.png). Both are cropped
from the rendered page. No real site or request is shown.
