import { getStore, getDeployStore } from '@netlify/blobs';

// Adapter preserves the application's object-store interface. Conditional creates
// are atomic: a failed onlyIfNew operation must return null, never success.
export function blobBucket(store) {
  return {
    async get(key) {
      const value = await store.get(key, { type: 'text', consistency: 'strong' });
      return value === null ? null : { json: async () => JSON.parse(value) };
    },
    async put(key, value, options = {}) {
      const onlyIf = options.onlyIf;
      if (onlyIf && onlyIf.etagDoesNotMatch !== '*') throw new Error('Unsupported storage condition');
      const result = await store.set(key, value, onlyIf ? { onlyIfNew: true } : {});
      return result.modified ? { key, etag: result.etag } : null;
    },
    async head(key) {
      const metadata = await store.getMetadata(key, { consistency: 'strong' });
      return metadata === null ? null : { key, etag: metadata.etag };
    },
    async delete(key) { await store.delete(key); },
    async list({ prefix = '' } = {}) {
      // The SDK follows pagination internally. The app sees a complete bounded-
      // metadata listing and never receives blob contents from list().
      const result = await store.list({ prefix });
      return { objects: result.blobs.map(({ key }) => ({ key })), truncated: false };
    },
  };
}

export function netlifyBucket(context = {}, env = process.env, stores = { getStore, getDeployStore }) {
  const name = env.PROOVPULSE_BLOB_STORE || 'proovpulse';
  if (!/^[a-z0-9-]{1,64}$/.test(name)) throw new Error('Invalid blob store name');
  const deployContext = context.deploy?.context || env.CONTEXT || 'production';
  const options = { name, consistency: 'strong' };
  // Preview/local data cannot modify production. Production persists across deploys.
  const store = deployContext === 'production' ? stores.getStore(options) : stores.getDeployStore(options);
  return blobBucket(store);
}

export function lazyBucket(factory) {
  let bucket;
  return Object.fromEntries(['get', 'put', 'head', 'delete', 'list'].map(method => [method, (...args) => {
    bucket ||= factory();
    return bucket[method](...args);
  }]));
}
