# Findings (2026-12-04)

Numbered from S-37, after the first stress test's S-01 to S-36 (`../stress-2026-12-03/findings.md`). Privacy, rights and
money first, then the rest by what a site or company meets. "Fixed" names the commit on `claude/confident-tesla-ea6ohd`,
each with a test that fails before it and passes after (the commit message names it). "Owner" items are on the owner
list in `README.md`: they change money values, legal words, limits, the email plan or supply, or reverse an owner's
decision, which this test does not do on its own. "Flag" is a gap that protects none of the three hard stops; it is
reported and left as it is.

## Privacy, rights and money

The described-job hold (`describedJobSentenceHold`) and the redaction it shares with every surface
(`client/src/lib/contactRedaction.ts`) were read against more ways of writing a place or a contact detail than the
2026-12-03 matrix used: about 140 probe sentences through the real path (`describedJobSentenceHold` for the listing,
`describedJobWordsForCompany` for what a company reads). Five kinds were listed whole and read by companies; each was
fixed where the rule is, and the 54 suites that use the redaction or the hold pass after each fix (1593 tests). A sixth
gap was not in the patterns but in what the hold reads: the success rule (S-48).

| ID | Area | Finding | Where found | Status |
| --- | --- | --- | --- | --- |
| S-37 | Privacy | Map coordinates followed by "in" and a place ("at 30.2672, -97.7431 in the north dock", "… in Austin") were read as a size in inches: the job was listed and companies read the site's precise place. | Probe of part 6's personal-data shapes through the hold | **Fixed** `4c82247` |
| S-38 | Privacy | A US military mailing address ("PSC 1234, Box 5678, APO AE 09204", "FPO AP 96522") was listed whole: the ZIP form reads a ZIP only after a state's letters, and AA, AE and AP are not states. | Probe | **Fixed** `c23c194` |
| S-39 | Privacy | An address on a numbered road the road forms did not name was listed whole: "4500 FM 1625", "12000 RM 2222", "4500 US 290", "5000 NY-9", "12000 N IH 35", "123 CR 130", "4500 Loop 360", "Farm to Market Road 1625"; so was a rural route's box ("RR 2 Box 152", "HC 68 Box 23", "Box 152, RR 2"). | Probe | **Fixed** `18254d8` |
| S-40 | Privacy | Coordinates at the end of a sentence ("… at 30.2672, -97.7431.") were listed whole: the pair's rule read the full stop as part of the number, so the most usual way to end a sentence with coordinates passed. So were coordinates with the hemisphere first ("N 30.2672 W 97.7431") or named ("lat 30.2672 long -97.7431"). | Probe | **Fixed** `2e29b42` |
| S-41 | Privacy | "Call 512/555-0142.", "See harborfresh[.]com.", "See harborfresh (dot) com." and "IG: harborfresh_foods." were listed whole: a number with a slash was never a phone number, a web address with its dot in brackets was not one (an email written so was), and "IG" was not a network a handle is read after. | Probe | **Fixed** `5250153` (current rules only; the Pipeline's 2026-11-19 rules unchanged) |
| S-42 | Privacy | A site's reply to a company's question keeps map coordinates, a plus code or degrees: the deterministic pass does not read them on any surface but the described job's hold (owner decision 3, 2026-11-29: "the shared redaction other surfaces show is unchanged"), and the model pass's instructions name street addresses, phones, emails, links and handles but not coordinates. The model is then the only layer between a site's typed coordinates and a company. | Probe (`asWritten(t, removeIdentifyingDetails(t, identity))`) | **Owner** (reverses decision 3 for replies) |
| S-43 | Rights | The Privacy Policy says a job closes after "12 months passing with no activity on the job from the site, a deployment company or Blueprint". Nothing closes it: on the harness's day 380, five jobs whose last activity was on day 3 to 14 were still listed for every approved company (`qa-k-days`, run days4). The retention line ("365 days after the job closes") then never starts. No production job is that old yet: the oldest agreement on record is `2026-09-18.v1`, so the first could pass 12 months in September 2027. | Lane K over days (days4) | **Owner** (what counts as activity, and what the site's page says, are the owner's words) |
| S-48 | Privacy | A described job's success rule ("What counts as success?" under "Add details") is the site's own words a company reads beside the sentence (job page, PDF, deployment sheet), but only the sentence held the job. Coordinates, a plus code, degrees or an extension in it (owner decision 3's forms, which a company's deterministic reading does not take out) left the job listed: "Done when the carton is on the cart at 30.2672, -97.7431." reached companies with only the model pass between them, and with the name check off, nothing. A phone, an email, a link or a street address in it was already taken out. | Probe of the success rule through `siteWordsDeterministic` and the listing gate | **Fixed** `93c185e`: the hold reads the success rule for what that reading leaves; the site's page quotes it and offers it to reword in place. Lane B-3 with this branch's client (run held-success): 3 of 3, the new success-rule case among them |
| S-44 | Privacy (flag) | Two forms the patterns do not read, left to the model pass: a Reddit handle written `u/name` (a pattern would hold "300 u/min" and "12 u/shift", rates a job states) and a web address spelled with a space between each letter. | Probe | Flag |

Carried from 2026-12-03 and still open (counts in `production.md`): S-01 the 45-day deletion request (privacy), S-04 the
spend reconciliation warning (money), S-14 the host side of a withdrawal (Pipeline PR #3774). On the owner list again.

## Words and emails

| ID | Area | Finding | Where found | Status |
| --- | --- | --- | --- | --- |
| S-45 | Words guard | Nineteen files that write an email to a site or a company (the offer-request reminders, the reply and application reminders, the video asks, the simulation notices, the application receipt, the sign-in link, the new-job email and digest, the introduction gate, the text alerts among them) were read by no claims rule in `client/tests/publicClaims.guard.test.ts`: "no price", "no promise of a reply" and the rest were never checked on them. All 19 pass today. | Read of the guard's file list against every file with a subject line | **Fixed** `4d57b21` (the guard reads them) |
| S-46 | PDF | One emoji or one character outside the PDF's fonts (Chinese, Arabic, Hebrew, Cyrillic) replaces the whole of the site's words in the PDF with "This text uses characters this summary cannot show. Read it on the job's page." By design (`companyJobSummary.ts`: "the text is never shown with a gap"), and nothing runs off the page; but "Stack the boxes 📦 on the pallet" gives a company a PDF with no job in it. | Lane L, PDF | Flag. Recommendation: embed a font that draws them (a Noto subset) so the PDF can show what the page shows |
| S-47 | Site's words | The page and the PDF show the site's words in their plain (NFKC) form, by design: look-alike characters are made plain so a contact detail cannot hide in them. "…" shows as "...", "20 m²" as "20 m2", "Model X™" as "Model XTM", "½" as "1⁄2", "H₂O" as "H2O", and a Chinese full-width comma "，" as ",". | Lane L (render2, render3) | Flag (by design; "XTM" is the one that changes a word) |
| S-49 | Email | The new-job email and the digest, which a company can stop, carry no `List-Unsubscribe` header (the send has no headers at all, `server/utils/email.ts`). Their "unsubscribe below" link works: its page asks, and one press stops them. A mail client therefore shows no unsubscribe button of its own, and the unsubscribe route takes no one-click POST (RFC 8058): every POST needs the page's confirmation. Gmail and Yahoo ask bulk senders for one-click unsubscribe; Blueprint sends far fewer emails today (183 sent in all, `production.md`). | Lane L (render3): the lane looked for the header | Flag. Recommendation: before company volume grows, send `List-Unsubscribe` with the sealed link and `List-Unsubscribe-Post: List-Unsubscribe=One-Click`, and let a POST with that body stop the emails (a scanner's GET still never does) |
| S-52 | Email | An email's HTML part, the one most mail apps show, carries less in its footer than its text part. Every email's text part ends with the website address (`withTextFooter`); the five a company can stop (a new job, the digest, the two simulation notices, open jobs; `appendCommercialEmailFooter`) end with "Privacy: …/privacy" too. The HTML part draws its own footer by design (`emailLayout.ts`): the reply note, the postal line and, for those five, an "Unsubscribe" link on the same address as the text part's (built with the product's code at https: the same href). It has no link to the website and none to the privacy notice. Measured: 57 of 57 footer links the HTML left out in L-every, none in an email's body. | Lane L (render4); the product's own code at https and at the harness's http origin (`output/qa-2026-12-04/render4/email-links-probe.txt`) | Flag. Recommendation: draw the text footer's website and privacy links in the HTML footer, beside "Unsubscribe". No law named here asks for them; a reader who wants the privacy notice from the email has it only in the text part |

