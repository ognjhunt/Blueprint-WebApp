# BUG-075: A company that adds a second offer under today's statement is told anyone can see its page, but is not listed and has no page when its first offer is older

- **Severity:** P3
- **Area:** Companies
- **Status:** open, nothing changed yet
- **Confidence:** reproduced
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

The current offer statement says anyone can see the company's page. Saving offer 2 or 3 under it stores that version inside `moreOffers` only. `isListable` looks at offer 1's version, so a company whose offer 1 was last saved under `deployment-offer-2026-11-28.1` (which does not list) stays off `/companies`, its page answers not found, its past-deployments form says it has no page, and its icon is not fetched, although a public address (`publicSlug`) was created for it at that save.

## What should happen

The sibling rule in server/utils/companyOffers.ts:46 (`offerListsRobots`) accepts the record's version or the offer's own; the comment on `isListable` says "Any of its up to three offers published (owner, 2026-11-30)".

## Cause

Three-offer support reached the "published" half of the rule and not the "statement" half.

Where: server/utils/companyProfiles.ts:59-64 (`isListable` reads `offer.statementVersion`, the record's top level = offer 1's) and :158 (`readListed`); server/utils/pilotOffers.ts:401 (`markFetchForSave` gets `prior?.statementVersion` for offers 2 and 3)

## When it happens

Offer 1 saved under `.1` (in force 2026-11-28 only) and never saved again, then offer 2 or 3 added. Few companies can be in this state; it corrects itself when offer 1 is saved again.

## Evidence

`repro/03-company/listing.repro.ts`; `npx vitest run repro/03-company/listing`
```
stored deployment-offer-2026-11-28.1 [ [ true, 'deployment-offer-2026-12-16.6' ] ] slug true
publicly listed after offer 2 (current statement says anyone can see your page): []
after saving offer 1 again under the current one: [ 'North Robotics' ]
```

Existing guards and tests looked at: it fails closed (nobody is shown who did not agree). The opposite case, offer 2 published under `.1` beside a listing offer 1, is not reachable from the form (offers 2 and 3 came after `.2`).

## Proposed fix

List a company when at least one PUBLISHED offer carries a listing statement (`publishedOffersOf(offer).some(o => pilotOfferStatementLists(o.data.statementVersion))`), and build its card and page (`publishedReach`, `publishedRobotKinds`) from those offers only. Trap: do not show the kinds or places of an offer published under `.1`, whose words limit it to a site whose job fits.

## Acceptance checks

- [ ] Offer 1 under `.1` plus offer 2 published under the current statement: the company is listed with offer 2's kinds only.
- [ ] Offer 1 under `.1` alone: still not listed.
- [ ] Pausing offer 2 takes it off the list again.
