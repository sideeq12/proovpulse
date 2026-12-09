import { cleanupEphemeralRecords } from '../server/cleanup.mjs';
import { createServerHandler } from '../server/runtime.mjs';
import { supabaseR2Bucket } from '../server/cloud-storage.mjs';

// The Worker serves the whole application on one origin, including email-code
// forms, HttpOnly cookies, APIs, portfolios, embeds, and controlled photo redirects.
export function createWorkersHandler(options = {}) {
  return {
    async scheduled(_event,env){await (options.cleanupFlows||cleanupEphemeralRecords)(env);},
    async fetch(request, env = {}, context = {}) {
      const bucketFactory = (_context, settings) => {
        if (!settings.PROOVPULSE_DATA_NAMESPACE) throw new Error('Worker storage namespace is required');
        return supabaseR2Bucket({ deploy: { context: 'production' } }, settings);
      };
      return createServerHandler({ ...options, env, bucketFactory: options.bucketFactory || bucketFactory })(request, context);
    },
  };
}
export default createWorkersHandler();
