# Offline job-check experiments

`scripts/qa/job-proxy.ts` measures a change to the job check without calling
the production provider. It builds the exact production request, lets a
stand-in model answer it outside the app, and puts the answer back through
the production parser, validation and result page. Nothing here runs in the
app, the worker or CI, and no customer text goes through it.

A stand-in is a proxy. It shows whether a prompt or display change helps a
capable model on the same request. It does not show what the production
model will do. Report the two separately.

## Free, no model

```bash
npx vitest run server/tests/job-proxy.test.ts
```

```bash
node --import tsx scripts/qa/job-proxy.ts replay <new-dir> --archive <path>/business-current
```

```bash
node --import tsx scripts/qa/job-proxy.ts report <new-dir> --rows
```

`replay` puts recorded production answers (`.jsonl` and `.ui` from the
historical archive) through today's display code. Add `--historical` to keep
the page exactly as it was observed. The archive must match the checkout's
suite; a changed case fails instead of being rescored. The companion
`replay.mjs` that ships with the archive reproduces the historical grades.

## One small subscription experiment

Model calls happen only with `--mode claude-plan` and a `--max-calls` limit.
The harness refuses to start when it sees an API key, a cloud-provider or
gateway route, a custom endpoint, or a login that is not the ordinary
subscription. It cannot see whether paid overage is enabled on the account;
check that in the account settings before a large run.

```bash
node --import tsx scripts/qa/job-proxy.ts capture <dir> --cases <cases.jsonl> --ids <a,b,c>
```

```bash
node --import tsx scripts/qa/job-proxy.ts generate <dir> --mode claude-plan --max-calls 3 --model claude-opus-5-5 --effort low
```

```bash
node --import tsx scripts/qa/job-proxy.ts ingest <dir>
```

```bash
node --import tsx scripts/qa/job-proxy.ts judge <dir> --mode claude-plan --max-calls 3 --model claude-sonnet-5-5 --effort medium --pass grades
```

```bash
node --import tsx scripts/qa/job-proxy.ts report <dir> --pass grades --rows
```

- `capture` stops the production caller before any transport and stores the
  request with its fingerprint. `ingest` refuses a reply whose fingerprint
  does not match.
- The generator gets the production instructions as its system prompt, the
  production input on stdin and the production schema. It has no tools, no
  session and no settings. The requested model must be the one that answers;
  a substitution, a usage limit or a changed login stops the batch.
- The reviewer sees only the job description and the rendered page. It never
  sees a file name, a variant label or an earlier grade. `--cache <file>`
  keeps the grade for a page that did not change.
- Every command resumes. Finished ids are skipped, so rerun the same command
  after a stop. `run.json` records the dataset and candidate hashes.
- `report --panel grades,grades-fable --against <baseline-dir>` averages two
  reviewers and gives the paired difference by case with a bootstrap
  interval. `--repeat <pass>` shows reviewer disagreement on identical pages.

Known proxy limits: the stand-in writes longer than the production model,
its structured output takes an extra turn, the schema is passed without its
`$schema` line, and both reviewers are from the same model family as the
generator. Keys written by a model for a new case are marked
`unauditedKeys` and never cap a score.

Keep run directories outside the repository. They hold synthetic job text
and rendered pages.

## Experiment log, 2026-12-18

Generator `claude-opus-5-5` at low effort. Reviewers `claude-sonnet-5-5` and
`claude-fable-5-2` at medium effort, blind; the panel score is their mean.
Every call was served by the model requested. The production model was not
called in any of this.

Reviewer calibration on the 12 recorded production pages: historical judge
7.92, Sonnet 7.00, Fable 8.67, panel 7.83. Sonnet differed from itself by 2
or more points on 4 of 18 identical pages, so single-page scores are noisy
and only paired means are reported.

| Run | Cases | Candidate | Panel mean | 9 or more | Below 7 |
| --- | --- | --- | --- | --- | --- |
| Practice set, baseline | 36, tuned on | `ce5834b6` | 7.67 | 6 | 5 |
| Practice set, candidate | 36, tuned on | third prompt revision | 9.11 | 27 | 0 |
| Sealed set, baseline | 99, unseen | `ce5834b6` | 7.65 | 15 | 14 |
| Sealed set, frozen candidate | 99, unseen | `09b7226c` | 8.33 | 42 | 10 |
| Sealed set, after follow-up fixes | 99, seen once | `e3ee7e02` | 8.65 | 54 | 4 |

