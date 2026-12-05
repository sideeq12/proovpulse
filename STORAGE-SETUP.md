# Migrate existing Netlify data to Supabase Postgres + Cloudflare R2

**For the current Cloudflare Workers server, start with [CLOUDFLARE-DEPLOY.md](CLOUDFLARE-DEPLOY.md).** This guide describes the older Netlify adapter and the data migration; add runtime credentials to the Worker when using Cloudflare hosting.

Netlify continues to run the website and backend. Supabase Auth is unchanged.
Business profiles, account/workspace mappings, proof-card metadata, gallery settings,
feedback, and events live in Postgres. Binary JPEG photos live in a private R2 bucket.

The implementation is ready for configuration, not automatically activated. The
existing Netlify Blobs backend remains selected until an explicit cutover.

## 1. Supabase

In the same Supabase project used for Auth, run
`supabase/migrations/202612040001_records.sql` in the SQL Editor (or apply it with
Supabase CLI migrations). This creates `public.proovpulse_records`, an indexed
JSONB document table retaining the app's existing workspace and card identifiers.
There is no image data in this table. The namespace/key primary key supports atomic
ownership claims and paginated reads. This is a document schema, not a set of
normalized relational business/card tables.

RLS is enabled and browser roles have no table privileges or policies. All data
access goes through the existing server authorization. Obtain the project's
**service_role** key for the backend. Keep the existing publishable key for Auth;
never replace the publishable key with the privileged key. The two clients are
separate so a user login cannot replace the database client's authorization.

## 2. Cloudflare R2

1. Enable R2 and create a **Standard** storage bucket, such as `proovpulse-photos`.
2. Keep public access and the `r2.dev` URL disabled.
3. Create R2 S3 API credentials with **Object Read & Write**, scoped to this bucket.
   Copy the Access Key ID, Secret Access Key, and Cloudflare Account ID.
4. In bucket Settings > CORS, apply `supabase/r2-cors.json`. Add your own production
   custom domain if applicable. Preview domains need explicit entries if you test
   branded image downloads there. No CORS origin is required for a customer's Wix
   site: the embedded gallery runs inside an iframe on the Proovpulse origin.

A `/media/<card>/before.jpg` request first checks that the shared card exists, then
redirects to an R2 S3 URL signed for 60 seconds. Photo bytes travel from R2 directly
to the browser. The bucket stays private. Deleting a card stops new redirects;
already issued URLs/cached images may remain usable for up to 60 seconds.
Previously downloaded public photos cannot be recalled.

The owner image-download canvas uses anonymous CORS so exports continue to work.
Without the bucket CORS configuration, photos can display but image exports fail.
Credentials and signed links must not be put in analytics or application logs.

## 3. Netlify environment variables

Set these in **Functions** scope, scoped to the correct deploy context. Real values
belong in Netlify, not Git or chat. See `.env.storage.example` for placeholders.

| Variable | Value |
| --- | --- |
| `SUPABASE_URL` | Existing project URL |
| `SUPABASE_PUBLISHABLE_KEY` | Existing Auth publishable key |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only service_role key |
| `R2_ACCOUNT_ID` | Cloudflare account ID (32 hex characters) |
| `R2_ACCESS_KEY_ID` | Bucket-scoped S3 access key |
| `R2_SECRET_ACCESS_KEY` | S3 secret |
| `R2_BUCKET` | Bucket name |
| `PROOVPULSE_STORAGE_BACKEND` | Keep `netlify` until migration; then `supabase-r2` |
| `PROOVPULSE_DATA_NAMESPACE` | `production` |
| `PROOVPULSE_READ_ONLY` | `false` normally; `true` during migration |

Preview deployments automatically use `preview-<DEPLOY_ID>` in both Postgres and
R2, ignoring the production namespace setting. A preview without a deploy ID fails
closed. For stronger separation, use separate R2 buckets and Supabase projects for
previews. Preview data requires eventual cleanup; it is not deleted automatically.

## 4. Preserve existing Netlify data

If no business records/photos exist, skip migration and switch the backend only
after the SQL, credentials and CORS are configured.

For existing data, use the migration script rather than flipping the switch first:

1. Deploy the code with backend `netlify` and `PROOVPULSE_READ_ONLY=true`. Verify
   live mutation requests return maintenance responses. Accounts can still sign in,
   but application writes, uploads, public feedback and event writes are frozen.
2. On your machine, prepare an **untracked** environment file with the cloud
   variables above, `PROOVPULSE_READ_ONLY=true`, `NETLIFY_SITE_ID`, and a local
   `NETLIFY_AUTH_TOKEN` authorized to read the old store. Do not add the Netlify
   token to frontend code. Keep `PROOVPULSE_BLOB_STORE` if using a custom old name.
3. From the repository root run a dry run:

   ```sh
   node --env-file=.env.migration scripts/migrate-cloud-storage.mjs
   ```

4. Apply and verify copies:

   ```sh
   node --env-file=.env.migration scripts/migrate-cloud-storage.mjs --apply
   ```

   The script verifies photo downloads byte-for-byte, preserves keys/URLs/account
   mappings, refuses conflicting destination records/photos, and never deletes the
   source. Re-running after an interrupted copy is supported. Inline photo records
   from older Sites versions are rejected and need a separate export; the current
   Netlify format uses separate image objects and is supported.
5. Set `PROOVPULSE_STORAGE_BACKEND=supabase-r2` and keep read-only enabled. Redeploy
   and inspect an existing account, card, portfolio, embed, and image download.
   Browser network tools should show image bytes coming from
   `<account>.r2.cloudflarestorage.com`, with a small redirect from Netlify.
6. Set `PROOVPULSE_READ_ONLY=false` and redeploy. Test creating and deleting a job,
   feedback submission, and a second account's isolation. Keep the old store until
   the migration is accepted and backed up.

Before writes resume, rollback is switching backend to `netlify`. After new writes
have reached Postgres/R2, reconcile/export those changes before any rollback;
switching back alone would hide new data. Do not run both backends with writes
open during migration. The script does not operate on the earlier Sites host.

## Remaining scale work

This storage change is not a 5,000-user performance certification. Image uploads
still pass through the Netlify backend (downloads bypass it); the client compresses
JPEGs and existing upload limits remain. Large per-business workspaces still load
all their metadata, and gallery filtering is performed in the backend. Before a
large launch add SQL-level search/pagination, aggregate analytics, quotas, direct
signed uploads, thumbnails, monitoring, backups and load tests. Multi-record
application writes are not a single database transaction; operational recovery and
orphan-photo cleanup are still needed. Plan for paid service usage as traffic grows.
