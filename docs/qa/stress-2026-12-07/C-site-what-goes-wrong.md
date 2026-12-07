# Lane C (2026-12-07): everything that can go wrong for a site posting a job

Local harness only (journey harness, Firebase emulators, scripted model passes, outbox that never reaches a mail
provider; synthetic `*.example.test` data; own port 4503; each run in its own emulator session under the shared lock).
Nothing outside the machine was contacted. Production was not touched.

Specs: `e2e/qa-stress/qa-k-sitefail-{1-privacy,2-form,3-after,4-arrival,5-links-caps}.spec.ts` and
`qa-k-sitefail-lib.ts`. Harness variant (so the name check can be switched to the rule-based fallback, which the
shipped harness cannot do): `scripts/qa/qa-k-local-app.mjs`, `playwright.qa-k.config.ts` (`QA_K_NAME_CHECK=off`).
Evidence: `test-results/qa-k-sitefail/evidence/*.jsonl` and screenshots (`held-*.png`, `A*-*.png`, `F*-*.png`).
Run helper: `/tmp/claude-0/s/899411003168/scratchpad/lane-c/run.sh <name> <scripted|off> <spec> [ENV=..]`.

## What ran

| Spec | Result | Notes |
| --- | --- | --- |
| 2-form (F1 to F9) | 9 of 9 pass (1.7 min) | first runs failed on my driver's own mistakes (fixed), see F-notes |
| 3-after (A1 to A5) | 4 of 5 pass (10 min) | A4 (expired link) hung my driver: see C-04 |
| 4-arrival (12 odd links x 2 paths, carried tags, long URLs) | 2 pass, 2 fail by design (they assert the findings C-03, C-05) | 5.9 min |
| 1-privacy HARD and SOFT, scripted model pass | 0 of 2 (the failures are findings C-01, C-02) | 12 jobs |
| 1-privacy, name check off (`QA_K_NAME_CHECK=off`) | not run to the end | queued behind other lanes for over two hours; one earlier attempt hung in my driver (fixed since) and the hold's own result in this mode was seen on screen only (`held-check-off-hard-*.png`) |
| 5-links-caps (E1 expired link, E2 day's email cap lowered to 2) | not run | written, never reached the lock; I stopped it. C-09 and the cap stay open |

The shared emulator lock was the main cost: a run waited 20 to 60 minutes behind other lanes.

## Findings (most serious first)

### C-01 (privacy, medium): "What counts as success" is not held like the description; what survives the word-by-word removal reaches companies

Where: start form, "Add details" > "What counts as success?" (`#start-success`), desktop 1280. Company side: the job page
("What counts as done"), its API and the PDF.
Steps: post a job with phone numbers, an email, two street addresses, two links and names in that field (spec 1,
test "privacy HARD", case `hard-success`; the same words typed into the box or any of the four "Tell companies more"
fields hold the job, case `hard-box`, `-handles`, `-where`, `-often`, `-unusual`).
Expected: the same hold as the description (the job is not listed; the site is asked to reword).
Actual: job listed (`no_video_yet`); the contact details are replaced by `[removed]`, but a link's path (`plant-3`)
reached the job page API, the PDF and the page text. In the SOFT set the field also carried "the plant on Elm Street
past the Shell station" and "site code HF-ATX-03" to companies (the same words in any other field hold the job) and,
as the scripted pass knows only the harness's planted names, "Priya Raman" and "Lopez" (a harness limit, not scored).
Evidence: `evidence/privacy-hard.jsonl` (`hard-success` leaks), `privacy-soft.jsonl` (`soft-success`).
Likely cause: the success text is screened for removal (`[removed]`) at read time, not run through
`describedJobSentenceHold` (`server/utils/describedJob.ts:95`, applied only to the brief's sentence in
`server/utils/teamJobAccess.ts:258`).
Test: `qa-k-sitefail-1-privacy.spec.ts` "privacy HARD" (fails today on `hard-success`).

### C-02 (privacy, flag): the hold tells the site which sentence holds the job but a job held by the details fields is cleanly fail-closed

Not a defect: recorded as passing evidence. Contact details (two phones, an email, two street addresses, two links) typed into
the box or into any one of the four detail fields: the job is held (`described_words_held`), no company surface shows
it (Find jobs list, job API 404, PDF 404, no company email), and the site sees "Reword your job", "We found it here:"
with the held sentence quoted, and a reword box holding its whole joined description (the labels included). Rewording
and pressing "Save and post" lists the job and nothing of the number reaches a company (spec 3, A3, passes). Spelled-out
contacts and a landmark ("four one five, five five five...", "priya dot raman at ... dot example dot test", "Elm
Street past the Shell station") in the box or in a detail field also hold the job (spec 1 SOFT: 5 of 5 held).

### C-03 (privacy, low to medium): the full address of the page, query string included, is stored raw with each job

Where: `POST /api/inbound-request` body `context.sourcePageUrl` is `window.location.href` and is stored as sent
(`server/routes/inbound-request.ts:1928`, `client/src/components/site/SiteCaptureStart.tsx:892`).
Steps: arrive on `/post?job=<words>&ref=jane.doe@acme.example&utm_source=...` and post.
Expected (2026-12-06 source-tag decision: five cleaned values, "no other query value"): nothing but the cleaned tags is kept.
Actual: the cleaned record is right (`ref` 64 characters at most, script tags reduced to `_`) but the raw address is
stored beside it: any other query value, the whole `job=` text, and a 2,000-character tag whole. Spec 4 finds a
2,000-character tag in the stored document.
Not reached by any company surface in these runs. Test: spec 4 "arrival" (fails on `long-tags`).

### C-04 (privacy hygiene, low): the cleaned tags keep what a person typed into them

`ref=jane.doe@acme.example&utm_source=Jane Doe 415-555-0142&utm_campaign=Acme Corp Austin` is stored as
`{"ref":"jane.doe_acme.example","utmSource":"jane_doe_415-555-0142","utmCampaign":"acme_corp_austin"}`: letters, digits
and `.-_` survive, so a name, a company or a phone number's digits are stored. Owner-made outreach links do not carry
these; the risk is a link someone else builds. Evidence: `evidence/arrival.jsonl` (`personal-tags`).

### C-05 (wrong, medium): changing the kind after typing leaves each answer under another question

Where: start form, "Tell companies more", "Questions for: ... Change", 1280.
Steps: type a sentence read as Palletizing, answer the 1st ("What the robot handles") and 3rd ("How often, and for how
long") fields, press Change, choose "Moving things between places" (spec 2, F1; also F7).
Expected: the answers keep their meaning or the form says that they move.
Actual: the answers keep their places (documented in `jobDetailKinds.ts`) and take the new labels: "About 12 a minute, two
shifts" is sent, and read by companies, as "On the way (doors, elevators, ramps, people): About 12 a minute, two shifts."
(`evidence/form.jsonl`, F1 `posted`). F7: the same for the three other wrong readings ("Move empty pallets ..." read as
Palletizing, "Wipe down delivery trucks" as Unloading); Change and the hand-picked kind do stay while the box is edited.
Likely cause: `client/src/lib/jobDetails.ts` (`composeJobDescription` uses the kind's labels for fixed slots).

### C-06 (wrong, low): two full stops at the end of a sentence in other scripts

A sentence ending in "。" is sent as "。." when any detail is filled (`closed()` knows only `.!?:`,
`client/src/lib/jobDetails.ts`); the same for Arabic's full stop is fine (none typed). Seen in the Chinese case of F6
(`evidence/form.jsonl`). The details keep their labels in English whatever the language; companies read English labels
around the site's own words.

### C-07 (wrong, low): a link whose `job=` is over 5,000 characters opens an empty box with no word

`/post?job=<5,001 characters>` opens an empty form and no "Filled in from your link" line; the site is not told its
words did not fit (`client/src/lib/jobLink.ts:10`). Spec 4, `job-over-5000`.

### C-08 (wrong, low): addresses over about 16,000 characters get a blank 431

`/post?ref=<40,000 characters>` answers 431 (the server's header limit), `<100,000>` resets the connection. 2,000, 8,000
and 16,000 characters answer 200. A real outreach link is nowhere near this. Spec 4, long-url.

### Expired link (A4): not finished, see "Not tested" and C-09

### C-09 (person stuck, unresolved): an expired emailed link froze my driver twice

Both times a browser page opened on `/capture-upload/<expired token>` (a token 4,000 s past its `exp`, signed with the
harness secret) never answered `innerText` or `waitForLoadState("networkidle")` within 500 s. The cause is not
established (a busy main thread, a repeating request or a driver fault). Spec 5, E1, is written to measure it (responsiveness probe,
count of API calls) but did not run: C-09 stays open.

## Passing evidence (what was tried for real and held)

- F1 reload at every step (box, a detail, kind chosen by hand, place, email): all kept; the post after the reloads works.
- F2 two tabs: the second tab, after the first posted, shows "Your job is saved... What you typed in this tab was not
  sent. The job saved is the one from your other tab." with "Return to saved job" and "Start a new job": one job, no
  button to post twice.
- F3 back button after posting: the form shows the saved-job notice with "Return to saved job"; one job.
- F4 offline at the press: "We could not reach Blueprint. Please try again shortly. If this keeps happening, email
  hello@tryblueprint.io and include this reference: capture-<id>", the words stay, the button stays pressable; back
  online one press gives one job. A slow post (answer held 8 s) and a double press: one request, one job, the button reads "Posting...".
- F5 5,161 characters combined: "Your description is 5,161 characters. Shorten it to 5,000 characters or fewer."; nothing sent; fits at 4,976.
- F6 emoji, Chinese, Arabic, Spanish: posted whole (the labels stay English; see C-06).
- F7 Change reaches the posted description; the hand-picked kind survives edits to the box.
- F8 a Toronto address: "Save my job", a notice at the field, then "Your job is saved. Deployment companies can't see your job:
  for now we list only jobs from sites in the United States."; not listed.
- F9 `bob@`, `bob@@example.test`, `bob example.test`, `x@y`: "Check your email address."; `bob@mailinator.com`: "We can't send to a
  temporary email address. Use one you check."; nothing sent. A typo'd domain (`someone@gmial.com`) posts (the job page has
  "Wrong address? Change it"); upper case and spaces are cleaned (`site-k-...@example.test`).
- A1 the brief off, failing, late (6 s), slow (10 s, the harness maximum) and at once: first question about 2.7 to 5 s after the
  press (the driver's own form filling is inside that time), three fact taps, no error text, "See my job" always reached.
- A2 the brief rewritten from another tab while the site is on the brief's own question: one 409 is dropped quietly, no
  error, the site finishes. (The same question stays on screen for one more tap.)
- A3 reword flow (above).
- A5 withdrawing at four stages (taps step open, held, listed, company already sent): `consent_withdrawn`, out of Find jobs,
  the company's job page 404, and the withdrawn link reads "Job withdrawn. Withdrawn on December 7, 2026. Approved
  deployment companies can no longer see your job." The control is on the job page ("Job settings"), not on the taps step itself.
- The emailed private link opened in a second browser (forwarded) gives that browser the whole job page with its controls
  (A4, `forwardedSeesControls: true`): by design ("please don't forward it"), recorded because a forwarded link is full control.
- Arrival: script tags, `javascript:` and `onerror` values in `job`, `example`, `ref`, `utm_*`: no dialog, no script run,
  no page error; the box shows the words as text; unknown, `__proto__`, upper-case and repeated `example` values are ignored;
  duplicate tags take the first; tags carried by Blueprint's own links (`/?ref=...` then "Post a job") reach the post; nothing of the tags is kept in
  the browser's storage by default; the box is never posted without a press.

## Account deletion (code read only)

`server/utils/accountDeletion.ts` records a request and touches no job: a signed-in site's jobs stay listed and keep going
to companies while the request stands ("Nothing is deleted yet, and your account stays open until we finish"). Not run: the
route is not mounted in the journey harness. Whether a deletion request should withdraw the site's jobs at once is the
owner's call (the 30-day line, S-01 of the last test).

## Not tested

- Account deletion end to end (route not in the harness; code read above).
- The real model's name check (only the scripted pass and the rule-based fallback were run; "Priya Raman" in scripted mode
  measures the harness, not the product).
- A real undeliverable address (the harness outbox cannot bounce); a throttled mobile profile; WebKit and a phone's keyboard.
- The 41st site of the day against the production number (run with the cap lowered to 2, spec 5).
- Cap windows over time (15-minute caps), covered by `qa-b-7-caps`.
