# BUG-042: A visit recorded by the site can be saved in the wrong time zone while the form says "Times are in the site's time zone"

- **Severity:** P2
- **Area:** Posting and the site's job page (browser)
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

A job whose place gives no zone starts the form at New York. The company then proposes times in Central time. The page (still open) shows its buttons in Central time, but "We already agreed a time" keeps New York from its first render, under the hint "Times are in the site's time zone." 10:00 is stored as 9:00 Central, confirmed at once, and invited to both sides an hour early.

## What should happen

The form uses the visit's zone, as the buttons above it do.

## Cause

Initial state from a prop that changes; the "zone known" hint reads the prop, the select reads the state.

Where: client/src/components/site/SiteVisit.tsx:118 (`useState(view.zone ?? "America/New_York")`), 123 (`shownZone` is used for the buttons, `zone` for the form: 157 and 162 against 168 and 178)

## When it happens

The job holds no readable place, the page is open while the company proposes (the page polls), and the site records instead of picking. Uncommon, but the result is a wrong meeting time.

## Evidence

`repro/09-client-posting/companies.repro.tsx` test V2. Output: `V2 offered: Wed 6 Jan, 10:00`, `V2 form: America/New_York | Times are in the site's time zone.`, `V2 sent: {"zone":"America/New_York","start":"2027-01-06T15:00:00.000Z",…}`

Existing guards and tests looked at: the card is not keyed by the visit's `rev`; the select does show "Eastern Time", so a careful reader can correct it.

## Proposed fix

Keep only the user's own pick in state (`picked ?? view.zone ?? default`). Where no zone is known, start with no zone chosen and require one, rather than New York.

## Acceptance checks

- [ ] After the rerender the select reads Central Time.
- [ ] A zone the site picked by hand stays.
- [ ] With no zone known, "Record this time" asks for one.

## Related

- [BUG-020](BUG-020-site-visit-times-default-to-the-wrong-time-zone-for-whole.md): where the wrong default comes from
