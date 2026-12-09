# Deploy Proovpulse on Cloudflare Workers

The Worker serves the website, owner pages, Supabase email-link authentication, APIs,
public portfolios, and embed scripts. Supabase Postgres stores all business records;
private Cloudflare R2 stores photos. Netlify is not required for this deployment.
The Worker never falls back to Netlify Blobs or trusts client identity headers.

## 1. Database

Run `supabase/migrations/202612040001_records.sql` in the same Supabase project used
for Auth. If already done, do not create a second project. The service-role key is
server-only; the publishable key remains the key used by the Auth client.

## 2. Create/connect your Worker

In Cloudflare, open **Workers & Pages**, create/connect a Worker to your GitHub
repository (`sideeq12/proovpulse`), and use this repository root.

- Worker name: `proovpulse` (or edit `name` in `wrangler.jsonc` to match your existing
  Worker before deployment).
- Build command: `npm run build:workers`
- Deploy command: `npm run deploy:workers`
- No `dist` publish directory. This is a Worker deployment, not Cloudflare Pages.
- Wrangler entry point: `cloudflare/index.mjs` (already in `wrangler.jsonc`).
- `npm ci` installs the locked dependencies if you use another build system.

`build:workers` runs a dry run and does not deploy. The real deploy requires your
Cloudflare login or the authorization provided by Workers Builds. A dashboard
editor cannot run this multi-file project by pasting `worker/index.js` alone.

CLI alternative:

```sh
npm ci
npx wrangler login
npm run build:workers
npm run deploy:workers
```

The default entry serves the whole app at `https://proovpulse.<your-subdomain>.workers.dev`.
You do not need a separate frontend host. Add a custom domain in the Worker's
Settings > Domains & Routes when ready.

## 3. Worker variables and secrets

Open **Workers & Pages > your Worker > Settings > Variables and Secrets**.
Add these runtime values and deploy the changes. Netlify variables are not copied
into Cloudflare automatically. Build-system-only environment variables are not a
substitute for Worker runtime secrets.

| Name | Type | Value |
| --- | --- | --- |
| `SUPABASE_URL` | Text | Existing Supabase project URL |
| `SUPABASE_PUBLISHABLE_KEY` | Text | Existing Supabase publishable key |
| `SUPABASE_SERVICE_ROLE_KEY` | Secret | Supabase legacy service_role key |
| `R2_ACCOUNT_ID` | Text | Cloudflare account ID, 32 hex characters |
| `R2_ACCESS_KEY_ID` | Secret | R2 S3 Access Key ID |
| `R2_SECRET_ACCESS_KEY` | Secret | R2 S3 Secret Access Key |
| `R2_BUCKET` | Text | Your existing private bucket name, e.g. `proovpulse-photos` |

`PROOVPULSE_DATA_NAMESPACE=production` is already in the Wrangler configuration.
`PROOVPULSE_READ_ONLY=true` can temporarily freeze application writes during a
migration; remove it or set it to `false` to resume. `keep_vars=true` preserves
additional dashboard variables during deployments; configured namespace values in
Wrangler remain the source of truth. Secrets are stored separately from source.

**Do not set `PROOVPULSE_STORAGE_BACKEND=netlify`.** This Worker always selects
Supabase Postgres + R2, regardless of that old Netlify selector.

This implementation uses the S3 credentials you already generated for R2 writes,
deletes, and 60-second signed browser downloads. An R2 binding is not required.
No Cloudflare account-wide API token or Netlify token belongs in these variables.

CLI secret alternative (each command prompts for the value):

```sh
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
npx wrangler secret put R2_ACCESS_KEY_ID
npx wrangler secret put R2_SECRET_ACCESS_KEY
```

Set non-secret values in dashboard or Wrangler configuration, never put actual
secret values in command arguments, committed files, or chat.

## 4. R2 CORS and Supabase email settings

Keep the R2 bucket private and public `r2.dev` access disabled. The S3 credentials
must have Object Read & Write permission scoped to that bucket.

In R2 > your bucket > Settings > CORS, use `supabase/r2-cors.json`, replacing its
Netlify origin with your **actual Worker URL**, and add your custom domain if any.
Keep the old origin temporarily if both hosts are in use. GET and HEAD are enough;
uploads currently go through the server. The CORS setting enables branded canvas
image downloads; photos still download directly from R2 after a controlled redirect.

In Supabase Authentication > URL Configuration, change Site URL to your Worker
URL (or the final custom domain). Keep the default Confirm Signup and Magic Link templates with
`{{ .ConfirmationURL }}`. No email template editing is needed. The application
requests `/auth/callback?flow=...`; allow `/auth/callback**` under Redirect URLs on your exact application origin. If
Supabase falls back to the Site URL root, the app also handles the authorization
code there. Same-browser links complete sign-in directly. When email opens in a separate browser from the installed PWA, the verified page displays an eight-digit completion code to enter back in the original app. The code and original device cookie are both required. Configure custom SMTP for delivery beyond project-team test
addresses. Google OAuth and Google Business Profile are not required.

## 5. Existing data and cutover

If Netlify Blobs contains existing cards, migrating only the server code does not
move those records. Use the migration procedure in `STORAGE-SETUP.md` while old
Netlify application writes are frozen. The migration script targets the same
Postgres namespace/R2 keys used by this Worker, so account mappings and card IDs
are preserved. Do not open writes on the Worker while the old host still accepts
writes into a different store. Cookies do not transfer between hosts; users sign
in again on the Worker.

