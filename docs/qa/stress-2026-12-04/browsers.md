# Browsers and the ways people see the pages (2026-12-04)

Part F and the phone half of part A. Everything here ran on the harness: real routes, the Firebase emulators, a scripted
job brief and name check, `*.example.test` addresses only, an outbox that never reaches a mail provider, the production
build of the client at `ba519be` (`QA_CLIENT_DIST=output/qa-client-dist-ba519be`). Each lane ran in its own emulator
session under the shared lock. Browsers were installed into folders of their own (WebKit 2227 and Firefox 1497 for the
repo's Playwright), never over the image's Chromium.

RESULTS_PLACEHOLDER

## A real iPhone in ten minutes (part I)

No computer of the owner's was attached to this session (`list_computer_folders` listed none), so Apple's iOS
Simulator could not be run. WebKit as an iPhone 13 ran the whole folder in Playwright (above); what only a real phone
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
