# Move the site to a new address

The site is served at `https://tryblueprint.io`. This runbook moves the address the site calls its own (canonical
URLs, the sitemap, links in emails, the deploy check) to a new domain, and later the email addresses. The owner expects
to move to `fullshift.com` (2026-12-14); below, `<new>` stands for the new domain (for example `fullshift.com`) and
`www.<new>` for its `www.` host.

What is in the code: the address is written in one place, `BRAND.origin` in `client/src/data/brand.ts`. `BRAND.hosts`
lists every host the site answers on (today `tryblueprint.io` and `www.tryblueprint.io`). The CORS defaults
(`server/utils/corsOrigins.ts`), the arrival record (`client/src/lib/arrivalSource.ts`) and the sign-in helper
(`client/src/lib/firebaseAuthDomain.ts`) read that list; the storage CORS file (`cors.json`) lists the same hosts as
origins. The switch itself is one command, `scripts/brand/move-origin.mjs`, run in step 9.

Do the steps in order. Step 1 puts the new hosts in the code. Steps 2 to 8 change nothing a person sees: they make
`<new>` serve the same site beside tryblueprint.io. Step 9 is the switch. Steps 10 to 12 come after it. Step 13 (email)
is separate and can wait.

**Old links keep working.** Every email already sent links to `https://tryblueprint.io/...`, including private job
links. They keep opening as long as tryblueprint.io still serves the site (steps 1 to 11) or redirects each path to
the same path on `<new>` (step 12). Keep the tryblueprint.io domain registered and pointed at the site, or
redirecting, for as long as any emailed link may be opened: at least a year.

## 1. List the new hosts, once the owner holds the domain

Where: a checkout of this repository, then GitHub and the normal CI-gated deploy.

Do this only after the owner has bought `<new>` and holds it. A host in `BRAND.hosts` is trusted: the API allows its
pages to call it with the visitor's sign-in (CORS with credentials), and the storage bucket accepts uploads from it. A
listed domain someone else could register would let their pages act for a signed-in visitor, so a host is listed only
once the owner holds its domain.

1. On a new branch, add `<new>` and `www.<new>` to `BRAND.hosts` in `client/src/data/brand.ts`, after the
   tryblueprint.io hosts. Leave `BRAND.origin` as it is.
2. Add `https://<new>` and `https://www.<new>` to the `origin` list in `cors.json`, after the tryblueprint.io origins.
3. Update the test that pins production's CORS default to exactly the listed hosts
   (`server/tests/production-security-defaults.test.ts`, "CORS default allowlist") to the four hosts.
4. Run `npm run check` and `npx vitest run`, open a pull request, merge it, and let the deploy run.

How to tell it worked: the deploy passes, and the deployed `BRAND.hosts` (in the built client) names the new hosts.

## 2. DNS and the custom domain at Render

Where: Render dashboard, the web service, Settings, Custom Domains; then the DNS provider for `<new>`.

1. In Render, add `<new>` and `www.<new>` as custom domains of the web service (not the worker).
2. At the DNS provider for `<new>`, add the records Render shows for each (for the apex, an `A` record or the
   provider's `ALIAS`/`ANAME` to Render's address; for `www`, a `CNAME` to the service's `onrender.com` host).
3. Leave the tryblueprint.io domains and records as they are.

How to tell it worked: Render shows both `<new>` domains as **Verified** with a certificate issued, and
`https://<new>/` opens the site in a browser with a valid certificate.

## 3. Firebase Auth: authorised domains

Where: Firebase console, project `blueprint-8c1ca`, Authentication, Settings, Authorized domains.

Add `<new>` and `www.<new>`. Keep `tryblueprint.io` and `www.tryblueprint.io`.

Why: sign-in, email verification and the password-reset continue link are refused on a domain that is not listed.

How sign-in works on each host (see `client/src/lib/firebaseAuthDomain.ts`): the server proxies Firebase's sign-in
helper at `/__/auth/` on its own host. On the hosts of `BRAND.origin` the page uses its own host as the Firebase auth
domain, so phones can use Google redirect sign-in; that needs the host's `/__/auth/handler` on the OAuth client (step
4). On the other hosts in `BRAND.hosts` the page uses the project's Firebase domain and signs in with Google in a popup,
which needs only this step. So, until step 9, `<new>` works with this one entry.

How to tell it worked: on `https://<new>/sign-in`, sign in with email and password, and with Google, and both reach
the signed-in page.

## 4. Google OAuth client: redirect URIs (before step 9)