Before migrating, deploy this Worker with `PROOVPULSE_READ_ONLY=true` if it is
publicly accessible. Keep it read-only through copy/verification. After validation,
resume writes only on the new host. Old shared links and embeds point to the old
hostname; update them or arrange tested redirects that preserve paths. Do not
remove the old deployment until its links and any data migration are addressed.

For a new business with no existing data, no copy is needed.

## 6. Verify

1. Open `/healthz`; `authenticationConfigured` checks configuration format only,
   not connectivity or email delivery.
2. Create an account/sign in by opening the email link in the same browser. `/app` should require sign-in.
3. Save a business and upload a proof card. Confirm rows in
   `public.proovpulse_records` and JPEG objects under `production/images/` in R2.
4. Open the card and portfolio while signed out. In browser Network, `/media` must
   redirect to R2; the Worker serves no photo bytes. Test the branded image download.
5. Test feedback and embeds, a second account's isolation, and deleting a card.
6. Update website embed snippets to the new Worker/custom-domain origin.

Automated tests use provider fixtures; live Supabase/R2 integration still requires
these checks. A successful build is not a 5,000-user load certification.

## Local development and staging

Copy `.dev.vars.example` to ignored `.dev.vars`, fill values, and run
`npm run dev:workers`. Keep the example's `local` namespace so local changes do not
modify production data. Requests still use the real providers; use test credentials
and a separate Supabase project/R2 bucket for stronger isolation.

`npx wrangler deploy --env staging` uses a different Worker and `staging` namespace.
Set its variables/secrets separately. Arbitrary version preview URLs are disabled;
use the staging Worker to test changes. Do not use `dev:workers` as a replacement
for production deploys. The older `npm run dev` is a local simulated-account demo.

## Home-screen installation and saved jobs

The manifest opens `/app` and includes a New job shortcut. On iPhone, use Safari's
Share > Add to Home Screen. On Android, use the browser's Install app/Add to Home
Screen menu or the app's installation prompt. Installation requires user action.

Unfinished jobs, including compressed photos, save in IndexedDB for the signed-in
owner on that device and origin. They do not synchronize across devices. Clearing
browser storage removes drafts; private browsing/storage limits can prevent saves,
and the UI warns when this happens. Publishing still requires a connection.
Uploads show byte progress and retain drafts after failure. Retrying an unchanged
submission reuses its identifier so a lost response does not create another card.

Private authentication handoffs expire after 15 minutes. Verified sessions require
the original device secret and, across browsers, the completion code. Sessions are
removed from the handoff after claiming. A daily Worker cron deletes expired
handoff/upload reservation rows from the configured namespace.

## Switching to your purchased domain

1. Add the domain in Cloudflare and attach it under Worker > Settings > Domains &
   Routes > Add > Custom Domain. Wait for active DNS and HTTPS.
2. Set Supabase Auth Site URL to `https://YOUR-DOMAIN`. Allow
   `https://YOUR-DOMAIN/auth/callback**` in Redirect URLs. Keep the workers.dev
   callback allowed temporarily for outstanding links and existing installations.
3. Add the exact new HTTPS origin to the R2 bucket CORS allowed origins.
4. Test a fresh email link, installed-PWA completion, photo upload, public job,
   portfolio and embed from the new domain. Update website embed script URLs.
5. Install the PWA from the permanent domain. Existing cookies, drafts and home-screen
   installations are tied to their previous origin: publish any old-origin drafts
   before switching, then sign in and install from the new address. Keep old public
   links working while you arrange redirects that preserve their paths.

## Google, passwords and recovery

The sign-in screen offers Google OAuth, passwordless email links, email/password
login, password signup with email confirmation, and forgot/reset password.

In Supabase Authentication > URL Configuration, keep Site URL
`https://proovpulse.com` and allow these callback URLs:

- `https://proovpulse.com/auth/callback**` (existing email-link handoff)
- `https://proovpulse.com/auth/google/callback`
- `https://proovpulse.com/auth/password/callback`
- `https://proovpulse.com/auth/recovery/callback`

Enable the Email provider and Google provider. In Google Cloud, the OAuth
redirect URI remains the Supabase provider callback displayed in Supabase (usually
`https://PROJECT.supabase.co/auth/v1/callback`). It is not the app's Google callback.
The application origin is `https://proovpulse.com`.

Configure custom SMTP in Supabase for customer email delivery. Keep the default
Confirm Signup, Magic Link and Reset Password templates using
`{{ .ConfirmationURL }}`. Signup confirmations and reset links use isolated PKCE
cookies and must open in the browser that requested them. For an installed PWA,
use its email-link completion-code option if the OS opens OAuth or recovery in a
separate browser. Google configuration alone does not configure email delivery.

Recovery grants expire in 15 minutes, live only in private server storage, grant
no ordinary owner session, and are consumed once when the new password is saved.
The new password requires 12–128 characters and matching confirmation. Successful
reset clears local owner cookies, attempts global provider sign-out, and asks the
owner to sign in again. Existing passwordless users can request a reset email to
set a password for their account. All new forms enforce same-origin POSTs; SDK
provider validation controls the actual credentials.

Before opening the beta: test Google with your real provider settings, a new
password signup/confirmation, an incorrect-password attempt, and a reset email
followed by login with the new password. Automated tests use mocked providers and
do not verify production SMTP or Google's consent configuration.
