# Stress test, 2026-12-04

The second pre-launch stress test of Blueprint. It extends the first (`../stress-2026-12-03/`) and does not repeat it:
jobs posted at a person's pace as well as a script's, on a throttled phone, over a year of the harness's clock, to 500
companies, through failures mid-post, on WebKit as an iPhone and on Firefox, by keyboard alone and at 320 px, 200%
zoom and forced colours; and the hold that keeps a site's contact details and place from companies, read against many
more ways of writing them. Every gap was traced to its cause and either fixed (one commit each on
`claude/confident-tesla-ea6ohd`, each with a test that fails before it and passes after) or put on the owner list.
What was not exercised is in `not-covered.md`: it stays "not tested".

| File | What it holds |
| --- | --- |
| `findings.md` | Every finding from S-37, privacy, rights and money first, with where it was found and its status |
| `matrix.md` | Matrix part 6 (123 rows through the start form, 19 of them at a person's pace and the rest at a script's), the pages as they load, and every lane run's result |
| `browsers.md` | WebKit as an iPhone, Firefox at 1280 px, the throttled phone, keyboard alone, 320 px, landscape, zoom, forced colours, reduced motion; the real-iPhone checklist |
| `production.md` | Production, read-only: counts and timestamps |
| `not-covered.md` | What was not tested, why, and what would cover it |

No outside party was contacted. The harness used only `*.example.test` addresses, and its outbox never reaches a mail
provider. Production was read only (counts and timestamps, through the operator door and `/version.json`); nothing was
posted there, no simulation was asked for and no model was run, so no paid work started.

## Baseline

| Read | Value |
| --- | --- |
| Live WebApp | `f5b7c83` at 14:36Z; `ba519be` (built 14:48:05Z) from 15:35Z, the brief's "ba519be or later" |
| `main` | `ba519be` (#1506 merged 14:36:30Z); CI on it: 9 jobs success, 1 skipped |
| This branch | based on `ba519be` |
| Live Pipeline | `9ca8127a` (door `status`) |
| Door status | capacity `warning`: `account_spend_reconciliation_outside_tolerance` (DigitalOcean, GCP); $15.45 counted of the $300 line; GCP $6.38 of $100; World Labs $0; admission allowed |
| Production counts | 62 site jobs (1 listed), 1 company that may see jobs, 183 emails sent and 10 failed (all from 2026-09), 4 introductions, 4 billable events (none with a price), 1 deletion request 45 days old |

`bash scripts/cloud/bootstrap.sh` ran first (8 steps ok, 14:43Z); `bash scripts/cloud/doctor.sh` read again at 16:06Z: 19 pass, 0 warn, 0 fail.

## Owner list

Re-read from 2026-12-03 without asking about it; each item's state today, then the new ones. Each changes money values,
legal words, a limit, the email plan or supply, or reverses an owner's decision; none was changed here.

| # | Item | State | Recommendation |
| --- | --- | --- | --- |
| 1 | **A deletion request past the 30-day line (S-01, privacy)** | **Open**: 45 days at `requested`, its overdue alert delivered. | Complete it today; give the overdue-deletion alert a named owner. |
| 2 | Spend warning (S-04, money) | **Open**: `account_spend_reconciliation_outside_tolerance` (DigitalOcean, GCP). `gcp_spend_unverifiable` is gone. $15.45 of $300. | Reconcile the two accounts before launch traffic. |
| 3 | The intake email cap of 40 a day (S-10, S-26; S-58) | **Open** | As on 2026-12-03: size it to the mail plan, or keep it and alert at 30 a day. If it is raised, raise the job brief's daily limit for unproven posters (also 40) with it: past that limit a job's new-job email names it by a fallback title and its page later by the brief's (S-58). |
| 4 | Supply (S-13) | **Open**: in the morning 1 company could see jobs, Blueprint's own test company; at 20:06Z a person declined an application and since then **none** can (`production.md`). | Approve the first outside deployment companies; until then, keep the test company approved so a posted job reaches someone who can check it. |
| 5 | Withdrawal, host side (S-14) | **Open**: Pipeline PR #3774 open since 2026-11-27, not deployed. | Review and deploy it in a daily window; then withdraw the internal test job and read the host's receipt. |
| 6 | The brief's rules against the 2026-12-02 decisions (S-02, S-11, S-12) | Not restated in this brief; the code holds the decisions. | Restate them in the next brief as the code holds them. |
| 7 | Words while the name check reads (S-03) | **Open** | One line on the company page while the description waits for its check, in the owner's words. |
| 8 | Jobs in other languages (S-15) | Left for later (owner, 2026-11-30) | Confirm it stays out of launch. |
| 9 | **No job closes after 12 months with no activity (S-43, rights)** | New. The Privacy Policy says a job closes then; nothing in the code does it. On the harness's day 380, jobs idle since day 3 to 14 were still listed. | Decide what counts as activity (a site's or company's action on the job; whether Blueprint's own automatic emails count, since they would keep a job open for ever) and what the site's page says; then a sweep unlists the job, with no email, as the window ending does. Needed before September 2027, when the oldest job could pass 12 months. |
| 10 | **Coordinates in a site's reply (S-42, privacy)** | New. Owner decision 3 (2026-11-29) keeps coordinates, plus codes and degrees to the described job's hold; a site's reply to a company's question is read for them by the model alone, whose instructions do not name them. | Read a reply with the same forms (take them out, as an address is), or add them to the model's list. |
| 11 | **A street named without its number (S-59, privacy)** | New. "at our dock on Industrial Parkway" reached every company surface; the hold reads a street only with its house number. A suite number alone and a licence plate were listed too. | Hold a capitalised name with a clear street word (Street, Avenue, Boulevard, Highway, Parkway) after "on" or "at" with no number, so the site rewords; leave a suite alone and a plate to the model pass, as S-44's forms. |

