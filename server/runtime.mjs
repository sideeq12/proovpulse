import worker from '../worker/index.js';
import { createClient } from '@supabase/supabase-js';
import { authenticationRoute, ownerSession, withSessionCookies, authConfiguration } from './auth.mjs';

function lazyBucket(factory) {
  let bucket;
  return Object.fromEntries(['get', 'put', 'head', 'delete', 'list'].map(method => [method, (...args) => {
    bucket ||= factory();
    return bucket[method](...args);
  }]));
}

export function createServerHandler({ env = {}, createSupabaseClient = createClient, bucketFactory, application = worker } = {}) {
  return async function handler(request, context = {}) {
    const url = new URL(request.url), path = url.pathname;
    try {
      if (['/signin-with-chatgpt', '/signout-with-chatgpt'].includes(path)) return new Response(null, { status: 302, headers: { Location: path.startsWith('/signin') ? '/auth/sign-in' : '/auth/sign-out', 'Cache-Control': 'no-store' } });
      const bucket = lazyBucket(() => bucketFactory(context, env));
      const authResponse = await authenticationRoute(request, env, createSupabaseClient, env.SUPABASE_SERVICE_ROLE_KEY ? bucket : null);
      if (authResponse) return authResponse;
      if (path === '/healthz') return Response.json({ ok: true, authenticationConfigured: !!authConfiguration(env) }, { headers: { 'Cache-Control': 'no-store' } });
      if (env.PROOVPULSE_READ_ONLY === 'true' && !['GET', 'HEAD', 'OPTIONS'].includes(request.method)) return Response.json({ error: 'Storage maintenance in progress. Please try again shortly.' }, { status: 503, headers: { 'Cache-Control': 'no-store', 'Retry-After': '120' } });
      const privateAPI = path.startsWith('/api/') && !path.startsWith('/api/public/') && !path.startsWith('/api/galleries/');
      const needsOwner = path === '/' || path === '/app' || path.startsWith('/app/') || privateAPI;
      const session = needsOwner ? await ownerSession(request, env, createSupabaseClient) : { owner: null, cookies: [] };
      // Every client-supplied gateway identity header is untrusted. Only a
      // Supabase-verified session may become the core application's owner.
      const headers = new Headers(request.headers);
      for (const name of [...headers.keys()]) if (name.startsWith('oai-authenticated-') || name === 'oai-sites-authorization') headers.delete(name);
      const forwarded = new Request(request, { headers });
      const response = await application.fetch(forwarded, { BUCKET: bucket, AUTH_OWNER: session.owner });
      return withSessionCookies(response, session.cookies);
    } catch (error) {
      // Tokens, cookies, email addresses and provider response bodies stay out of logs.
      console.error('Proovpulse request failed', { path, type: error?.name || 'Error' });
      return Response.json({ error: 'The service is temporarily unavailable. Please try again.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }
  };
}
