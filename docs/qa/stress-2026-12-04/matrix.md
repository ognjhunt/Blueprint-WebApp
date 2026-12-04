# The matrix and the lanes (2026-12-04)

Everything here ran on the harness (`scripts/qa/reliability-local-app.ts` on port 4183): the product's real routes on
the Firebase emulators, a scripted job brief and name check (no model is called, nothing leaves the machine), and
`*.example.test` addresses only, with an outbox that never reaches a mail provider. Unless a run says otherwise the
client is the production build at `ba519be` (`QA_CLIENT_DIST=output/qa-client-dist-ba519be`), served through
production's own `serveStatic`; runs that test a fix on this branch serve the working tree's client instead (Vite), and
say so. Each lane ran in its own emulator session under the shared lock (`scripts/qa/run-qa-stress-lanes.sh`, S-18 of
2026-12-03). Raw evidence for every run is under `output/qa-2026-12-04/<run>/` (not committed).

The harness's own words are kept apart from the findings, as on 2026-12-03: the scripted brief takes the first word
after the first that is not an article as the job's object, so titles such as "Wrap" or "Measure" and questions such as
"How heavy is the single?" are the harness's, not a model's.

<!-- PART6 -->

## Over days (part C, lane K, run `days4`)

`e2e/qa-stress/qa-k-days.spec.ts` posts jobs, companies and offers on day 0, then moves the harness's clock a day at a
time for one request (`X-QA-At-Ms`) and runs each scheduled job once on that day (`/api/reliability/run-timers`). It
reads what each site and company received by day and whether each link still opens.

| Day | Emails sent that day (kind: count) |
| --- | --- |
| 0 | new job to companies 21, job received (site) 7, company answered 3, meeting (site 1, company 1), offer asked (company) 1, access approved 5, access status 5, access application (ops) 5 |
| 1 | new job 1, offers that fit (site) 4 |
| 2 | job withdrawn (company) 5 |
| 3 | application reminder (site) 1, reply reminder (site) 1, offer-request reminder 1 |
| 8 | offers that fit (site) 1, a fresh job link 1 |
| 14 | outcome question 2, offer request ended (site) 1 |
| 45 | outcome question 2 |
| 90 | outcome question 2 |

Every kind came on the day its rule says, once. The day-0 job links open on days 1 to 4 and answer 404 from day 7
(their 7-day life). A fresh link asked for on day 8 was queued (202), failed its first try outside the timer pass (the
harness has no mail transport outside it) and was delivered in the next pass; it opens on day 8 and answers 404 on day
16. The lane's one failure is **S-43**: on day 380, five jobs whose last activity was on day 3 to 14 were still listed
for every approved company. The job-window sweep closed none in 380 days because described jobs are exempt from it
(owner, 2026-11-29); nothing else closes them.

## Recovery (part E, lane O)

`e2e/qa-stress/qa-o-recovery.spec.ts`, the start form in a browser at a person's pace, with the network and the server
made to fail mid-post.

