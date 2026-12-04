import { createClient } from '@supabase/supabase-js';
import { AwsClient } from 'aws4fetch';
import { netlifyBucket } from './storage.mjs';

const imageKey = key => /^images\/[a-f0-9-]{36}\/(before|after)$/.test(key);
const check = result => { if (result.error) throw new Error('Database operation failed', { cause: result.error }); return result.data; };
export function storageNamespace(context = {}, env = process.env) {
  const deployContext = context.deploy?.context || env.CONTEXT || 'production';
  const name = deployContext === 'production' ? (env.PROOVPULSE_DATA_NAMESPACE || 'production') : 'preview-' + (env.DEPLOY_ID || context.deploy?.id || '');
  if (!/^[a-zA-Z0-9-]{1,100}$/.test(name) || name === 'preview-') throw new Error('Storage namespace is not configured');
  return name;
}

// A server-only JSONB repository retains stable workspace/card keys and URLs.
// Conditional inserts preserve the atomic account ownership claim invariant.
export function postgresRecords(client, namespace) {
  const table = () => client.from('proovpulse_records');
  const listed = new Map(); // Request-local: avoid one database round trip per listed card.
  const row = key => table().select('value').eq('namespace', namespace).eq('key', key).maybeSingle();
  return {
    async get(key) { if (listed.has(key)) return { json: async () => structuredClone(listed.get(key)) }; const data = check(await row(key)); return data ? { json: async () => data.value } : null; },
    async head(key) { return check(await row(key)) ? { key } : null; },
    async put(key, value, options = {}) {
      if (key.startsWith('images/')) throw new Error('Photos cannot be stored in Postgres');
      if (options.onlyIf && options.onlyIf.etagDoesNotMatch !== '*') throw new Error('Unsupported storage condition');
      const record = { namespace, key, value: JSON.parse(value), updated_at: new Date().toISOString() };
      const result = options.onlyIf ? await table().insert(record) : await table().upsert(record, { onConflict: 'namespace,key' });
      if (options.onlyIf && result.error?.code === '23505') return null;
      check(result); listed.delete(key); return { key };
    },
    async delete(key) { check(await table().delete().eq('namespace', namespace).eq('key', key)); listed.delete(key); },
    async list({ prefix = '', cursor } = {}) {
      // C-collated ASCII application keys allow a prefix range without LIKE escaping.
      let query = table().select('key,value').eq('namespace', namespace).gte('key', prefix).lt('key', prefix + '\uffff').order('key').limit(500);
      if (cursor) query = query.gt('key', cursor);
      const rows = check(await query);
      for (const row of rows) listed.set(row.key, row.value);
      return { objects: rows.map(({ key }) => ({ key })), truncated: rows.length === 500, cursor: rows.length === 500 ? rows.at(-1).key : undefined };
    },
  };
}

export function r2Photos(client, bucket, namespace, endpoint) {
  const objectURL = key => {
    if (!imageKey(key)) throw new Error('Invalid photo key');
    return new URL('/' + [bucket, namespace, ...key.split('/')].map(encodeURIComponent).join('/'), endpoint);
  };
  return {
    async get(key) {
      const url = objectURL(key);
      url.searchParams.set('X-Amz-Expires', '60');
      url.searchParams.set('response-content-type', 'image/jpeg');
      url.searchParams.set('response-cache-control', 'private, max-age=60');
      const signed = await client.sign(new Request(url), { aws: { signQuery: true } });
      return { json: async () => ({ redirectUrl: signed.url }) };
    },
    async put(key, value, options = {}) {
      if (options.onlyIf && options.onlyIf.etagDoesNotMatch !== '*') throw new Error('Unsupported storage condition');
      const image = JSON.parse(value).image;
      if (typeof image !== 'string' || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(image)) throw new Error('Invalid JPEG upload');
      const body = Buffer.from(image.split(',')[1], 'base64');
      if (!body.length || body.length > 2 * 1024 * 1024) throw new Error('Photo exceeds upload limit');
      const response = await client.fetch(objectURL(key), { method: 'PUT', body, headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=60', ...(options.onlyIf ? { 'If-None-Match': '*' } : {}) } });
      if (!response.ok) throw new Error('Photo upload failed');
      return { key };
    },
    async delete(key) {
      const response = await client.fetch(objectURL(key), { method: 'DELETE' });
      if (!response.ok) throw new Error('Photo deletion failed');
    },
  };
}

export function cloudBucket(records, photos) {
  return Object.fromEntries(['get', 'put', 'head', 'delete', 'list'].map(method => [method, (key, ...args) => {
    const target = typeof key === 'string' && key.startsWith('images/') ? photos : records;
    if (!target[method]) throw new Error('Unsupported photo operation');
    return target[method](key, ...args);
  }]));
}

export function applicationBucket(context = {}, env = process.env) {
  // Explicit cutover: existing deployments keep their data until migration finishes.
  const backend = env.PROOVPULSE_STORAGE_BACKEND || 'netlify';
  if (backend === 'netlify') return netlifyBucket(context, env);
  if (backend !== 'supabase-r2') throw new Error('Unknown storage backend');
  for (const name of ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'R2_ACCOUNT_ID', 'R2_ACCESS_KEY_ID', 'R2_SECRET_ACCESS_KEY', 'R2_BUCKET']) if (!env[name]) throw new Error('Cloud storage configuration is incomplete');
  if (!/^[a-f0-9]{32}$/.test(env.R2_ACCOUNT_ID)) throw new Error('Invalid R2 account ID');
  const namespace = storageNamespace(context, env);
  const database = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  const endpoint = `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`;
  const r2 = new AwsClient({ service: 's3', region: 'auto', accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY, retries: 2 });
  return cloudBucket(postgresRecords(database, namespace), r2Photos(r2, env.R2_BUCKET, namespace, endpoint));
}
