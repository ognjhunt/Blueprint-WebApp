# A private check for a first AI robot

Follow the [Fullshift pillars](../AGENTS.md). This guide documents website behavior. Calculator examples illustrate assumptions only. For a new offer use the actual managed terms from V2 and keep existing signed terms intact.

**Scope.** A business describes one real job, starting on the unchanged “Could a robot handle this task?” home page or from a saved check at `/post`. It wants Fullshift to arrange and manage its first AI robot. It buys or finances the equipment directly. No account, contact details, purchase or testing kit is needed to see an assessment.

## Releasing the front door first

The server keeps Office intake off by default. A regular website release retains the published setup inquiry and its separately consented delivery details. The comparison is local. Only a current, eligible published example can support a positive answer. When the job has no known pace, show the run as an example. The table-clearing run has 24 successful trials out of 25 at about 93 trays per hour with manual resets. Filling shipping trays is a different job.

The result leads with a plain-language decision, filmed evidence and a comparison against the job’s speed and success targets. Savings, getting started and the managed service come before the deployment request. The parts and supplier terms are in the final disclosure. Fullshift coordinates site-specific safeguards and installation with qualified professionals. A review is not an order. Delivery details stay optional after the request.

The savings illustration uses 100 paid hours at $25, 40 paid hours removed, 40 active station hours at $3, $300 management and $80 upkeep per month. The slider changes only paid hours removed. At 20 hours the example breaks even before equipment. Switching to personal figures discards the illustration. Management and payback start at editable planning assumptions. Only this paired tray station has the published equipment budget plus a $2,000–$5,000 allowance. The computer, camera stand and financing remain extra. A missed target gets a service break-even example without a projected return.

## Timing the first answer

For a short plain description, one request to the same model reads the work and chooses an optional demonstration. Code can extract a literal hourly target and success threshold in a standalone final sentence. It checks task compatibility, run freshness, rate, daily limits and quality independently. Other formats, detailed jobs, follow-ups, video and the old posting flow keep the full schema. The browser waits for the actual answer. No extra inference or speculative positive answer is needed.

Compare `compactReview` true and false separately in completed and failed job review events. `modelMs`, `evidenceMs` and `reviewMs` measure server time. `Server-Timing` exposes the three durations without the job text. Time from pressing the button to the rendered answer also includes the browser and network. Request size alone cannot establish a latency improvement.

## Enabling Office review

Set `FULLSHIFT_FIRST_ROBOT=1` on V1 after the Office, callback, access, email and retention checks below. The server marks new checks for the Office path. The emulator can exercise this in isolation. After activation the Office catalog is authoritative. An outage or withdrawal never falls back to a public example. Removing the flag closes new managed intake and staff transfers while leaving withdrawal available. The read-only research tool uses separate credentials and can be connected independently.

## The path a customer sees after activation

1. The existing job reader suggests a task, material, presentation, sources of variation, finish conditions, units and deadline. A customer can correct them. A classifier can decline work outside scope. The reader cannot declare a setup available. No existing-fleet, equipment-only or conventional automation funnel is added.
2. A complete check sends the structured work fields to the private Office catalog. It returns one reviewed match, a specific shortfall, a request for missing facts or a temporary outage. The interface clears the previous answer and clip immediately when a requirement changes. It compares good units per window and honors higher quality requirements.
3. A positive answer names the measured result and material differences. It can show up to three approved examples of that configuration. Only the poster is requested before playback. Missing or unavailable footage leaves the written evidence intact. Public fields exclude private policy and commercial details. A benchmark cannot certify production, safety or savings at the buyer’s site.
4. The calculator separates remaining labor, AI, management, maintenance and incremental contribution. One station has one clock even with two arms. Missing costs stay unknown. Reassigned hours are not cash savings. The spending limit is positive net operating benefit times the target months. An installed quote adds simple payback and required payroll reduction. Numbers typed here remain local unless the buyer opts to include estimates in a private review. The local quote is a scenario, separate from the commercial quote obtained in Office.
5. A **review** authorizes staff follow-up for this job. If evidence falls short, a separate **setup alert** authorizes one email when coverage changes. An unknown or temporarily unavailable check can be discussed without promising a match. A verified email code binds the request, optional estimates and intent. This flow never posts a job or signs an order.

The first-robot supplement in Terms and Privacy is versioned separately. Preserve earlier agreements and the existing check retention policy. The customer can manage a request with the stop code at `/post#stop-updates`. The original check is a separate record.

## The operator’s work

Open **Job dashboard → Deployment reviews** with an authorized, verified staff account. Bookmark `/admin/jobs?view=reviews` to go directly to the queue. The general Jobs link opens the checks index without loading private requests. The staff channel (`SLACK_INBOUND_WEBHOOK_URL`) gets one line when a business confirms a review: the kind of work in our own words and this link, never the job text or the email. If that fails it is sent again later, up to eight times. Refresh to recheck active requests in batches against Office. The summary prioritizes matching reviews, missing details, new coverage and unresolved delivery. Only a verified review with a current match can be transferred.

