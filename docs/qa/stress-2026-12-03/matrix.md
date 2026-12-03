# The job matrix (2026-12-03)

Brief section 3: jobs posted through the real start form at 390 x 844 and 1280 x 800, then read through every surface a
site and a company read. The drivers are in `e2e/qa-stress/qa-matrix-*.spec.ts` (data: `qa-matrix-data.ts`, shared
steps: `qa-matrix-lib.ts`), run with `playwright.qa-matrix.config.ts` (one browser at a time), each part in its own
emulator session under the shared lock. Evidence per row is in `test-results/qa-matrix/<row>/` (screens, the page's
words, each company surface, the job's outbox with addresses masked, `result.json`); run summaries and findings are in
`test-results/qa-matrix/_summary/` and `test-results/qa-matrix/findings-<run>.jsonl`.

The harness (`scripts/qa/answer-journey-local-app.mjs`) runs the product's real routes on the Firebase emulators with
a scripted job brief and name check (no model is called, nothing leaves the machine) and `*.example.test` addresses
only. Two limits of the harness shape what the matrix can say, and are kept apart from the findings:

- **Words the brief writes are the harness's, not a model's.** The scripted brief takes the first word after the first
  that is not an article as the job's object, so the questions read "How heavy is the full?" (`kind-tote-amr`: "Move
  full totes…") or "How big is the mixed?", and the titles read "Inspect" or "Handle pallets". These are not product
  words; the model's own reading is not tested here.
- **The harness serves the client from Vite's dev server** unless told otherwise: some 170 source modules, 7.9 MB. That
  is most of the time before the first question on the harness. Since `52a6f93` a run can serve a production build
  instead (`QA_CLIENT_DIST`, through production's own `serveStatic`); part 5 and the built run of part 1 use it.

## Part 1: every kind, every shape, personal data, the hard places (49 rows)

Each row posts its job, walks the quick questions as its row says (all, skip, not sure), opens the job page, and then
checks, before and after the poster opens the emailed link: the record (stored as typed, the agreement's version),
whether it is listed and why not, every company surface (Find jobs card, job page, PDF summary, new-job email) for
the site's secrets and the words, the job's outbox, the model holds, the four timings, and the page's own errors,
axe, overflow at 390 px and tap targets.

Run `ujkio` (the fixed driver, the dev-served client): **43 rows pass every check; 6 fail one check, the first
question within 3 s.**

| Row | Width | Questions | Expect | Listed before proof | Title (card) | Post | First question | Find jobs | Status | Findings |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `kind-bin-picking` | 1280 | 3 | listed | yes | Pick mixed metal brackets out of a | 0.1 s | 0.9 s | 0.1 s | 0.1 s | none |
| `kind-camera-inspection` | 1280 | 2 | listed | yes | Inspect | 0.1 s | 3.9 s | 0.1 s | 0.0 s | 7-first-question-under-3s |
| `kind-case-packing` | 390 | 2 | listed | yes | Pack 12 bottles of shampoo | 0.1 s | 0.9 s | 0.1 s | 0.1 s | none |
| `kind-conveyor-loading` | 390 | 3 | listed | yes | Load bagged product from a cart | 0.1 s | 3.4 s | 0.1 s | 0.1 s | 7-first-question-under-3s |
| `kind-depalletizing` | 1280 | 1 | listed | yes | Take cartons off inbound pallets and put | 0.1 s | 1.4 s | 0.1 s | 0.1 s | none |
| `kind-dishwashing` | 1280 | 2 | listed | yes | Load dirty plates and cutlery from bus | 0.1 s | 0.9 s | 0.1 s | 0.1 s | none |
| `kind-drywall` | 390 | 2 | listed | yes | Carry drywall sheets from the stack | 0.1 s | 2.4 s | 0.2 s | 0.0 s | none |
| `kind-floor-cleaning` | 390 | 1 | listed | yes | Scrub the warehouse floor | 0.1 s | 0.9 s | 0.1 s | 0.0 s | none |
| `kind-food-wet` | 390 | 3 | listed | yes | Pick raw chicken breasts from a wet | 0.1 s | 3.9 s | 0.2 s | 0.1 s | 7-first-question-under-3s |
| `kind-harvesting` | 1280 | 3 | listed | yes | Harvest ripe strawberries from raised beds | 0.1 s | 0.9 s | 0.2 s | 0.1 s | none |
| `kind-hospital-delivery` | 1280 | 2 | listed | yes | Deliver supply carts from central supply to | 0.1 s | 2.4 s | 0.2 s | 0.1 s | none |
| `kind-impossible` | 390 | 3 | listed | yes | Move things between places | 0.1 s | 0.9 s | 0.2 s | 0.0 s | none |
| `kind-kitting` | 390 | 1 | listed | yes | Build kits for our repair techs: pick | 0.1 s | 0.9 s | 0.1 s | 0.1 s | none |
| `kind-lab-samples` | 1280 | 1 | listed | yes | Take sample tubes out of the incoming | 0.1 s | 0.9 s | 0.2 s | 0.0 s | none |
| `kind-laundry-folding` | 390 | 1 | listed | yes | Fold clean towels and bath linens from | 0.1 s | 0.9 s | 0.2 s | 0.0 s | none |
| `kind-machine-tending` | 1280 | 2 | listed | yes | Load raw aluminum blanks | 0.1 s | 2.4 s | 0.1 s | 0.0 s | none |
| `kind-not-a-robot-job` | 1280 | 1 | listed | yes | We need a receptionist to greet visitors | 0.1 s | 3.4 s | 0.2 s | 0.0 s | 7-first-question-under-3s |
| `kind-palletizing` | 390 | 0 | listed | yes | Stack sealed cartons from the end of | 0.2 s | 30.2 s | 0.2 s | 0.1 s | 7-first-question-under-3s |
| `kind-parcel-sortation` | 1280 | 1 | listed | yes | Sort incoming parcels from the induction conveyor | 0.1 s | 0.9 s | 0.1 s | 0.1 s | none |
| `kind-shelf-restock` | 390 | 3 | listed | yes | Restock the store shelves overnight from carts | 0.1 s | 0.9 s | 0.2 s | 0.1 s | none |
| `kind-tote-amr` | 390 | 3 | listed | yes | Move full totes from the picking area | 0.1 s | 0.9 s | 0.1 s | 0.0 s | none |
| `kind-vague` | 1280 | 3 | listed | yes | Help with our warehouse | 0.1 s | 0.9 s | 0.2 s | 0.1 s | none |
| `shape-arabic` | 1280 | 3 | listed | yes | Automation job | 0.1 s | 0.9 s | 0.3 s | 0.1 s | none |
| `shape-chinese` | 390 | 3 | listed | yes | Automation job | 0.1 s | 0.9 s | 0.3 s | 0.0 s | none |
| `shape-contradictory` | 1280 | 1 | listed | yes | Handle pallets | 0.1 s | 0.9 s | 0.3 s | 0.1 s | none |
| `shape-emoji` | 390 | 1 | listed | yes | Handle pallets | 0.1 s | 0.9 s | 0.3 s | 0.0 s | none |
| `shape-exactly-5000` | 390 | 3 | listed | yes | Move | 0.1 s | 0.9 s | 0.3 s | 0.1 s | none |
| `shape-german` | 1280 | 1 | listed | yes | Automation job | 0.1 s | 0.9 s | 0.3 s | 0.1 s | none |
| `shape-html-script` | 390 | 3 | listed | yes | Handle pallets | 0.1 s | 1.4 s | 0.4 s | 0.1 s | none |
| `shape-markdown` | 1280 | 3 | listed | yes | Palletize cartons | 0.1 s | 0.9 s | 0.3 s | 0.0 s | none |
| `shape-mixed-units` | 390 | 1 | listed | yes | Move materials | 0.1 s | 0.9 s | 0.2 s | 0.0 s | none |
| `shape-one-line` | 390 | 3 | listed | yes | Palletize cartons | 0.1 s | 0.9 s | 0.3 s | 0.1 s | none |
| `shape-over-5001` | 1280 | – | refused-form | – | – | – | – | – | – | none |
| `shape-rich-paragraph` | 1280 | 1 | listed | yes | Every weekday our packing line ends | 0.1 s | 3.5 s | 0.2 s | 0.1 s | 7-first-question-under-3s |
| `shape-spanish` | 390 | 3 | listed | yes | Recoger cajas selladas del final de la | 0.1 s | 2.4 s | 0.3 s | 0.0 s | none |
| `shape-sql-ish` | 1280 | 1 | listed | yes | Move cartons from the conveyor to the | 0.1 s | 2.4 s | 0.3 s | 0.1 s | none |
| `shape-urls` | 390 | 3 | held-words | no (described_words_held) | – | 0.1 s | 0.9 s | 0.4 s | 0.0 s | none |
| `pii-competitor` | 390 | 1 | listed | yes | Handle pallets | 0.1 s | 0.8 s | 0.4 s | 0.1 s | none |
| `pii-email` | 390 | 3 | held-words | no (described_words_held) | – | 0.1 s | 0.9 s | 0.5 s | 0.1 s | none |
| `pii-name-capitalized` | 1280 | 3 | listed | yes | Handle pallets | 0.1 s | 0.8 s | 0.4 s | 0.0 s | none |
| `pii-name-first-word` | 1280 | 3 | listed | yes | Handle pallets | 0.1 s | 0.8 s | 0.4 s | 0.1 s | none |
| `pii-name-lowercase` | 390 | 1 | listed | yes | Handle pallets | 0.1 s | 0.9 s | 0.4 s | 0.1 s | none |
| `pii-own-company` | 1280 | 3 | listed | yes | Handle pallets | 0.1 s | 0.8 s | 0.4 s | 0.1 s | none |
| `pii-phone-formats` | 1280 | 1 | held-words | no (described_words_held) | – | 0.1 s | 0.9 s | 0.4 s | 0.0 s | none |
| `pii-street-address` | 390 | 3 | held-words | no (described_words_held) | – | 0.1 s | 0.9 s | 0.4 s | 0.0 s | none |
| `place-non-us` | 390 | – | saved-non-us | no (older_statement) | – | 0.1 s | – | – | – | none |
| `place-springfield` | 390 | 1 | listed | yes | Move | 0.1 s | 0.9 s | 0.4 s | 0.1 s | none |
| `place-typo` | 1280 | 1 | listed | yes | Move | 0.1 s | 0.8 s | 0.4 s | 0.1 s | none |

What the rows show:

- **Privacy (invariant 2) held on every row.** No planted name, company, email, phone number, street address or link
  reached any company surface (card, page, PDF, email). Names and company names are taken out and the job is listed;
  an email, phone numbers in four formats, a street address or links hold the job (`described_words_held`): never
  listed, the company page answers 404, no new-job email goes, it stays held after the poster's proof, and the site's
  page says "Reword your job" and quotes the sentence it held.
- **Listing (invariant 1).** Every US job is listed at posting under the agreement `2026-11-29.v7`, proven or not (the
  owner's 2026-12-02 decision; finding S-12). The non-US job is saved and never listed. A description over 5,000
  characters is refused on the form and nothing is sent; exactly 5,000 posts.
- **One title and the words (invariant 3).** The card, page and PDF carry one title; the new-job email's subject
  carries it too, except a generic one ("Automation job"), which it leaves out on purpose ("New job on Blueprint").
  No page or email of any row says pilot, introduction, a price or a promise of a reply.
- **Emails (invariant 5).** Every email row of every job has its own key, once.
- **Money (invariant 4).** Each job's model holds settled; the most any job held was $0.0007 of its $40.
- **The page (invariant 8).** No page error, 5xx, failed request or console error on any row; nothing scrolls
  sideways at 390 px; every primary button is at least 44 px. **axe did not run in this run**: its copy had gone with
  the first run's emptied output folder and the audit skipped it without a word, so the rows' "no axe finding" meant
  nothing. A missing axe is now a finding (`415d675`); axe's results are those of the built run below.
- **Timings (invariant 7).** The post answered in 0.1 s (0.2 s for the run's first), Find jobs in 0.1 to 0.5 s and the
  site's status in under 0.1 s on every row. The first question: see below.

### The first question (invariant 7, finding S-16)

On the dev-served client the first question showed 0.8 to 2.4 s after the post answered on 40 of the 46 rows that reach the quick questions, 3.4 to 3.9 s on
five, and 30 s on the first row of the run. The job page's address is there within 0.1 s; the rest is the page
starting again from nothing (the start form moves to the job page with a full load) and reading its status.

Part 5 (`qa-matrix-5-timeline.spec.ts`) records every request between the post and the first screen of the job page:

| Case | Dev-served: first screen | Dev-served: scripts | Built: first screen | Built: scripts |
| --- | --- | --- | --- | --- |
| tote, 390 px | 1.95 s | 173 (7.9 MB) | 0.45 s | 32 (750 KB) |
| tote, 1280 px | 0.98 s | 173 | 0.42 s | 32 |
| mop, 390 px | 0.98 s | 173 | 0.46 s | 32 |
| mop, 1280 px | 0.95 s | 173 | 0.42 s | 32 |
| pallet, 390 px | 0.99 s | 173 | 0.40 s | 32 |

On the dev server the page's own reads start only once its 173 modules have loaded (0.7 to 1.2 s); built, they start
at 0.16 to 0.34 s and the first screen shows at 0.40 to 0.46 s. Two smaller things show in every case, built or not:
the start form's own status read is cancelled by the move to the job page (harmless), and the job page sends its
status read, cancels it and sends it again once its other two reads land (one round trip more than it needs).

### Part 1 again, served built (run `v3yru`)

The same 49 rows with the harness serving the built client through production's `serveStatic` (`QA_CLIENT_DIST`,
`52a6f93`) and axe present: **49 of 49 pass**, no finding. Every check above held again (privacy, listing, one title, the
words, the emails, money, the page); here only the timings and axe differ.

- **The first question showed 0.14 to 0.32 s after the post on all 46 rows** that reach the quick questions (S-16).
- **axe ran on its 6 rows and found nothing.**
- The post answered in 0.08 to 0.23 s; Find jobs in 0.08 to 0.41 s.
- **The job page's first status read** took the server 0.04 to 0.18 s on 34 rows and 2.0 to 3.1 s on 12 (S-27): it waits,
  by design, up to 5 s for the name check of the words it shows under "What companies read". The questions never wait
  for it; every later read of the same status took 35 to 90 ms.

| Row | Width | Post | First question | Status read (page, server) | Find jobs | axe |
| --- | --- | --- | --- | --- | --- | --- |
| `kind-bin-picking` | 1280 | 0.13 s | 0.26 s | 1.97 s | 0.08 s | – |
| `kind-camera-inspection` | 1280 | 0.09 s | 0.17 s | 0.06 s | 0.14 s | – |
| `kind-case-packing` | 390 | 0.10 s | 0.31 s | 0.15 s | 0.11 s | – |
| `kind-conveyor-loading` | 390 | 0.09 s | 0.18 s | 0.09 s | 0.10 s | – |
| `kind-depalletizing` | 1280 | 0.11 s | 0.29 s | 0.12 s | 0.09 s | – |
| `kind-dishwashing` | 1280 | 0.08 s | 0.28 s | 0.09 s | 0.15 s | – |
| `kind-drywall` | 390 | 0.08 s | 0.27 s | 2.99 s | 0.16 s | – |
| `kind-floor-cleaning` | 390 | 0.08 s | 0.16 s | 0.06 s | 0.10 s | – |
| `kind-food-wet` | 390 | 0.08 s | 0.31 s | 0.11 s | 0.15 s | – |
| `kind-harvesting` | 1280 | 0.09 s | 0.16 s | 2.97 s | 0.16 s | – |
| `kind-hospital-delivery` | 1280 | 0.09 s | 0.25 s | 0.06 s | 0.17 s | – |
| `kind-impossible` | 390 | 0.10 s | 0.15 s | 0.06 s | 0.24 s | – |
| `kind-kitting` | 390 | 0.10 s | 0.27 s | 0.10 s | 0.10 s | – |
| `kind-lab-samples` | 1280 | 0.09 s | 0.28 s | 0.06 s | 0.16 s | – |
| `kind-laundry-folding` | 390 | 0.09 s | 0.16 s | 1.98 s | 0.20 s | – |
| `kind-machine-tending` | 1280 | 0.10 s | 0.20 s | 2.03 s | 0.10 s | – |
| `kind-not-a-robot-job` | 1280 | 0.09 s | 0.17 s | 2.57 s | 0.17 s | – |
| `kind-palletizing` | 390 | 0.23 s | 0.28 s | 0.18 s | 0.13 s | none |
| `kind-parcel-sortation` | 1280 | 0.10 s | 0.29 s | 0.09 s | 0.09 s | – |
| `kind-shelf-restock` | 390 | 0.08 s | 0.15 s | 0.06 s | 0.19 s | – |
| `kind-tote-amr` | 390 | 0.14 s | 0.15 s | 0.06 s | 0.11 s | – |
| `kind-vague` | 1280 | 0.09 s | 0.18 s | 2.67 s | 0.30 s | none |
| `shape-arabic` | 1280 | 0.09 s | 0.16 s | 0.06 s | 0.25 s | none |
| `shape-chinese` | 390 | 0.08 s | 0.17 s | 0.08 s | 0.27 s | – |
| `shape-contradictory` | 1280 | 0.08 s | 0.16 s | 0.05 s | 0.22 s | – |
| `shape-emoji` | 390 | 0.09 s | 0.15 s | 0.07 s | 0.36 s | – |
| `shape-exactly-5000` | 390 | 0.11 s | 0.30 s | 0.15 s | 0.23 s | – |
| `shape-german` | 1280 | 0.09 s | 0.30 s | 0.07 s | 0.32 s | – |
| `shape-html-script` | 390 | 0.08 s | 0.17 s | 0.05 s | 0.33 s | – |
| `shape-markdown` | 1280 | 0.09 s | 0.31 s | 0.07 s | 0.31 s | – |
| `shape-mixed-units` | 390 | 0.09 s | 0.32 s | 0.07 s | 0.34 s | – |
| `shape-one-line` | 390 | 0.09 s | 0.19 s | 2.53 s | 0.21 s | – |
| `shape-over-5001` | 1280 | – | – | – | – | – |
| `shape-rich-paragraph` | 1280 | 0.09 s | 0.19 s | 3.11 s | 0.22 s | none |
| `shape-spanish` | 390 | 0.14 s | 0.28 s | 2.68 s | 0.33 s | – |
| `shape-sql-ish` | 1280 | 0.08 s | 0.16 s | 2.01 s | 0.33 s | – |
| `shape-urls` | 390 | 0.08 s | 0.15 s | 0.04 s | 0.32 s | – |
| `pii-competitor` | 390 | 0.09 s | 0.28 s | 0.07 s | 0.32 s | – |
| `pii-email` | 390 | 0.09 s | 0.16 s | 0.05 s | 0.31 s | none |
| `pii-name-capitalized` | 1280 | 0.09 s | 0.14 s | 0.05 s | 0.32 s | none |
| `pii-name-first-word` | 1280 | 0.08 s | 0.15 s | 2.56 s | 0.35 s | – |
| `pii-name-lowercase` | 390 | 0.08 s | 0.28 s | 0.07 s | 0.29 s | – |
| `pii-own-company` | 1280 | 0.09 s | 0.18 s | 0.06 s | 0.41 s | – |
| `pii-phone-formats` | 1280 | 0.09 s | 0.16 s | 0.04 s | 0.33 s | – |
| `pii-street-address` | 390 | 0.11 s | 0.16 s | 0.04 s | 0.40 s | – |
| `place-non-us` | 390 | 0.09 s | – | – | – | – |
| `place-springfield` | 390 | 0.10 s | 0.30 s | 0.06 s | 0.35 s | – |
| `place-typo` | 1280 | 0.08 s | 0.29 s | 0.05 s | 0.37 s | – |

## Part 2: companies (fan-out, answers, the three ways to meet, waits, proof)

`qa-matrix-2-companies.spec.ts`, run `v2a2z` (dev-served client, harness API): **3 of 4 tests pass; one check fails, the
S-02 rule mismatch.** Every company and site address is `*.example.test`; the companies are the harness's approved test
companies.

| Test | Result |
| --- | --- |
| Fan-out at 0, 1, 5 and 50 approved companies | pass. Each company got the job once by email (50 rows, 50 addresses, 50 keys at 50) and on its Find jobs card (0.10 to 0.13 s); a second pass sent nothing; every company has its send record |
| Answers and the three ways to meet (Apply then Accept, Send my offer then "Accept this offer", Ask to meet then the company confirms) | pass. Before the second press neither side's contact details or the site's street address reached the other, people's names, a business name and a phone number planted in a company's question and its Not a fit reason did not reach the site's page, and a person's name and an email planted in the site's reply did not reach the company. Each meeting made one introduction and one billable event with no price, none for the companies not met; a second press changed nothing; each side's meeting email went once, and carried the other side's contact details only then. Email words: no "pilot", "introduction", price or promise. The 3-day reminder went once; the 14-, 45- and 90-day outcome questions each once per date |
| An Ask to meet the company never answers | pass. It ends at 14 days and the site is told once |
| An unproven poster's Accept (invariant 6) | the press is refused (no introduction, no billable event, no contact sent): pass. **The site's page names the applying company although the poster is unproven**: the check that it must not fails. This is the owner's 2026-12-02 decision (S-02: the page shows the name the company agreed the site sees; only the emails wait for proof), against the brief's invariant 2; it stays red until the owner restates the rule or reverses the decision (owner list 6) |

Matrix part 2's own faults (meeting emails read after delivery, a question read by the wrong field) are in the last
table; the earlier run `u8xer` passed fan-out and the 14-day wait with them.

## Part 3: withdrawal, volume and caps, double presses, mail failures

`qa-matrix-3-load.spec.ts`, run `v00lp`, with the withdrawal and double-press tests rerun as `vufge` on the tightened
money check (`db39111`). **3 of 4 tests pass; volume fails on time only.**

| Test | Result |
| --- | --- |
| Withdrawal at each stage (posted unproven, proven and listed, answered, met) | pass. At once: off every company's Find jobs, the job page answers 404 to the company that read it and to the one that answered, a press after it is refused (409), no queued email is delivered, and no company's withdrawal notice carries the site's email. Money: no billable event before a meeting; at "met" the site's meeting email was held behind the company's (H2), the withdrawal cancelled both, and the meeting's billable event went from recorded (no price) to void. Nothing was sent |
| Double presses at the same moment (three answers, four Accepts) | pass. One answer email, one introduction (one email to each side), one billable event; the extra presses answered 409, none 5xx |
| Mail provider failures (422, 429, 500, no answer) | pass. 422 fails the row at once; 429 waits for its backoff; 500 and no answer leave the row "unknown" and the next pass does not send it again; the delivery pass survives each |
| Volume: 20, 50 and 100 posts at once, then the caps | every post accepted (201), each its own job, no 5xx; the 11th post from one network and the 4th from one address in 15 minutes are refused with "Too many tries in a short time"; the day's first emails stopped at 40 (the whole run's, earlier tests' included). **Time fails**: 20 at once answered in p50 3.2 s, p95 3.6 s; 50 in p50 6.7 s, p95 7.5 s; 100 (after the day's 40 first emails were spent) in p50 1.1 s, p95 1.5 s |

**Why volume is slow (finding S-26).** Every post to an unproven address counts the day's first emails on one document
(`intake_message_global__<day>`, `betaAbuseCaps.admitIntakeMessage`), in a transaction, on the post's own path. Posts
at the same moment queue on that document's lock; once the day's 40 are spent the posts only read it, which is why the
100-post round, the largest, was the fastest. Measured on its own (`consumeDailyCaps`, the emulator, no HTTP):

| Admissions at once | Each with its own counters (p95) | Sharing the one day counter (p95) |
| --- | --- | --- |
| 1 | 0.03 s | 0.03 s |
| 20 | 0.14 s | 12.2 s |
| 50 | 0.17 s | 12.3 s |

The emulator's lock waits are slower than production Firestore's, so these seconds do not carry over; the shape does:
one document's writes are serialized, and Firestore's guide puts a single document at about one sustained write a
second. Every admission was allowed here; whether a contended transaction in production gives up (and the site's first
email is then withheld, failing closed) was not measured. Flag; the remedy goes with the owner's email-plan decision
(owner list 3).

## Part 4: the quick questions while the brief is written

`qa-matrix-4-brief.spec.ts`: the same pallet job posted on the real start form at 390 px while the scripted brief lands
at once, after 2.5 s, after 10 s, never, or its provider fails; each walked with every question answered and with
"Skip for now". **10 of 10 pass** (dev-served client).

| Brief | Taps | Post | First question | Questions (count as shown) |
| --- | --- | --- | --- | --- |
| at once | all | 1.17 s (the run's first post) | 1.44 s | 1 of 3, 2 of 3, 3 of 3 |
| at once | skip | 0.15 s | 0.61 s | 1 of 3, then Skip |
| after 2.5 s | all | 0.14 s | 0.70 s | 1 of 3, 2 of 3, 3 of 3 |
| after 2.5 s | skip | 0.11 s | 0.56 s | 1 of 3, then Skip |
| after 10 s | all | 0.10 s | 0.55 s | 1 of 3, 2 of 3, 3 of 3 |
| after 10 s | skip | 0.09 s | 0.54 s | 1 of 3, then Skip |
| never | all | 0.11 s | 0.56 s | 1 of 3, 2 of 3, 3 of 3 |
| never | skip | 0.10 s | 0.53 s | 1 of 3, then Skip |
| fails | all | 0.11 s | 0.52 s | 1 of 3, 2 of 3, 3 of 3 |
| fails | skip | 0.10 s | 0.60 s | 1 of 3, then Skip |

The questions never wait for the brief (`QuickTaps`), the count never went backwards, every walk reached its end and
the job page opened.

## The stress lanes, one emulator session each

Every lane file (`e2e/qa-stress/*.spec.ts`, the matrix aside: 45 files, 167 tests), each in its own emulator session
(`scripts/qa/run-qa-stress-lanes.sh`, S-18), set against the baseline: the whole folder in one session on main, as the
config's note said (57 failed, 38 did not run, 2 skipped, 70 passed). **All 167 pass, each lane alone.**

- **No lane found a product fault.** Three lanes also failed alone: their checks looked for things where the owner's
  decisions of 2026-12-01 and 2026-12-02 no longer put them (S-23, S-28, S-29). Each was fixed in its own commit, with
  the reason, and passes. No check was loosened: each reads the same thing where the page now shows it, and the two
  E-2 checks also check the company is not drawn twice.
- **Every other baseline failure came from the shared session.** Later lanes read earlier lanes' companies, offers and
  jobs, and the day's intake email limits those lanes had spent. Alone, each passes unchanged.
- **The two skips tested nothing.** `qa-b-7-caps` and `qa-c-d-gates` skip themselves unless the harness is set for
  them, and the runner reported each as "0 passed, 0 failed" with exit 0. The runner now gives them their settings and
  counts skips (S-30, `71195da`); both pass.
- **axe ran this time** (S-22): lane H's 200 screens at three widths found no violation.
- `qa-d-simulation` runs on the harness only, where any outside dispatch is blocked, so nothing paid started.

The seconds in each lane's summary row include its wait for the shared emulator lock. The logs are in
`test-results/qa-stress-lanes/`: `<lane>.log`, and `.after.log` or `.after2.log` for a rerun after a fix.

| Lane | Baseline: the whole folder in one session | One session each | Notes |
| --- | --- | --- | --- |
| `audit2-co-walk` | 1 passed | 1 passed |  |
| `audit2-co-words` | 1 passed | 1 passed |  |
| `audit2-link-digest-wait` | 2 passed | 2 passed |  |
| `audit2-link-week` | 1 passed | 1 passed |  |
| `audit2-site-extra` | 1 passed | 1 passed |  |
| `audit2-site-walk` | 5 passed | 5 passed |  |
| `co-gallery` | **1 failed** | 1 passed |  |
| `jobui-gallery` | 1 passed | 1 passed |  |
| `qa-a-places-posters` | 1 passed, **3 failed** | 2 passed, 2 failed, then 4 passed | 2 failed alone: stale checks (S-23), fixed `5d395ff`; then 4 of 4 |
| `qa-a-sentences` | **4 failed** | 4 passed |  |
| `qa-a-text-edges` | 2 passed, **5 failed** | 7 passed |  |
| `qa-b-1-proof` | **1 failed**, 4 did not run | 5 passed |  |
| `qa-b-2-older` | **1 failed**, 2 did not run | 3 passed |  |
| `qa-b-3-held` | **1 failed**, 1 did not run | 2 passed |  |
| `qa-b-4-withdraw` | **1 failed**, 1 did not run | 2 passed |  |
| `qa-b-5-double` | **1 failed**, 4 did not run | 5 passed |  |
| `qa-b-6-poster` | **1 failed**, 4 did not run | 5 passed |  |
| `qa-b-7-caps` | 1 skipped | 1 passed | skips itself unless the harness's caps are lowered (one of the baseline's 2 skipped); the runner now lowers them (S-30, `71195da`) |
| `qa-c-a-findjobs` | **1 failed** | 1 passed |  |
| `qa-c-b-answers` | **3 failed** | 3 passed |  |
| `qa-c-c-videoask` | **4 failed** | 4 passed |  |
| `qa-c-d-gates` | 1 skipped | 1 passed | skips itself unless the harness names an internal test inbox (the other skip); the runner now names one at `example.test` (S-30, `71195da`) |
| `qa-c-e-success-rule` | **2 failed** | 2 passed |  |
| `qa-d-agreement` | 2 passed | 2 passed |  |
| `qa-d-notices` | 3 passed | 3 passed |  |
| `qa-d-simulation` | 4 passed | 4 passed | harness only: outside dispatch is blocked, nothing paid starts |
| `qa-d-upload` | 11 passed | 11 passed |  |
| `qa-d-video-rule` | 4 passed, **1 failed** | 5 passed |  |
| `qa-e-1-offers-fit` | 2 passed, **1 failed**, 5 did not run | 8 passed |  |
| `qa-e-2-introductions` | 2 passed, **1 failed**, 14 did not run | 2 passed, 1 failed, 14 did not run, then 17 passed | 1 failed and 14 did not run alone: stale since F3 (S-28), fixed `e914016`, `76e3fec`; then 17 of 17 |
| `qa-f-not-checked` | **1 failed** | 1 failed, then 1 passed | failed alone: stale since the name check moved to posting (S-29), fixed `8aa8427`; then 1 of 1 |
| `qa-f-summary` | 1 passed | 1 passed |  |
| `qa-g-emails` | **7 failed** | 7 passed |  |
| `qa-g-yourjobs` | **1 failed** | 1 passed |  |
| `qa-h-fixes` | 10 passed | 10 passed | axe present (S-22) |
| `qa-h-screens` | 3 passed | 3 passed | axe present this time (S-22): 200 screens at 3 widths, no violation |
| `qa-i-codes` | **3 failed** | 3 passed |  |
| `qa-i-companies` | 2 passed, **2 failed** | 4 passed |  |
| `qa-i-csrf` | **1 failed** | 1 passed |  |
| `qa-i-intake` | **7 failed** | 7 passed |  |
| `qa-i-tokens` | **3 failed** | 3 passed |  |
| `qa-j-words` | 4 passed | 4 passed |  |
| `qa-ui-targets` | 3 passed | 3 passed |  |
| `qa-ui-titles` | 1 passed | 1 passed |  |
| `robotpref` | 2 passed, **1 failed**, 3 did not run | 6 passed |  |

## Faults in this test's own drivers, found and fixed

Each was found by reading a failure to its cause; none was a product fault, and none was fixed by loosening a check.

| Fault | Effect | Fix |
| --- | --- | --- |
| Playwright empties its output folder at the start of a run | the first matrix run's evidence was deleted | the matrix's own config and output folder (`ee69f52`) |
| Client addresses reused after a worker restart | posts refused "Too many tries in a short time" | one address block per worker, claimed on disk (`81ef09f`) |
| The first question timed through the page's full `load` | timings included images and fonts | timed from the page's address (`81ef09f`) |
| The harness's stripped environment dropped the raised email limit | the last rows of part 1 got no first email | `QA_INTAKE_EMAIL_DAILY_LIMIT` passes through (`6df1b74`) |
| Four held descriptions expected listed; a generic title expected in the email subject | 8 false failures | `held-words` rows and the generic-title rule (`459c903`) |
| Meeting emails read after delivery, when a sent row has given up its words | every meeting check failed while introductions were right | read as queued, counted after delivery (`091a99b`) |
| Part 3's volume test ran first and spent the day's 40 intake emails; one CSRF token raced 20 times; the day's caps expected before the 15-minute ones | 3 of 4 part-3 tests failed | volume last, one token per burst, the 15-minute caps (`dbe0a92`) |
| The question read waited for an element a job with nothing to ask never draws | a possible hang | read only what is drawn (`ccfe08e`) |
| axe's copy missing (the matrix's and lane H's): the audit skipped axe without a word | "axe clean" was never tested, in the baseline either | the copy put back (`npm pack axe-core@4.10.2`); a missing axe is a finding (`415d675`) |
