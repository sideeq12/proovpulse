# Proovpulse

An installable mobile-first before-and-after proof-card app. Dependency-free Cloudflare Worker ESM with a responsive web client and R2 persistence.

## Run locally

Use Node 22 or later:

```sh
npm run dev
```

Open http://127.0.0.1:3000. Local data is stored in `/tmp/proofpulse-dev-data`, separate from hosted data.

```sh
npm test
npm run build
node scripts/validate-artifact.mjs
```

## Included

- Business profile and brand color
- Mobile camera/file uploads with JPEG compression
- Persisted, shareable cards with a customer-facing before/after slider
- Native sharing, SMS/WhatsApp compose links, clipboard links
- Canvas-generated branded PNG downloads
- Optional Google review link; private feedback works with or without it
- Account-protected workspace, search, filtering, sorting, and deletion
- Opens and review-link click counts (not verified review submissions)
- PWA manifest, PNG icons, install flow, offline app shell
- Managed ChatGPT account sign-in, logout, account-scoped storage, and public customer pages

## Access and hosting

`.openai/hosting.json` declares the Site and R2 `BUCKET` binding. Sites provisions storage at deployment.

Hosted owner identity comes from Sites-managed ChatGPT sign-in. The trusted `oai-authenticated-user-id` and email headers are supplied by the hosting gateway. Do not expose this Worker through a proxy that accepts user-supplied identity headers. Each account has a stable, separate workspace. Old bearer workspace keys no longer authorize any owner API.

- `/` is a public signup landing page; signed-in owners are directed to `/app`.
- `/app` and its child routes require managed sign-in.
- `/api/session` and owner APIs require a verified owner identity. Owner writes also require a same-origin `Origin` header.
- `/p/<id>`, `/g/<id>`, `/embed/<id>`, public gallery APIs, and their photo assets do not require customer login.
- Sign-in and sign-out use the platform-owned `/signin-with-chatgpt` and `/signout-with-chatgpt` routes. There is no separate password database, custom OAuth server, email magic-link sender, or Google Business Profile integration.
- Private owner pages and API responses are not cached. The service worker caches only static app assets, with a generic offline page.

Earlier workspaces can be linked once to a signed-in account using **Settings → Import earlier workspace**, before creating a new business. The original secret is hashed server-side, a conditional R2 ownership reservation prevents two accounts from claiming the same workspace, and existing public job/gallery links remain intact. The original data is retained; the old key is no longer an editing credential. Account access on another device comes from signing into the same managed account.

The local server has a clearly labeled development-only sign-in simulator. It binds to loopback, validates the Host and Origin headers, removes client-supplied identity headers, and issues an HttpOnly local test-session cookie. The simulator is in `scripts/dev.mjs` only and is never included in the production Worker. Its fake email/name form is not production authentication; local test sessions are reset when the server restarts.

## MVP boundaries

No Stripe billing, subscription limits, standalone email magic-link sign-in, Google Places autocomplete, QR generator, Google review import, or automated SMS/WhatsApp delivery. Sharing opens the device's own composer and does not send messages automatically. Uploads are re-encoded to JPEG before publishing. Offline support covers the application shell, not card creation or cloud data.

For a commercial launch, add quotas and abuse protection for public endpoints, scalable paginated image loading/analytics, monitoring, and a privacy/retention policy. Current analytics count session-deduplicated page opens and button clicks and may include automated traffic.

## Business portfolio and website embed

Open **Website** in the app. Save your gallery settings, select the jobs you have permission to display, then copy either your portfolio link or embed code. Gallery display is separate from individual customer handoff links; existing cards are excluded until selected. You can opt into automatic additions for future jobs and exclude individual jobs in the editor.

- `/g/<gallery-id>` is the business portfolio.
- `/embed/<gallery-id>` is the isolated, responsive gallery.
- `/embed.js` inserts an auto-resizing iframe for the script snippet.
- The same public gallery powers both links. Open galleries refresh every 60 seconds; new visits fetch current content. Owners can disable the gallery without breaking individual customer job links.
- The script accepts `data-columns` (1–3) and `data-limit` (1–24). Visitors can load more work.
- The React/Next.js and plain iframe snippets use a fixed-height scrolling frame. Adjust the height in the website editor as needed. Wix and GoDaddy can place embeds inside their own fixed-height containers.
- Scripts/iframes require the relevant editor permissions. WordPress roles or hosted plans may strip them. A strict host Content Security Policy must allow the Proovpulse origin in `script-src` (script snippet) and `frame-src`.
- The source uses standard script/iframe integration; it has not been installed in live WordPress, Wix, Next.js or GoDaddy accounts in this session.
- The beta is intended for public access with account-protected owner routes. Local snippets using `127.0.0.1` are for testing only; copy snippets from the hosted app for production.
