# Fullshift website analytics

## What to launch first

Use a **Website** destination for ads whose purpose is to measure the website. An Instant Form kept inside Meta has a different funnel. Its opens and submissions do not become website visits unless someone follows a link to the site.

While public posting is closed, use **verified update signups** as the main website outcome. A person who types a job or finishes a private robot check has not submitted a public job. A verified email alone does not establish whether a lead is qualified. For business decisions, review the number and cost of distinct facilities with real recurring work where adaptive robots, especially arms, could plausibly handle a step in the next 6–18 months.

## First-party setup

1. The December 22, 2026 [optional measurement notice](https://tryblueprint.io/privacy) covers first-party analytics and the browser Pixel. Each has its own choice. Earlier choices do not grant Pixel permission. Keep replay, PostHog and server delivery off for this release. Leave job posting unchanged.
2. In the [Google Cloud Firestore console](https://console.cloud.google.com/firestore/databases?project=blueprint-8c1ca), select database `(default)`, then **Time-to-live**. Create a policy for collection group `websiteMeasurements`, timestamp field `expiresAt`. An administrator with `datastore.indexes.update` can use Cloud Shell instead.

   ```sh
   gcloud firestore fields ttls update expiresAt --collection-group=websiteMeasurements --database='(default)' --enable-ttl --project=blueprint-8c1ca
   gcloud firestore fields ttls list --database='(default)' --project=blueprint-8c1ca
   ```

   Verify the policy becomes active. Only this collection needs to change. Individual events are marked to expire after 30 days. Deletion runs asynchronously and can incur Firestore charges. A bounded cleanup during active writes also sweeps expired events. Shorter vendor-specific retention must be configured separately.
3. Release the reviewed branch through the standard main CI and Render workflow. A merge alone does not switch tracking on. In [Render → Blueprint-WebApp → Environment](https://dashboard.render.com/web/srv-d4vnmk3e5dus73aiohk0/env), set the first two values below for the web service. Save changes without forcing an unrelated deployment, then rebuild and deploy the approved revision via the normal release path. Vite reads public values at build time. Restarting the process alone cannot change those values.
4. Follow the checks below. Only an authorized staff account can see [Numbers → Visit analytics](https://tryblueprint.io/admin/numbers). No Meta account, paid tool, tracking script pasted into HTML or Google Analytics property is needed for this stage.

| Product | Render settings | Activation |
| --- | --- | --- |
| Website visits | `VITE_FULLSHIFT_ANALYTICS=on` and `FULLSHIFT_ANALYTICS=on` | Required for this feature. Everything starts off. |
| Click maps and timed steps | `VITE_FULLSHIFT_REPLAY=on` and `FULLSHIFT_REPLAY=on` | Optional. Requires a separate visitor opt-in on top of analytics. |
| PostHog | `FULLSHIFT_POSTHOG_ENABLED=1`, `POSTHOG_PROJECT_TOKEN`, `POSTHOG_HOST` | Optional server-side forwarding. Use the project token. |
| Browser Pixel | `FULLSHIFT_META_ENABLED=1`, `META_PIXEL_ID`, `VITE_META_PIXEL_ID` | Set both IDs to `2179545846025358` on the web service. Only the ID is public. Rebuild. No access token needed. |
| Server events | `FULLSHIFT_META_CAPI_ENABLED=1`, `META_CAPI_ACCESS_TOKEN` | Off. Requires separate approval, updated disclosure and consent covering server delivery. |
| Meta testing | `META_TEST_EVENT_CODE` | Temporary for server events. Remove after verification. |

Keep secrets in Render only. Anything prefixed with `VITE_` is public. Never put access tokens in a chat, a URL, a screenshot, a commit, a web build or a mobile app. The site reuses an existing server signing secret for conversion deduplication. Vendor forwarding requires production mode and is disabled for previews, tests and emulators. Changes to the advertising account or Codex connector do not turn website collection on.

## Optional accounts and campaign links

* **PostHog** — Create a [PostHog](https://app.posthog.com/) project for Fullshift. Get its project token under Project settings. Use the matching ingest host `https://us.i.posthog.com` or `https://eu.i.posthog.com`. Check retention and region. Leave automatic page capture, web session recording and any extra browser snippet off. Events are sent by the server and have custom names such as `page_view` and `email_verified`. The staff Numbers report retains the ad breakdown.
* **Meta** — Use the existing Fullshift Website – tryblueprint.io dataset in [Events Manager](https://eventsmanager.facebook.com/events_manager2/list/dataset/2179545846025358/overview). Keep automatic events, advanced matching, extra automatic website details and first-party cookies off. Do not install a second snippet, create a button rule, connect a partner or generate a token for the browser release. Ads Manager reporting access is separate.
* **Ads Manager** — Select Website and use `https://tryblueprint.io/` as the destination. In each ad's **URL parameters** field paste the following line without a leading question mark. Never put contact details, job text, customer IDs or secrets in ad parameters.

```text
utm_source={{site_source_name}}&utm_medium=paid_social&utm_campaign={{campaign.id}}&utm_content={{ad.id}}&utm_term={{adset.id}}
```

Meta replaces those macros on delivery. If a placement does not support a source macro, set `utm_source=meta`. The site's first observed consenting session retains the tags in that tab. Click identifiers such as `fbclid` are excluded. Attribution can be missing if someone opts in later, switches browsers, blocks tracking or returns in a new session. Only match an ad by its numeric ID. An ad click, landing-page load, measured visit and paid impression have different definitions.

## Private Safari check

Run `node scripts/qa/meta-conversion-local.mjs` at the project root. The optional argument is a public numeric dataset ID. Never pass an access token. Open the printed loopback address in Safari. The test bundles the consent panel, browser measurement code and server outcome handler in memory. Only the fixture models the HTTPS production origin. Storage, the job check, signup, Meta SDK and server transport are simulated locally. It does not use a live account or change the public site.

Run `node scripts/qa/meta-conversion-local.mjs 2179545846025358 --browser-only` and open the printed loopback address in Safari. The fixture uses local outcomes and replaces all external transports. Expect only browser events, with zero server events. Omitting `--browser-only` simulates both channels for the comparison below.

1. Choose **Decline optional** and run the example. Expect no Pixel frame and zero Meta events. Repeat with **Website analytics** alone.
2. Allow **Meta advertising**. Expect one page view. Run the example once. A completed check and a verified signup each add one browser and one server event with matching names and IDs. The simulated code request and repeated confirmation add no registrations. The Lead count stays zero.
3. Turn off website analytics while leaving Meta selected and run the example again. Expect two more matched pairs. Withdraw Meta consent. The frame disappears and the next example adds nothing. Close the tab and stop the local command with Control-C.

Matching local events show what the browser and server would submit. Only a separate approved live test can establish receipt and deduplication in Events Manager. A change to the live campaign score cannot be measured using the loopback test.

## Verification before spending

1. In a new private browser open the [tagged test](https://tryblueprint.io/?utm_source=meta&utm_medium=paid_social&utm_campaign=123456789&utm_content=123456789012345678&utm_term=1234567). These are sample IDs. Exclude this sample from results. Wait before making a choice and then decline. No measurement POST or advertising frame should load. Try Global Privacy Control separately.
2. In another fresh browser, select only **Website analytics**, use a fictional job description, request a check, scroll, and switch tabs. In an isolated test fixture confirm both page views. The staff report excludes the tagged sample. Confirm the check started, completed and appeared to the visitor. Active time stops while hidden and caps at 30 seconds of inactivity. Rejecting the preference later in Cookie settings must stop new measurement.
3. For a live signup test use your own authorized inbox and a harmless example. A first code request and a first successful verification are different events. Resends and re-verifications should not create extra conversions. Review any actual submission, email or paid model call before testing. Do not create a public job for this test.
4. If enabled, confirm PostHog receives the expected events. With separate interaction consent confirm a coarse click grid and timed actions in Numbers. There are no screen captures. Verify that form values, private links and files are absent.
5. After Meta setup and privacy approval, use **Test Events** and a separate browser marketing opt-in. Check `PageView` from the browser, `JobCheckCompleted` for completed checks, `CompleteRegistration` for verified signups, and `Lead` only for a real post when posting is open. For the browser-only release expect Browser as the event source. Inspect Diagnostics. If a future release enables the Conversions API, confirm matching names and IDs deduplicate and remove any temporary server test code. Test Events does not sandbox all browser traffic. The sandboxed Pixel cannot read the site forms or first-party cookies. Its matching may be limited. The server sends a canonical page, event metadata, IP and browser information. Do not relax isolation to improve match rates.
6. Confirm the release and test outcomes before publishing any ads. If collection must stop, switch `FULLSHIFT_ANALYTICS` off on the server, remove client flags and rebuild. Disable vendor switches independently if necessary. Existing data remains subject to retention.

## Reading the results

**Numbers → Visit analytics** opens on seven UTC calendar days including today.
The one-day and 30-day options also include the incomplete current day. A session
follows one tab and expires after 30 idle minutes. A visitor represents a browser.
Opening another tab or crossing midnight can affect the counts. A session can
count on multiple active days and only once for the full interval.

### What a signup measures

* Use verified sessions as the website conversion. The server confirms the first successful verification of a subscription. Requesting another code or re-verifying an existing subscription adds no conversion. Several different subscriptions in one session count as one verified session.
* Check **Conversion and drop-off** for the separate ordered check and email paths. The signup form may be reached directly, after a result, or through an example. A visible result means at least a quarter of the result panel intersected the viewport in a foreground tab. It cannot prove the visitor read it.
* With website analytics consent, **Conversion and drop-off** counts sessions where someone started entering a verification code and those with a later first verification. A gap can also reflect a return on another device. The report measures whether a job site city was supplied at the session’s first verification. Older events without this flag are excluded from the percentage. Later edits do not change it. The website events carry no city name, role or code. Both new signals stay in first-party analytics.
* Known example previews and local estimates skip the server-start denominator. Partial observations remain in the outcome totals. Late consent, event arrival order and window boundaries can leave a path incomplete. A missing verification can reflect delivery, timing, consent or abandonment. A comparison based on 20 eligible sessions is a diagnostic prompt only.
* Under **Attribution and returning visits**, check how many sessions have an individual ad ID, campaign only, another known source or unknown source. An ad ID belongs to the first measured session attribution. Valid paid tags can follow a public home-to-check link so a later opt-in can retain the ad ID. No earlier page views are reconstructed. Marketing consent alone supplies no website analytics.
* Known test sessions with campaign `fullshift_qa_20261222` or ad `123456789012345678` are excluded from website analytics. Staff can mark internal tests separately in private review. **Jobs → Job checks** shows a paid Meta ad name and exact ID from the first measured session link for up to 30 days. This requires Website analytics under the updated notice, even without signup. Older consent, private links and untagged visits stay unattributed. Advertising permission alone is insufficient. The separate staff-only `privateJobCheckAds` collection uses the random check ID, notice version, ad ID and expiry. The archive cleanup worker deletes expired links. Ad IDs stay off long-lived checks and requests. Only the separate reporting permission below allows the server to use a review for ad totals. Never infer a link from time, wording or email.

### Comparing costs

1. Open **Campaign performance · custom dates and costs**. Enter the same completed start and end as the spend report in UTC or America/Chicago. The end is exclusive. Use UTC for an ambiguous or nonexistent local hour. Only the last 30 days of website data are available.
2. **Enter ad results** accepts one USD spend amount per ad and exact interval. Impressions, reach, link clicks and landing views are optional. Saving replaces the previous entry for that interval. A stale revision requires a reload. Overlapping intervals are separate snapshots. The standard UTC calculator remains temporary.
3. Cost per verified session divides entered spend by measured sessions with a first verification attributed to that ad. Missing amounts and undefined rates show a dash. The combined rate needs entries for every displayed ad. A partial sample cannot establish acquisition costs. Compare click-through rate, cost per link click and cost per thousand impressions against the same delivery interval. A landing view and a consenting session can differ.
4. **AI usage and estimated cost** covers archived attempts from all sources, including retries, regardless of web analytics consent. Only summary fields are read. Enter the applicable model prices per million tokens to estimate metered attempts. Missing token counts and video processing can make the estimate lower than the actual bill. No rates are saved.
5. Review opportunities in **Jobs → Review private requests** using the [qualification criteria](../legal/private-task-updates.md#internal-counts). Reopen the selected reporting interval after staff reviews.

### Qualified facilities by ad

* With website analytics enabled on a valid paid session, the code form offers a separate unchecked choice
  (`facility-outcome-v1`). Confirming with it checked authorizes internal counting for up to 30 days.
  It does not alter the update service or enable an advertising pixel. No choice is inferred from a role,
  a city, an advertising preference or an earlier signup. Skip tests, untagged sessions and prior verifications.
* Only the server's successful first verification can record this permission. It stays on the 30-day
  measurement event. Matching uses the server-keyed event ID and checks that it belongs to the same first
  verification. It never relies on timestamps alone. No new mapping collection or tracking cookie is used.
  Staff reporting reads verification and decision fields without opening the encrypted request. Advertisers
  receive no facility code, review, task, permission flag, city or role from this feature.
* **Numbers → Visit analytics → Campaign performance · custom dates and costs** uses the first verification
  date and the latest valid review. For one selected interval, each staff-confirmed facility code counts
  once. The earliest qualifying verification with permission wins across ads. Ties use the lower ad ID in
  string order. The arm column counts fixed and mobile arms on the credited task. Never add counts from
  separate reports to estimate unique sites. A facility code requires human confirmation, so check for
  duplicates before using these figures to allocate spend.
* Cost divides the ad's spend in that interval by its distinct credited facilities. Linked requests are
  subscriptions and verified sessions count browsers in a session. The two counts can differ. Some visitors
  decline measurement, so cost per observed facility can be higher than the actual cost. Missing spend,
  zero facilities, pending reviews or truncated data prevent a definitive comparison. The total needs spend
  for each displayed ad. These are observed associations. Unequal delivery and opt-in rates can distort them.
* Later edits reset the review. Deletion removes the request from subsequent facility calculations. A
  browser preference change stops future measurement. For an existing link, the user can remove the
  request with their stop code. The session count still follows the analytics retention policy. The daily
  website summary remains limited to analytics and cannot read private reviews.

### Experiments and daily reporting

The campaign homepage uses the same presentation for both creatives. Other arrivals
retain the usual homepage. Results depend on the job and available offers. Neither
page assigns experiment groups. The baseline rows count distinct measured browsers
per page and credit a subsequent verification only in the same session. Rows
overlap. A paid versus organic comparison cannot establish a design effect.

The read-only report in `scripts/ops/website-report.ts` compares the last two
completed UTC days using only the measurement collection. It returns counts,
observed signup paths and a suggested investigation. It omits comparisons when
either day is missing or truncated. Missing observations leave traffic unknown.
The website and daily reports each cap a measurement query at 10,000 events.
The script creates no schedule and its local tests cannot verify a scheduled run.

For offline QA, use a local client build with website analytics enabled, advertising
disabled and posting closed. Run `node scripts/qa/campaign-paths.mjs` with Playwright
Chromium installed. `CLIENT_BUILD` and `CHROMIUM_PATH` can select local paths.
The script intercepts requests and uses simulated responses for checks, requests,
code errors and verification. It never submits the fixture to a live service.
