# Proovpulse

A mobile-first PWA for before-and-after job cards, customer feedback, business portfolios, and automatically updated website galleries.

**The current target is Cloudflare Workers + Supabase Auth + Supabase Postgres + Cloudflare R2.** Follow [CLOUDFLARE-DEPLOY.md](CLOUDFLARE-DEPLOY.md) for deployment and runtime secrets. The Worker serves the whole app on one origin. Google Business Profile approval is not required.

The older Netlify adapter is retained for existing deployments and data migration; its instructions follow below. Existing Netlify data is not moved automatically. The retired `proovpulse.netlify.app` production address redirects to the Workers app before starting authentication, so sign-in cookies stay on one host.

## Existing Netlify deployments

Connect this Git repository to Netlify. If your current remote is the earlier Sites repository, first push the project to a GitHub/GitLab/Bitbucket repository you control and can connect to Netlify. Do not replace or expose repository credentials.

| Setting | Value |
| --- | --- |
| Repository/project root | This folder, containing `package.json` and `netlify.toml` |
| Base directory | Leave blank when connecting this repository |
| Build command | `npm run build:netlify` |
| Publish directory | `dist` (no leading `/`) |
| Functions directory | `netlify/functions` |
| Node version | `22` |

`netlify.toml` already defines the settings. Deploy using Netlify's connected Git build or the Netlify CLI. **Dragging only `dist` into Netlify is insufficient:** it uploads the static fallback, without the server function.

The `/*` function serves pages, APIs, auth, photos, and PWA assets. The publish directory contains only a safe landing-page fallback; server source, credentials, `.env` files, and the local test-account simulator are never copied there.

### 1. Configure Supabase Auth

Create a Supabase project and open its Authentication settings:

1. Enable the Email provider and allow new-user signup.
2. Keep the default **Magic Link** and **Confirm Signup** email templates containing `{{ .ConfirmationURL }}`. The app uses email verification links and a PKCE callback. In the same browser, verification signs you in directly. If the email opens outside an installed PWA, enter the completion code shown in that email browser back in the original app.
3. Set Supabase Site URL to your app origin. Add `<origin>/auth/callback` to Redirect URLs; the Site URL root is also supported as a callback fallback.
4. Configure **custom SMTP** for email delivery to real users. Supabase's default sender is restricted to project-team addresses and is for testing. See [Supabase SMTP documentation](https://supabase.com/docs/guides/auth/auth-smtp).
5. Copy the project URL and **publishable** key (a legacy `anon` key is also supported). Auth uses this key; the new Postgres storage separately requires a server-only service-role key.