Where: Google Cloud console, project `blueprint-8c1ca`, APIs and Services, Credentials, the OAuth 2.0 web client
Firebase uses for Google sign-in ("Web client (auto created by Google Service)").

Add to **Authorized redirect URIs**:

- `https://<new>/__/auth/handler`
- `https://www.<new>/__/auth/handler`

Add to **Authorized JavaScript origins**: `https://<new>` and `https://www.<new>`. Keep the tryblueprint.io entries.

Why: after step 9, `<new>` is the origin, and its pages use their own host for the sign-in helper. Without these
entries, Google sign-in there fails with `redirect_uri_mismatch`.

How to tell it worked: `https://<new>/__/auth/handler` and `https://<new>/__/auth/iframe` answer 200 in a browser (the
server forwards them to Firebase). The full test is after step 9: Google sign-in on a phone at `https://<new>/sign-in`.

## 5. Google Maps browser key: allowed referrers

Where: Google Cloud console, APIs and Services, Credentials, the browser key in `VITE_GOOGLE_MAPS_API_KEY` (Maps
JavaScript API and Places API (New)).

Add the website restrictions `https://<new>/*` and `https://www.<new>/*`. Keep the tryblueprint.io ones.

How to tell it worked: on `https://<new>/post`, typing into the address field shows Google suggestions, and the
browser console shows no `RefererNotAllowedMapError`.

## 6. reCAPTCHA Enterprise key (App Check): domains

Where: Google Cloud console, Security, reCAPTCHA Enterprise, the website key in `VITE_FIREBASE_APPCHECK_SITE_KEY`
(see `docs/runbooks/beta-monitoring.md`). Skip this step if that variable is not set.

Add `<new>` and `www.<new>` to the key's domains.

How to tell it worked: posting a job on `https://<new>/post` is accepted, and the browser console shows no reCAPTCHA
domain error.

## 7. Storage CORS

Where: a terminal signed in to Google Cloud with rights on the Firebase Storage bucket.

`cors.json` lists the new origins since step 1. Apply it to the bucket (the bucket name is the value of
`VITE_FIREBASE_STORAGE_BUCKET`):

```
gsutil cors set cors.json gs://<bucket>
gsutil cors get gs://<bucket>
```

How to tell it worked: the second command prints the four https origins, and a video upload from `https://<new>`
finishes.

## 8. Check that the new address serves this site

Where: a browser or terminal.

Open `https://<new>/version.json`. It must answer 200 with the same `git_sha` as
`https://tryblueprint.io/version.json`, directly and not through a redirect (the deploy check in
`.github/workflows/deploy.yml` and `scripts/release/render-rollback.mjs` do not follow redirects).

```
curl -s -o /dev/null -w '%{http_code}\n' https://<new>/version.json
curl -s https://<new>/version.json
```

How to tell it worked: `200`, and the same SHA as on tryblueprint.io.

## 9. Run the switch, merge, let it deploy

Where: a checkout of this repository, then GitHub, then the normal CI-gated deploy.

1. On a new branch, run (for example with `<new>` = `fullshift.com`):

   ```
   node scripts/brand/move-origin.mjs --to https://fullshift.com --check
   node scripts/brand/move-origin.mjs --to https://fullshift.com --write
   npm run check
   ```

   The command refuses a host that is not in `BRAND.hosts`: do step 1 first. The first command lists every file it
   would change and, by reason, what it leaves on tryblueprint.io. The second changes them: `BRAND.origin`, the static
   files (`client/index.html`, `client/public/robots.txt`, `client/public/llms.txt`, `client/public/llms-full.txt`), the
   deploy and uptime config (`render.yaml`, `.github/workflows/deploy.yml`, `.github/workflows/uptime.yml`,
   `scripts/ops/uptime-probe.mjs`, `scripts/release/render-rollback.mjs`), the env examples, `COMPANY.website`, the
   runbooks and the tests that pin links. It leaves every email address, `paperclip.tryblueprint.io`, `BRAND.hosts`,
   contract schema ids, the Terms and Privacy pages, and dated records.
2. Run the tests (`npx vitest run`), open a pull request, merge it, and let the deploy run.

How to tell it worked: the deploy's "Live /version.json reports the exact requested SHA" step passes (it now polls
`https://<new>/version.json`); `https://<new>/` has `<link rel="canonical" href="https://<new>/">`;
`https://<new>/sitemap.xml` lists `<new>` addresses; Google sign-in on a phone works on `<new>`.

To undo: run the command again with `--to https://tryblueprint.io` and deploy.

