# Move the site to a new address

Fullshift's primary website is `https://fullshift.us`. Render forwards `www.fullshift.us` to that address.
The app redirects pages on `tryblueprint.io` and `www.tryblueprint.io` to the same path and query on the primary
site. Visits to the production Render hostname also redirect. Keep both old hosts, their certificates and the
existing mailboxes. The separate control plane stays at `paperclip.tryblueprint.io`.

These steps describe the move from tryblueprint.io to fullshift.us. In this example `<new>` means `fullshift.us`.
For a later move, start from the current `BRAND.origin`, keep all older domains pointing directly to the new origin,
and add only domain names the owner has acquired.

The primary address comes from `BRAND.origin` in `client/src/data/brand.ts`. `BRAND.hosts`
lists both pairs of hostnames. The CORS defaults
(`server/utils/corsOrigins.ts`), the arrival record (`client/src/lib/arrivalSource.ts`) and the sign-in helper
(`client/src/lib/firebaseAuthDomain.ts`) read that list. Storage CORS (`cors.json`) includes the same HTTPS origins.
Switch canonical URLs with `scripts/brand/move-origin.mjs` in step 9.

Do the steps in order. Step 1 puts the new hosts in the code. Steps 2 to 8 change nothing a person sees: they make
`<new>` serve the same site beside tryblueprint.io. Step 9 is the switch. Steps 10 to 12 come after it. Step 13 (email)
is separate and can wait.

**Old links keep working.** Older emails link to `https://tryblueprint.io/...`, including private job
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
   (`server/tests/production-security-defaults.test.ts`, "CORS default allowlist") to every owned host.
4. Run `npm run check` and `npx vitest run`, open a pull request, merge it, and let the deploy run.

How to tell it worked: the deploy passes, and the deployed `BRAND.hosts` (in the built client) names the new hosts.

## 2. DNS and the custom domain at Render

Where: Render dashboard, the web service, Settings, Custom Domains; then the DNS provider for `<new>`.

