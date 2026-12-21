# BUG-017: After "Change time" on a confirmed visit, nobody is told the old time is off, both calendars keep it, and it can no longer be cancelled on either page

- **Severity:** P2
- **Area:** Site's job page, terms and visits
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

The company presses "Change time" on a confirmed visit. The visit becomes `proposed` and its agreed time is dropped at once. The site's email says only "Robo Co wants to visit. Pick a time."; neither the email nor either page says the confirmed time no longer stands. Both calendars still hold it. "Cancel visit" is drawn only for a confirmed visit, so if no new time is found the old event stays for good. If the site presses "Cancel visit" from a page loaded before the change, the cancel succeeds but, because the state is not `confirmed`, no METHOD:CANCEL goes to anyone and the site gets no email. The company's email says "The attached calendar message removes it from your calendar" with nothing attached. A visit recorded later gets a new UID, so it lands beside the old event.

## What should happen

Owner decision 2026-12-08 (site visit): "A calendar invite (`.ics`, request, stable UID, sequence raised on a change, cancel on cancel)". The file's own comment: "Either side cancels a visit that is proposed, suggested or confirmed. A confirmed one is cancelled in both calendars."

## Cause

Whether calendars hold an event is decided by `visit.state === "confirmed"`; the lasting fact is `everConfirmed` on a visit not yet cancelled. `proposeVisit` also discards `start`, so a later CANCEL could not be built. The email's attachment sentence is unconditional.

Where: server/utils/siteVisit.ts:358-369 (`proposeVisit`), 431-443 (`cancelVisit`), 209-219 (`siteVisitEmail`, "proposed" and "cancelled"); client/src/components/site/SiteVisit.tsx (the `proposed` and `suggested` blocks have no Cancel; `view.changed` is never read)

## When it happens

Company page, confirmed visit, "Change time", then the site does not answer, or presses Cancel on an already open page. Ordinary use; the stale-page cancel needs both sides acting close together. The email wording alone is also wrong for a never-confirmed proposal cancelled through the API (no button offers that today).

## Evidence

`repro/02-site-job-page/visit.repro.ts` (V-A1, V-A2) and `repro/02-site-job-page/visit-ui.repro.tsx` (first test). Output:
`confirmed: site ics=REQUEST visit-f82588ce, company ics=REQUEST visit-f82588ce`
`after change+cancel: to=site "Robo Co wants to visit. Pick a time." ics=none; to=company "Site visit cancelled" ics=none`
`body: The site cancelled the site visit that was planned for Wed 6 Jan, 10:00–12:00 Central Time. The attached calendar message removes it from your calendar. ...`
`the later visit: ics=REQUEST visit-5adf7c1e` (new UID)
V-A1 `body: ... planned for a time. The attached calendar message removes it ...`, `attachments: undefined`
UI buttons in `proposed` with `changed: true`: site [the time, "None of these work", "We already agreed a time"]; company ["Propose other times", "We already agreed a time"]; no Cancel, no word of the old time.

Existing guards and tests looked at: the reminder is closed correctly (`wait: "close"`), so no false reminder is sent; picking a new time reuses the UID and does move the event. The gap is only while, or if, no new time is confirmed.

## Proposed fix

Keep the last confirmed time on the visit (for example `confirmedStart` and its length) through propose and suggest; in `cancelVisit` treat `everConfirmed` as "was confirmed" and send both sides the CANCEL built from it; add "This replaces the visit planned for ..." to the proposed email and card when it is set; draw Cancel in `proposed`/`suggested`; add the attachment sentence only when an invite is attached. Alternative: send METHOD:CANCEL at the moment of "Change time" (simpler to reason about, one more email). Trap: site-visit.test.ts "cancelling an unconfirmed proposal tells only the other side, with no invite" pins the never-confirmed case; it stays right.

## Acceptance checks

- [ ] Confirm, change time, cancel: both sides get METHOD:CANCEL with the original UID and a higher SEQUENCE.
- [ ] The site's email and card for a changed visit name the time that no longer stands.
- [ ] Both pages offer Cancel while a once-confirmed visit waits for a new time.
- [ ] A never-confirmed proposal's cancel email mentions no attachment and no planned time.

## Related

- [BUG-041](BUG-041-a-site-that-changes-the-visits-time-erases-who-is-coming.md): "Change time" also blanks the visit's details
- [BUG-018](BUG-018-cancelling-a-visit-and-recording-a-new-one-within-about-a.md): the calendar cancellation
- [BUG-019](BUG-019-withdrawing-a-job-leaves-its-planned-site-visit-in-both.md): the calendar cancellation
