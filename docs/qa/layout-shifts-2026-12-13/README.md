# Layout shifts on a slow first visit (2026-12-13)

Every route the router renders was loaded on slow 4G (150 ms, 1.6 Mbps down) with the browser's cache off, at a phone
width (390 x 844, CPU 4x slower) and a desktop width (1280 x 900), then scrolled to the bottom. Each layout shift was
recorded with the elements that moved, and each load was filmed. Then the shifts were fixed by reserving the space or
setting the sizes, and everything was loaded again on a build with the fixes.

- 124 loads: 62 addresses at each width. That is every route except the 110 old addresses the server answers with a 301,
  whose targets are included. Signed-in pages were loaded as an approved company and as staff, and every protected page
  was also loaded signed out. Records came from the local answer-journey harness on the Firebase emulators.
- The script is `scripts/perf/layout-shifts.ts` (its header says how to run it). It ran against the built client, served
  as production serves it.
- CLS below is the page's cumulative layout shift during the load and the scroll: the sum of every shift Chrome counts.
  Chrome leaves out shifts that follow input. On the phone it marked a few of those during load with no input at all,
  probably the emulated viewport being set. They are noted where they matter.

| | Before | After |
|---|---:|---:|
| CLS summed over the 124 loads | 10.39 | 0.36 |
| Loads with CLS ≥ 0.1 (Google's "good" limit) | 22 | 1 |
| Loads with CLS ≥ 0.01 | 59 | 7 |
| Loads with any counted shift | 107 | 63 |

Most of the 63 loads that still shift move less than 0.001. On many phone loads the 0.0001–0.0002 left over is the
Firebase emulator's warning banner, which exists only in this harness.

## Each page

| Page (signed in as) | Phone before | Phone after | Desktop before | Desktop after |
|---|---:|---:|---:|---:|
| Site's job page, described job (`/capture-upload/:token`) | 0.818 | 0 | 0.783 | 0 |
| Site's job page, video job (`/capture-upload/:token`) | 0.818 | 0 | 0.777 | 0.0001 |
| Company's job page (`/jobs/:requestId`) · company | 0.21 ¹ | 0.0002 | 0.813 | 0.0001 |
| Find jobs board (`/contact/robot-team`) · company | 0.708 | 0.051 | 0.287 | 0.140 |
| `/privacy` | 0.606 | 0 | 0.0007 | 0.0007 |
| `/privacy/previous` | 0.590 | 0 | 0.001 | 0.0009 |
| `/terms` | 0.498 | 0 | 0.039 | 0.001 |
| `/terms/previous` | 0.49 ¹ | 0 | 0.002 | 0.0015 |
| `/app` · company | 0.494 | 0.0002 | 0.169 | 0.0001 |
| `/onboarding` → `/contact/robot-team` · company | 0.238 | 0.0002 | 0.214 | 0.0001 |
| `/settings` · company | 0.211 | 0.0002 | 0.095 | 0.0001 |
| `/settings/deployment-offer` · company | 0.211 | 0.0002 | 0.117 | 0.0001 |
| A company's page (`/companies/:slug`) | 0.211 | 0 | 0.117 | 0 |
| A public job (`/jobs/:jobId`) | 0.211 | 0 | 0.048 | 0 |
| Company's job page, signed out (`/jobs/:requestId`) | 0.160 | 0 | 0 | 0 |
| `/companies` · company | 0.100 | 0 | 0.038 | 0.0004 |
| `/claim/:token` | 0.099 | 0.0002 | 0.040 | 0.0001 |
| `/companies` | 0.098 | 0 | 0.036 | 0 |
| `/admin/robot-team-access` · staff | 0.064 | 0.0002 | 0.018 | 0.0001 |
| `/jobs` (two open jobs) · company | 0.049 | 0.029 | 0.059 | 0.043 |
| `/jobs` (two open jobs) | 0.047 | 0.029 | 0.057 | 0.043 |
| Page not found | 0.031 | 0.011 | 0.003 | 0.0001 |
| 22 short pages: `/sign-in`, `/forgot-password`, `/signup/robot-team`, `/your-jobs/:token`, `/partners/application/:token`, and every protected page signed out | 0.014–0.015 | ≤ 0.0002 | 0.003 | ≤ 0.0001 |

¹ Chrome marked these shifts as following input, so it did not count them in the before run. The shift itself was the
same one the other width or run showed.

## What moved, and what holds it now

- **The footer** was drawn on the first screen of a short page and pushed down when the page's content arrived. It was
  also moved by the footer's own "Deployment companies" link, which is drawn once the companies list is read (most of the
  pages above). The public and workspace shells now give the page body a full viewport's height (`100vh`), so the footer
  starts below the first screen.
- **The legal pages' index** of sections was added after the page was drawn. On a phone it sits above the text, so the
  text moved down 587 px. The prerender now reads the page's section headings off its own markup and renders the index
  into the HTML. Client renders (the previous versions, a move between legal pages) fill it in a layout effect before
  the first paint. The legal page files are unchanged.
- **A site's job page** was drawn narrow while its link and status were read, then wide. Its screen now has the job
  page's frame from the first paint. A heading's top margin also collapsed through its container in one state and not
  in the other (`display: flow-root`).
- **A company's job page** loads in the ready page's frame.
- **The Find jobs board**, for a signed-in visitor whose access is still being read, has the company grid. Its first row
  holds the Overview button's height with an invisible stand-in.
- **The company home** (`/app`) shows one loading line until both of its reads answer. It used to draw each block as its
  read arrived, above blocks already on screen.
- **Staff pages** draw the tools under a list once the list is known. The numbers page's loading line has the error
  box's padding.
- **The open-jobs list's placeholder** has the heading and one card's room, the size of the list with one job and no
  filter row.
- **The header's links** end at the right edge in both signed-in states.

## Still moving

- **The Find jobs board for a signed-in company** (0.14 desktop, 0.05 phone). The prerendered page is the signed-out
  apply layout, and it becomes the board when Firebase restores the session (about 2.8 s on slow 4G). Firebase keeps the
  session in IndexedDB, which cannot be read before the first paint. The same is true of any prerendered page whose
  signed-in layout differs, though elsewhere it is only the header's links (≤ 0.0004). Options:
  1. Leave it: a returning company sees the apply page for a moment.
  2. Keep a small "signed in here" note in local storage at sign-in and sign-out, and have an inline script hide the
     apply-only parts before the first paint when it is set. The board then appears into an empty space.
  3. Don't prerender `/contact/robot-team`. Both kinds of visitor then see a loading screen first.
- **`/jobs` with more than one open job** (0.043 desktop, 0.029 phone). Each further job, or a filter row, pushes "How it
  works" down at the foot of the first screen. Options: hold the room for the number of open jobs, written into the page
  when it is built (it can be out of date), or leave it.
- **Font swap.** Schibsted Grotesk is shown with `font-display: swap` over metric-matched fallbacks. A few lines still
  rewrap when it arrives: the 404 page's lead on a phone (0.011) and links on the legal pages (≤ 0.0015). Options:
  `font-display: optional` (no swap on a slow first visit, so the page stays in the fallback face), preloading the font
  file, or leaving it.
- **Phone `/post` and `/contact/site-operator`.** While the HTML streams in, Chrome lays the privacy panel out above the
  form, then once the form arrives it moves below it (0.17, marked as following input and not counted). The video
  shows no frame where that layout is visible.

## Videos

Videos are not committed. `scripts/perf/layout-shifts.ts` films each load (`<out>/videos/<width>/<page>.webm`).
Running it against a build from before the fixes and one after gives the two sets compared here.
