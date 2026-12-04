# Safari's engine as an iPhone (2026-12-03 and 12-04)

Asked after the merge of #1505: "a check on Safari for iPhone". The user's Mac was not attached, so iOS Safari itself
(Apple's iOS Simulator or a phone) could not be run. What ran is WebKit, Safari's engine, in Playwright's build for
the repo's Playwright 1.57, with Playwright's iPhone 13 profile: 390 × 664, touch, a mobile viewport and iOS Safari's
user agent. It is the same harness as the rest of this test (real routes, the Firebase emulators, a scripted job brief,
`*.example.test` addresses only, an outbox that never reaches a mail provider), serving the production build of the
client (`QA_CLIENT_DIST`). Nothing in production was touched.

Config: `playwright.qa-webkit.config.ts` (its header says how to install WebKit beside the image's Chromium and run a
file). Each file ran in its own emulator session under the shared lock.

The fixes below are commits on `claude/jolly-albattani-e90733` after #1505 merged; they are not in a pull request yet.

## What ran, and how it ended

The matrix's 390 px rows and the lanes a site on a phone goes through. A row's first result is the first WebKit run;
"Final" is after the fixes named.

| Run | First | Final | What changed it |
| --- | --- | --- | --- |
| Matrix part 1, every 390 px row | 2 failed in the first 26 s | **25 of 25** | Driver: `5e8bc98`, `64fce0a`; the watcher `51506c6`, `1155a99` (S-35, S-36). axe ran on two rows (`palletizing`, `pii-email`): no violation |
| Matrix part 4 (the quick questions while the brief is written) | 10 of 10 | 10 of 10 | |
| `qa-a-places-posters` | 4 of 4 | 4 of 4 | |
| `qa-a-text-edges` | 4 passed, 3 failed | **7 of 7** | The watcher (S-35): 6 passed, 1 failed; then the place fix `3ce4283` (S-31) |
| `qa-b-1-proof` | 5 of 5 | 5 of 5 | |
| `qa-b-3-held` | 2 of 2 | 2 of 2 | |
| `qa-b-5-double` | 5 of 5 | 5 of 5 | |
| `qa-ui-targets` | 3 of 3 | 3 of 3 | |
| `qa-ui-titles` | 1 of 1 | 1 of 1 | |
| `qa-c-c-videoask` | 4 of 4 | 4 of 4 | |
| `qa-d-agreement` | 2 of 2 | 2 of 2 | |
| `qa-e-2-introductions` | 8 passed, 1 failed, 8 did not run (twice) | **17 of 17** (Chromium 17 of 17) | The kernel killed WebKit for memory at the ninth test, both times; the lane now closes each job page when its test ends (`d90aa00`, S-36) |
| `qa-g-emails` | passed (its counts were lost, see below) | 7 of 7 | |
| `qa-g-yourjobs` | 1 of 1 | 1 of 1 | |
| `qa-d-upload`, less its two mid-upload tests | 8 passed, 1 failed | **9 of 9** (Chromium, whole lane: 11 of 11) | The second-upload test failed 4 times in 8: S-32 (`d144914`) and the lane's wait (`6bfb945`, S-33); then 4 of 4 |
| New: the place suggestions open in view (`e2e/description-first-intake.spec.ts`) | | 2 of 2 | Run through the harness (see "Test servers" below) |

The two mid-upload tests slow the upload through Chromium's DevTools protocol, which WebKit does not have; they were
not run here and stay Chromium-only.

## What WebKit found

- **S-32, the largest: "Send a new video" led nowhere, in every browser.** On a job posted from its description, the
  press opened the new-video link, which drew its upload step and, about 0.1 s later when the job's status arrived,
  the job's own page in its place: no file input. The Chromium lane passed only because its driver chose the file
  inside that 0.1 s; WebKit's driver is a little slower and lost the race in 4 of 8 repeats. At a person's pace (3 s)
  Chromium shows the same dead end. Fixed in `d144914`: on a new-video link only the link's own upload counts, and the
  job's page does not stand in for its upload step. A lane that passes is not proof a person can do the same thing:
  this lane was among the 167 of 167 that passed on Chromium.
- **S-31: on a phone, a place list that opens below the screen's edge cannot be picked.** The list closes on any page
  scroll. After a long description the place field sat at the bottom edge, its list opened out of view, and the scroll
  that reached it closed it. A phone's keyboard over the lower half of the page puts the list in the same place. Fixed
  in `3ce4283`: the list is brought into view as it opens (the visual viewport, so the keyboard counts), never so far
  that the field leaves the screen. The new test fails on Chromium too before the fix.
- **S-33 (flag):** before the job's status arrives, "Send a new video" sits under "Video received."; once the answer
  arrives it moves under "Job settings", and a fold-out opened in that moment closes. Only a slow connection makes the
  moment long enough to meet.
- **S-34 (flag):** in a diagnostic rerun of one 390 px row (`kind-tote-amr`) the new-job email named the job "Move full
  totes" and its card, page and PDF "Move full totes from the picking area". The rule allows it: the send waits 5 s for
  the brief's cleared title, sends the summary line's title after that, and the brief's title takes the card's place
  later (`companyJobTitle.ts`). The final run of the 25 rows, and Chromium's built run of all 49, had one title
  everywhere.
- **Nothing else in the product differed from Chromium.** No row's privacy, money or rights check failed; no axe
  violation; no sideways scroll at 390 px; tap targets passed.

## Test servers, and evidence

- **The default e2e server does not load in WebKit.** On Vite's dev server over `http://127.0.0.1` WebKit asked for the
  page's scripts over https and the page stayed empty; Chromium does not. The likely cause is the security policy's
  `upgrade-insecure-requests` (`server/utils/contentSecurityPolicy.ts`), which WebKit applies to 127.0.0.1 and Chromium
  does not. Production is https, so a site never meets it; it was not followed further. WebKit checks of e2e specs ran
  through the stress harness instead.
- **WebKit names a cancelled read as an error.** It logs "Fetch API cannot load … due to access control checks." for a
  read the page itself cancelled, and Playwright reports it as a page error (S-35). No unhandled rejection, and nothing
  reached `/api/errors`. The watcher now leaves such a message out only once it sees the same request cancelled.
- **Evidence.** A default-config Playwright run made during this check emptied `test-results/` (Playwright clears its
  output folder), which held this WebKit run's first logs and the Chromium matrix's evidence folders. The counts above
  come from the runner's own output, kept separately; the Chromium numbers in `matrix.md` were already written down.
  Later runs wrote their output elsewhere.

## Not covered

Real iOS Safari on a phone or the iOS Simulator, which needs a Mac: the keyboard (and whether the place list's new
scroll clears it), the camera roll and the file picker, the location prompt, iOS's storage rules, and a phone's CPU and
network. Firefox was not run. See `not-covered.md`.
