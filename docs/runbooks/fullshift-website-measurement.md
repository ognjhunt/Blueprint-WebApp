# Fullshift website analytics

## What to launch first

Use a **Website** destination for ads whose purpose is to measure the website. An Instant Form kept inside Meta has a different funnel. Its opens and submissions do not become website visits unless someone follows a link to the site.

While public posting is closed, use **verified update signups** as the main website outcome. A person who types a job or finishes a private robot check has not submitted a public job. A verified email alone does not establish whether a lead is qualified.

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

## Private Safari check

Run `node scripts/qa/meta-conversion-local.mjs 2179545846025358 --browser-only` and open the printed loopback address in Safari. The fixture uses local outcomes and replaces all external transports. Expect only browser events, with zero server events. Omitting `--browser-only` simulates both channels for the comparison below.

1. Choose **Decline optional** and run the example. Expect no Pixel frame and zero Meta events. Repeat with **Website analytics** alone.
2. Allow **Meta advertising**. Expect one page view. Run the example once. A completed check and a verified signup each add one browser and one server event with matching names and IDs. The simulated code request and repeated confirmation add no registrations. The Lead count stays zero.
3. Turn off website analytics while leaving Meta selected and run the example again. Expect two more matched pairs. Withdraw Meta consent. The frame disappears and the next example adds nothing. Close the tab and stop the local command with Control-C.

Matching local events show what the browser and server would submit. Only a separate approved live test can establish receipt and deduplication in Events Manager. A change to the live campaign score cannot be measured using the loopback test.

## Verification before spending

1. In a new private browser open the [tagged test](https://tryblueprint.io/?utm_source=meta&utm_medium=paid_social&utm_campaign=123456789&utm_content=123456789012345678&utm_term=1234567). These are sample IDs. Exclude this sample from results. Wait before making a choice and then decline. No measurement POST or advertising frame should load. Try Global Privacy Control separately.
2. In another fresh browser, select only **Website analytics**, use a fictional job description, request a check, scroll, and switch tabs. Confirm a home and a check page view appear in Numbers. Confirm the check started, completed and appeared to the visitor. Active time stops while hidden and caps at 30 seconds of inactivity. Rejecting the preference later in Cookie settings must stop new measurement.
3. For a live signup test use your own authorized inbox and a harmless example. A first code request and a first successful verification are different events. Resends and re-verifications should not create extra conversions. Review any actual submission, email or paid model call before testing. Do not create a public job for this test.
4. If enabled, confirm PostHog receives the expected events. With separate interaction consent confirm a coarse click grid and timed actions in Numbers. There are no screen captures. Verify that form values, private links and files are absent.
5. After Meta setup and privacy approval, use **Test Events** and a separate browser marketing opt-in. Check `PageView` from the browser, `JobCheckCompleted` for completed checks, `CompleteRegistration` for verified signups, and `Lead` only for a real post when posting is open. For the browser-only release expect Browser as the event source. Inspect Diagnostics. If a future release enables the Conversions API, confirm matching names and IDs deduplicate and remove any temporary server test code. Test Events does not sandbox all browser traffic. The sandboxed Pixel cannot read the site forms or first-party cookies. Its matching may be limited. The server sends a canonical page, event metadata, IP and browser information. Do not relax isolation to improve match rates.
6. Confirm the release and test outcomes before publishing any ads. If collection must stop, switch `FULLSHIFT_ANALYTICS` off on the server, remove client flags and rebuild. Disable vendor switches independently if necessary. Existing data remains subject to retention.

## Reading the results

* Today, 7 days and 30 days cover UTC calendar days including today. The report warns when it only includes the newest 10,000 events. Each session counts once per action. Daily rows use each event’s UTC date. Visits spanning midnight count once on each active day and once in the period total. A visitor represents a browser, a session follows a tab and a 30-minute idle cutoff, and a returning visitor is a recognized browser. Device is based on screen width.
* Use the ordered funnel to find drop-off and the independent totals to see sessions entering midway. Some checks are local previews. A check result alone need not imply a new server assessment. Check and email totals are measured sessions, not an accounting ledger of all individuals. With small samples treat any differences as provisional.
* Under **Meta ad costs**, use spend for the same ad and UTC window and a separately reviewed qualified session count. These entries are temporary and clear on a window change. There is no automatic import of Meta spend or CRM status. Skip cost per qualified lead until qualification can be established.
* For an aggregate comparison of the two most recent full UTC days, run `node --import tsx scripts/ops/website-report.ts` in the configured Codex environment. It reads a projection of the measurement collection only. No records means traffic is unknown. It excludes recordings, coordinates and contact data. For a local simulated browser test, build with analytics enabled and run `node scripts/qa/measurement-journey.mjs` with Playwright Chromium installed. Set `CHROMIUM_PATH` to a local Chromium executable if needed. The test intercepts all requests.
