# Fullshift website analytics

## What to launch first

Use a **Website** destination for ads whose purpose is to measure the website. An Instant Form kept inside Meta has a different funnel. Its opens and submissions do not become website visits unless someone follows a link to the site.

For the small paid pilot, review the share and count of completed checks describing real recurring work. Track waitlist joins separately from historical verified requests. Neither a completed check nor an email proves a facility qualifies. Use the [pilot worksheet](fullshift-pilot-links.md) for business outcomes, ad credit and the proposed completed-check optimization.

## First-party setup

1. The December 23, 2026 [optional measurement notice](https://tryblueprint.io/privacy) covers first-party analytics and the browser Pixel. Each has its own choice. With a United States time zone both start on without a banner. Elsewhere the banner asks first. An earlier no stays a no. Keep replay, PostHog and server delivery off for this release. Leave job posting unchanged.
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
| Website visits | `VITE_FULLSHIFT_ANALYTICS=on` and `FULLSHIFT_ANALYTICS=on` | Required for this feature. |
| Click maps and timed steps | `VITE_FULLSHIFT_REPLAY=on` and `FULLSHIFT_REPLAY=on` | Optional. Requires a separate visitor opt-in on top of analytics. |
| PostHog | `FULLSHIFT_POSTHOG_ENABLED=1`, `POSTHOG_PROJECT_TOKEN`, `POSTHOG_HOST` | Optional server-side forwarding. Use the project token. |
| Browser Pixel | `FULLSHIFT_META_ENABLED=1`, `META_PIXEL_ID`, `VITE_META_PIXEL_ID` | Set both IDs to `2179545846025358` on the web service. Only the ID is public. Rebuild. No access token needed. |
| Server events | `FULLSHIFT_META_CAPI_ENABLED=1`, `META_CAPI_ACCESS_TOKEN` | Off. Requires separate approval, updated disclosure and consent covering server delivery. |
| Meta testing | `META_TEST_EVENT_CODE` | Temporary for server events. Remove after verification. |

Keep secrets in Render only. Anything prefixed with `VITE_` is public. Never put access tokens in a chat, a URL, a screenshot, a commit, a web build or a mobile app. The site reuses an existing server signing secret for conversion deduplication. Vendor forwarding requires production mode and is disabled for previews, tests and emulators. Changes to the advertising account or Codex connector do not turn website collection on.

## Optional accounts and campaign links

* **PostHog** — Create a [PostHog](https://app.posthog.com/) project for Fullshift. Get its project token under Project settings. Use the matching ingest host `https://us.i.posthog.com` or `https://eu.i.posthog.com`. Check retention and region. Leave automatic page capture, web session recording and any extra browser snippet off. Events are sent by the server and have custom names such as `page_view` and `email_verified`. The staff Numbers report retains the ad breakdown.
* **Meta** — Use the existing Fullshift Website – tryblueprint.io dataset in [Events Manager](https://eventsmanager.facebook.com/events_manager2/list/dataset/2179545846025358/overview). Keep automatic events, advanced matching, extra automatic website details and first-party cookies off. Do not install a second snippet, create a button rule, connect a partner or generate a token for the browser release. Ads Manager reporting access is separate.
* **Ads Manager** — Select Website and pin the destination to the media as described below. In each ad's **URL parameters** field paste the following line without a leading question mark. Never put contact details, job text, customer IDs or secrets in ad parameters.

```text
utm_source={{site_source_name}}&utm_medium=paid_social&utm_campaign={{campaign.id}}&utm_content={{ad.id}}&utm_term={{adset.id}}&utm_placement={{placement}}&fs_rev=v2
```

Meta replaces those macros on delivery. If a placement does not support a source macro, set `utm_source=meta`. The site retains the first measured tags for the current visit in that tab. A validated paid link with a different ad, source, campaign or an explicitly different ad set, placement or asset starts a new visit. The visitor ID stays the same while consent and storage remain valid. A refresh or ordinary trip to the job form keeps the current visit. Earlier checks retain their original credit. Click identifiers such as `fbclid` are excluded from analytics, pixel messages and saved records. With `VITE_FULLSHIFT_META_CLICK_MATCHING=1` at build and on the server, a current explicit Meta choice allows a valid landing click ID in optional CAPI conversion events for 30 minutes in that document. Reloading or closing it ends matching. Server events still require their separate switches. Attribution can be missing if someone opts in later, switches browsers, blocks tracking or returns in a new session. Only match an ad by its numeric ID. An ad click, landing-page load, measured visit and paid impression have different definitions.

### Link and creative checks for the TX + CA pilot

The [pilot worksheet](fullshift-pilot-links.md) covers the three priority drafts. Keep `&fs_example=pick` on shelf picking. Each creative uses five links at `https://tryblueprint.io/?fs_asset=` with one of `still_1x1_v1`, `still_4x5_v1`, `still_9x16_v1`, `video_4x5_v2` or `video_9x16_v2`. Test each expanded destination against the released build before spending. Check the actual paid macro values against [paidSource.ts](../../client/src/lib/paidSource.ts). A new well-formed placement slug is dropped while the known ad is retained. A duplicate key, private fragment or unresolved macro can disable optional measurement.

Use `fs_rev=v2` to distinguish the revision of a tagged ad, including ads that mix stills and videos. Accepted revisions run from `v1` to `v999`. A tagged paid arrival that adds, changes or removes the revision or asset starts a new measured visit. Older links without a revision report Unknown.

The optional `fs_asset` label requires a link pinned to just one file. Examples include `still_4x5_v1` and `video_9x16_v2`. Keep this field absent on a shared destination that can show several files. A link tag identifies what was tagged. Check actual delivery using Meta’s own breakdowns where available. A forwarded link can carry the same tags without an impression.

### Staff test mode

1. On **Numbers → Visit analytics → Staff test mode**, a verified operations user can start or renew a 30-minute test. The signed first-party marker applies to all tabs on this site in this browser. It grants no staff access. The panel only offers test links after confirmation.
2. Follow the four links in that browser. Choose Website analytics for the ad lookup. Check that **Jobs → Job checks** marks each submission as internal and shows the exact ad ID even when no email is entered. Declining measurement should leave the check internal without any ad link. Staff mode suppresses vendor events. It never enables consent, bypasses billing or simulates an inbox.
3. Count observed staff sessions under **Visits left out** in **Numbers**. Check the same time window across Jobs, Numbers, facility reviews and the daily report. Internal attempts should still appear in operating costs. A test marker stays attached to a new pending request through verification. Use fictional input and a dedicated authorized inbox if any email is needed. A real request can send mail.
4. Close test tabs before ending the test, then reload any remaining test page. A test page that has seen the marker stops measuring after expiry until reloaded. Reopen the panel and confirm the marker is absent. A distinct Meta receipt test must avoid the reserved QA links and use a browser where staff never signed in, on a network no staff used in the past week, with explicit advertising consent and a designated test window. The server sends Meta nothing for a staff network.

### Visits left out without test mode

Any verified staff request leaves a signed marker in that browser for 180 days and remembers a keyed hash of its network for 7 days. Visits from that browser or network, and from any copy of the site other than the live one, are internal in the report under their own reason. A network match can also leave out a stranger who shares a mobile carrier's address. Bots, scripted browsers and Meta's own network are reported as suspected automated and never sent to PostHog or Meta.

`FULLSHIFT_VISIT_LOCATION=on` records an approximate country, region and city with a consented visit, once the Privacy Policy version that says so has taken effect. The lookup uses DB-IP files on the server ([IP Geolocation by DB-IP](https://db-ip.com), CC BY 4.0) and the address is not kept.

After deploying, create the TTL policy for `measurementStaffNetworks.expiresAt` (`scripts/apply_firestore_ttl_policies.sh`, or deploy `firestore.indexes.json`).

For historical corrections, mark a check as internal or classify a request as a test in private review. Reporting excludes the matched session when a retained, server-generated outcome identifies it. Signed staff events stay classified. An expired outcome, missing consent or a missing original signing key can prevent retrospective matching. Never match a person using approximate timestamps, IP, email or task text.

## Private Safari check

Run `node scripts/qa/meta-conversion-local.mjs` at the project root. The optional argument is a public numeric dataset ID. Never pass an access token. Open the printed loopback address in Safari. The test bundles the consent panel, browser measurement code and server outcome handler in memory. Only the fixture models the HTTPS production origin. Storage, the job check, signup, Meta SDK and server transport are simulated locally. It does not use a live account or change the public site.

Run `node scripts/qa/meta-conversion-local.mjs 2179545846025358 --browser-only` and open the printed loopback address in Safari. The fixture uses local outcomes and replaces all external transports. Expect only browser events, with zero server events. Omitting `--browser-only` simulates both channels for the comparison below.

1. Choose **Decline** and run the example. Expect no Pixel frame and zero Meta events. Repeat with **Website analytics** alone.
2. Allow **Meta advertising**. Expect one page view. Run the example once. A completed check and a verified signup each add one browser and one server event with matching names and IDs. The simulated code request and repeated confirmation add no registrations. The Lead count stays zero.
3. Turn off website analytics while leaving Meta selected and run the example again. Expect two more matched pairs. Withdraw Meta consent. The frame disappears and the next example adds nothing. Close the tab and stop the local command with Control-C.

Matching local events show what the browser and server would submit. Only a separate approved live test can establish receipt and deduplication in Events Manager. A change to the live campaign score cannot be measured using the loopback test.

For a repeatable Chromium check, run `node scripts/qa/meta-conversion-local.mjs --verify`. Set `CHROMIUM_PATH` if using a system browser. Playwright intercepts every request in an offline browser context. The test exercises decline, analytics only, an advertising choice made later, both choices, refresh, withdrawal, Global Privacy Control and Do Not Track. It runs a new synthetic check and signup under each advertising-enabled choice. The browser should send two page views (initial opt-in and refresh) and two each of `JobCheckCompleted` and `CompleteRegistration`. The simulated server receiver must see all four outcomes with matching names and event IDs plus two server-only `WaitlistSignup` events. The one-step signup never emits `CompleteRegistration`. Add `--browser-only` to test the launch settings and require zero server events.

## Offline check with the real Pixel script

Meta can filter headless browser traffic. A successful script load followed by no PageView in a headless test is inconclusive. Use a standard desktop browser for this check. Keep the existing sandbox and consent controls in place.

1. Use trusted copies of the two script responses from an authorized opt-in visit. Save `fbevents.js` and the matching `signals/config/2179545846025358` response as `fbevents.js` and `2179545846025358.js` in a private directory outside the repository. Keep only the script bodies. Do not save cookies or a network archive.
2. From the repository root run `node scripts/qa/meta-conversion-local.mjs 2179545846025358 --sdk-dir /path/to/scripts`. Use a desktop with Chromium installed. Set `CHROMIUM_PATH` if using a system executable.
3. The test replays the cached scripts offline in the site's sandboxed frame. It checks event counts across the same consent choices, denies external network access and inspects the outgoing fields for private information. The default checks browser-only delivery. Add `--verify` to compare the captured browser events with the simulated server receiver.

For an authorized live check, record the time, the outgoing event name and Pixel ID, the HTTP status and the dataset's last event time. Confirm the event by name in Test Events or dataset statistics when available. An HTTP success alone cannot prove that Meta counted the event. Avoid repeated visits while reporting catches up.

## Verification before spending

1. In a new private browser open the [tagged test](https://tryblueprint.io/?utm_source=meta&utm_medium=paid_social&utm_campaign=123456789&utm_content=123456789012345678&utm_term=1234567). These are sample IDs. Exclude this sample from results. With a United States time zone there is no banner and both start on: press **Your privacy choices** in the footer, then **Turn all off**, reload, and check that no measurement POST or advertising frame loads. With another time zone, wait before making a choice and then decline: nothing should load. Try Global Privacy Control separately.
2. In another fresh browser, select only **Website analytics**, use a fictional job description, request a check, scroll, and switch tabs. In an isolated test fixture confirm both page views. The staff report excludes the tagged sample. Confirm the check started, completed and appeared to the visitor. Active time stops while hidden and caps at 30 seconds of inactivity. Rejecting the preference later in **Your privacy choices** must stop new measurement.
3. For a live signup test use your own authorized inbox and a harmless example. A first code request and a first successful verification are different events. Resends and re-verifications should not create extra conversions. Review any actual submission, email or paid model call before testing. Do not create a public job for this test.
4. If enabled, confirm PostHog receives the expected events. With separate interaction consent confirm a coarse click grid and timed actions in Numbers. There are no screen captures. Verify that form values, private links and files are absent.
5. After Meta setup and privacy approval, use **Test Events** and a separate browser marketing opt-in. Check `PageView` from the browser, `JobCheckCompleted` for completed checks, `CompleteRegistration` for verified signups, and `Lead` only for a real post when posting is open. For the browser-only release expect Browser as the event source. Inspect Diagnostics. If a future release enables the Conversions API, confirm matching names and IDs deduplicate and remove any temporary server test code. Test Events does not sandbox all browser traffic. The sandboxed Pixel cannot read the site forms or first-party cookies. Its matching may be limited. The server sends a canonical page, event metadata, IP and browser information. Do not relax isolation to improve match rates.
6. Confirm the release and test outcomes before publishing any ads. If collection must stop, switch `FULLSHIFT_ANALYTICS` off on the server, remove client flags and rebuild. Disable vendor switches independently if necessary. Existing data remains subject to retention.

### How events are sent and stored

A page view and every step a form reports are sent at once. Active time, scroll and plain clicks wait and go with the
next of those, or 15 seconds after the page opens and then once a minute, and when the page is hidden, closed or
changed. One request is stored as one `websiteMeasurements` document: the visit's fields once and up to 20 `events`,
filed under the newest event's time. Server outcomes, and requests from tabs opened before this format, are one
document for one event. `server/utils/measurementRows.ts` reads both, and anything else that reads the collection
should use it. PostHog, when on, gets no active time or scroll. `firestore.indexes.json` switches indexing off for
`events`. Nothing needs that to be deployed: it only saves index storage.

## Reading the results

**Numbers → Visit analytics** opens on seven UTC calendar days including today.
The one-day and 30-day options also include the incomplete current day. A session
follows one tab and expires after 30 idle minutes. A visitor represents a browser.
Opening another tab or crossing midnight can affect the counts. A session can
count on multiple active days and only once for the full interval.

### Who is counted

Every session is one of three kinds, and every one left out is listed with its reason.

* **Internal** is ours: a staff test, or a visit covered by **Visits left out without test mode** above.
* **Suspected automated** is a declared bot, a scripted browser, Meta's own network, or a visit that did nothing on the page and came from a data center or in a rush. A rush is 10 or more tagged arrivals from one source and placement within 30 minutes, at least half of them with under a second of active time and no action.
* **Likely human** is everything else. All other visit figures, pages, ads and recordings count these only. Check costs, linked requests and tasks come from saved records and do not change.

An ad tag proves nothing by itself. **Paid visits** confirms visits only up to the outbound clicks, or else the landing views, entered from Meta for that ad and exactly the dates on screen. Until then a visit inside the schedule waits for Meta's numbers. The schedule is `adFlights` in `client/src/lib/paidSource.ts`. Change it when it changes in Ads Manager.

A steady campaign can look like a rush if many people leave at once. Compare **Tagged visits left out** with Meta's clicks before trusting a rate.

### What a signup measures

* Use verified sessions as the website conversion. The server confirms the first successful verification of a subscription. Requesting another code or re-verifying an existing subscription adds no conversion. Several different subscriptions in one session count as one verified session.
* Check **Conversion and drop-off** for the separate ordered check and email paths. The signup form may be reached directly, after a result, or through an example. A visible result means at least a quarter of the result panel intersected the viewport in a foreground tab. It cannot prove the visitor read it.
* With website analytics consent, **Conversion and drop-off** counts sessions where someone started entering a verification code and those with a later first verification. A gap can also reflect a return on another device. The report measures whether a job site city was supplied at the session’s first verification. Older events without this flag are excluded from the percentage. Later edits do not change it. The website events carry no city name, role or code. Both new signals stay in first-party analytics.
* Known example previews and local estimates skip the server-start denominator. Partial observations remain in the outcome totals. Late consent, event arrival order and window boundaries can leave a path incomplete. A missing verification can reflect delivery, timing, consent or abandonment. A comparison based on 20 eligible sessions is a diagnostic prompt only.
* Under **Attribution and returning visits**, check how many sessions have an individual ad ID, campaign only, another known source or unknown source. An ad ID belongs to the first observed tags of its visit. A new paid arrival can start another visit in the same tab. Valid paid tags can follow a public home-to-check link so a later opt-in can retain the ad ID. No earlier page views are reconstructed. Marketing consent alone supplies no website analytics.
* Known test sessions with campaign `fullshift_qa_20261222` or ad `123456789012345678` are excluded from website analytics. Staff can mark internal tests separately in private review. **Jobs → Job checks** shows a paid Meta ad name and exact ID from the first measured session link for up to 30 days. This requires Website analytics under the updated notice, even without signup. Older consent, private links and untagged visits stay unattributed. Advertising permission alone is insufficient. The separate staff-only `privateJobCheckAds` collection uses the random check ID, notice version, ad ID and expiry. The archive cleanup worker deletes expired links. Ad IDs stay off long-lived checks and requests. Only the separate reporting permission below allows the server to use a review for ad totals. Never infer a link from time, wording or email.

### Checking the funnel

**Where people stop by ad** counts sessions observed at each step, including partial visits. An attempt and a session have different denominators. A failed step can also have a later success. The interval from click to visible result uses event arrival times for a single completed attempt with a visible answer. An open background tab or network delays can affect it. Partial samples suppress the timing table. Unknown labels indicate missing tags. Check **Attribution and returning visits** for sessions without an individual ad ID.

**Tasks submitted by ad** uses the assessment category of checks with a valid short-lived ad link. The count can include retries. It excludes marked checks and follow-up video assessments. Compare this table with the ad promise to spot mismatched demand. **Cost per check → How the AI cost is worked out** includes staff attempts and reports server processing times separately. Always check for truncation and missing samples before interpreting ratios.

### Comparing costs

1. Open **Campaign performance · custom dates and costs**. Enter the same completed start and end as the spend report in UTC or America/Chicago. The end is exclusive. Use UTC for an ambiguous or nonexistent local hour. Only the last 30 days of website data are available.
2. **Enter ad results** accepts one USD spend amount per ad and exact interval. Impressions, reach, link clicks, outbound clicks and landing views are optional. A save updates the current entry and preserves up to 20 previous revisions for that ad and interval. Only the current entry counts. Use the campaign’s unique reach for totals. Reach can overlap across ads. A stale revision requires a reload. Overlapping intervals are separate snapshots. The standard UTC calculator remains temporary.
3. Cost per verified session divides entered spend by measured sessions with a first verification attributed to that ad. Missing amounts and undefined rates show a dash. The combined rate needs entries for every displayed ad. A partial sample cannot establish acquisition costs. Compare click-through rate, cost per link click and cost per thousand impressions against the same delivery interval. A landing view and a consenting session can differ.
4. **Cost per check** is at the top of **Visit analytics** for every window. **AI cost per check** prices the recorded tokens of every archived attempt (retries, failures, staff tests and video readings included, regardless of web analytics consent) and divides by completed checks. A video's second pass belongs to the check it follows. **All-in cost per visitor check** adds the window's share of the monthly bills and divides by completed checks not marked as staff tests. Ad spend is separate. A dash means part of the cost is unknown. Prices come from `client/src/lib/modelPrices.ts`; update that file and its date when a provider or a model changes. A price typed on the page is not saved.
   Under **Monthly bills**, enter each month's Render, Google Cloud (without Gemini), Google Workspace and other bills. They are spread evenly over the month. Until a month has its own, the latest earlier month's is used and the page says so. Leave out OpenAI and Gemini charges: they are priced from the tokens. These are estimates, not invoices.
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
  request with their stop code. The session count still follows the analytics retention policy. The daily website summary reads only QA classifications and their exact consented outcome IDs to exclude staff sessions. It does not read private answers or facility reviews for acquisition credit.

### Experiments and daily reporting

The campaign homepage uses the same presentation across the four ads. Other arrivals
retain the usual homepage. Results depend on the job and available offers. Neither
page assigns experiment groups. The baseline rows count distinct measured browsers
per page and credit a subsequent verification only in the same session. Rows
overlap. A paid versus organic comparison cannot establish a design effect.

The read-only report in `scripts/ops/website-report.ts` compares the last two
completed UTC days. QA reconciliation reads the timestamps and document IDs of checks marked internal and requests explicitly reviewed as tests. It matches server-keyed outcome IDs and discards the temporary lookup. Run the CLI with the same signing secret used by the deployed outcome writer when reconciling historical tests. It returns counts,
the same three kinds of visit, paid visits, places, observed signup paths and a
suggested investigation. Ad results are read only where staff entered them for
exactly that UTC day. It omits comparisons when
either day is missing or truncated. Missing observations leave traffic unknown.
The website and daily reports each read at most 20,000 stored documents, and the website stops at 60,000 events, so
that no sender can fill the web service's memory. Above either limit the report keeps the newest, says it is a partial
sample and shows a dash for the headline rates. Over seven days that is room for about 950 one-minute visits a day, or
about 300 a day of a mix with longer ones. For a busier week choose a shorter window. Above about 1,000 visits a day
the next step is a daily roll-up: pack each finished UTC day into compact visit rows and have the report read those
plus today's documents. It is not built.
The script creates no schedule and its local tests cannot verify a scheduled run.

For offline QA, use a local client build with website analytics enabled, advertising
disabled and posting closed. Run `node scripts/qa/campaign-paths.mjs` with Playwright
Chromium installed. `CLIENT_BUILD` and `CHROMIUM_PATH` can select local paths.
The script intercepts requests and uses simulated responses for checks, waitlist
submissions, retries and saved details. It checks the direct, example and after-check
paths with consent granted, delayed or declined. A receipt can also acknowledge an
existing request. Only the server records a new `waitlist_joined` outcome.
The script never sends a fixture to a live service.


For loopback checks against a prerendered build with analytics on, run
`npx tsx scripts/qa/campaign-links.ts`. It exercises four links sequentially in
one tab, captures request metadata from a simulated job endpoint and runs the
dashboard aggregator on the actual browser events. It checks short screens and
three throttled loads. Set `QA_SCREENSHOT_DIR` to capture local screenshots.
`server/tests/measurement-qa.test.ts` exercises the archive and both staff
reports against in-memory Firestore, including four ordinary and four marked
no-email checks. Before a future scheduler rollout, follow the coordinated
[drain instructions](../../DEPLOYMENT.md) for web and worker processes.
