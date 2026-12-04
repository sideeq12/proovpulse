import { getStore } from '@netlify/blobs';
import { blobBucket } from '../netlify/lib/storage.mjs';
import { applicationBucket } from '../netlify/lib/cloud-storage.mjs';

// Run only with writes frozen. Never deletes the source. Re-runs compare existing
// records and refuse to overwrite conflicting destination data.
const canonical = v => v && typeof v === 'object' ? (Array.isArray(v) ? v.map(canonical) : Object.fromEntries(Object.keys(v).sort().map(k => [k, canonical(v[k])]))) : v;
const same = (a, b) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
export async function migrateStorage(source, target, { apply = false, fetchPhoto = fetch } = {}) {
  let keys = [], cursor;
  do { const page = await source.list({ cursor }); keys.push(...page.objects.map(o => o.key)); cursor = page.truncated ? page.cursor : undefined; } while (cursor);
  keys.sort((a, b) => Number(!a.startsWith('images/')) - Number(!b.startsWith('images/')) || a.localeCompare(b));
  let copied = 0;
  for (const key of keys) {
    const object = await source.get(key);
    if (!object) throw new Error('Source changed during migration');
    const value = await object.json();
    if (!apply) continue;
    if (key.startsWith('images/')) {
      let signed = await (await target.get(key)).json();
      let response = await fetchPhoto(signed.redirectUrl);
      if (response.status === 404) {
        await target.put(key, JSON.stringify(value), { onlyIf: { etagDoesNotMatch: '*' } });
        signed = await (await target.get(key)).json();
        response = await fetchPhoto(signed.redirectUrl);
      }
      if (!response.ok || !Buffer.from(await response.arrayBuffer()).equals(Buffer.from(value.image.split(',')[1], 'base64'))) throw new Error('Photo verification failed');
    } else {
      if (value.before?.startsWith('data:') || value.after?.startsWith('data:')) throw new Error('Inline legacy photos require a separate export; source left intact');
      const existing = await target.get(key);
      if (existing) {
        if (!same(await existing.json(), value)) throw new Error('Destination conflicts with source; refusing overwrite');
      } else {
        const created = await target.put(key, JSON.stringify(value), { onlyIf: { etagDoesNotMatch: '*' } });
        if (!created) throw new Error('Destination changed during migration');
      }
      const verified = await target.get(key);
      if (!verified || !same(await verified.json(), value)) throw new Error('Record verification failed');
    }
    copied++;
  }
  return { recordsScanned: keys.length, recordsCopied: copied, dryRun: !apply };
}

if (process.argv[1] && import.meta.url === new URL(process.argv[1], 'file:').href) {
  const apply = process.argv.includes('--apply');
  if (!process.env.NETLIFY_SITE_ID || !process.env.NETLIFY_AUTH_TOKEN) throw new Error('Set local Netlify site ID and token');
  if (apply && process.env.PROOVPULSE_READ_ONLY !== 'true') throw new Error('Freeze production writes and set PROOVPULSE_READ_ONLY=true before applying');
  const source = blobBucket(getStore({ name: process.env.PROOVPULSE_BLOB_STORE || 'proovpulse', siteID: process.env.NETLIFY_SITE_ID, token: process.env.NETLIFY_AUTH_TOKEN, consistency: 'strong' }));
  const target = applicationBucket({ deploy: { context: 'production' } }, { ...process.env, PROOVPULSE_STORAGE_BACKEND: 'supabase-r2' });
  try { console.log(await migrateStorage(source, target, { apply })); }
  catch { console.error('Migration stopped. Source data was not deleted. Check configuration and destination conflicts.'); process.exitCode = 1; }
}
