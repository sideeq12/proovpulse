import { netlifyBucket } from './storage.mjs';
import { supabaseR2Bucket } from '../../server/cloud-storage.mjs';
export * from '../../server/cloud-storage.mjs';

export function applicationBucket(context = {}, env = process.env) {
  const backend = env.PROOVPULSE_STORAGE_BACKEND || 'netlify';
  if (backend === 'netlify') return netlifyBucket(context, env);
  if (backend !== 'supabase-r2') throw new Error('Unknown storage backend');
  return supabaseR2Bucket(context, env);
}
