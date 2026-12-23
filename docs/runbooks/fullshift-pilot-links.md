# Fullshift pilot ad worksheet

The three priority drafts use eight-second videos with the opening job question and a switch to “Check your task for free” at six seconds. Keep the existing stills. Each ad uses Learn more and “Get a free assessment. No email needed.” The fourth draft, folding towels, is on hold. All ads are off and unpublished.

## Saved draft copy

| Ad | Headline | Primary text |
|---|---|---|
| 01 · Case stacking · `120252725030760564` | Could a robot stack your cases? | Do case sizes change between runs? Tell us how many cases come off your line each hour and how they need to stack. Get a free check of whether a robot could do the job. |
| 02 · Packing · `120252725164200564` | Could a robot pack your orders? | Packing different items in every order? Tell us what goes in each box and how many orders you need to pack on a busy shift. Check your task for free. |
| 03 · Shelf picking · `120252737435520564` | Could a robot pick from your shelves? | Do look-alike boxes slow down picking? Describe your shelves, what your team picks and how many items you need per hour. Check your task for free. |

## Optimization to verify

The paused draft uses `OFFSITE_CONVERSIONS` with dataset `2179545846025358`, category `OTHER` and a direct event rule matching only `JobCheckCompleted`. Confirm that the saved rule, not just the category, survives every edit. Verify the exact event appears in Meta after a successful check. Never count a page visit, button click, code request or waitlist join as a completed check. Changing the shared ad set affects every child including the held draft.

    node --import tsx scripts/ops/pilot-conversion.ts --direct < adset.json

Use the saved ad set fields `account_id`, `campaign_id`, `id`, `optimization_goal` and `promoted_object` as a flat JSON object. A passing check verifies the saved configuration only. If a direct rule becomes unavailable, the alternative is a separate website custom conversion set up in Events Manager. The connector can list those conversions. It cannot create them.

For the custom conversion route, save a local JSON object with `ad_account_id`, `dataset_id`, `custom_conversions` and `page_info` from the dataset-filtered MCP request and complete response. Supply the ID only after checking selectability in Ads Manager.

    node --import tsx scripts/ops/pilot-conversion.ts < conversions.json
    node --import tsx scripts/ops/pilot-conversion.ts "$SELECTABLE_ID" < conversions.json

This offline check exits 2 for missing evidence, ambiguous rules or an unconfirmed ID. It prints a proposed goal for review only and never writes to Meta. Recheck the last event time against an authorized test and validate the proposed configuration before applying it. An unrecognized rule shape requires manual review.

## How to read the pilot

Review every non-test completed check. Count checks with credible recurring work, what the person handles and how often, divided by all non-test completed checks. Show the numerator, denominator, unclear cases and repeats. A finished assessment can still lack important details. Do not equate checks, sessions and facilities.

Count distinct qualified facilities separately by the staff estimate of technical feasibility within six months or in 6–18 months. Buyer timing and a provider agreeing to evaluate the work are separate facts. Keep the facility count independent of channel. For paid efficiency divide actual spend by distinct qualified facilities with permitted campaign credit in the same window. Show missing attribution, incomplete spend and pending reviews. Do not assign all non-outreach facilities to ads. Report no ratio when the denominator is zero.

## Links and evidence

Use the [parameter template and privacy checks](fullshift-website-measurement.md#optional-accounts-and-campaign-links) with campaign `120252725030740564` and ad set `120252725030750564`. Retain the shelf link’s existing `fs_example=pick`. Current IDs are mapped in [paidSource.ts](../../client/src/lib/paidSource.ts). Preserve IDs as text. Register copies before use and keep the original IDs for older reports. A copied link within this campaign and ad set can use one of `fs_example=palletize`, `pack`, `pick` `fold`, `sort` (parcels) or `totes` as a fallback. The latter two have local landing support only. Registered IDs take priority.

Before any later approved launch, record one dated snapshot per ad and revision. Include the exact expanded destination, campaign and ad set, ad ID, placement, asset IDs, primary text, CTA, creative defaults, website build and reviewer. Save revisions separately if anything changes during the week. Keep private preview URLs and assets outside the public repository.

| Check | Evidence needed |
|---|---|
| Identity and permissions | Intended Fullshift Page, permitted Instagram identity and accessible owner for every asset. Verify from the same account that will run the ad. |
| Advanced Preview | Actual playback and legible copy on Facebook and Instagram feeds, profile feeds, Stories and Reels, then the other selected placements. Recheck Facebook profile feed for all four. If access fails, inspect asset ownership and sharing before changing placement eligibility. |
| Defaults | Review multi-advertiser, recomposition, cropping, brightness, inline comments and destination changes consistently. Confirm all selected variants retain the full question and closing text. |
| Data | Confirm a successful check and a one-step waitlist signup separately. Only first-time historical code verification can emit CompleteRegistration. Check retries, failures, opt-out and event deduplication. Check that marketing withdrawal stops transmission. Retain the test time and exclude that interval or mark the test in first-party reporting. |
| Operations | Use the [assessment preflight](assessment-pilot-preflight.md) to check model capacity, funding and errors. Confirm a single scheduler per task after cutover, actual inbox delivery and retry handling. Investigate delivery errors, stalled queues, unexplained session counts or duplicate registrations before spending. |

In the scheduled window, compare outbound clicks, landing views, consented sessions, checks, waitlist signups, historical first verifications and distinct reviewed facilities. Use one complete Central-time interval and record pending reviews. Compare actual spend to the approved lifetime cap. Keep Meta view-through credit separate. Reconcile the same interval again after the attribution window closes and save permitted aggregate results before day 30.
