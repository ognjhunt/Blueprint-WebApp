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
| O-slow-check | The name check made 8 s slow | The job page came at 1039 ms, saying "Checking where your job stands…", then the first quick question. A company that read the job 6.7 s after the post read the sentence (the description holds no name) |
<!-- RECOVERY -->

## 500 companies (part D, lane M)

`e2e/qa-stress/qa-m-volume.spec.ts`: 500 approved companies (100 each for "every new job", "jobs that fit my offer",
the daily digest, email off and a suppressed address), a job that fits all of them, and the send stopped mid-way.

<!-- VOLUME -->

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

<!-- LEVERY -->

## Pages that hold still, and the press's result (parts A and F, lane N)

<!-- SCREENS -->

## Every lane, by browser

<!-- LANES -->

## Faults in this test's own drivers, found and fixed

Each was a fault in a lane, not in the product; each fix is its own commit, and the lane then passed or failed on the
product alone.

<!-- DRIVERS -->
