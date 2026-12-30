# Resend application email runbook

Fullshift sends app mail through Resend on `fullshift.us`. Namecheap forwards
`hello`, `support`, `privacy`, `legal` and `nijel` at that domain to the existing
Google work inbox. Each address passed an inbox delivery check on December 30,
2026 UTC. A forwarded address does not set the sender of personal Gmail replies.
Keep the old domain receiving replies to mail already sent.

## Account and DNS

1. The owner signs in to Resend, creates the team, and enables MFA. Start on the
   free transactional plan; upgrade only when send volume or the daily cap needs
   it. No seat or sender-address purchase is needed for multiple addresses on
   the verified domain.
2. Add `fullshift.us` as a **sending** domain. Copy the exact DKIM TXT and
   sending CNAME records displayed by Resend into the authoritative DNS zone.
   Keep the Namecheap forwarding MX and SPF records on the root domain.
   Resend receiving stays off. Firebase uses separate records on `auth.fullshift.us`.
   The initial DMARC record is `v=DMARC1; p=none;`; review alignment before
   moving to an enforcement policy. Do not guess DNS values.
3. Wait for Resend to report sending verification for the domain. Set
   `BLUEPRINT_CITY_LAUNCH_SENDER_VERIFICATION=verified` only after that
   provider-side proof is visible for the chosen city-launch From address.

## Runtime secrets and addresses

Use a Resend API key restricted to **sending access** and, when rotated, to
`fullshift.us`. Store the local copy in
`~/.blueprint-secrets/resend_api_key` with a `0700` parent directory and `0600`
file; store the deployment copy only in Render's secret environment as
`RESEND_API_KEY`. Set `RESEND_FROM_EMAIL=noreply@fullshift.us` and
`RESEND_FROM_NAME=Fullshift`. Callers may select another sender on the same
verified domain when a replyable flow requires it. Set `replyTo` to the real
human-monitored inbox for conversations; never route replies to `noreply@`.
Local development automatically reads the protected key file when no environment
key is set. For other file-backed deployments, set `RESEND_API_KEY_FILE` to an
explicit protected path.

Ops alerts go to `CONTACT_TO` (default `ops@tryblueprint.io`; read by
`opsNoticeRecipient()` in `server/utils/intakeOpsNotice.ts`). Since 2026-11-27
that includes the owner's email about a deployment company application
(`server/utils/ownerApplicationNotice.ts`, outbox kind `ops_access_application`):
one when it applies (again when a declined company applies again), and, from
2026-12-02, one reminder email each working day listing every application still
waiting, at most ten reminders per application, each with one-press "Approve"
and "Decline" links (`server/utils/companyApplicationLinks.ts`), link-only,
beside the Slack bell, at most ten of these emails a UTC day. Set `CONTACT_TO`
to an inbox the owner reads.

Each company application also emails its own address once (owner, 2026-12-02;
`server/utils/applicationReceipt.ts`, outbox kind `robot_team_application_status`):
a private 30-day link to follow it, or an approved company's sign-in link; at
most three a UTC day to one address and thirty in all.

Create one Resend webhook endpoint at
`https://<production-host>/api/growth/webhooks/resend`, selecting at least
`email.sent`, `email.delivered`, `email.bounced`, `email.complained`,
`email.failed`, and `email.suppressed`. Store its `whsec_...` signing secret as
`RESEND_WEBHOOK_SECRET` in Render. The endpoint verifies the original request
body with Svix headers and records events idempotently. A complaint, a permanent
bounce or a provider suppression stops later email to that address, but for mail
its owner has just asked for and the request to delete a withdrawn job's copies.

Remove `SENDGRID_*` and `SMTP_*` variables from Render only after the Resend
release is live and a controlled send plus webhook delivery proof has passed.
The new application code never reads those variables or falls back to another
sender, so a Resend failure stays visible as a failed dispatch. Keep the Google
OAuth configuration for the approved human-reply watcher; it is an inbox path,
not an automated outbound transport.

## Account verification

The website uses Firebase Admin to issue email verification and password reset
codes. Fullshift delivers the links through Resend. The click goes to
`https://fullshift.us/__/auth/action`, the existing proxy for the Firebase
handler. Firebase still checks the code and updates the account.

