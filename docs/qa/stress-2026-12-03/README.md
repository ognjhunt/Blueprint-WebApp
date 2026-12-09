# Stress test, 2026-12-03

An end-to-end stress test of Blueprint before launch: a site posting any reasonable job, through proof, the quick
questions, listing, the companies' emails, their answers, a meeting and the follow-ups; what each company sees; and
how the system holds under volume and failure. Every gap found was traced to its cause; the fixes are one commit each
on `claude/jolly-albattani-e90733`
([ognjhunt/Blueprint-WebApp#1505](https://github.com/ognjhunt/Blueprint-WebApp/pull/1505)), each with a test that
fails before it and passes after. What was not exercised is in `not-covered.md`: it stays "not tested".

The stress lanes, the matrix and the WebKit config this report names (`e2e/qa-stress/`, `playwright.qa-*.config.ts`,
`scripts/qa/run-qa-stress-lanes.sh`) were removed on 2026-12-09 by the owner's choice; six lanes were kept (five to move into the core
journey, and `qa-i-companies`). The report stays as the record of that run.

| File | What it holds |
| --- | --- |
| `findings.md` | Every finding, privacy, rights and money first, with its status |
| `matrix.md` | The job matrix (brief section 3): rows, results, timings, evidence |
| `production.md` | The controlled production run through the operator door |
| `webkit.md` | Safari's engine (WebKit) as an iPhone: what ran, what it found, what it could not reach |
| `not-covered.md` | What was not tested, why, and what would cover it |

No outside party was contacted. The harness used only `*.example.test` addresses, and its outbox never reaches a mail
provider. Production was touched only through the operator door's `test-job` and `test-company`. No simulation was
asked for, so no paid World Labs or GPU work started. Production reads were counts and timestamps only.

## Baseline (main `adaa9e3`, the live WebApp; Pipeline live `9ca8127a`)

`bash scripts/cloud/bootstrap.sh` (8 steps ok) and `bash scripts/cloud/doctor.sh`: every check PASS (node 22.23.5,
npm 10.9.9, Python 3.13.18 and the Pipeline's 3.12.3 imports, Chromium 143, the site and the host reachable, the
operator door with deploy/operate/read). The live site serves `adaa9e3` (built 03:15Z); the live Pipeline serves
`9ca8127a`, commit proven. Door status before the production run: see `production.md`.

Every suite on main, in turn (emulator suites serialized under the shared lock):

| Suite | Result | Time | Notes |
| --- | --- | --- | --- |
| `npm run check` | pass | 26 s | |
| `vitest server/tests scripts` | **1 failed** | 167 s | `older-job-card.test.ts`: finding S-17, fixed |
| `vitest client/tests` | pass | 78 s | |
| `npm run test:rules` | pass | 42 s | |
| Playwright answer-journey | pass | 468 s | |
| Playwright company-links | pass | 148 s | |
| Playwright intake-backend | pass | 66 s | |
| Playwright intake-durability | pass | 52 s | |
| Playwright privacy | pass | 31 s | |
| Playwright intake | pass | 20 s | |
| Playwright site-reliability | pass | 26 s | |
| Playwright workspace | failed, then pass 7/7 | 121 s | needs the fake-auth build CI makes first (S-20, not a defect) |
| Playwright invited-beta | pass | 18 s | |
| Playwright reliability-intake | pass | 40 s | |
| `npm run build` | pass | 13 s | |
| Playwright default (static) | pass | 49 s | |
| Playwright qa-stress (the whole folder in one session) | **57 failed, 38 did not run, 2 skipped, 70 passed** | 4162 s | S-18: the lanes share one emulator. One session each, all 167 pass (`matrix.md`) |

CI on main was green at `adaa9e3`; a high advisory published since (websocket-driver, S-21) failed CI's audit gate
on this branch's first run, and would have held main's next CI-gated deploy. Fixed.

## Owner list

Each changes money values, legal words, a limit, the email plan or supply; none was changed here.

| # | Item | Why it needs the owner | Recommendation |
| --- | --- | --- | --- |
| 1 | **A deletion request 44 days old (S-01, privacy)** | One account deletion request has stood at `requested` for 44 days, past the 30-day line; its overdue alert was delivered and nothing acted on it. | Complete it today, then give the overdue-deletion alert a named owner so it cannot be read and left. |
| 2 | Spend warnings (S-04, money) | `gcp_spend_unverifiable` (the GCP budget report is stale) and `account_spend_reconciliation_outside_tolerance` (DigitalOcean). Counted spend is $10.39 of the $300 line. | Refresh the GCP budget export and reconcile the DigitalOcean account before launch traffic; while unverifiable, the spend guard reads less than it could. |
| 3 | The intake email cap (S-10, email plan) | 40 first emails a day to unproven addresses in all. From the 41st unproven poster of a day the site gets no first email, so it cannot prove its address by link; its job is still listed. | Size the cap to the mail plan before launch (a paid Resend tier), or keep 40 and alert at 30 a day; either way the 41st site should be told. The same counter is the burst bottleneck (S-26): if a global cap stays, count it on several documents with exact shares; without one, the queue goes too. |
| 4 | Supply (S-13) | Only Blueprint's internal test company may see jobs (`companies_that_may_see_jobs` 1): no site gets an answer from an outside company yet. | Approve the first outside deployment companies before launch. |
| 5 | Withdrawal, host side (S-14, privacy and rights) | Pipeline [ognjhunt/BlueprintCapturePipeline#3774](https://github.com/ognjhunt/BlueprintCapturePipeline/pull/3774) is still open: a withdrawal is acknowledged and confirmed on the WebApp record only. | Review and deploy it in a daily window; then withdraw the internal test job and read the host's receipt. |
| 6 | The brief's rules against the owner's 2026-12-02 decisions (S-02, S-11, S-12) | Invariant 1 (listed only once proven), invariant 2 (no company detail before the second press) and the "intake cap 5/day" no longer match decisions in force: a job is listed at posting; the site's page names an applying company; there is no platform-wide job cap. | Restate the three in the next brief as the code holds them, or say which decision to reverse. |
| 7 | Words while the name check reads (S-03) | A company that opens a job in its first minutes sees no word of the site and nothing saying why. | One line on the company page while the description waits for its check, in the owner's words. |
| 8 | Jobs in other languages (S-15) | Spanish, German, Chinese and Arabic descriptions read as "Other" and are titled "Automation job". | Left for later by the owner (2026-11-30); confirm it stays out of launch. |

## Summary

**The hard stops held where they were tested.**

- **Privacy.** On 49 job shapes posted through the real start form at 390 and 1280 px, no planted name, company,
  email, phone number, street address or link reached any company surface (Find jobs card, job page, PDF, email).
  Words that cannot be cleaned hold the job, and the site is told to reword it. Before the second press neither side's
  contact details reached the other, through the three ways to meet, 50 companies and withdrawal at every stage.
- **Money.** One billable event per meeting and none without one. No price on any. Double presses made one event. A
  meeting withdrawn before the company's email went was voided. The most any job's model hold reached was $0.0007 of
  its $40. No simulation was asked for, so nothing paid started.
- **Rights.** The agreement's version is recorded with every listed job. A non-US job is saved and never listed.

The one privacy item is outside the code: an account deletion request is 44 days old, past the 30-day line (S-01,
owner list 1).

**Fixed here** (one commit each, with a test that fails before and passes after):

- The site's emails named the wrong button when a company sent its offer (S-06). The wording is owner-approved.
- A signed-in site could lose what it typed on the start form (S-08).
- `/contact/robot-team` drew itself twice for a signed-in company (S-09).
- A new high advisory would have held main's next CI-gated deploy (S-21).
- Nine faults in the test suites themselves: S-17, S-19, S-23, S-24, S-28, S-29, the lanes' shared
  session (S-18), axe never running (S-22) and two lanes that skipped without a word (S-30).

**Found on Safari's engine as an iPhone, after the merge** (`webkit.md`; fixed on the branch, not in a pull request yet):

- "Send a new video" opened a page with no way to send a video, in every browser (S-32). The Chromium lane passed only
  because its driver chose the file in the 0.1 s before the page changed.
- On a phone, a place list that opened below the screen's edge could not be picked (S-31).
- Two flags: "Send a new video" moves when the job's status arrives (S-33); the new-job email's title can differ from
  the card's when the brief is slower than 5 s (S-34). Six faults in the test tools (S-35, S-36).

**Flagged, not changed:**

- Posts arriving together queue on one daily email counter: 50 at once answered in p95 7.5 s on the harness (S-26).
  It goes with the email plan.
- The job page's first status read waits up to 5 s for the name check (S-27). The first question does not wait.
- One case of the email-button mismatch remains (S-07), with a recommendation.
- The brief's invariants 1 and 2 and its intake cap no longer match the owner's 2026-12-02 decisions (S-02, S-11,
  S-12). Matrix part 2's one red check is S-02, and it stays red until the owner restates the rule or reverses the
  decision.

**Results:**

- Matrix part 1 served built: 49 of 49. Parts 2 and 3: 3 of 4 each, with the S-02 check and volume time as the two
  failures. Part 4: 10 of 10. Part 5: 5 of 5 dev-served and 5 of 5 built.
- The stress lanes, each in its own emulator session: 167 of 167 (45 lanes). In the baseline's one shared session, 57
  failed and 38 did not run. No lane found a product fault.
- Production through the operator door's test job and test company: every email went once, and the introduction and
  outcome questions worked.
- WebKit as an iPhone: the matrix's 25 rows at 390 px and 13 lanes, all passing after the fixes above (`webkit.md`).

**Before launch the owner decides:**

1. The deletion request (S-01).
2. The spend warnings (S-04).
3. The intake email cap, and with it the burst queue (S-10, S-26).
4. Supply: no outside company can see a job yet (S-13).
5. The host side of withdrawal (S-14).
6. The brief's rules (S-02, S-11, S-12).

What was not tested is in `not-covered.md`. The main gaps are:

- the public start form in production
- the paid simulation path
- 500 companies and a stop mid fan-out
- Safari on a real iPhone (keyboard, camera roll), and Firefox
- the model's own words
