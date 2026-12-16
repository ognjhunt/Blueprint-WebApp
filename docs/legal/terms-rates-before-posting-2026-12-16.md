# Terms 2026-12-16.1: a company's terms before posting

Approved by the owner on December 16, 2026 and published in code as Terms 2026-12-16.1
(`client/src/lib/legalAcceptance.ts`). It takes effect at once, on December 16, 2026, when the change is deployed. This
file is the record of the wording and of the choice behind it.

## The owner's words (2026-12-16)

- On the offer statement: "new one" (a new statement version, `.6`, rather than reading the old ones differently).
- On the Terms: "yes approve the terms sentence".

## What changes

One sentence in section 4, "For deployment companies", of the Terms.

Old (Terms 2026-12-15.1):

> Your terms are shown only to a site whose job fits your offer.

New (Terms 2026-12-16.1):

> Your terms are shown to a site whose job fits your offer. If you publish under the current offer statement, anyone who describes a job of a kind you take also sees them, before or after they post it.

Nothing else in the Terms changes. The pinned test in `client/tests/legalPages.pinned.test.ts` checks that the new Terms
are the 2026-12-15.1 Terms with that one sentence replaced.

## The new offer statement

A company agrees to this statement when it publishes its offer: `deployment-offer-2026-12-16.6`
(`client/src/lib/pilotOffers.ts`). It is statement `.5` word for word except for its second sentence:

> Anyone can see your company page: your name, website and its icon, the jobs you take, where you work, your robots and past work. Anyone who describes a job of a kind you take sees this offer's terms, before or after they post it. When you and a site both agree to meet, you each get the other's contact details; with 'Agree to meet as soon as a site asks' on, the site's request is enough. Your terms are your own, not a quote; Fullshift does not check them.

A company's terms show before posting only for an offer published under `.6`, read from the statement's own words. An
offer published under `.1` to `.5` stays hidden before posting until its company publishes again under `.6`.

## What does not change

- **Effective at once.** December 16, 2026.
- **No email.** No one is emailed about this version.
- **Nobody is asked to agree again.** Acceptances of the 2026-12-15.1 Terms and of every earlier version that still
  counted keep counting.
- **The Privacy Policy does not change.** It stays 2026-12-15.1, word for word.
- **Earlier versions.** The 2026-12-15.1 Terms are kept word for word at `/terms/previous`. Every older Terms page moves
  down one slot, byte for byte.