1. In Render, add the root domain to the web service. Render pairs it with the www redirect automatically.
2. At the DNS provider for `<new>`, add the records Render shows for each (for the apex, an `A` record or the
   provider's `ALIAS`/`ANAME` to Render's address; for `www`, a `CNAME` to the service's `onrender.com` host).
3. Leave the tryblueprint.io domains and records as they are. Preserve mail and other unrelated records on both domains.

For this move, the Namecheap A record for `@` points to `216.24.57.1` and `www` is a CNAME for
`blueprint-webapp.onrender.com`. Check the Render dashboard for the current targets on future moves.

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

Add `https://<new>` and `https://www.<new>` under **Authorized JavaScript origins**. Keep the tryblueprint.io entries.
Once the new pages serve over HTTPS, update the homepage, privacy and terms URLs under Google Auth Platform → Branding.
Keep the Google account and OAuth client.

Why: after step 9, `<new>` is the origin, and its pages use their own host for the sign-in helper. Without these
entries, Google sign-in there fails with `redirect_uri_mismatch`.

How to tell it worked: `https://<new>/__/auth/handler` and `https://<new>/__/auth/iframe` answer 200 in a browser (the
server forwards them to Firebase). The full test is after step 9: Google sign-in on a phone at `https://<new>/sign-in`.

## 5. Google Maps browser key: allowed referrers

Where: Google Cloud console, APIs and Services, Credentials, the browser key in `VITE_GOOGLE_MAPS_API_KEY` (Maps
JavaScript API and Places API (New)).

If the key restricts website referrers, add `https://<new>/*` and `https://www.<new>/*` and keep the old entries.
Leave API restrictions in place.

When the address field is available, check that typing in it shows Google suggestions and the browser console
shows no `RefererNotAllowedMapError`.

## 6. reCAPTCHA Enterprise key (App Check): domains

Where: Google Cloud console, Security, reCAPTCHA Enterprise, the website key in `VITE_FIREBASE_APPCHECK_SITE_KEY`
(see `docs/runbooks/beta-monitoring.md`). Skip this step if that variable is not set.

Add `<new>` and `www.<new>` to the key's domains.

When App Check is enabled, check for reCAPTCHA domain errors on an authorized test submission.

## 7. Storage CORS

Where: a terminal signed in to Google Cloud with rights on the Firebase Storage bucket.

Read the current bucket CORS rules for `VITE_FIREBASE_STORAGE_BUCKET`. Preserve existing entries. Add the new HTTPS
origins to the website rule. If no rule exists, use the HTTPS origins, methods and headers from `cors.json`. Keep
development origins out of a new production rule. Apply only the CORS change, then read back the bucket configuration.

Check the four HTTPS origins and test a PUT preflight from the new site. An unrelated origin must receive no
allow-origin header. A preflight tests permission only. A complete upload also needs a valid link and authorized video.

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

1. On a new branch, run (for example with `<new>` = `fullshift.us`):

   ```
   node scripts/brand/move-origin.mjs --to https://fullshift.us --check
   node scripts/brand/move-origin.mjs --to https://fullshift.us --write
   node scripts/brand/set-brand.mjs --redate
   npm run check
   ```

   The command refuses a host that is not in `BRAND.hosts`: do step 1 first. The first command lists every file it
   would change and, by reason, what it leaves on tryblueprint.io. The second changes them: `BRAND.origin`, the static
   files (`client/index.html`, `client/public/robots.txt`, `client/public/llms.txt`, `client/public/llms-full.txt`), the
   deploy and uptime config (`render.yaml`, `.github/workflows/deploy.yml`, `.github/workflows/uptime.yml`,
   `scripts/ops/uptime-probe.mjs`, `scripts/release/render-rollback.mjs`), the env examples, the
   runbooks and the tests that pin links. It leaves every email address, `paperclip.tryblueprint.io`, `BRAND.hosts`,
   contract schema ids, the Terms and Privacy pages, and dated records.
   The third command redraws the address printed on the preview card. It gives the preview and email images
   fresh URLs and keeps old image links working. Include the generated images in the commit. Open the new card
   and check the host printed on it, then repeat that check on the live homepage's `og:image` after deployment.
2. Run the tests (`npx vitest run`), open a pull request, merge it, and let the deploy run.

How to tell it worked: the deploy's "Live /version.json reports the exact requested SHA" step passes (it now polls
`https://<new>/version.json`); `https://<new>/` has `<link rel="canonical" href="https://<new>/">`;
`https://<new>/sitemap.xml` lists `<new>` addresses; Google sign-in on a phone works on `<new>`.

To reverse this move, remove the old pair from `BRAND.redirectHosts`, restore the web and worker URL settings,
and return the canonical links to `https://tryblueprint.io` through the same tested release path. Leave both domains
registered and check the sign-in callbacks for both. Review any Search Console move already filed.

## 10. Environment values on Render and GitHub

Where: Render dashboard (web service, worker, and the `blueprint-uptime-probe` cron job if present, each under Environment), and
GitHub, the repository, Settings, Secrets and variables, Actions.

The server reads `VITE_PUBLIC_APP_URL`, then `APP_URL`, before `BRAND.origin` (`server/utils/appOrigin.ts`), so emailed
links follow these values, not the code. Check the public URL settings on both services. Save changes without triggering a separate deploy so the next
CI-approved release picks them up. The web service uses the code default when neither override is set.

| Value | Set it to |
|---|---|
| `VITE_PUBLIC_APP_URL` | `https://<new>` (it is inlined at build time: rebuild, a restart is not enough) |
| `APP_URL` | `https://<new>`, or remove it |
| `ALLOWED_ORIGINS` | include all owned HTTPS origins if this overrides the shared CORS defaults |
| `RESEND_FROM_NAME` | the product's name, if it is not already (the address stays until step 13) |
| `UPTIME_BASE_URL` (cron job) | `https://<new>` (for a dashboard-managed service, also update its live setting) |

