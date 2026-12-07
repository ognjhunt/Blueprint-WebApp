# Browsers and the ways people see the pages (2026-12-04)

Part F and the phone half of part A. Everything here ran on the harness: real routes, the Firebase emulators, a scripted
job brief and name check, `*.example.test` addresses only, an outbox that never reaches a mail provider, the production
build of the client at `ba519be` (`QA_CLIENT_DIST=output/qa-client-dist-ba519be`). Each lane ran in its own emulator
session under the shared lock. Browsers were installed into folders of their own (WebKit 2227 and Firefox 1497 for the
repo's Playwright), never over the image's Chromium.

## WebKit as an iPhone 13

`playwright.qa-webkit.config.ts`: WebKit, Safari's engine, with Playwright's iPhone 13 profile (390 px, touch, a mobile
viewport, iOS Safari's user agent). It is not iOS Safari: the iPhone keyboard, the camera roll and the location prompt
are not in it (see the checklist below). The whole folder was queued and cut for time after its twelfth lane: a WebKit
lane took 10 to 25 minutes under the lock. Five more lanes were then chosen by what a phone is likeliest to break.

| Lane | What it covers | Result |
| --- | --- | --- |
| `qa-a-places-posters` | The start form: picked, typed and non-US places, "Use my location", no place; a guest and signed-in posters | 4 of 4 (run webkit) |
| `qa-a-sentences` | The start form with a sentence of every job kind, its quick taps and what is saved | 4 of 4 (webkit) |
| `qa-a-text-edges` | The start form with lower case, capitals, typos, Spanish, German, emoji, whitespace, one word, the 5,000-character limit and one over | 7 of 7 (webkit) |
| `qa-b-1-proof` | A job listed as it is posted and sent to each company once; proof by the emailed link or its code, again or in a second tab sending nothing more | 5 of 5 (webkit) |
| `audit2-site-walk`, `audit2-site-extra` | A site's walk from arrival to a meeting, and the sign-in box and an offer on its page | 5 of 5 (webkit), 1 of 1 (webkit2) |
| `audit2-co-walk`, `audit2-co-words` | A company's walk from arrival to meetings, and what it reads of a site's words | 1 of 1 and 1 of 1 (webkit2) |
| `audit2-link-digest-wait`, `audit2-link-week` | One company's failing name check against another's application in the same answers email; every email of a busy week opened on a fresh device | 2 of 2 and 1 of 1 (webkit2) |
| `co-gallery`, `jobui-gallery` | Every company screen and every site screen after "Post my job", shot | 1 of 1 and 1 of 1 (webkit) |
| `qa-n-moves` | What moves as each of 14 pages loads (part A) | 0 of 1 on `bab1cba` (run webkit-moves-bab1cba): the companies list's footer 151 px down at 1 s (S-60, new), Find jobs' "See a sample job" 20 px at 3 s (S-54's first room, fixed in `33ab276`), the job library's way to apply gone and its footer 105 px (S-57, fixed in `d061e6f`); 1 of 1 on `88add50` (run webkit-moves-88add50): no move on any page |
| `qa-d-upload` | A video: a good one, wrong files, a .mov, one over the limit, one cut off by the network, a page closed or reloaded mid-upload, the server cut off part-way, a second video (`bab1cba`'s build) | 9 of 11 (run webkit-pick): the two mid-upload tests failed at once, on the lane's Chromium-only throttle (`b9ed2d5`); after it both passed in WebKit on the same build (run webkit-upload-mid, 2 of 2) |
| `qa-b-5-double` | A double click on "Post my job", two requests in flight, a lost answer, a second tab and a reload mid-step, an expired link: one job and one email each (`bab1cba`) | 5 of 5 (webkit-pick) |
| `qa-e-2-introductions` | Every way to meet, declines, presses at once, a stale press, a withdrawn job, an approval ended mid-way (`bab1cba`) | 17 of 17 (webkit-pick) |
| `qa-o-recovery` | "Post my job" through a 500, offline, Back, two tabs, a slow name check (`bab1cba`) | 6 of 6 (webkit-pick) |

The `audit2-*` walks and the two galleries measure and shoot; they assert nothing about the product, so their pass says
each walk reached its end in WebKit. Their notes (in the folder the walks share, `qa-2026-11-30-audit2/`, ignored by
git) show two stale steps. The two company walks looked for "Accept" alone, where an application that carries the
company's offer shows "Accept this offer" (F3): the step failed in Chromium and in WebKit, the walks went on without the
meeting, and only the site walk's meeting ran. After `b6368a2` the two walks ran again in Chromium (runs co-walk-after
and co-words-after, 1 of 1 each): each pressed "Accept this offer", the meeting was made and recorded as a billable
event, the company's page said "Agreed to meet" and its email of the meeting was in the outbox; they were not run
again in WebKit. And the site walks type the 6-digit code into a field on the posting tab, which since 2026-12-02 is
drawn only beside a press that needs it, so "wrong code, then the right code", and in `audit2-site-extra` the steps that
follow a code, did nothing (each "OK" in 0 ms). Proof by the emailed link passed in WebKit (`qa-b-1-proof`); proof by
the code was not exercised in WebKit (lane `qa-i-codes` covers it in Chromium, `matrix.md`). The five
lanes of webkit2 failed at once in the first run, at 14 to 93 s, on the port a stopped run's harness still held
(`findings.md`, "Tests and harness"); they passed in webkit2 and only that run counts.

## Firefox at 1280 px

`playwright.qa-firefox.config.ts`, Firefox 1497 at 1280 x 900. The whole folder was cut for time; six lanes were chosen
by what another engine is likeliest to break: the keyboard and the views, Find jobs, a company's answers, meetings,
the page titles and recovery.

All on `bab1cba`'s build (run firefox-pick); every lane passed.

| Lane | What it covers | Result |
| --- | --- | --- |
| `qa-n-access` | N-keys: a site posts a job and a company answers one with the keyboard alone; N-views: 320 px, landscape, 200% zoom, forced colours and reduced motion on four pages | 2 of 2 |
| `qa-c-a-findjobs` | Find jobs and the job page over listed described jobs of every kind and jobs with a video | 1 of 1 |
| `qa-c-b-answers` | A company's answer reaches the site with names and contact details out; nobody reads a company's words before the name check; a changed answer is emailed once per state | 3 of 3 |
| `qa-e-2-introductions` | Every way to meet (ask and confirm, send and accept, agree at once), declines, presses at once, a stale press, a withdrawn job, an approval ended mid-way: one billable event and one email each side, or none | 17 of 17 |
| `qa-ui-titles` | The company's job page and the offer form have their own title and description | 1 of 1 |
| `qa-o-recovery` | "Post my job" through a 500, offline, Back, two tabs, a slow name check | 6 of 6 |

## A throttled phone (part A)

Chromium with DevTools' Fast 3G (`QA_THROTTLE=fast3g`, `e2e/helpers/personPace.ts`: 562.5 ms latency, 180 KB/s down,
84.375 KB/s up) and a 4x CPU slowdown, at 390 px and a person's pace, on lane N-moves; the table is in `matrix.md` (part A).
It found what full speed hides: while a saved sign-in is read, two pages drew a visitor's controls and took them away
(S-57, S-61), and a room kept for a link was 20 px short (S-54's first fix). All three are fixed on this branch.

## The keyboard, small screens, zoom, forced colours and reduced motion

In Chromium (lane N, `matrix.md`): the keyboard walk passed 13 of 13 steps on this branch's build; the four pages read
at 320 px, in phone landscape, at 200% zoom, in forced colours and with reduced motion showed no sideways scroll, no
covered control and no unnamed control in all 20, and, after S-56's fixes, every button keeps an edge and every list of
steps its current and done marks in forced colours. Forced colours were read in Chromium and in Firefox (N-views in run firefox-pick, on `bab1cba`: no button
without an edge, every list of steps marked); Firefox draws the theme's colours as Chromium does; Playwright's WebKit matches the
`forced-colors: active` query but draws nothing in the theme's colours, and Safari has no such mode, so there is nothing
to read there.

## A real iPhone in ten minutes (part I)

No computer of the owner's was attached to this session (`list_computer_folders` listed none), so Apple's iOS
Simulator could not be run. WebKit as an iPhone 13 ran 17 of the lanes in Playwright (above); what only a real phone
shows is below. Use an iPhone on cellular with Safari, not the owner's signed-in desktop. Post only with Blueprint's
internal test inbox (its first email counts against the day's 40); use the start form once.

| Minute | Do | Pass when |
| --- | --- | --- |
| 0–1 | Open `tryblueprint.io`, tap "Post a job". Rotate to landscape and back. | Nothing is cut off or covered; the form keeps what was typed. |
| 1–3 | Type the job with the iPhone keyboard (autocorrect on), pick the place from the suggestions, type the internal test inbox. Tap "Post my job" once. | The keyboard never hides the field being typed in or the "Post my job" button; one tap posts; the first quick question shows within about 3 s. |
| 3–4 | Answer one quick question, tap "Not sure" on the next, then "See my job". | Each tap answers once (no double answer, no zoom on tap); "Your job" shows with the status line. |
| 4–5 | In Mail on the phone, open the job's email and tap its link. | Safari opens the job page (not a blank or sign-in page); the email says no "pilot" and no price. |
| 5–7 | Tap "Add a video", choose "Take video", film 10 s, then "Use video". Lock the phone during the upload for 10 s, unlock. | The upload resumes or says plainly what to do; the page never offers the upload step twice (S-32, live since `ba519be`). |
| 7–8 | Pull down to refresh; tap Back; tap Forward. | The job page comes back where it was; nothing asks to post again. |
| 8–9 | Settings → Accessibility → Display & Text Size → Larger Text at the largest size; reopen the job page. | Every button's words show whole; nothing overlaps. |
| 9–10 | Turn on VoiceOver; swipe through the job page's header and first section. | Each control is read with a name ("Add a video", "Your jobs"), none as "button" alone. |

Write down each "no" with the phone's iOS version and a screenshot; withdraw the test job from its page afterwards.
