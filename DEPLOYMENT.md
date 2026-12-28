# Fullshift Deployment

## Build and Runtime

Fullshift uses a single build pipeline:

```bash
npm ci
npm run check
npm run test:coverage
npm run build
```

Release gate:

```bash
npm run alpha:check
```

Production promotion uses the exact-SHA green `CI` gate in
`.github/workflows/deploy.yml`, followed by the deployed version and readiness
readbacks. `alpha:preflight` describes the retired autonomous paid alpha; it
requires old automation flags and is not a free-beta release gate.
Do not enable billing or retired lifecycle/outreach workers to satisfy it.

Live smoke:

```bash
npm run smoke:launch
```

Rollback preparation:

```bash
npm run deploy:rollback -- --target <last-known-good-sha> --verify-command "npm run check"
```

The rollback helper creates non-destructive revert commits, merged pull requests included, and refuses to run on a dirty worktree. It deploys nothing: open a pull request with the commits, and once it is live check that `https://tryblueprint.io/version.json` names the rollback commit and `https://tryblueprint.io/health/ready` answers 200. Incident owner, customer-comms, takedown, and closeout requirements are in [docs/beta-ops-incident-runbook-2026-07-08.md](https://github.com/ognjhunt/Blueprint-WebApp/blob/7f3747110cf8b8e7febc27aef50bdee514db5f35/docs/beta-ops-incident-runbook-2026-07-08.md).

Prefer a fix forward over a rollback to a release from before 2026-12-28 (Privacy 2026-12-28.1). On that older code, anyone who accepted that version has to accept again, and a page opened before the rollback has to be reloaded before it can post or sign up.

The same holds, and more, for a release from before 2026-12-24. On that code, anyone who accepted the Terms and Privacy dated January 2, 2027 (2027-01-02.1 and 2027-01-02.2) has to accept again, a page opened before the rollback has to be reloaded before it can post or sign up, and links in job-update emails sent in the last day stop working. After going forward again, delete the document `automationCursors/unpublished_video_due_backfill` once, so that a video uploaded on the older code and never sent on is still noticed.

Simulation is switched off in code (`SIMULATION_ENABLED` in `client/src/lib/simulationRequest.ts`, 2026-12-24). Before a rollback past that switch, or before turning it on again:

- Nothing it stopped starts again by itself, and those jobs would then tell their site that the simulation failed. List the `taskEvaluationSceneIntakes` whose `blocker` is `simulation_switched_off` and the jobs whose preparation ended as `budget_exhausted` while it was off, and decide for each.
- The older code does not know the pictures kept at `taskThumbnails/{job}.simulation_render`, so a withdrawal it handles leaves them stored. After a rollback, delete the ones whose job is withdrawn.

- Client build: Vite (`dist/public`)
- Server build: esbuild bundle from `server/index.ts` (`dist/index.js`)
- Runtime start command:

```bash
npm start
```

## Render Blueprint

The repo includes [render.yaml](render.yaml) for the deployment.

- Node: 22.x. `.nvmrc` is the one pin. CI reads it
  (`node-version-file: .nvmrc`), `package.json` repeats it as `engines.node`
  (`scripts/env/env-parity.test.ts` checks the two agree), and Render's native
  Node runtime reads either file unless a `NODE_VERSION` environment variable
  is set on the service (the dashboard value is not visible from this repo).
- Build command: `npm ci && npm run build`
- Web start command: `npm run start` (`render.yaml` writes it `npm start`)
- Independent production worker start command: `NODE_ENV=production node dist/worker.js`.
  This starts the same entrypoint without retaining npm's launcher in the
  worker's 512 MiB memory budget. `npm run start:worker` remains a local alias.
  The Render dashboard-managed start commands must match these exact recipes;
  changing `render.yaml` alone does not update an independently created service.
  The deploy job reads both services from Render and fails unless each start
  command matches, `autoDeploy` is "no" and the branch is `main`
  (`.github/workflows/deploy.yml`).
- Longer shutdown wait: optional, and in this order on the web service and the
  worker. First set `maxShutdownDelaySeconds` to 300 through Render's API
  (update service; that one field, not a sync of the whole file) and check that
  the service reports it. Only then set `BLUEPRINT_SHUTDOWN_GRACE_MS=295000`.
  The variable alone does harm: Render still stops the process after 30 seconds
  while it plans for 295. With neither, the 25-second stop works as it is.
- ffmpeg: Render's native Node runtime has no system ffmpeg, so the server uses
  the exact-pinned `ffmpeg-static` package, whose install script downloads the
  binary during `npm ci` (the build fails if that download fails). It strips
  sound from site video before any provider upload (Gemini video lanes, the
  World Labs video path). `BLUEPRINT_FFMPEG_PATH` (absolute path) overrides it;
  PATH is never searched. Without a usable binary the video is not sent and the
  run fails with `audio_strip_unavailable`, so check the agent run errors after a deploy that
  changes the build image or install flags (`--ignore-scripts` would skip the
  download).
- Health check: `/health` (liveness). `/health/ready` stays the post-deploy
  readiness gate in `.github/workflows/deploy.yml` and is monitored separately
  (see `docs/runbooks/beta-monitoring.md`); `render.yaml` only changes a
  Blueprint-synced service, so set the dashboard Health Check Path to `/health`
  and the instance type to Starter by hand if the service was created manually.
- Render `autoDeploy` is disabled in `render.yaml`. GitHub Actions owns
  deploy-on-green through `.github/workflows/deploy.yml`.
- The deploy workflow runs only after the `CI` workflow succeeds on `main`.
  That run skips the slow jobs when the pull request's run already passed on
  the same content and base (see "How a deploy happens" in
  `docs/runbooks/ci-gated-deploy-2026-07-16.md`). It calls Render's
  authenticated deploy API with the exact green commit SHA for both services,
  waits for both deploy records to become live at that SHA, then verifies
  `/version.json`, `/health`, and `/health/ready`.
- Only main's current head deploys automatically. A CI run that finishes green
  for an older commit, such as a re-run, stands down with a notice instead of
  rolling production back. To ship an older commit on purpose, dispatch the
  deploy workflow with its exact SHA.

Website scene preparation uses both services: the web service accepts the
prepared scene and `blueprint-webapp-worker` forwards it. Keep
`BLUEPRINT_WEBSITE_SCENE_SPONSORSHIP_JSON`,
`BLUEPRINT_WEBSITE_DEVELOPMENT_TEST_TASK_DIGESTS`, and
`TASK_EVALUATION_SCENE_PROVIDER_TERMS_JSON` identical in both runtime
environments. A development-capture authorization change must be applied to
both services; otherwise the worker retains the request with
`website_scene_development_test_not_authorized` and retries after configuration
is corrected, without consuming a Pipeline delivery attempt.

Render should hold all application secrets in the service environment, not in
`render.yaml`. GitHub Actions holds the Render control-plane credential as the
`RENDER_API_KEY` secret and the production service identifiers as the
`RENDER_SERVICE_ID` and `RENDER_WORKER_SERVICE_ID` repository variables. If
any is missing or invalid, the deploy job fails closed instead of deploying a
partial control stack or allowing a red or unverified push to deploy.

## Video analysis worker configuration

The dashboard-managed web and worker environments must both have a company
Gemini binding (`GEMINI_API_KEY`, `GOOGLE_GENERATIVE_AI_API_KEY`,
`GOOGLE_AI_STUDIO_API_KEY`, or `GOOGLE_GENAI_API_KEY`) before enabling
`BLUEPRINT_SITE_VIDEO_EVIDENCE_ENABLED=true`. Never transfer a managed coding
proxy placeholder into Render. The existing readiness check refuses an enabled
but unkeyed reader; worker startup reports only the key-presence boolean.

The worker does the video readings. Its heartbeat says so
(`site_video_reading`), and the web process reads videos itself only while that
heartbeat is stale or does not say it, which is why both still need the key.

With that lane enabled, the existing launch-forward worker drains retained
site-assessment and coverage intents even while the broader ops scheduler is
off. Coverage recovery reuses the retained footage reading to draft the brief,
keeps existing consent/source/lease/budget admission, and records missing views
without enqueueing owner email. This does not enable the outbox or unrelated
schedulers.

Save narrowly scoped dashboard configuration without deploying, then release
through the exact-green-SHA GitHub workflow above. Observe the new worker's
admission booleans and a source-bound retained reading/brief before claiming
video analysis works live. Service health alone does not prove a video was read.

## Client IP behind proxies

Every per-IP rate limit (the global, auth and public job pages limiters in
`server/index.ts`, the route-level limiters, the daily caps and the inbound
request's own limit) uses the address resolved by `server/utils/clientIp.ts`.
`pinClientIp` makes `req.ip` that same address for the rest of the request, so a
limiter on the default key and one using `clientIpRateLimitKey` agree. A request
log line holds no address and no user agent, and a job record keeps the address
only as a keyed hash (`clientIpHash`).

| Variable | Default | Meaning |
|---|---|---|
| `BLUEPRINT_TRUST_PROXY_HOPS` | `1` in production, `0` elsewhere | Proxies trusted from the right of `X-Forwarded-For`. An integer 0–5; anything else logs `trust_proxy_hops_invalid` and keeps the default. |
| `BLUEPRINT_TRUST_CF_CONNECTING_IP` | off | `1` reads the visitor from `CF-Connecting-IP` whatever the peer (when at least one hop is trusted and the value is a single address). Only needed if the peer is not a Cloudflare address. |

Render sits behind Cloudflare, so the peer Render's proxy appends to
`X-Forwarded-For` is a Cloudflare address. The visitor is then read from
`CF-Connecting-IP`: only when at least one hop is trusted and that peer is in
Cloudflare's published ranges (`server/utils/cloudflareNetworks.ts`), so a
header sent by anyone else is ignored. The one hop stays the default. Confirm it
once after deploy:

1. Load any page on `https://tryblueprint.io` once.
2. In the Render web service logs, find the first `client_ip_resolution_sample`
   line after the deploy (one per process, from the first non-`/health`
   request carrying `X-Forwarded-For`). It holds no address.
3. Read it:
   - `cfConnectingIpMatchesResolved` is true: the limits count the visitor
     Cloudflare names. Nothing to do.
   - It is false: the peer the trusted hops give is not in Cloudflare's ranges.
     With `forwardedForEntries` at 3 or more there may be one more proxy than
     trusted: set `BLUEPRINT_TRUST_PROXY_HOPS` to the count that reaches the
     Cloudflare peer (usually 2) and redeploy. Otherwise compare
     `cloudflareNetworks.ts` with Cloudflare's published ranges.
   - It is null: that request did not come through Cloudflare.
4. Repeat steps 1–3 after any change.

## Environment Variables

The variables are listed, with comments, in `render.required.env.example`
(needed to run) and `render.optional.env.example`; `npm run render:import-env`
pushes them to Render. `scripts/env/env-parity.test.ts` checks those files
against the code. The notes below explain what the files' comments do not.

`VITE_PUBLIC_APP_URL` is the canonical public origin used for generated links.

### Firebase (client)
- The client no longer falls back to source-level Firebase values. The `VITE_FIREBASE_*` variables must be present in the runtime environment used for builds and tests.
- On the hosts of `BRAND.origin` (today `tryblueprint.io` and `www.tryblueprint.io`; `client/src/lib/firebaseAuthDomain.ts`), the client uses the app host as Firebase `authDomain` so mobile Google redirect sign-in can use the same-origin `/__/auth/` helper. Express transparently proxies that path to `blueprint-8c1ca.firebaseapp.com` before app body parsing and CSP middleware. The Firebase Google provider's OAuth web client must authorize `https://tryblueprint.io/__/auth/handler` and `https://www.tryblueprint.io/__/auth/handler`; both hosts must remain in Firebase Authentication authorized domains. Verify a 200 response from `/__/auth/handler` and `/__/auth/iframe` on the deployed host before testing a real mobile sign-in. Any other host in `BRAND.hosts` (a new address, listed once the owner holds its domain and before the move; none today) uses the configured `VITE_FIREBASE_AUTH_DOMAIN` with popup sign-in; `docs/runbooks/move-the-site-address.md` has the steps for the move.

### Firebase Admin (server)
Provide one of the following, or run on Cloud Run / Cloud Functions with an attached service account:
- `FIREBASE_SERVICE_ACCOUNT_JSON`
- `GOOGLE_APPLICATION_CREDENTIALS`

### Field Encryption (server)
- Inbound request persistence encrypts contact and request fields before storage, with `FIELD_ENCRYPTION_MASTER_KEY` or `FIELD_ENCRYPTION_KMS_KEY_NAME`.
- If neither field-encryption env is configured, `/api/inbound-request` can fail even when `/health/ready` would otherwise look healthy.

### Address field

The site-intake address field prefers **Google Places Autocomplete (New) in the
browser** when `VITE_GOOGLE_MAPS_API_KEY` is configured at build time. The key
must allow Maps JavaScript API and Places API (New), with billing enabled.
Restrict this browser key to those APIs and referrers `https://tryblueprint.io/*`
and `https://www.tryblueprint.io/*` (plus explicit preview/local origins when
needed). Set it on the Render **web service** and rebuild through the normal
CI-gated release. Places loads when the field mounts, before typing begins.

Without a browser Maps key, the field uses `/api/location-autocomplete`, which
reads `GOOGLE_PLACES_API_KEY`, then `GEMINI_API_KEY` / `GOOGLE_GENAI_API_KEY` (or
their existing aliases) at runtime. That private server credential must allow
server-side Places API (New) on its billing-enabled project. **Never copy a
private Gemini key into a `VITE_` variable.** The browser path uses only the
explicitly configured browser Maps key and never receives a server secret.

Both Google paths use session tokens and structured country details, a 300 ms
debounce from three characters, bounded provider waits, and keyless Photon/manual fallback if Google
is unavailable. The server path validates and rate-limits address queries,
omits address/session parameters from app logs, and returns `Cache-Control:
no-store` with only sanitized failure codes for diagnosing configuration.

Suggestions use a soft US location bias without country/area restrictions.
Text relevance comes first; nearby matches (when enabled), then California and
Texas, then other US matches break ties. All returned international options
remain available, and a typed city/country can override the preference. No
extra per-option details requests are made for ranking.

“Use my location” requests browser permission only after a click and fills the
current address, with structured country data. It uses the browser Google
geocoder when available (the browser key must allow Geocoding API), with the
existing keyless Photon reverse lookup as a bounded fallback. The
fallback lookup prefers a numbered street address within 200 m, then a street
or city; it omits nearby business/transit stop names. The precise
position is sent only for this lookup; the editable address can be saved in the
form draft as usual. Later suggestions use a 50 km bias with coordinates rounded
to three decimal places and kept only in component memory. Coordinates are
never saved in cookies, drafts, analytics, or submissions. Manual edits, Escape,
selection, and unmount prevent a late lookup from replacing newer input.
“Clear location preference” restores the default search without erasing the
address. Denied/unavailable location or reverse lookup leaves typing and
autocomplete usable. `Permissions-Policy` permits
same-origin geolocation only on `/post` and `/contact/site-operator`, the
site's full-page intake links; camera policy stays scoped to capture upload.

App bundle uploads through the capture link take optional limits:
`SELF_CAPTURE_MAX_BUNDLE_FILES` (20000), `SELF_CAPTURE_MAX_BUNDLE_BYTES`
(2 GiB) and `SELF_CAPTURE_MAX_BUNDLE_SIDECAR_BYTES` (256 MiB). The browser recorder keeps
`SELF_CAPTURE_MAX_UPLOAD_BYTES` (1,000,000,000 bytes by default since
2026-12-02, what frame extraction reads inline; the browser checks a chosen
file against the same default before sending it) and
`SELF_CAPTURE_MAX_PART_BYTES`.

### Agent Runtime (server)
- One of `OPENAI_API_KEY`, `ANTHROPIC_API_KEY` or `ACP_HARNESS_URL`.
- Anthropic's own API needs only `ANTHROPIC_API_KEY`; leave `ANTHROPIC_BASE_URL` unset. Set to any host other than `https://api.anthropic.com`, Anthropic is treated as not configured and nothing is sent.
- DeepSeek, Z.ai and OpenRouter are no longer used. Their keys and settings
  (`DEEPSEEK_*`, `ZAI_*`, `OPENROUTER_*`, `BLUEPRINT_OPENROUTER_VIDEO_MODEL`) are
  read by nothing and should be deleted from the hosting settings.
- A per-lane provider override (`BLUEPRINT_<LANE>_PROVIDER`) needs that
  provider's own key. Without it the lane falls back to the global provider
  rather than going offline.
- Default OpenAI model: `gpt-6-luna`.
- Optional managed-runtime spend guardrails:
  `BLUEPRINT_AGENT_COST_WARN_15M_USD`,
  `BLUEPRINT_AGENT_COST_WARN_HOUR_USD`,
  `BLUEPRINT_AGENT_COST_WARN_DAY_USD`,
  `BLUEPRINT_AGENT_COST_STOP_15M_USD`,
  `BLUEPRINT_AGENT_COST_STOP_HOUR_USD`,
  `BLUEPRINT_AGENT_COST_STOP_DAY_USD`
  The windows are read from spend counters (`agentSpendWindows`, one small
  document per UTC hour; `server/agents/spend-windows.ts`), about 25 reads a
  check whatever the number of runs, and need no index. For the first day and
  an hour after the counters start (`agentSpendWindows/counting_since`), the
  recent runs are read as before too and the larger of the two counts.

### Pipeline
- Production Task Evaluation launch bridge:
  - `TASK_EVALUATION_LAUNCH_URL=https://<pipeline-host>/api/live-pipeline/task-evaluation-launches`; optional when `ROBOT_EVAL_JOB_REQUEST_FORWARD_URL` is the canonical Pipeline `/job-requests` endpoint
  - the launch bridge always reuses `ROBOT_EVAL_JOB_REQUEST_FORWARD_TOKEN` and the fixed `blueprint-webapp` client identity; task-specific token overrides are not accepted
  - `TASK_EVALUATION_LAUNCH_FORWARD_REQUIRED=true`
  - `TASK_EVALUATION_LAUNCH_STORE_TIMEOUT_MS=15000` bounds each launch-critical
    Firestore operation; an ambiguous write returns `persistence_state=unknown`
  - `BLUEPRINT_TASK_EVALUATION_LAUNCH_FORWARD_WORKER_ENABLED=true` on the Render worker so a crash between the durable Firestore write and signed Pipeline POST is recovered
  - `TASK_EVALUATION_LAUNCH_FORWARD_MAX_ATTEMPTS=20` bounds intake-transport retries; these are idempotent queue deliveries and never authorize a paid GPU retry
  - when a Pipeline catalog URL is available, the server fetches and validates Pipeline's public `/api/live-pipeline/task-evaluation-launch-profiles` descriptor catalog as the live authority; `TASK_EVALUATION_LAUNCH_PROFILES_URL` is an optional explicit catalog endpoint override, and `TASK_EVALUATION_LAUNCH_PROFILES_JSON` is used only as an offline fallback when no Pipeline catalog URL can be resolved
  - launch receipts and supervision callbacks use the same canonical
    `ROBOT_EVAL_JOB_REQUEST_FORWARD_TOKEN`; no separate launch callback secret
    is accepted
  - the production runner submits only to
    `POST /api/internal/task-evaluation-launch-submissions`. Configure one
    random, at-least-32-byte
    `BLUEPRINT_TASK_EVALUATION_LAUNCH_SUBMIT_SECRET` on the Web service and the
    host-resident `blueprint-production-runner`. The runner signs
    `<timestamp>.<client-id>.<nonce>.<raw-json-body>` with HMAC-SHA256 and sends
    `Idempotency-Key: <launch_id>`. The fixed client ID is
    `blueprint-production-runner`; timestamps expire after five minutes. This
    endpoint reuses the browser route's exact profile validation,
    Firestore-before-forward transaction, immutable request digest, replay
    suppression, rights, spend, and terminal WebApp binding. It grants no GET,
    status, admin, or terminal-resource-release authority.
- `PIPELINE_SYNC_ALLOW_PLACEHOLDER_REQUESTS=true` is an internal-only fallback.
  Leave it unset in production so pipeline sync fails closed when inbound
  request bootstrap is missing.

### Redis
- `REDIS_URL` is optional. Without it, rate limits and idempotency fall back
  to per-process state. `render.yaml` records the waiver to run one web instance that way.
  `RATE_LIMIT_REDIS_URL` keeps rate limiting on a separate Redis.

Scheduler leases use Firestore transactions exclusively. For the first release crossing
from Redis-first election, drain and stop **every old worker and web process**
(the web process runs the outbox pump), allow any in-flight work to finish and wait
one old lease TTL (60 seconds) before starting new processes. Apply the same
drain before rolling back across this change and wait out the new TTL (120 seconds).
A rolling overlap across these two versions can admit two leaders using different stores.

For Upstash, use the TLS Redis URL from the Connect panel, for example:

```bash
REDIS_URL=rediss://default:<token>@active-phoenix-39183.upstash.io:6379
```

### Email and Slack
- Optional city-launch sender overrides, reported by `/health/ready`:
  `BLUEPRINT_CITY_LAUNCH_FROM_EMAIL`
  `BLUEPRINT_CITY_LAUNCH_FROM_NAME`
  `BLUEPRINT_CITY_LAUNCH_REPLY_TO`
  `BLUEPRINT_CITY_LAUNCH_SENDER_VERIFICATION`
- `BLUEPRINT_CITY_LAUNCH_SENDER_VERIFICATION` is a manual mirror of sender/domain verification state that `/health/ready` reports. Use `verified` only after confirming the configured sender/domain is actually verified in the live provider; leave it unset if verification is unknown.
- Optional Slack direct messages to the founder (`server/utils/slack.ts`):
  `SLACK_BOT_TOKEN`
  `BLUEPRINT_HUMAN_BLOCKER_SLACK_USER_ID`

Resend accepts outbound application mail; the API response is a provider acceptance
receipt, not inbox delivery proof. Configure the signed delivery webhook at
`/api/growth/webhooks/resend` and set `RESEND_WEBHOOK_SECRET` from its webhook
details to record delivery, bounce, and complaint events. Keep `hello@` and
`support@` human replies on their existing mailbox/inbox route; Resend does not
replace that inbox.

## Notes

- Firestore is the active datastore.
- Legacy manual deployment scripts were removed; deployment should always run through project scripts.
- `client/public/robots.txt` must exist at build time and be served in production.
- `npm run alpha:preflight` is historical paid-alpha tooling, not the free-beta Render promotion gate. Use the exact-SHA CI/deploy workflow and its live version/readiness checks; preserve existing automation holds.
- `npm run smoke:launch` is the live smoke runner for `/health`, `/health/ready` and an `/api/inbound-request` submission.
- `firebase.json` owns the versioned index manifest (`firestore.indexes.json`).
  The Render deployment workflow deploys application code and does not apply
  Firestore indexes; deploy them by hand with
  `firebase deploy --only firestore:indexes`. The `action_ledger` index stays in
  the manifest, pinned by `server/tests/firestore-indexes-action-ledger.test.ts`,
  though no current code queries `action_ledger`.
  The `inboundRequests` (`request.buyerType`, `createdAt`) composite and the
  `companySends.companyId` collection-group override serve the admin job list
  and the open-jobs email. Until they are deployed by hand, both fall back to
  the older reads and log a warning, so deploy them with
  `firebase deploy --only firestore:indexes`.