On GitHub, read every repository variable and secret name for one that holds the address or an old name (for example
a base URL used by a workflow) and update it. `.github/workflows/deploy.yml` and `.github/workflows/uptime.yml` carry
the address in the file itself. Step 9 updates those files.

How to tell it worked: after the next deploy, a new email (for example a password reset from
`https://<new>/forgot-password`) links to `https://<new>/...`; the next uptime run passes against `<new>`.

## 11. Search Console: change of address

In the same Google Search Console account, keep both properties. Google advises against consecutive
[changes of address](https://support.google.com/webmasters/answer/9370220). A new move from the destination
cannot be submitted immediately.

1. Add `https://<new>` as a property (a Domain property verified by a DNS TXT record covers both hosts) and submit
   `https://<new>/sitemap.xml`.
2. After step 12 (the redirect is live), open the tryblueprint.io property, Settings, **Change of address**, and
   choose `<new>`. Search Console checks that the old pages redirect to the new ones.

How to tell it worked: Search Console shows the change of address as in progress, and the `<new>` sitemap is read
without errors.

## 12. Redirect tryblueprint.io to the new address (last)

After the canonical release works directly on the new host, list the former hosts in `BRAND.redirectHosts`.
Keep them in `BRAND.hosts` too. In `server/middleware/redirectPreviousHost.ts`, GET and HEAD page requests receive
a 301 with the fixed `BRAND.origin` plus the original path and query. The redirect sends no body and requests no
caching. Browser fragments stay with the link. Render may redirect www to the old apex first.

The same middleware handles the exact production hostname `blueprint-webapp.onrender.com`. It stays the
DNS target for www. Keep the hosting provider's address out of the site's trusted browser origins. Render
previews keep their own URLs. Check the provider's `/health` endpoint directly when testing a deployment.

The Firebase sign-in helper and measurement frame run before this redirect. APIs, health and version checks,
verification paths, static app assets, the jobs JSON feed and non-page methods stay on the host that received them.
This keeps webhooks, uploads and open tabs working through the switch. Browser sessions and unsent local drafts are
specific to a site. Visitors may need to sign in again.

Check `curl -sI 'https://tryblueprint.io/jobs?x=1'` for a 301 to `https://fullshift.us/jobs?x=1`. Test the www
variant as well. Check the final page and query in a browser with an example link. Never paste a real private token
into a shared log. Submit the new sitemap and follow step 11 to tell Google about the move.

## 13. Move sending and receiving after testing both

On `fullshift.us`, Namecheap forwards `hello`, `support`, `privacy`, `legal` and `nijel` to the existing work inbox.
Resend sends automated mail. The Google login, private operations inbox and previous mail routes remain in place.
See [the mail runbook](resend-email.md) for the settings. For another move, repeat these steps.

1. **Resend** (see `docs/runbooks/resend-email.md`): add `<new>` as a sending domain and add its DKIM, SPF and
   return-path records at the DNS provider for `<new>`. Add a DMARC record (`_dmarc.<new>`, starting at `p=none`).
   Wait for **Verified**.
2. **Mailboxes:** create the same mailboxes or forwards at `<new>` and keep receiving at the previous addresses.
3. **Change the From address:** set `RESEND_FROM_EMAIL` on each service that sends via Resend to the `<new>` address.
4. **Change the addresses in the code:** `COMPANY.contacts` in `client/src/data/company.ts`, and the Reply-To and contact
   addresses written out in server and client files. The Terms and Privacy pages keep theirs until a new version is
   approved.

How to tell it worked: a test message from the new From address reaches an outside inbox with DKIM, SPF and DMARC
passing (read the message headers), and a reply to it arrives in the `<new>` mailbox.
