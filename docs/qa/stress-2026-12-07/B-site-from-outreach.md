# Lane B: sites from outreach, on a phone (2026-12-07)

Status: PARTIAL. One full walk (hotel laundry, 390 px Chromium) ran end to end; the six-person run, the 1280 walk, the home-page arrival
walk and the WebKit (iPhone) run were queued behind the other lanes for the emulator lock and had not started when this was written.

Specs: `e2e/qa-stress/qa-k-site-walk.spec.ts`, `e2e/qa-stress/qa-k-site-lib.ts`. Run: `QA_K_RUN=<id> <lock+emulator wrapper>`, notes and screens
in `test-results/qa-k/<id>/` (first run: `t2`). WebKit: `PLAYWRIGHT_BROWSERS_PATH=<dir>` with `playwright.qa-webkit.config.ts`; WebKit and its
system libraries are installed at `/tmp/claude-0/s/899411003168/scratchpad/pw-webkit` and launch.

## Findings from the hotel walk (t2; evidence in test-results/qa-k/t2/)
- B-01 wrong/confusing: company page and card show a linen-folding job as "Cleaning opportunity", task family "Cleaning", with a palletizing
  illustration (labelled "not a site photo"). Screens: `screens/hotel-laundry-phone-10-company-page.png`; item JSON in `hotel-laundry-phone-company-item.json`.
- B-02 wrong/confusing: the company's headline is cut mid-sentence: "Fold clean towels and linens from a".
- B-03 harness-caused, to be confirmed against a real brief: the quick taps asked "Is the clean the same every time?" and the job page asks "Is the
  wood sealed or bare?" for towels; companies are shown "What the surface is: Wood". The scripted brief reads "clean" as the object.
- B-04 minor: "Change" (kind) is a 32 px-high tap target at 390 px. The job page is about 5,000 px tall at 390 px.
- Worked: link fills the box with the "Filled in from your link" line; four labels match the kind; Change keeps the four answers across a kind
  change and back; composed description reaches the company whole with no street, email or contact; first email has code and link; the video
  can be added later; three company answers show with reasons and a reply box for a question; no company contact before an introduction.
- Timing: arrival 3.8 s; post to first screen 0.4 s; taps 4.6 s; whole walk to answers about 25 s.
- Not yet seen: the other-device link page was captured while still on "Checking your link..." (walk's wait was too short, fixed in spec).

## Not tested (not run yet)
Five other people, 1280 walk, home-page arrival walk, WebKit/iPhone, the introduction press and both introduction emails, the follow-up
questions (the first walk's introduction step failed on a selector: Alder's applicant card offers "Accept this offer", not "Accept"; the spec
now handles it), "Ask to meet" path. Real iOS Safari.