## 10. Environment values on Render and GitHub

Where: Render dashboard (web service, worker, and the `blueprint-uptime-probe` cron job, each under Environment), and
GitHub, the repository, Settings, Secrets and variables, Actions.

The server reads `VITE_PUBLIC_APP_URL`, then `APP_URL`, before `BRAND.origin` (`server/utils/appOrigin.ts`), so emailed
links follow these values, not the code. Check each, on the web service and the worker, and change any that names
tryblueprint.io:

| Value | Set it to |
|---|---|
| `VITE_PUBLIC_APP_URL` | `https://<new>` (it is inlined at build time: rebuild, a restart is not enough) |
| `APP_URL` | `https://<new>`, or remove it |
| `ALLOWED_ORIGINS` | if set, it replaces the CORS defaults: include all four hosts, or remove it to use the defaults |
| `RESEND_FROM_NAME` | the product's name, if it is not already (the address stays until step 13) |
| `UPTIME_BASE_URL` (cron job) | `https://<new>` (Render created this service by hand, so `render.yaml` does not update it) |

On GitHub, read every repository variable and secret name for one that holds the address or an old name (for example
a base URL used by a workflow) and update it. `.github/workflows/deploy.yml` and `.github/workflows/uptime.yml` carry
the address in the file itself, and step 9 changed them.

How to tell it worked: after the next deploy, a new email (for example a password reset from
`https://<new>/forgot-password`) links to `https://<new>/...`; the next uptime run passes against `<new>`.

## 11. Search Console: change of address

Where: Google Search Console.

1. Add `https://<new>` as a property (a Domain property verified by a DNS TXT record covers both hosts) and submit
   `https://<new>/sitemap.xml`.
2. After step 12 (the redirect is live), open the tryblueprint.io property, Settings, **Change of address**, and
   choose `<new>`. Search Console checks that the old pages redirect to the new ones.

How to tell it worked: Search Console shows the change of address as in progress, and the `<new>` sitemap is read
without errors.

## 12. Redirect tryblueprint.io to the new address (last)

Only after step 9 has deployed and steps 10 and 11.1 are done. Until then the deploy check and the rollback script
poll tryblueprint.io and do not follow redirects, so a redirect there would fail every deploy and block a rollback.
After step 9 they poll `<new>`, and a redirect on the old host no longer affects them.

Each redirect must keep the path and query (`https://tryblueprint.io/capture-upload/<token>` to
`https://<new>/capture-upload/<token>`) and be permanent (301 or 308), so links in emails already sent still open the
right page. Options, side by side:

- **In the app.** A small server change: a request whose host is tryblueprint.io or www.tryblueprint.io gets a 308 to
  the same path on `BRAND.origin`. Works on Render as it is; one pull request. Leave `/__/auth/` unredirected for the
  sign-in helper.
- **At the DNS or edge provider.** A redirect rule there (for example a Cloudflare redirect rule, if the domain is
  moved to Cloudflare). No code change; it must handle HTTPS and keep the path.

Signed-in people sign in again once on `<new>`: browser sign-in is kept per site.

How to tell it worked: `curl -sI https://tryblueprint.io/jobs?x=1` answers 301 or 308 with
`location: https://<new>/jobs?x=1`, and an old private link from an email opens the same page on `<new>`.

## 13. Email, later and separately

Email addresses (`hello@`, `ops@`, `noreply@`, `privacy@`, `legal@`, `support@`) stay at tryblueprint.io through all the
steps above. Move them only when mail for `<new>` works:

1. **Resend** (see `docs/runbooks/resend-email.md`): add `<new>` as a sending domain and add its DKIM, SPF and
   return-path records at the DNS provider for `<new>`. Add a DMARC record (`_dmarc.<new>`, starting at `p=none`).
   Wait for **Verified**.
2. **Mailboxes:** create the same mailboxes at `<new>` with the mail host, with MX records, and keep the
   tryblueprint.io mailboxes receiving (people reply to old emails).
3. **Change the From address:** set `RESEND_FROM_EMAIL` on the web service and the worker to the `<new>` address.
4. **Change the addresses in the code:** `COMPANY.emails` in `client/src/data/company.ts`, and the Reply-To and contact
   addresses written out in server and client files. The Terms and Privacy pages keep theirs until a new version is
   approved.

How to tell it worked: a test message from the new From address reaches an outside inbox with DKIM, SPF and DMARC
passing (read the message headers), and a reply to it arrives in the `<new>` mailbox.
