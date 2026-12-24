# Capability research: the weekly watch

Customers can privately ask Fullshift to email them when robots become able to do their task: cheaper, faster, a
specific step proven, available in their state. Staff review each request and approve each email one at a time (owner,
2026-12-16, `docs/decisions/owner-decisions.md`: no automated matching or sending). This runbook is the weekly research
that tells staff when something actually changed.

Nothing in this routine sends mail, reads a private request or writes to the database. The watch reads the public pages
we already cite and writes a report. Every email is still previewed and approved by a person in Admin.

## Who and when

One staff member, once a week, after the Monday run of the **Capability watch** workflow
(`.github/workflows/capability-watch.yml`, Mondays 06:17 UTC). It usually takes under an hour.

Start with two kinds of work: **Packing and kitting** (three companies show it at customer sites on their own pages,
the most of any kind) and **Palletizing** (two; Moving things between places and Food portioning also have two, and
join once the first two are routine). Read every changed source, but follow up first on those two kinds.

## Read the report

Open the latest Capability watch run in GitHub Actions. The report is in the run's summary and in the
`capability-watch-report` artifact. A run that found changes ends **failed** on purpose, with "Sources changed: read the
report in this run's summary", so GitHub emails the owner; a Slack line is posted too when the webhook is set. A run that
ends failed with another message could not run at all: read its log.

The report has these parts:

- **Changed**: each page whose lines changed since last week, with the company, the address, the date read, the kinds of
  work it is listed for, the new lines quoted from the page, and how many lines are gone. Under "Where to look" it names
  the exact Admin filter, for example "Admin → Jobs → Private requests: Work = Packing and kitting, Condition = Lower
  price". The conditions are a keyword guess; check them against the quote.
- **First reading**: a page read for the first time. Not a change.
- **No change**.
- **Could not read**: a page that timed out or moved. Not a change. Open it by hand; if the company moved the page, update
  the reference list (below).
- **Before you act**: the fixed checklist. Follow it every time.

The quotes are the company's own words, read by a script. Open the page and find the sentence yourself before you use
it. A line can be new only because the page was reworded.

## Record each change

For every change that could matter to a customer, write down:

