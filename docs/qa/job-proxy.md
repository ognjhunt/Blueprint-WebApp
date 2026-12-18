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

## Later production-model confirmation (not run)

Run only on the owner's instruction, since it is billed.

1. Smoke: the 12 current business cases, baseline and candidate prompt, one
   call each (24 calls). Stop if any call is not served by the production
   model at low effort, if any answer fails validation that passed before,
   or if median advice length exceeds 70 words.
2. Confirmation: 40 sealed cases drawn evenly by length, both prompts (80
   calls), graded by the historical judge and one blind second reviewer.
   Accept if the paired mean rises by at least 0.4 with an interval above
   zero, no page is marked misleading, and no money or consent check fails.
3. Stop at 104 calls. No retries beyond one per transport failure. Price the
   run beforehand from the provider's current rates and the token counts in
   the smoke step; the figures here are call counts, not a bill.

## Stage 1 outcome measures

Count from records the product already keeps. No raw descriptions, contact
details or email opens.

- Verified actionable private requests per 100 businesses contacted: saved
  requests with a verified email and a screened task, over businesses
  messaged.
- Verification completion: verified requests over requests started.
- Relevance: share of sent updates the recipient marks useful, plus
  matches that led to a press.
- Monthly roundup opt-in: share of verified requests that ticked the
  separate box. It stays unticked by default.
- Unsubscribes: per 100 updates sent, by update type.
