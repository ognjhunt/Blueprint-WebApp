# Faster from push to live: design

Date: 2026-12-17. Owner: "make the deploy process 100x faster", then, on three
options laid side by side, "Build option A", then "also make the pushing/merging
process 100x faster".

Where the owner left a choice open, the choice is marked **(agent's call)** so
the owner can overrule it.

## Why

A change waits twice. Measured on 2026-12-17 over the last 44 merges:

- **Push to mergeable: about 14 minutes.** A pull request's checks run three
  slow jobs one step after another: the core journey (12.5 minutes), the unit
  tests (7.5 to 12 minutes) and the browser tests (6.7 minutes). Every new push
  starts them again.
- **Merge to live: about 16 minutes.** Main runs the same checks again on the
  same content (13.5 to 16 minutes), then the host builds and swaps (2 minutes
  20 seconds).
- **The second run is a repeat.** 17 of 44 merges happened after the pull
  request's checks had passed on the very content that landed. 23 happened
  while those checks were still running, so two identical runs went side by
  side. 2 were stale and 2 had no passing run.
- **The second run sometimes disagrees.** Main went red 4 times; for 3 of them
  (#1594, #1595, #1606) the pull request's run on identical content had passed.

100x is not available: the host builds from source on every release, which is
about 2 minutes, and checks that gate a merge have to run before it. The
targets here are about 3 minutes from merge to live and about 5 minutes from
push to mergeable.

## Goals

- A merged change whose content already passed in its pull request is live in
  about 3 minutes.
- A pull request's checks finish in about 5 minutes.
- No check is removed, weakened or made advisory.

## Not goals

- Changing the host, or how the host builds.
- Changing which checks are required to merge, or who may merge.
- Making any single test faster.

## What would make this a failure

- A commit reaching production whose content never passed the slow checks.
- A change that passes while one of its checks did not run.
- Privacy and money gates running less often per change than once on its exact
  content.

## Approaches

- **A. Once is enough** (picked by the owner). Main takes the pull request's
  result when the content and the base are identical; otherwise it runs
  everything as today. About 3 minutes from merge to live. Cost: an
  intermittent fault gets one chance to show, not two.
- **B. Ship on the first pass, still run the second.** Same speed. Production
  can briefly hold a commit whose second run fails, and it needs an automatic
  rollback. More moving parts and a second deploy path.
- **C. Twice, but side by side.** The gate is unchanged; the slow checks are
  split across machines. About 9 minutes from merge to live.

C's mechanism is also what shortens the wait before a merge, which is the
owner's second request, so it is part 2 here.

## Part 1: main takes the pull request's result

### What a pull request's run records

The first job (`release-scope`) already works out what changed. It also works
out two more facts about the commit it tests, which is GitHub's test merge of
the pull request into main:

- `tree`: the content, as git's tree id.
- `base`: the main commit that content was merged on.

A job named `tested tree <tree> on <base>` then appears in the run. It does no
work; its name is the record. (The workflow already keeps a fact in a step's
name: "Confirm automatic deployment admission".) The record is written only
when the test merge has exactly two parents, the second is the pull request's
head, and the first is the base the scope was worked out against. Otherwise
there is no record and main runs everything.

### What main does

On a push to main a job, `pull-request-result`, answers one question: did a
pull request's run already pass on this exact content, on this exact base?

1. It takes the pushed commit's tree and the commit main was at before the push.
2. It finds the pull request this commit merged (the commit's second parent,
   and GitHub's list of pull requests for the commit).
3. It looks at that pull request's runs of the CI workflow, from this
   repository only, for a job named `tested tree <tree> on <base>` with those
   two values.
4. A run with that job that concluded `success`: the answer is yes.
5. A run with that job that is still going: it waits, asking every 10 seconds
   for up to 30 minutes, and takes the run's conclusion.
6. Anything else (no pull request, no such job, a failed or cancelled run, a
   lookup error, a timeout): the answer is no.

On yes, the slow jobs are skipped: the unit tests, the core journey, the
browser tests and the public copy check. The quick jobs still run on every
push to main: types, rules parity, contract mirrors, claims, the build and its
smoke test, and the rules emulator suite, about one minute **(agent's call:
they also check things outside this repository that can change between the
pull request's run and the merge; skipping them too would save about 40
seconds)**.

On no, everything runs as today.

The deploy workflow's gate does not change. It still fires only when main's CI
run for the exact commit concludes `success`, and a manual release and the
rollback's predecessor check still find that run.

### Fail closed

- The deciding job has no condition of its own, so it is never skipped. A
  skipped job would skip the jobs that wait on it, and a run with only skipped
  jobs reads as green.
- The slow jobs are skipped only on the literal answer `true`.
- If the deciding job itself fails, the jobs that wait on it are skipped and
  the run is red: nothing deploys.
- On a pull request the job answers no at once and nothing changes.

### The deploy step

The step that waits for the host reads both services in one loop every 5
seconds (it waited for the web service, then the worker, every 15), and asks
the live site for its version every 5 seconds (it asked every 30). The time
limits, the failure statuses, the health checks and the rollback are
unchanged.

## Part 2: the slow checks run side by side

### The core journey

Five steps in one job become lanes of one job, each on its own machine with
its own emulators:

| Lane | Runs | Alone today |
|---|---|---|
| `journey` | the outreach walk, the core journey, the stress flows | part of 5.5 min |
| `site-journeys` | the privacy and money journeys (`site-journey-*`) | the rest of 5.5 min |
| `gates` | the six gate lanes, a session each | 3.7 min |
| `links-intake` | the company links, the intake backend, intake durability | 2.6 min |

The journey spec needs a session with no approved company, and the site
journeys approve several, which is why they sort after it today. In a session
of their own that constraint is met by construction. The builder proves the
site journeys pass alone in a fresh session before splitting them; if they do
not, `journey` and `site-journeys` stay one lane and the wait is about 6.5
minutes, not 5. `npm run test:core-journey` keeps running both for anyone who
runs it by hand.

### The unit tests

On a full-scope change the suite runs as four shards, each on its own machine,
each with the check that tests did not change tracked files. The job named
`test` then merges the shards' coverage and applies the same floor as today
(lines and statements 25.5, functions 35, branches 50). If the shards'
reports cannot be fetched, `test` runs the whole suite itself, as today:
storage trouble costs time, never a skipped floor. On a narrower scope one
shard runs the related tests and the safety tests, as today, and the others
have nothing to do.

### The browser tests

The fixture specs (4 minutes; they start their own servers and need no build)
move to their own machine, beside the rest. The job named `e2e` passes only
when both passed.

### Names that must not change

Branch protection requires `build`, `check`, `test`, `e2e` and
`rules-emulator`. Those five names keep reporting on every pull request.
`test` and `e2e` become the jobs that collect their parts: they always run,
and they fail when any part failed or was cancelled.

## Tests

- The decision (`pull-request-result`) as a function over runs and jobs: yes
  only on an exact name and `success`; waits on a run in progress; no on every
  other case, every error and a timeout; other repositories' runs ignored.
- The workflow's shape, read as data: the deciding job has no condition; every
  slow job waits on it and is skipped only on `true`; the quick jobs wait on
  nothing; the five required names exist; the collecting jobs always run; the
  admission job waits on every gate.
- The record: written only for a two-parent test merge on the scope's base.
- Shards: a full scope runs its shard with coverage; a narrower scope runs its
  tests in the first shard only.
- The deploy step's pinned probe tests keep passing unchanged.

## Left to the builder

- File and function names not given here.
- The proof that the site journeys pass alone, and the fallback if not.
- How the shards hand their coverage to `test`.
- The runbook's "How a deploy happens" section, the documentation index and
  the command list, as the guards ask.

## Not built here, for the owner

- **Merge when green.** The repository allows auto-merge. Turning it on for a
  pull request merges it the moment the required checks pass, and with part 1
  the deploy follows with nothing to re-run.
- **The worker's build.** The worker runs the full client build, which it never
  serves, and is the last to go live. Building only the server for it would
  save about 30 seconds per release; its build command is set by hand in the
  host's dashboard.
- **Below 2 minutes.** Shipping prebuilt output, or serving pages from a CDN,
  is a hosting change and a project of its own.