- the source date (when the company published it, if it says, and the date you read it);
- the service area (which states or cities the company's own page names);
- the task (what work, in the company's words);
- the units (picks, cases, rooms, items) and the pace, if a number is given;
- the run length (hours a day, shifts, how long it has run);
- the staffing (people on site, remote operators);
- the price basis (per robot-hour, per pick, per month, set-up, minimum hours);
- what changed from last week.

## Update the reference list, then the data files

1. Update `docs/reference/ai-robot-deployment-companies.md` first: the row, the "Details and sources" paragraph, the
   status and the date checked.
2. Then the files derived from it: `client/src/data/jobKindToday.ts` (examples and the date) and
   `client/src/data/companiesNotJoined.ts` (robot, terms, published rate).
3. Run `npx vitest run client/tests/data/jobKindToday.test.ts client/tests/data/companiesNotJoined.test.ts`. They check
   every example and figure against the list; their messages say what to fix.
4. If a cited address changed, the next watch reads it as a first reading. That is expected.

## From a change to a customer email

1. Admin → Jobs → Private requests.
2. Find the requests the change could matter to. When the change is an offer a company published on Fullshift, or a
   reviewed evidence key, paste the company link (or the key) under **Start from a change** and choose **Find matching
   requests**: it lists the requests an email could be previewed for now. Otherwise set **Work** and **Condition** to
   what the report named and choose **Review requests**.
3. **Check a company** on one request: confirm the company and what its own page says.
4. **Preview email**: read the whole message as the customer will.
5. **Confirm comparable work and email this person**: one person, one approved email.

Reviewed outside evidence (a pace, a proven step, a new state, a date) goes into `reviewedEvidence` in
`server/utils/taskUpdateChanges.ts` by a code change, with its source address and publish date, and is reviewed like any
other change. It takes every condition except price. Never type evidence into a request.

## Three rules

- **A demonstration is not a local opening.** A video, a trade-show demo or a trial elsewhere does not mean a company
  works in the customer's state. Say a company serves a state only when its own page says so.
- **Verify and compare a full total before any price message.** Check the terms yourself, then compare the full cost for
  the customer's hours (minimum hours, set-up, deposit), not a rate alone.
- **One approved email at a time.** Each email is previewed and approved in Admin. Nothing is sent in bulk.

## What to write down each week

Keep a short weekly tally, counted by hand from the staff view:

1. How many verified private requests there are: Admin → Jobs → Private requests with every filter empty, counted across
   all pages.
2. How many of those name both a state and a condition. These are the ones staff can act on.
3. How many approved update emails went out that week.

Keep these apart from clicks, posted jobs, meetings and working robots. They are different events: never add them
together, and never present private requests as public demand. Where a number cannot be tied to an outreach effort,
record the raw count and say so.

## Run it by hand

`npm run research:watch` reads every cited page and writes a report under the ignored `output/` folder; it prints the
report's path. Add `-- --json` for a short summary. Without `--write` it does not change the snapshot
(`docs/reference/capability-watch.json`, the committed seed; the weekly run keeps its own copy as an artifact). Do not
commit a snapshot made on your machine. Exit codes: 0 nothing changed, 2 something changed, 1 it could not run.

## Before telling customers about follow-up widely

Before telling customers about follow-up widely, do one full round trip with a test mailbox: save a request, verify it,
send yourself an approved update, open the review link, then delete the request with the stop code.

## Private follow-up in the staff console

The application and the public watch CLI share the page reader and change detector. They keep separate baselines. The application uses a fixed list of public pages and deterministic rules. It calls no language model and submits no job data to providers.

- Both switches in `.env.example` default to off. On the production recovery worker, `FULLSHIFT_WEEKLY_RESEARCH=1` enables a weekly scan. The worker checks hourly, starting a new week on Monday at 07:00 UTC. It catches up after downtime. A lease prevents overlap. A local run can exercise the same loop with fixture pages in `server/tests/weekly-research.test.ts`.
- The first read records a baseline. The next scan compares page text, proposes changes and lists reasons to doubt each claim. A missing or failed source puts its drafts on hold. Only recent, dated changes from the allowed list can be reviewed. Keep private data out of public research.
- Under **Jobs → Waitlist and requests → Open research**, compare the needs by job type with the source list. Check the original page, date, assistance, failures, sustained output and relevance. Reject stale or unsupported claims. Classify only the demonstrated step. A trial reported by a company still needs independent validation. Withdraw the finding if the evidence changes.
- **Drafts** compares findings with eligible private requests on demand. Read the private context separately from the outgoing preview. A generic illustration conveys the task. The linked public source is the evidence. Discard a poor fit. Never infer a provider match from a demo.
- **Delivery** stays off until a separate production setting, `FULLSHIFT_RESEARCH_MAIL=1`, is enabled. The scan never sends. Each individual message still needs review and approval. The scheduler retries only previously authorized messages. Sandbox mode writes to an isolated test inbox. Do not enable either production switch for local tests.
- **Meetings** records the customer request. The staff Slack channel is told once, with the reference and company only. Confirm the provider’s interest independently and obtain permission on both sides before sharing anything. Record each subsequent step only after it happens. This console never discloses the saved job to a provider.
- Review misses each week. Check source gaps, overturned findings, actual provider responses and pilots. Summary figures cover active, eligible requests and can fall as requests expire or are withdrawn. An accepted message cannot prove a human read it. Reopens count requests, not email opens.

### Research-only rollout

On the production web service, set `FULLSHIFT_WEEKLY_RESEARCH=1`, `FULLSHIFT_TASK_MAIL_PAUSED=1` and `FULLSHIFT_RESEARCH_MAIL=0`. The startup log should report the pause and the weekly result should report the week, successes, baselines and failures. Check the staff research screen for unreadable sources. The public-page watch has no access to the mail transport.

The hold blocks all private task deliveries including welcome, edit links, legacy codes, provider notices and scheduled retries. New signups receive no queued welcome to release later. The original tab can still edit or withdraw a new request for 30 minutes. Support can process deletion requests afterward. Other account mail is independent. Before lifting the hold, review outstanding deliveries. Only an explicit `FULLSHIFT_TASK_MAIL_PAUSED=0` permits task mail alongside the weekly scan. Keep research mail disabled until separately approved.

### Staff submissions and welcome delivery

In **Jobs → Waitlist and requests → Open research → Evidence**, select **Add research**. For a weekly search in Codex or Claude Code, use **Copy research prompt**. It includes the applicable job categories and public research questions only. Keep customer text, addresses, facility names, budgets and private links out of the search. Read the original sources yourself.

Use **One source** or **Paste JSON**, select who did the research and save for review. An array can contain 1–20 records with exactly these fields.

| Field | Value |
| --- | --- |
| company | Public company name, 2–80 characters |
| kind | One of the task codes in the prompt |
| published | Original date in YYYY-MM-DD format within the past 90 days |
| url | Public HTTPS page or video, without tracking or private parameters |
| summary | 12–500 characters covering the observed step, human help and limitations |

A bad row rejects the batch. Existing links for the same category are skipped, including withdrawn evidence. The separate staff inbox has room for 150 recent records. Submissions age out of eligibility 90 days after publication. The server never fetches a pasted link or adds it to the weekly watch. Check the source, company name, date and claims before approving the demonstrated step. Check the link again before sending and withdraw evidence that disappears. Staff summaries stay out of outgoing text.

For normal operation keep the weekly watch enabled. On the production web service set `FULLSHIFT_TASK_MAIL_PAUSED=0` to allow new welcome emails and requested edit links. Signups during the hold have no welcome queued for backfill. Set `FULLSHIFT_RESEARCH_MAIL=1` to allow individual staff approvals. A saved source, an approved finding and a preview each send zero messages. Check relevance, permission and the actual email before approving one recipient at a time. To suspend research delivery alone, set `FULLSHIFT_RESEARCH_MAIL=0`. To suspend all private request mail, restore the hold above.