Sealed dataset hash `bf006534`. One of the 100 authored cases was refused by
the app's own contact screen before any model call and is not scored.

- Frozen candidate against baseline on the sealed set: +0.68, 95% interval
  0.46 to 0.90, 65 better, 18 equal, 16 worse. By length: short 7.97 to
  8.62, ordinary 7.38 to 8.34, detailed 7.24 to 7.47.
- The follow-up row is not an unseen result. Its fixes came from failures
  in the sealed run: weekly hours from plainly stated days, wording that the
  sales and wage screen removed, and a labor line that read as a benefit on
  output and quality goals.
- Recorded production answers through the new display code only (12 pages):
  panel 7.83 to 8.13, interval -0.08 to 0.71. Not distinguishable from no
  change. The prompt changes have no production-model measurement.

Kept: owner-sourced numbers allowed in advice prose, with money and
contact screening on the original words; the labor line built from the
manager's figures; the
prompt's lead-with-a-choice, deciding-fact and question test; the
invitation's verb-led wording without a timeline; weekly hours from stated
days. Rejected: the labor line inside the goals block (it pushed the email
action off the first phone screen) and its first wording (it overstated the
hours that could move when part of the crew stays). Also rejected after
the full suite ran: reading a capacity period from its own quote (a pinned
test requires a mismatched period to discard the stage) and a sentence
comparing the manager's robot-hour limit with their wage (the price-copy
guard forbids it). Both were in the measured runs, so the scores above
slightly overstate what merged.

Still weak: value when the manager gives no figures (1.31 of 2), detailed
jobs, staggered shifts with no stated hours, and length. The stand-in wrote
about 110 words where the production model writes 46 to 60.

## Would the manager leave an email

`scripts/qa/job-signup.ts` asks a second blind question of the same rendered
pages: would the manager who wrote this job leave their email. Four reasons
score 0 to 2 (what they would get, when to expect it, trust, ease) plus the
decision itself, for 10. `versus` shows a reader two versions of one page in
random order and records which they would sign up on. `--reader wary` tells
the reader that big promises lower trust; the default reader gets no such
steer. These are simulated readers, not managers.

```bash
node --import tsx scripts/qa/job-signup.ts judge <dir> --mode claude-plan --max-calls 3 --model claude-sonnet-5-5 --effort medium --pass signup
```

```bash
node --import tsx scripts/qa/job-signup.ts report <dir> --panel signup,signup-fable --against <baseline-dir>
```

```bash
node --import tsx scripts/qa/job-signup.ts versus <dir> --against <other-dir> --mode claude-plan --max-calls 3 --model claude-sonnet-5-5 --effort medium --pass versus-a
```

## Experiment log, 2026-12-18, second session

Same generator and reviewers as above, every call served by the model
requested, the production model never called. Baseline `65c9df0` (prompt
`e3ee7e02`). Frozen candidate `b17b5b7` (prompt `5311d4aa`). Practice set
`scripts/qa/fixtures/typical-jobs.jsonl`, 48 short jobs written the way
managers type them (dataset `c939c310`). Unseen set: 100 jobs written by a
separate agent, never opened here, dataset `3f2135ab`; 6 of them are too
vague to review and get a clarifying question in both arms.

Two things changed how pages are graded, so earlier rows are not comparable.
The roundup box was transcribed as a bare line and readers took it for the
signup itself; it now reads as an optional unticked box. On the owner's
direction the usefulness reviewer is told that the 6 to 18 month outlook is
the company's founding belief and is not to be marked misleading. Today's
page regraded this way is the baseline below (8.24 before, 8.66 after).

| Run | Cases | Usefulness | Email intent | Would leave email |
| --- | --- | --- | --- | --- |
| Practice, today's page | 48, tuned on | 8.66 | 7.49 | 79% |
| Practice, final layout | 48, tuned on | 8.88 | 9.72 | 100% |
| Unseen, today's page | 94 pages | 8.63 | 7.43 | 74% |
| Unseen, frozen candidate | 94 pages | 8.71 | 9.75 | 99% |

