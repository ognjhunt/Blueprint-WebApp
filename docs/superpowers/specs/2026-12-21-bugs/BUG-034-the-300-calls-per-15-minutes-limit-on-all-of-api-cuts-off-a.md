# BUG-034: The 300-calls-per-15-minutes limit on all of /api cuts off a site's own recording and says "Your connection dropped"

- **Severity:** P2
- **Area:** Security and platform
- **Status:** open, nothing changed yet
- **Confidence:** reproduced (server side); client message by code-reading
- **Found:** 2026-12-21, on commit `acc0f35`

## What happens

The in-page recorder sends one PUT per 4 seconds of film, which is 225 calls per 15 minutes from one address before any status poll (one per 6 to 24 s), page load, retry, or second person on the same warehouse Wi-Fi. From call 301 every part gets 429. The recorder retries 4 times within about 7 seconds, then shows "Your connection dropped. What has uploaded is saved — press resume to send the rest." Resume and Finish call the same limited routes, so they fail too until the window resets, and every retry counts. The site's job page, answers and sign-in on that network are refused meanwhile.

## What should happen

The skip list's own comment says video playback "may issue many Range requests while seeking; counting those chunks against the ordinary API budget makes valid evidence playback fail partway". The same reasoning covers a site's film going up and a company's video coming down. The route it exempts, `/task-evaluation-result-downloads`, no longer exists (no mount in server/routes.ts); the routes that replaced it (`/api/company-media/…` with Range, `/api/self-capture/uploads/…/parts/N`) are not exempt.

## Cause

The skip list was not updated when the routes changed; one shared address bucket covers signed uploads, signed video and the ordinary API. All signed `/api/internal/**` calls from the Pipeline's one address share the same 300 as well, below their own 60 per 5 minutes per endpoint.

Where: server/index.ts:196-208 and 299-300 (`globalLimiter` on `/api`, `RATE_LIMIT_MAX ?? 300`); server/utils/globalRateLimitPolicy.ts:1-7 (skip list); client/src/components/site/CaptureRecorder.tsx (4-second parts; the retry loop at ~191 treats 429 as a network failure)

## When it happens

Filming a job for about 20 minutes; or two phones or a phone plus a few open job pages behind one address; or many Range requests while a company seeks in a video.

## Evidence

`repro/08-security-platform/server.sh repro/08-security-platform/limit.mjs` (the real server, one address). Output: `first 429 at part 300 {"error":"Too many tries in a short time…"}`, `{ '404': 300, '429': 20 }`, then `company video Range 429`, `pipeline internal 429`.

Existing guards and tests looked at: no RATE_LIMIT_MAX in render.yaml; no owner decision about it (grep rate limit / 429 in owner-decisions.md and the 2026-12-03 findings); server/tests/global-rate-limit-policy.test.ts pins only the dead route.

## Proposed fix

Exempt `/self-capture/uploads/` (part PUTs and the parts GET), `/company-media/` byte routes and `/internal/` (each already needs a signed token or HMAC and most have their own limiter), and drop the dead entries. Give the exempted routes their own higher limit so a bad token cannot be tried without bound (limit on failures: `skipSuccessfulRequests: true`). In CaptureRecorder treat 429 as "wait Retry-After and go on" instead of a dropped connection. Trap: `skipPaths` is `startsWith`, so keep trailing slashes, and update the pinned test's path.

## Acceptance checks

- [ ] 400 part PUTs with a valid token from one address in 15 minutes all succeed
- [ ] An unsigned caller is still limited
- [ ] A recorder that gets one 429 with Retry-After resumes on its own and never says the connection dropped
- [ ] 400 Range reads of one company video succeed.

## Related

- [BUG-037](BUG-037-a-connection-drop-while-filming-hides-the-recording-controls.md): how the recorder treats a refusal