## In plain words

Blueprint was used again today the way sites and deployment companies use it, harder than on 2026-12-03: 123 more
jobs typed in many ways through the real start form, 500 companies at once with the server stopped mid-send, fifty
companies answering one job in the same second, a year of the clock, every kind of email, an iPhone's browser engine and
Firefox, the keyboard alone, small and zoomed screens and Windows' high-contrast mode. Nothing was sent to anyone outside
Blueprint and nothing paid was started.

**What held.** A posted job reached every approved company once, even when the server was stopped halfway through
sending it to 500 of them. Every meeting a site asked for was made once, recorded once as a billable event, and emailed
to both sides; a second press made nothing more. A job posted through a failure (a server error, the network gone, Back
pressed, two tabs) became one job and one first email. The emails of a job's first weeks came on the day their rules
say, said no "pilot" and no price, and every link in them opened. On this branch the pages a site and a company see hold
still while they load, read at 320 px, in landscape, at 200% zoom, in high-contrast mode and with reduced motion, and
work with the keyboard alone. Of the 123 new jobs, each was posted, refused or held as expected, and none showed a
company a site's email, phone or numbered street; none said "pilot" or a price that the site had not written. Each post
was answered in about a tenth of a second.

**What was fixed today** (each in its own commit with a test that fails before it and passes after). Six ways a site's
precise place or contact details reached companies: map coordinates before "in" a place, a US military address, a
numbered road or a rural route's box, coordinates at the end of a sentence, a phone number with a slash or a web address
with its dot in brackets, and anything of that kind in the job's success rule, which the hold did not read (S-37 to S-41,
S-48). Nineteen files that write emails were never checked for "no price" and the other promises (S-45). Five pages
moved as they loaded (S-51, S-53, S-54, S-57 and S-61, and the companies list on an iPhone, S-60), and in high-contrast mode the main buttons and the steps of a job lost their
edges and marks (S-56). After "Your jobs ›" the keyboard's place was the page's body for a moment (S-62). Thirty-one faults in the test's own drivers were fixed too, so each result is the product's.

**For the owner to decide** (the list above). The deletion request now 45 days old should be completed today (item 1).
Three items are new: the Privacy Policy says a job closes after 12 months with no activity, and nothing closes it (item
9); map coordinates in a site's reply to a company's question are taken out only by the model (item 10); and a street
named without its house number ("on Industrial Parkway") reaches companies, because the rule reads a street only with
its number (item 11).

**Worth knowing, not urgent** (flags, `findings.md`). When many companies answer the same job in the same second, most are
told "The job changed" and must press again, though the job did not change (S-55). After a restart in the middle of a
send, the rest of the send can wait about four minutes (S-50). A PDF cannot show an emoji or Chinese, Arabic or Hebrew
text and says so instead of showing the job (S-46). The emails have no one-click unsubscribe header (S-49), and their HTML
footer has no link to the website or the privacy notice (S-52). On a day with more than 40 jobs from posters who have
not confirmed their address, the jobs past the 40th reach companies with a plainer title in the email than on the page
they open later (S-58).

**Not tested** (`not-covered.md`): a real iPhone (a ten-minute checklist is in `browsers.md`), posting through the
production start form, the real model and the paid simulation, and most of the lanes in WebKit and Firefox.
