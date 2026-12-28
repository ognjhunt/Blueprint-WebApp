# Example answers on the home card, and who used an outreach link

Owner, 2026-12-28: "Build Both", choosing the list per person ("fix anything needed in privacy policy/change it so we get
#3 working") and card A.

## Why

- The home card shows what three made-up companies would cost. A real result has no company and no cost today, so the card
  shows something a visitor does not get, and hides the answer they do get.
- An untouched example, pressed, leads to "No offers for this work yet".
- A visit from a private outreach link is not measured at all. Staff see a finished check, never that the link was opened,
  that someone typed, or that they left.

## 1. Card A

- The six clips, their titles, controls and size stay. Under the title: the example job in a site's own words, in quotes,
  then "What you'd get back (example)", the headline `jobHeadline` makes, and one paragraph (what a robot could do, what a
  person would still do). It is the shape of a real result and shows nothing a real result does not.
- The cost rows and their note go, with the code and styles only they use. This replaces the figures approved on
  2026-12-16. Costs on `/post` and `/companies` are not touched.
- The ad pages use the same card. There are eight jobs: the six home clips, shelf picking and sorting items into bins.
- The answers are data (`sampleAnswers.ts`). They must come from our own check run on the exact words shown. Until that run
  they are written by hand in the same shape and still called an example.
- **An untouched example, pressed:** the page keeps "Example", the job in quotes, the same answer and the picture. The main
  button is "Check my own job", which empties the box and puts the cursor in it. "Email me when there's a match" stays below
  as the quiet button. "No offers for this work yet" goes. An untouched example still sends nothing to the AI (owner,
  2026-12-17).

## 2. The list per person

- **Steps:** `opened`, `typed`, `pressed`, `result`, `joined`, and when the link was last used. The first time of each is
  kept. A later step implies `opened`.
- **Where:** on the link's own record (`privateJobEmailLinks`), which is deleted 365 days after the link was made. Never in
  website analytics, PostHog, Meta, the AI input, a URL or a log. What someone types is never sent.
- **Not recorded** when website analytics is off for that browser (their choice, a Global Privacy Control or Do Not Track
  signal, or a visitor outside the United States who has not allowed it), or for declared bots and scripted browsers.
- **Our own visits are kept apart.** A step from a staff browser, a staff network or a copy of the site that is not the live
  one is stored as ours and shown as "Our own test". It never counts as the recipient, and staff can test a link.
- **The policy comes with it.** Privacy Policy 2026-12-28.1 says what is recorded and is in the same release. Nothing is
  recorded before that version is in force.
- **Email scanners** open links by themselves. "Opened" needs the page visible for a second, and an open from a hosting
  network with nothing after it is shown as "Opened, maybe by an email scanner".
- **"Left" is never claimed.** The list shows the last step seen and when.
- **The page says so** beside the check button when someone arrives by such a link.
- **Staff** see the list under Jobs → Job checks → Outreach links: one row a link, newest first, 50 at a time, totals per
  message, and a delete button (a link that was only opened has no check to find it by).

## 3. Privacy Policy 2026-12-28.1

- In force the day it is published (owner, 2026-12-28: "just change it to today").
- It replaces 2027-01-02.2 before that version took effect, and keeps its text. Its page is frozen, no other page moves, and
  the Terms still change on January 2.
- It says what the list records, adds its retention row, adds the job-check sentences owed since 2026-12-21, and corrects
  "off unless you turn them on", which has been wrong for visitors in the United States since 2026-12-23. Every sentence is in
  `docs/legal/privacy-2026-12-28-changes.md`.
- Nobody is asked to agree again.

## Approaches considered

- **Card:** keep the costs under the answer (B), or leave the card and put a sample under "How it works" (C). The owner chose A.
- **Links:** ordinary tagged links (no names, no code), or counts per batch (no names). The owner chose the list per person.
- **Policy date:** January 11, January 4 or the same day. The owner chose the same day.

## Not in this change

The "what it could cost" step on the home page, the width of the phone buttons, the ad audience, and any change to ads.