See [Supabase's passwordless email documentation](https://supabase.com/docs/guides/auth/auth-email-passwordless) for provider settings. Google OAuth and Google Business Profile are not required for this signup flow.

### 2. Add Netlify environment variables

In Netlify's project environment settings, add these values with **Functions** scope. Redeploy after changing them.

| Name | Value |
| --- | --- |
| `SUPABASE_URL` | Your Supabase project URL |
| `SUPABASE_PUBLISHABLE_KEY` | Your Supabase publishable key |
| `PROOVPULSE_BLOB_STORE` | Optional; defaults to `proovpulse` |

`SUPABASE_ANON_KEY` is accepted as a fallback to `SUPABASE_PUBLISHABLE_KEY`. Use one public/publishable key, not both. Keep actual values out of Git. Use [.env.example](.env.example) for Auth variable names and [.env.storage.example](.env.storage.example) for the new storage variables; never commit local credentials.

Without auth configuration, the public landing page still works and `/auth/sign-in` explicitly reports that sign-in is being set up. It never falls back to fake production accounts.

### 3. Storage

The target backend uses **Supabase Postgres for business records** and **private Cloudflare R2 for binary photos**. `/media` routes check the card and redirect to a 60-second signed R2 URL, so photo downloads bypass Netlify bandwidth. R2 CORS must allow the application origin for branded image downloads.

Follow [STORAGE-SETUP.md](STORAGE-SETUP.md) for SQL, bucket permissions, credentials, CORS, and the migration procedure. Set `PROOVPULSE_STORAGE_BACKEND=supabase-r2` only after configuration and any existing data migration are complete. Missing cloud credentials fail closed; they never silently write to a different store.

Until that explicit switch, Netlify Blobs remains the compatibility backend. Production data persists across deployments; previews use isolated stores. The migration never deletes the source. Do not switch an existing business to an empty destination.

### 4. Verify after deployment

1. Open `/healthz`. `authenticationConfigured` should be `true` after setting the environment variables.
2. Create an owner account with an email sign-in link. Check delivery with an address outside your Supabase project team after SMTP is configured.
3. Save a business name; the Google review link is optional.
4. Publish a job with real before-and-after photos and send its link to a second browser while signed out.
5. Confirm customer viewing/feedback works anonymously, while `/app` and owner APIs require sign-in.
6. Enable **Website**, select a job, and test the generated script/iframe on another website. Copy production snippets from the deployed Netlify app, not localhost.
7. Sign out and verify protected pages require sign-in again.

## Run and test locally

Requires Node 22 or later:

```sh
npm ci
npm test
npm run build
```

For a quick UI/demo preview:

```sh
npm run dev
```

Open http://127.0.0.1:3000. This command has a clearly labeled **development-only account simulator** and stores demo data in `/tmp/proofpulse-dev-data`. It does not send real email and is not included in the Netlify function.

To use the actual Netlify runtime, install/run Netlify CLI through the provided command:

```sh
cp .env.example .env
# Fill in the real Supabase project URL and publishable key in .env.
npm run dev:netlify
```

The command builds the static fallback, then invokes `npx netlify-cli dev` on port 8888; it may download the CLI on first use. The static-framework configuration ensures the local fake-account server is not started by Netlify Dev. Netlify Dev loads `.env` and emulates local Blobs. The production SMTP/email-link setup is still required, or use your own local Supabase instance.

Tests use isolated in-memory provider/storage fixtures. They cover PKCE email-link callbacks, legacy code verification, refresh and logout, cookie protection, forged-identity rejection, account isolation, anonymous customer access, portfolio updates, create-only ownership claims, and image-free metadata responses. Real SMTP delivery, real provider credentials, and a live Netlify deployment cannot be verified without your configured accounts.

## Application routes

| Route | Access |
| --- | --- |
| `/` | Public signup landing; signed-in owners go to `/app` |
| `/auth/sign-in`, `/auth/email`, `/auth/callback` | Email-link signup/login |
| `/auth/sign-out` | POST logout; GET shows confirmation |
| `/app` and owner APIs | Verified Supabase session required |
| `/p/<id>` | Customer job page, no account required |
| `/g/<id>` | Business portfolio, no account required |
| `/embed/<id>` and `/embed.js` | Website gallery, no account required |
| `/media/<id>/before.jpg`, `/media/<id>/after.jpg` | Images for shared jobs |

Sessions are validated server-side with Supabase. Access and refresh tokens stay in host-only, HttpOnly, SameSite cookies; HTTPS cookies also use Secure and `__Host-` names. Netlify does not trust client-supplied `oai-authenticated-*` headers or old bearer workspace keys. Owner writes and authentication forms require same-origin requests. Owner pages are not cached or frameable. Auth-provider outages fail closed.

## Website gallery

Open **Website** to enable a gallery, choose jobs, and copy a portfolio link or platform-specific snippet.

- The standalone portfolio has a featured before/after slider, a searchable project collection, location filters, chronological sorting, a full-size project viewer, and business contact links.
- Set your service area, introduction, heading, brand color, and contact-button text in Website settings.
- New visits fetch current selected work; open galleries refresh every 60 seconds.
- Existing cards are excluded until selected. Future jobs can be included automatically, with a per-job override.
- Website embeds are images-only horizontal carousels with Before/After tags, swipe/arrow navigation, automatic pagination, and a link from each job to its full photo collection. Business headings, descriptions, and filters belong to the standalone portfolio. `data-theme="light"` or `"dark"` is supported; old heading attributes are ignored.
- Scripts insert an isolated, responsive iframe. React/Next.js and iframe fallback snippets also work without client script initialization.
- WordPress roles/plans must permit scripts or iframes. Wix and GoDaddy may require manually setting their outer embed height. A strict host CSP must allow your Netlify origin.
- Disabling a gallery does not break individual job links. Deleting a card also removes its stored photos and gallery entry.

## Migrating earlier data

The previous hosted Sites/Cloudflare deployment, local demo files, and Netlify Blobs are separate storage systems. **Existing data and owner accounts are not transferred automatically.** Old ChatGPT identities are not Supabase identities, and copied old URLs still point to the previous host.

The one-time earlier-workspace import is only usable after its source records have been migrated into the destination store. It does not fetch data from the old host. Plan an explicit data export/import and account-ownership mapping before switching an existing business to Netlify. Keep the prior deployment intact until migration is verified.

## Current scope

Includes job cards with up to 10 photos total (at least one Before and one After), a selected comparison pair, tagged swipe galleries with full-size viewing, branded image downloads, SMS/WhatsApp compose links, optional Google review links, private feedback, portfolios, and website embeds. Click counts do not prove that a Google review was posted. The PWA requires a connection for account access and cloud data.

Stripe billing, automated message delivery, Google review importing, and Google Business Profile OAuth are not included. Add production monitoring, quotas, and stronger public-endpoint abuse controls before a broad commercial launch.
