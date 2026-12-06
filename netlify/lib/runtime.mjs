import { createServerHandler } from '../../server/runtime.mjs';
import { applicationBucket } from './cloud-storage.mjs';

// The old production URL must not start a separate PKCE flow: Supabase now
// returns emails to Workers, whose host-only cookies cannot read Netlify cookies.
const currentApp = 'https://proovpulse.fastbraeen.workers.dev';
export function createNetlifyHandler(options = {}) {
  const handler = createServerHandler({ env: process.env, bucketFactory: applicationBucket, ...options });
  return (request, context) => {
    const url = new URL(request.url);
    if (url.hostname !== 'proovpulse.netlify.app') return handler(request, context);
    if (url.pathname.startsWith('/auth/') || url.searchParams.has('code') || url.searchParams.has('error')) {
      // Never forward email addresses, one-time codes or old callback queries.
      return new Response(null, { status: 303, headers: { Location: currentApp + '/auth/sign-in', 'Cache-Control': 'no-store' } });
    }
    if (!['GET', 'HEAD'].includes(request.method)) return Response.json({ error: 'Proovpulse has moved. Open the current app to continue.', appUrl: currentApp }, { status: 410, headers: { 'Cache-Control': 'no-store' } });
    const destination = new URL(url.pathname + url.search, currentApp);
    return new Response(null, { status: 308, headers: { Location: destination.href, 'Cache-Control': 'no-store' } });
  };
}
