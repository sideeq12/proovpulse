import { createServerHandler } from '../../server/runtime.mjs';
import { applicationBucket } from './cloud-storage.mjs';

export function createNetlifyHandler(options = {}) {
  return createServerHandler({ env: process.env, bucketFactory: applicationBucket, ...options });
}