## What a site or a company meets

| ID | Area | Finding | Where found | Status |
| --- | --- | --- | --- | --- |
| S-50 | Sending (500 companies) | A send cut off by a restart goes on at the job's next look, not at the next pass: its start puts that look a minute out (`jobAutoSend.ts`, "looked at again in a minute if this call is cut off"), and the sweep takes only jobs whose look is due. Measured with 500 companies, the send stopped at 200: after a SIGKILL the other 300 got the job 60 s after the restart; after a SIGTERM, 249 s (six passes of about 37 s found nothing due). Every company got the job once either way. The extra three minutes after a SIGTERM were not traced: the restarted harness logs nothing of it. | Lane M, run volume4 | Flag. Recommendation: a pass right after a start could take every job with a send under way (`company_auto_send_fanout` set) whatever its look; a deploy sends SIGTERM |
| S-51 | Pages that hold still | A company's job page and its job library show one "Loading…" line with the footer right under it, in view; when the job or the jobs arrive, every footer link goes down the page (1016 px and 345 px at 1280 px). The start form already holds the screen's height while it loads, for this reason. | Lane N-moves, run screens2 | **Fixed** `fa08438` (the same rule on both loading states) <!-- S51 --> |

## Tests and harness

Faults in this test's own lanes and helpers, not in the product. Each is fixed in its own commit, and the lane then
passed or failed on the product alone.