For verification, the signed-in browser posts only an optional return path to
`/api/workspace/verification-email`. The service gets the address from the
authenticated account and checks it again before dispatch. A site claim must
match the job contact and any owner already recorded. Verification mail is
withheld while a test-inbox redirect is armed. A provider timeout is an
uncertain delivery. The user can request another link from the site.

Google's built-in templates use `noreply@auth.fullshift.us`. That sender
setting is separate from the action URL. As of December 30, 2026, the console
rejected a custom action URL on this project. If another client uses Firebase's
default verification sender directly, its links can still show the project host.

## Cutover proof

- Run the local TypeScript check and focused email/growth tests before deploy.
- Verify the deployed release identity and `getEmailTransportStatus()` reports
  `provider=resend`. Configuration alone does not establish DNS verification.
- Send one controlled message to an approved internal recipient or Resend's
  documented test recipient. Match the returned Resend email ID to an
  `email.delivered` event in the signed webhook ledger. An API acceptance ID
  alone does not prove inbox delivery.
- Confirm `hello@` and `support@` still receive mail through Google and the
  existing human reply watcher still resolves to `ohstnhunt@gmail.com`.
- Check bounce and complaint handling before enabling any governed growth send.
  Existing recipient evidence, approval, suppression, and human gates remain
  required; provider configuration grants no new send authority.

## Initial setup evidence (2026-09-23)

- Resend account owner: `ohstnhunt@gmail.com`; free transactional plan.
- `tryblueprint.io` showed **Verified** in Resend with sending on and receiving off.
- Namecheap authoritative DNS served the Resend DKIM TXT, `rsend` and `send`
  CNAMEs, and `_dmarc` TXT (`p=none`). The Google apex MX and SPF remained in
  place.
- A controlled message from `noreply@tryblueprint.io` to the owner was accepted
  as Resend email `01a0cf1c-0c93-77bb-98ab-3cc48af0bf99` and then showed
  **Delivered** in the Resend dashboard.
- The web service has masked `RESEND_API_KEY`, `RESEND_FROM_EMAIL`,
  `RESEND_FROM_NAME`, and `RESEND_WEBHOOK_SECRET` entries saved in Render.
  The webhook is enabled at the production URL for sent, delivered, bounced,
  complained, failed, and suppressed events.

## Production cutover evidence (2026-09-23)

- PR #684 merged as `9ca5f3d07ae5a702ab8acda75056efdff913ecd7`.
  The exact `main` CI run `35893255893` passed check, build, tests, e2e,
  and Firebase rules. The CI-gated Render run `35894105989` succeeded, and
  `https://tryblueprint.io/version.json` reported that exact SHA.
- A controlled message from `Fullshift <noreply@tryblueprint.io>` to the owner
  was accepted as Resend email `01a0cf45-438d-72c8-a4af-0749515658ab` and
  showed **Delivered**. The signed `email.sent` and `email.delivered` webhook
  records for that email ID each received HTTP 202 with `{ "ok": true }` from
  the live route. An unsigned request to the route received HTTP 401.
- Render's saved web-service environment now has the three `SENDGRID_*`
  entries removed and `BLUEPRINT_CITY_LAUNCH_SENDER_VERIFICATION=verified` set
  against the provider-verified default sender. A subsequent CI-gated deploy
  applies this saved environment to the running process. Verify that deploy
  before claiming the runtime environment is clean.

## Sending volume and upgrade (free beta)

The account is on Resend's free plan, which caps sending (100 emails/day and
3,000/month at the time of writing; confirm on Resend's pricing page). Every
new site sends roughly one task-received/confirmation email plus one link-only
ops notice at intake, then 3–6 lifecycle and status emails over the following
weeks; robot-team result and new-task emails add to that. Expect the daily cap
at about 15–20 new sites per day. A deployment company may narrow its new-job
emails in Settings (owner-approved, 2026-11-30; finding C-18): only jobs that fit
its deployment offer, and one digest a day (`server/utils/jobDigest.ts`) instead
of one email per job, at most 25 jobs named in it.

- A quota rejection is logged as `email_quota_exhausted` at `error` and posts a
  rate-limited Slack alert (`server/utils/email.ts`).
- Upgrade path: Resend dashboard → Billing → Pro. The API key, sending domain
  and webhook are unchanged, so no deploy is needed.
- Upgrade before a launch push, or when monthly usage passes ~70 %, rather than
  after customer emails start failing. See `docs/runbooks/beta-monitoring.md`.