- Unseen usefulness: +0.07, 95% interval -0.13 to 0.30, 31 better, 33
  equal, 30 worse. Not distinguishable from no change. Sonnet 8.19 to 8.34,
  Fable 9.07 to 9.07. Value stays at 1.31 of 2.
- Unseen email intent: +2.32, higher on all 94 pages. Expectation 0.98 to
  1.86. Side by side (60 of the 94 pairs), readers chose the candidate 92%
  (Sonnet) and 97% (Fable).
- Three unseen pages are capped at 5 in both arms because the calculator
  did not record crew or hours the manager gave.
- The unseen run was made on `b17b5b7`. The two commits after it were not
  rerun on unseen jobs. `7f5f4b5` moves the same sentences around the email
  box (below); on the practice set readers rate it level with the measured
  order. `5fe72db` changes no practice or unseen page.

Wording of the invitation, same answers, default reader, Sonnet / Fable
share preferring the first: "in the next 6 to 18 months" over "months, not
years" 94 / 100; a range over no timeframe 100 / 100; "months, not years"
over "soon" 75 / 98; the outlook line over none 94 / 88; "within the next
year or so" over "months, not years" 33 / 19. Told that big promises lower
trust, the Sonnet reader chose the range over no timeframe on 31% of pages.

Kept: the manager's own bar and the 6 to 18 month range above the email
box; what the email will hold and the model-written outlook line under the
button; a privacy line beside the box; the founding belief as background in
the prompt, never as page copy; a direct question answered in plain words;
a four-sentence answer; sentence-level salvage in the prose screen; spelled
tens and "bucks" read as figures. Rejected: "soon", "proof", a heading that
looks forward (readers split 85 / 31), a labor line from crew size alone,
and the whole invitation above the box (it put the button below the first
phone screen; the browser spec caught it). Not done: weekly hours from clock
times such as "10pm to 4am". A clock range is often opening hours or a rush
window, so it stays blank rather than risk wrong wages.

`scripts/qa/fixtures/everyday-figures.jsonl` holds 12 jobs that state crew,
hours and pay in everyday wording. On the same model replies the calculator
recorded every figure in 7 before `5fe72db` and in 10 after. The two left
use clock times. The fix did not change the three capped unseen pages.

Still weak: value when no hours or pay are given (1.3 of 2), the three
capped pages, wary readers, and length (the stand-in writes about 97 words
where the production model writes about 60).

## Experiment log, 2026-12-18, shorter email box

The owner asked for less to read in the email box and for the timeframe to
stand out. The timeframe sentence is now the only bold in the invitation,
the line under the button is one short clause that does not repeat the bar,
and the model-written outlook opens from "Why we expect this". Transcripts
show the outlook as `[Why we expect this, opens on tap]`.

Same 48 practice replies re-rendered, both readers, email intent: 9.45 with
the shorter box against 9.72 with the longer one (8 better, 19 equal, 21
worse); 100% would leave an email in both. A reader of a transcript reads
every word and cannot see bold, so it registers what was removed and not
the gain from a shorter box.

What the answer paragraph adds to leaving an email, same pages with only
the paragraph cut (offline edit, no new model replies):

| Paragraph shown     | Words | Email intent | Would leave email | Trust (0-2) |
| ------------------- | ----- | ------------ | ----------------- | ----------- |
| All four sentences  | 98    | 9.45         | 100%              | 1.94        |
| First two sentences | 47    | 9.50         | 100%              | 1.89        |
| First sentence      | 22    | 9.18         | 98%               | 1.75        |
| None                | 0     | 8.97         | 94%               | 1.57        |

The paragraph earns trust and little else: payoff and expectation barely
move. The first two sentences (the verdict, then what a machine would do
and what stays with staff) carry all of it. Shown both versions side by
side, readers still pick the longer page (two sentences against four: 98% /
83%; one or none against four: 98% to 100%), which is what a reader who
never tires of reading does.

## Experiment log, 2026-12-18, two-sentence answer

Owner's direction: the page answers the question the manager came with and
asks for an email; it is not advice on running their business. The model
now writes two sentences (the verdict and why, then what a machine would do
and what stays with staff) and a third only for a direct question. The
second pair of sentences (the tradeoff and what would make it worth it) is
gone from the instructions and the schema; an older recorded reply that has
one still reads.

