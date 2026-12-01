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
- Workspace dashboard, search, filtering, sorting, and deletion
- Opens and review-link click counts (not verified review submissions)
- PWA manifest, PNG icons, install flow, offline app shell
- R2 cloud persistence and workspace separation using hashed access keys

## Access and hosting

`.openai/hosting.json` declares the Site and R2 `BUCKET` binding. Sites provisions storage at deployment. Workspace keys are generated in the browser, stored locally, and sent in authorization headers; server object prefixes use SHA-256 hashes. Save the key from Settings to reopen the same workspace on another device. There is no email recovery. Public-card endpoints expose job photos and business details, never the workspace access key.

The Site is initially owner-private. Customer links require a publicly accessible deployment before they can be sent to customers outside the owner's account. Do not include personal addresses or photos without permission.

## MVP boundaries

No Stripe billing, subscription limits, email sign-in, Google Places autocomplete, QR generator, Google review import, or automated SMS/WhatsApp delivery. Sharing opens the device's own composer and does not send messages automatically. Uploads are re-encoded to JPEG before publishing. Offline support covers the application shell, not card creation or cloud data.

For a commercial launch, add account authentication/recovery, quotas and abuse protection for public endpoints, scalable paginated image loading/analytics, monitoring, and a privacy/retention policy. Current analytics count session-deduplicated page opens and button clicks and may include automated traffic.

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
- The hosted Site is still owner-private. Change its access through an authorized public launch before using embeds on customer-facing websites. Local snippets using `127.0.0.1` are for testing only; copy snippets from the hosted app for production.