| Commit | Lane | Fault | How it showed |
| --- | --- | --- | --- |
| `dcfd619` | Helper `staff()` | It saved the staff token only after making the account, so twelve callers at once each made the same account, and eleven were refused with `EMAIL_EXISTS` | Lane M, run volume2 |
| `3531734` | M | Twelve first reads of `/api/csrf` at once from one cookie jar each got a new token, and the last cookie set left the others refused (403) | Lane M, first run |
| `26656ed` | N | Sign-in takes an approved company to its job library at `/contact/robot-team`; the lanes waited for `/jobs`, the public Find jobs page | Lane N, run screens |
| `9118ecf` | Matrix part 6 | "Change" appears once every question on the job page is answered or skipped; the lane looked for it while a question was still open | k6-bagging, k6-screwdriving-assembly |
| `3c971bb` | Matrix part 6 | A row whose place the form asks the site to choose was timed from the first press, which the form answers by asking (6.1 s; the post itself took 0.1 s) | pl6-portland-ambiguous |
| `2d415b9` | L | L-pdf compared the PDF with what the site typed, not with the job page, which shows the plain forms by design (S-47); L-every asked for a pick-and-place offer on a palletizing job, which the site's page rightly did not show | Lane L, run render2 |
| `ef8ab42` | K, L | The fake provider is given the sha256 of the outbox row's id as its key; the lanes read the row's own key and recorded every email's kind as unknown | Lane K, first run |
| `5a9e3ef` | L | The job page's sign-in waited for a Terms prompt that a company which had agreed by API never sees; serial mode then skipped the other tests | Lane L, first run |
| `4f89aa8` | K | A carton put "on the pallet" reads as palletizing, which neither day-0 offer fits, so the site's page showed no offer to ask for | Lane K, first run |
| `3f68e13` | M | Each automatic send is stored as `system-<company id>`; the lane compared the document's name with the bare id and read all 500 companies as missing a card and all 500 sends as strangers | Lane M, run volume3 |
| `d21f0b6` | M | The digest companies' choice was saved with `jobEmailJobs: "all"`, which Settings never saves; the product rightly read the default (an email per job), and the digest was never tested at 500 companies. The lane also now reads the next day's digests | Lane M, runs volume3 and volume4 |
| `5e7e394` | M | It counted the emails per job 15 s after the delivery was killed; an email whose send the kill cut is leased for 5 minutes and then sent again with its key, so 299 of 300 was the count's moment, not a loss. It counts again after the next day's pass | Lane M, run volume4 |
| `88aebd1` | O | It read a company's job under `body.job`; the read puts it under `item`, so "sentence: null" was recorded for a read that held the sentence | Lane O, run recovery |
| `29dc0f6` | O | Once the first tab's post is answered, the second tab offers "Return to saved job"; the lane pressed only "Post my job", "Recover saved job" or "Try again", and waited for the test's 300 s limit | Lane O, runs recovery and twotabs-trace (the trace showed the tab's words) |
| `0628341` | L | The HTML part links an https address only; the harness's origin is http, so the lane read every text link as missing from the HTML (272 problems). Also: the apply page's "Lost or expired link?" read as an expired link; the ops decide link, opened after the lane approved by API, rightly answers 409; a company's website in the meeting email | Lane L, run render3 |
| `3697a71` | L | It withdrew a job on day 16 with its day-0 link (expired after 7 days: 404); it waited for a `List-Unsubscribe` header the product does not send (S-49) | Lane L, run render3 |
| `3fb0f61` | N | It counted a control that shifted while below the screen as a move a person sees; such a shift is now noted apart | Lane N, run screens2 |
| `041e24f` | L | Its email check asked for every link of the text part in the HTML part; the text part's footer stays in the text part by design and the HTML draws its own, so the website, privacy and unsubscribe lines read as 57 missing links. The body's links are checked as before; the footer is held to its design and what it leaves out is recorded (S-52) | Lane L, run render4 |
<!-- LANEFIXES -->

Two faults were in this session's runs, not in the lanes:
- A harness left listening on port 4183 by a stopped run made the next six runs fail at once (kept as
  `_portclash-*`). When a run is stopped, stop its whole process group.
- `server/tests/reliability-encrypted-notification.test.ts` fails in a shell that has `GIT_CONFIG_COUNT` set (this
  cloud session sets 3), because `git rev-parse HEAD` errors there. It passes 8 of 8 with the variable unset. Nothing
  in the product depends on it.