Same 48 practice jobs, stand-in model, same email box, against the
four-sentence answer:

| Measure                        | Four sentences | Two sentences |
| ------------------------------ | -------------- | ------------- |
| Words in the answer (mean)     | 98             | 52            |
| Email intent (of 10)           | 9.45           | 9.43          |
| Would leave email              | 100%           | 100%          |
| Trust (0-2)                    | 1.94           | 1.91          |
| Historical usefulness (of 10)  | 8.80           | 7.68          |
| tradeoff / value (0-2)         | 1.84 / 1.28    | 1.14 / 1.02   |
| decision / scope / next (0-2)  | 1.88 / 1.92 / 1.89 | 1.83 / 1.88 / 1.81 |

Email intent paired: 13 better, 21 equal, 14 worse. Usefulness paired:
-1.13 (interval -1.31 to -0.94), all of it on the two dimensions that paid
for the removed sentences. No page marked misleading, none scored zero, no
new deterministic miss. 36 answers ran to two sentences and 12 to three or
four; 11 of those 12 answered a direct question. The historical rubric
grades a consultation, so the 9 of 10 target does not apply to this page
any more; email intent with the hard checks (money, provider claims,
consent, lost requirements) is the measure.

## Experiment log, 2026-12-18, box layout

Owner's direction: still too much text, and the lines run together. This
round changes the layout of the no-offer result page, which the stand-in
readers cannot see: they read a plain-text transcript, so they do not feel
length, grouping or type size. Nothing here was scored. The checks are the
pinned tests and screenshots at phone and desktop width.

What the page does now:

- The box has four parts with their own weight: the status ("No confirmed
  match yet", small), the manager's bar, the 6 to 18 months sentence large
  and bold right above the address, and one closing row of links (why we
  expect this, the job's details, what we save).
- One line of small print under the address replaces three. "What the
  email will hold" is gone; the earlier ablation found the first two
  sentences of the box carried the email intent (9.50 against 9.45 for all
  four).
- The details under the box ask "When should we email you?" with choices
  built from the job: its own hard part always, a pace only when its words
  gave one (in its own unit), a spending limit only when it set one. The
  reasons a site turns an offer down stay on pages that have an offer.
- The pace line under the answer is gone: it divided the manager's own
  workload back to them. The wages line keeps its figures and its money
  caveats and reads quieter than the cost row under it.

The transcript follows the page: the bar and the large line are separate
lines, the small print follows the box, and the line about what the email
holds is gone. Scores from before this entry were read against the older
transcript.

## Later production-model confirmation (not run)

Run only on the owner's instruction, since it is billed.

1. Smoke: the 12 current business cases, baseline and candidate prompt, one
   call each (24 calls). Stop if any call is not served by the production
   model at low effort, if any answer fails validation that passed before,
   or if median advice length exceeds 40 words.
2. Confirmation: 40 sealed cases drawn evenly by length, both prompts (80
   calls), graded by the historical judge and one blind second reviewer.
   Accept if no page is marked misleading, no money or consent check fails,
   and decision, scope and next do not fall. Tradeoff and value are expected
   to fall with the two-sentence answer. The same pages go through
   `job-signup.ts`; accept if email intent does not fall and no outlook line
   names a product, a company, a date or money.
3. Stop at 104 calls. No retries beyond one per transport failure. Price the
   run beforehand from the provider's current rates and the token counts in
   the smoke step; the figures here are call counts, not a bill.

## Stage 1 outcome measures

Count from records the product already keeps. No raw descriptions, contact
details or email opens.

- Verified actionable private requests per 100 businesses contacted: saved
  requests with a verified email and a screened task, over businesses
  messaged.
- Email left: requests started over result pages shown with no confirmed
  match. Compare the 6 to 18 month invitation with the previous wording on
  live traffic before treating the simulated lift as real.
- Verification completion: verified requests over requests started.
- Relevance: share of sent updates the recipient marks useful, plus
  matches that led to a press.
- Monthly roundup opt-in: share of verified requests that ticked the
  separate box. It stays unticked by default.
- Unsubscribes: per 100 updates sent, by update type.