- Check all material conditions and remove ambiguity with the customer first. Do not send an address, video, private location details, identifiers or unapproved numbers. Correct the request with the buyer if the description is unsuitable. Confirm the review before sending. The server rechecks permission and availability.
- Confirm a distinct business or associate the request with an existing confirmed business when known. The qualified-business count uses one opaque group per staff-confirmed business across active handoffs. A verified mailbox counts separately as a contact. No domain guessing. An unidentified handoff can be counted later. Changing this grouping does not resend the request or add an identifier in Office.
- On saved alerts, verify the evidence and approve the one-time message separately. An uncertain mail delivery stays on hold for reconciliation. An alert does not grant deployment permission.
- A withdrawal or superseding request invalidates the old reference and revision. When Office is unavailable, a minimal retry record stays in the stop queue. A staff refresh retries pending stops. The permission endpoint revokes the previous intake immediately. A signed purchase and its service records have their own terms.
- Use **Job checks** and **Ownership and pilots** for prior demand research. Leave older marketing permissions, companies and signed jobs separate. Do not promote an existing mailing list into this queue.

## Readiness comparisons

An authenticated Office operator can request a one-time comparison of physical task targets. V1 groups active, confirmed setup alerts and review requests by their structured task and deadline. Tests, suppressions, previously transferred requests, pending notifications and expired requests are excluded. For publicly listed jobs the input is only the existing screened `publicJobIndex().open` summary. A narrow reader accepts one explicit unit and deadline, marks ambiguity and leaves unknowns blank. Older public postings are provisional research leads. They never create a review or authorize contact.

This report sends only typed work fields, the source class and counts. No raw description, identity, email, city, business key, video or costs travel in it. The report covers up to 1,000 review records and 1,000 open public posts and identifies a partial result or an unavailable public index. Use the paginated V1 review queue for individual decisions. A public post may refer to a later request, so do not total these as unique businesses. A known product assortment and previously unseen items are separate conditions. Only explicit confirmation that nothing changes can identify an invariant presentation. An unanswered question stays open.

## Evidence for agents

Use `getTaskSota` and `taskSotaTool` from `server/agents/taskSota.ts` only on trusted servers. The same `get_task_sota` function is available to internal MCP clients. Its HTTP route is `POST /agent/task-sota` on the configured Office origin. It accepts structured work fields and no free text. The input, dated evidence, missing facts and next check are returned together. Research links and partial matches cannot grant permission to show a positive answer.

Set `FULLSHIFT_SOTA_KEY` to a separate 32 random bytes in unpadded base64url on the two servers to enable the lookup. Never reuse a write credential. Before the existing job reading, a local projection can recognize common tasks. When configured, V1 spends up to 800 ms fetching one summary. The separate uncached context contains numeric outcomes and controlled labels. It omits model identities, links, prices, credentials and raw evidence. A failure skips this context. It adds no model call. The check against corrected requirements remains authoritative. See `operations/TASK-SOTA.md` in V2 for agent instructions, refresh behavior and the standalone adapter.

## Connecting the servers

This change supplies application code. No production settings, mail, live data or signing permissions are included.

| Location | Setting | Value |
| --- | --- | --- |
| V1 server | `FULLSHIFT_OFFICE_ORIGIN` | Canonical HTTPS Office origin, without a path or trailing slash |
| Office server | `FULLSHIFT_V1_ORIGIN` | Canonical HTTPS V1 origin without a path or trailing slash |
| Both servers | `FULLSHIFT_MANAGED_KEY` | Same independent 32 random bytes, base64url without padding, 43 characters. Use the secret store. |

Never use client-exposed variables for the shared secret. Preserve existing App Check, CSRF, verified operator authorization, encryption, mail suppression and budgets. Apply `firestore.rules` and configure Firestore TTL on `expires_at` for `privateRobotReviewCodes`, `privateRobotReviews` and `privateRobotReviewStops`. The challenge is valid for ten minutes and active permission for at most a year. TTL removes storage asynchronously. Application checks enforce expiry separately. See [the underlying privacy record](legal/private-task-updates.md).

The browser calls `/api/task-updates/robot/{check,clip,code,confirm}`. The two servers exchange `fullshift.first-robot.v1`. Only the server connects to `/feed/managed/{check,clip,import,withdraw}`. The private `POST /api/managed-demand` route accepts only the contract version and the server’s bearer credential. Office verifies current permission against `POST /api/managed-permission`. Its response is one boolean. Raw inquiries, emails, buyer video and unshared estimates are excluded from setup search. A reviewed referral carries only screened job wording, relevant requirements, confirmed work fields, payment preference, optional shared estimates, the displayed setup reference if available, and permission metadata. A retry of the same handoff returns the same Office case.

The normal production mail and runtime checks still apply. Preview builds and test identities cannot forward real reviews or send alerts. When Office is disconnected, show “Benchmark check unavailable”. When it is connected with no qualified setup, show “Not yet”. No fallback AI verdict or browser list can manufacture a positive answer.

## Release check

- Run `npm run check`, the focused job, task-update, privacy, public-copy and first-robot suites, the public build and `npm run test:build-output`. The isolated Playwright test `e2e/first-robot.spec.ts` covers both phone and desktop, including the synthetic player transport fixture. Never list that fixture.
- In the sibling private repository run `node --import tsx operations/check-managed-bridge.mjs ../Blueprint-WebApp`. It checks the shared contract and the real HTTP and media path against a disposable Office. Keep both copies of `managedContract.ts` identical.
- Before enabling service, review notices, sender, retention, permission callback, staff access, secret rotation and origin routing. First test empty coverage, a withheld clip, a changed deadline, an expired permission and a withdrawal. A real public match requires separately approved evidence in Office.