| Test | What was done | What happened |
| --- | --- | --- |
| O-500 | The post answered 500 once; the site pressed again | The form said "Your job may already be saved. Recover it before you start another." with "Recover saved job"; the press landed on the job page. 2 posts with one request id: **1 job, 1 first email** |
| O-offline | The network cut as "Post my job" was pressed, then back | "We could not reach Blueprint. Please try again shortly…" with a reference; the press after the network came back made **1 job, 1 first email** |
| O-back | Back pressed while the post was on its way | No job until the site pressed again; the form offered "Recover saved job"; that press made **1 job, 1 first email** |
| O-slow-check | The name check made 8 s slow | The job page came at 1073 ms, saying "Checking where your job stands…", then the first quick question. A company that asked for the job 6.5 s after the post was answered at 8.4 s, with the sentence: a company's read waits for a check under way (run `twotabs2`; the first run's "6.7 s" was when it asked) |
| O-slow-name | "Hand each sealed carton to dave…", with the name check 15 s slow; an approved company read the job every half second for 25 s, once posted by the API and once through the form with the site's page open | Listed at 5.2 s and 5.5 s. Every read before the check answered was empty; the first words came at 15.2 s (API) and 15.3 s (form), as "Hand each sealed carton to [removed] at the end…". No read held "dave" (19 reads each way) |
| O-two-tabs | The form open in two tabs, the job typed in one; the first tab posts | The second tab held the typed job and, once the first posted, said "Your job is saved. Return to it to see where it stands." with "Return to saved job" and "Start a new job". Its press took it to the same job: **1 job, 1 first email** (run `twotabs2`, after the lane's fix `29dc0f6`) |

Lane O passed 4 of 5 in its first run (`recovery`), and O-two-tabs, O-slow-check and O-slow-name 3 of 3 in `twotabs2`.

## 500 companies (part D, lane M)

`e2e/qa-stress/qa-m-volume.spec.ts`: 500 approved companies (100 each for "every new job", "jobs that fit my offer",
the daily digest, email off and a suppressed address), a job that fits all of them, and the send stopped mid-way.

**M-500 (run `volume4`, after the lane's fix `3f68e13`): passed, and again in `volume5`, `volume6` and `volume7`.** Making
the 500 companies took 120 s; their choices and offers 24 s. The table is `volume4`'s; the four runs' waits after a restart are
in S-50 (1.2 s to 252 s, every company once).

| Stop | Cards when stopped | Restart | Cards after | What came after |
| --- | --- | --- | --- | --- |
| SIGTERM during job A's send | 200 of 500 | 1.5 s | 500, each company once (500 distinct, none missing, none strange) | The sweep, called again and again, found the send still at 200 for six passes (each about 37 s) and sent the other 300 at 249 s (S-50) |
| SIGKILL during job B's send | 200 of 500 | 2.0 s | 500, each once | At 200 for two passes, the other 300 at 60 s, as the claim's one-minute look says |
| SIGKILL during delivery, after 5 handovers | | 2.0 s | | The rest delivered in 15.5 s; 568 handovers in 2 processes, no key handed over twice |

New-job email rows by the company's choice: job A, every job 100, fits my offer 100, email off 0, suppressed 0; job B
(which fits fewer offers) 100 and 67, 0, 0. No company had two rows for one job; email off and suppressed were handed
no email. Two of this run's counts were the lane's, not the product's (fixed for `volume5`): the 100 "digest" companies
were saved with a choice Settings never saves, so the product rightly sent them an email per job (`d21f0b6`); and 299
of job A's 300 emails per job were counted 15 s after the delivery was killed, while the one the kill cut was still
leased for its 5 minutes (`5e7e394`).

**M-50 (runs `volume6` and `volume7`, after the lane's fixes `2877e68` and `028956e`): failed on S-55.** Fifty approved
companies answer one job within one second, each from a browser of its own; then the site presses "meet" from its job page
beside companies whose answer was saved, at once.

| Read | `volume6` | `volume7` |
| --- | --- | --- |
| Answers saved / refused | 18 / 32 | 9 / 41 |
| The refusal's words | "The job changed or the answer could not be saved. Reopen the job before trying again." (409), every one | the same |
| Fifty answers took | 25.0 s | 22.8 s |
| Company emails the site could read before a press | 0 | 0 |
| Presses at once / answered 200 | (the lane's fault, `028956e`) | 9 / 9, in 11.7 s |
| Meetings, billable events, meeting emails (site, company) | | 9, 9, 9 and 9, all sent |
| A second press beside each | | refused (409); nothing recorded twice |

The job had not changed: answers to one job queue on its document (S-55). Every press beside a saved answer made one
meeting, one billable event and the two emails, and none more.

## Emails and the PDF (part G, lane L)

`e2e/qa-stress/qa-l-render.spec.ts` (run `render3`, then `render4` for L-every after its fixes): what a site's words
become on each surface, and every email of a job's first weeks as handed to the provider.

**Markup in a description (L-markup)**: seven descriptions with a script tag, an image with an error handler, a
`javascript:` link, Markdown with a link, escaped markup, template braces and SQL-looking quotes, each posted, proved and
sent to an approved company. On the job page, the card, Find jobs, the site's own page, the PDF and the new-job email
nothing ran (no script, no dialog, no handler), nothing was drawn as markup, and the words were what the site typed.
The Markdown one was held (`described_words_held`): its link is a contact detail, as the hold says.

**The PDF against the job page (L-pdf)**: nine descriptions. Every page and PDF answered 200 and nothing ran outside the
margins. French with accents and guillemets, typographic quotes and dashes, and a 300-letter word came out whole. A description with one
emoji, or in Arabic, Hebrew, Chinese or Japanese, or mixing them, gives a PDF whose "The job, in the site's words" reads
"This text uses characters this summary cannot show. Read it on the job's page." (S-46); its page shows the words.
Chinese and the typographic sample show on the page in their plain form (S-47).

**Every email of a job's first weeks (L-every, run `render5`, after the lane's fixes `0628341`, `3697a71`, `041e24f`):
passed.** Three jobs, four companies (one applies, one asks a question, one declines, one is asked for a video), a meeting,
an offer asked for, a fresh link, a withdrawal on day 16 and the harness's clock moved through day 16. 45 emails of 18
kinds were handed to the provider: three for each company's application (to ops, approved, its status), the site's job received 3,
the new-job email 12, the company's answer, the video ask, the offer asked for and its reminder and end, the two meeting
emails, Your jobs, offers that fit, the reply reminder, two fresh links, two outcome questions, and the withdrawal to the
four companies. Each was rendered in Chromium: no script ran, no "pilot", no price, subjects up to 53 characters. Every
link of every body is in the HTML part, and the 116 links were opened on a phone on the day each email went: none failed.
Every footer is as the layout draws it (the postal line; on the new-job email, "Unsubscribe" on the text part's address,
checked at https with the product's own code, `render4/email-links-probe.txt`); the website line of 33 emails and the
privacy line of the 12 new-job emails are in the text part only (S-52). The new-job email's unsubscribe link opens a page
that asks; one press stops the emails, and the company's next new-job email was not sent. No `List-Unsubscribe` header
(S-49).

## Pages that hold still, and the press's result (parts A and F, lane N)

Lane N (`e2e/qa-stress/qa-n-moves.spec.ts`, `qa-n-access.spec.ts`), in Chromium. WebKit's and Firefox's runs of it are
in `browsers.md`.

**N-moves: whether a page holds still.** Fourteen pages a site or a company sees: home, the start form, the site's job
page, its filming step opened from a link and its posting tab, sign-in, the companies page, a company's application, an
expired link, Find jobs signed in, the job library, a company's job page, its deployment offer and its settings. Each is
loaded fresh, and every control's role, name and box is read at 0.1, 1, 3 and 10 s after the load, with the accessible
tree. A control in view that moves more than 8 px, goes, or comes back with no press is a move.

| Page | `ba519be` (run moves-before) | This branch at `bab1cba` (run moves-bab1cba) |
| --- | --- | --- |
| The filming step from a link | 4: "Agree and continue", Terms and Privacy Policy 44 px down at 1 s, the way back drawn above them (S-53) | None |
| Find jobs, signed in | 4: How it works and Find jobs 43 px left, "Sign in" gone from the header and from "Already approved?" (S-54) | None |
| The job library | 6: the footer's links down the page as the jobs arrive (S-51) | None in view; the footer shifts below the screen |
| A company's job page | 6: the same (S-51) | None: its 21 controls come once, in place |
| The other 10 pages | None | None |

Sign-in's accessible tree changes between 3 and 10 s on both builds: its illustration turns to the next example. That is
by design: it has a pause control and stays still under reduced motion (probed on `ba519be`'s build: no change in 10 s
with reduced motion). The first runs (screens, screens2) counted a shift below the screen as a move (`3fb0f61`). Run
moves-after served the working tree through Vite, whose first read came before anything was drawn, so every control
"appeared" and none could move; it is not counted.

**On a throttled phone** (Chromium with Fast 3G and a 4x CPU slowdown, 390 px, a person's pace; `QA_THROTTLE=fast3g
QA_PHONE=390 QA_PACE=person`). Each of the 14 pages took 7.9 to 8.8 s to its load event. What moved:

| Page | `bab1cba` (run throttled-bab1cba) | `33ab276` (run throttled-33ab276) | `88add50` (run throttled-88add50) |
| --- | --- | --- | --- |
| Find jobs, signed in | 3: "See a sample job" and the live jobs 20 px down at 3 s, as "See jobs" came into a room kept 20 px short (S-54) | None | None |
| The job library | 13: "Approved email", "Email my invitation link", Apply, Sign in and three more went at 10 s, and the footer moved 489 px (S-57) | 2: "‹ Back" and "Start a job" went at 10 s (S-61) | None |
| The other 12 pages | None | None | None |

The faults a throttled phone showed are the ones a slow read of the saved sign-in makes: at full speed the sign-in is
read before the first look. On `88add50`'s build the lane passed (run throttled-88add50, 1 of 1): no move on any page.

**N-views: 320 px, phone landscape (844 x 390), 200% zoom, forced colours, reduced motion,** each on the start form, the
site's job page, Find jobs and a company's job page. In all 20 there was no sideways scroll, no control covered by
another and no control without a name, on `ba519be` (run screens2) and on `bab1cba` (run fc-after3). From `8459d90` the
lane also reads forced colours as a person sees them: a button drawn by its fill alone must keep an edge, and a list of
steps must show the current and the done steps apart from the next. On `ba519be` (run fc-before): "Post my job",
"Apply" on Find jobs and "Ask for a video" on a company's job page had no edge; the start form's steps showed the current
step as the next one, and the job page's tracker showed neither its current nor its done steps (S-56). On `bab1cba` (run fc-after3), after `6b6f6c4` and `bab1cba`: none on the four pages.

**N-keys: the keyboard alone.** A site posts a job (the description, the place chosen from its suggestions with the
arrows, the email, "Post my job" with Enter) and answers its three quick questions (two numbers and a choice); an approved
company answers a job (its choice, a note, "Send" with Enter). Each step's focus was where the walk expected it and drawn
with a ring: 13 of 13 on `bab1cba` (run access3). Run screens2 passed while it never left question 1 (`b4844c6`), and
access2 waited on a counter that had gone (`76d92c2`); neither is counted.

**What a press gives.** The lanes read what each press gave the person, not only its request:
"Post my job" after a 500, offline, Back and two tabs gave one job and one first email each (lane O, above); Enter on
"Post my job" and on "Send" answered 201 and 200 and moved the page on (N-keys); each of the site's nine presses beside a
saved answer made one meeting, and a second press was refused (M-50); a double press is in lane B-5 (WebKit, `browsers.md`).

## Every lane, by browser

<!-- LANES -->

## Faults in this test's own drivers, found and fixed

Each was a fault in a lane, not in the product; each fix is its own commit, and the lane then passed or failed on the
product alone.

There were 29, each listed with its commit, its lane and the run where it showed in `findings.md` ("Tests and
harness"). Four kinds recur and are worth knowing before the next stress test:
- **One cookie jar, many first asks at once.** The page token is a cookie; a jar without one is given a new one on
  each ask, so a lane that sends many first requests at once from one jar sees most refused with "This page needs a
  refresh". A browser asks once. Lanes now take the token once per jar (`3531734`, `2877e68`, `028956e`).
- **Reading the product's design as a fault.** The HTML part of an email links https only and draws its own footer; a
  shared redaction shows plain forms; a suggestion the site's page rightly does not show. Each was read against the code
  before it was called a finding (`0628341`, `041e24f`, `2d415b9`, `4f89aa8`).
- **A lane that passes without doing what it says.** The keyboard walk passed while it never left question 1
  (`b4844c6`); a move below the screen was counted as one a person sees (`3fb0f61`). The keyboard walk now fails when a
  question does not move on, and a move below the screen is recorded apart.

- **A page's loading state read as its end.** The start page's heading reads "Your job" while the job's status is read;
  at a script's pace the matrix's walk took it for the end of the questions (`25c92a0`). A lane's "done" must be a mark
  only the finished state draws.

A stopped run's harness left on port 4183 failed the next runs at once three times (`_portclash-*`, `_portclash2-*`,
`_portclash3-*`); those runs were run again and are not counted as results.
