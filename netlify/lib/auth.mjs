import { createClient } from '@supabase/supabase-js';

const escape = value => String(value || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pageHeaders = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store', 'Content-Security-Policy': "frame-ancestors 'none'", 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer' };
export function authPage({ email = '', code = false, error = '', configured = true, signOut = false } = {}) {
  const content = !configured
    ? '<h1>Sign-in is being set up.</h1><p>The site owner needs to configure Supabase email authentication before accounts can be created.</p><a href="/">Back to Proovpulse</a>'
    : signOut
      ? '<h1>Sign out?</h1><p>You can sign in again with an email code whenever you need your business.</p><form method="post" action="/auth/sign-out"><button>Sign out</button></form><a href="/app">Keep working</a>'
      : '<span class="eyebrow">YOUR WORK. YOUR ACCOUNT.</span><h1>' + (code ? 'Check your inbox.' : 'Welcome to Proovpulse.') + '</h1><p>' + (code ? 'Enter the code sent to <strong>' + escape(email) + '</strong>.' : 'Create an account or sign in with a code sent to your email. No password to remember.') + '</p>' + (error ? '<p class="error" role="alert">' + escape(error) + '</p>' : '') + '<form method="post" action="' + (code ? '/auth/verify' : '/auth/email') + '">' + (code ? '<input type="hidden" name="email" value="' + escape(email) + '"><label for="token">Email code</label><input id="token" name="token" type="text" inputmode="numeric" pattern="[0-9]{6,10}" minlength="6" maxlength="10" autocomplete="one-time-code" required autofocus placeholder="Code from your email"><button>Verify & continue</button><button class="secondary" type="submit" formaction="/auth/email" formnovalidate>Send a new code</button>' : '<label for="email">Email address</label><input id="email" name="email" type="email" maxlength="254" required autocomplete="email" value="' + escape(email) + '" placeholder="you@yourbusiness.com"><button>Send me a sign-in code</button>') + '</form><p class="fine">Free beta · Your customers don’t need an account.</p><a href="/">Back to Proovpulse</a>';
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#e85231"><title>Sign in · Proovpulse</title><link rel="icon" href="/icon.svg"><style>*{box-sizing:border-box}body{font:16px/1.7 system-ui,sans-serif;background:#f6f6f8;color:#252630;margin:0;padding:35px 20px}main{max-width:480px;margin:7vh auto;background:white;border:1px solid #e1e1e9;border-radius:16px;padding:32px}.brand{font-size:23px;letter-spacing:-1px;font-weight:750;display:flex;align-items:center;gap:9px;margin-bottom:35px}.brand img{height:33px;width:33px}.eyebrow{font-size:10px;letter-spacing:1.5px;color:#d14a2c;font-weight:700}h1{font-size:31px;letter-spacing:-1.3px;line-height:1.2;margin:13px 0}p{color:#777985;font-size:15px}strong{overflow-wrap:anywhere}label{display:block;font-size:14px;font-weight:600;margin-top:22px}input{font:inherit;width:100%;border:1px solid #dddde5;border-radius:8px;padding:12px;margin-top:7px}button{font:600 14px system-ui;border:0;border-radius:8px;padding:14px;background:#e85231;color:white;width:100%;margin-top:20px;cursor:pointer}.secondary{background:#f3f3f7;color:#5c5d68;margin-top:10px}.fine{font-size:12px;margin:22px 0}a{font-size:13px;color:#a84630}.error{background:#fff2eb;color:#a6402e;border:1px solid #f0d0c4;border-radius:8px;padding:12px}input:focus-visible,button:focus-visible,a:focus-visible{outline:2px solid #e85231;outline-offset:3px}</style></head><body><main><div class="brand"><img src="/icon.svg" alt="">Proovpulse</div>' + content + '</main></body></html>';
}

function cookieNames(request) {
  const secure = new URL(request.url).protocol === 'https:';
  return { secure, access: secure ? '__Host-pp_access' : 'pp_access', refresh: secure ? '__Host-pp_refresh' : 'pp_refresh' };
}
export function requestCookies(request) {
  const cookies = {};
  for (const pair of (request.headers.get('cookie') || '').split(';')) {
    const index = pair.indexOf('=');
    if (index > 0) { try { cookies[pair.slice(0, index).trim()] = decodeURIComponent(pair.slice(index + 1).trim()); } catch {} }
  }
  return cookies;
}
function sessionCookies(request, session) {
  const names = cookieNames(request);
  const suffix = '; Path=/; HttpOnly; SameSite=Lax' + (names.secure ? '; Secure' : '');
  if (!session) return [names.access + '=; Max-Age=0' + suffix, names.refresh + '=; Max-Age=0' + suffix];
  return [names.access + '=' + encodeURIComponent(session.access_token) + '; Max-Age=' + Math.max(60, Math.min(3600, session.expires_in || 3600)) + suffix, names.refresh + '=' + encodeURIComponent(session.refresh_token) + '; Max-Age=2592000' + suffix];
}
export function withSessionCookies(response, cookies = []) {
  const headers = new Headers(response.headers);
  for (const cookie of cookies) headers.append('Set-Cookie', cookie);
  if (cookies.length) { headers.set('Cache-Control', 'private, no-store'); headers.set('Vary', 'Cookie'); }
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
const redirect = path => new Response(null, { status: 303, headers: { Location: path, 'Cache-Control': 'private, no-store' } });
const validEmail = email => email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

export function authConfiguration(env) {
  const url = env.SUPABASE_URL, key = env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  try { const parsed = new URL(url); if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(parsed.hostname))) return null; } catch { return null; }
  return { url, key };
}
function provider(config, factory) { return factory(config.url, config.key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }); }
function userIdentity(user) { return user?.id && user?.email ? { id: 'supabase:' + user.id, email: user.email, name: user.user_metadata?.full_name || user.email } : null; }

export async function ownerSession(request, env, factory = createClient) {
  const names = cookieNames(request), cookies = requestCookies(request), access = cookies[names.access], refresh = cookies[names.refresh];
  if (!access && !refresh) return { owner: null, cookies: [] };
  const config = authConfiguration(env);
  if (!config) throw new Error('Authentication is not configured');
  const client = provider(config, factory);
  if (access) {
    const { data, error } = await client.auth.getUser(access);
    if (!error && data.user) return { owner: userIdentity(data.user), cookies: [] };
    if (error && (error.status === 0 || error.status >= 500)) throw new Error('Authentication provider unavailable');
  }
  if (refresh) {
    const renewed = await client.auth.refreshSession({ refresh_token: refresh });
    if (renewed.error && (renewed.error.status === 0 || renewed.error.status >= 500)) throw new Error('Authentication provider unavailable');
    if (renewed.data.session) {
      const checked = await client.auth.getUser(renewed.data.session.access_token);
      if (checked.error && (checked.error.status === 0 || checked.error.status >= 500)) throw new Error('Authentication provider unavailable');
      if (!checked.error && checked.data.user) return { owner: userIdentity(checked.data.user), cookies: sessionCookies(request, renewed.data.session) };
    }
  }
  return { owner: null, cookies: sessionCookies(request, null) };
}

export async function authenticationRoute(request, env, factory = createClient) {
  const path = new URL(request.url).pathname;
  if (!path.startsWith('/auth/')) return null;
  const config = authConfiguration(env);
  if (request.method === 'GET' && path === '/auth/sign-in') return new Response(authPage({ configured: !!config }), { status: config ? 200 : 503, headers: pageHeaders });
  if (request.method === 'GET' && path === '/auth/sign-out') return new Response(authPage({ signOut: true }), { headers: pageHeaders });
  if (!['/auth/email', '/auth/verify', '/auth/sign-out'].includes(path)) return new Response('Not found', { status: 404 });
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 });
  if (request.headers.get('Origin') !== new URL(request.url).origin) return new Response('Invalid request origin', { status: 403 });
  if (path === '/auth/sign-out') {
    const names = cookieNames(request), cookies = requestCookies(request);
    if (config && cookies[names.access]) {
      // This SDK method sends the existing user JWT to /logout; no service-role key.
      try { await provider(config, factory).auth.admin.signOut(cookies[names.access], 'local'); } catch {}
    }
    return withSessionCookies(redirect('/'), sessionCookies(request, null));
  }
  if (!config) return new Response(authPage({ configured: false }), { status: 503, headers: pageHeaders });
  if (Number(request.headers.get('Content-Length')) > 4096) return new Response('Request too large', { status: 413 });
  const raw = await request.text();
  if (raw.length > 4096) return new Response('Request too large', { status: 413 });
  const form = new URLSearchParams(raw), email = (form.get('email') || '').trim().toLowerCase();
  if (!validEmail(email)) return new Response(authPage({ error: 'Enter a valid email address.' }), { status: 400, headers: pageHeaders });
  const client = provider(config, factory);
  if (path === '/auth/email') {
    const { error } = await client.auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
    return new Response(authPage({ email, code: !error, error: error ? (error.status === 429 ? 'Please wait a moment before requesting another code.' : 'We couldn’t send a code. Please try again or contact the site owner.') : '' }), { status: error ? (error.status === 429 ? 429 : 400) : 200, headers: pageHeaders });
  }
  const token = (form.get('token') || '').trim();
  if (!/^[0-9]{6,10}$/.test(token)) return new Response(authPage({ email, code: true, error: 'Enter the code from your email.' }), { status: 400, headers: pageHeaders });
  const { data, error } = await client.auth.verifyOtp({ email, token, type: 'email' });
  if (error || !data.session?.access_token || !data.session?.refresh_token || !userIdentity(data.user || data.session?.user)) return new Response(authPage({ email, code: true, error: 'That code is invalid or has expired. Try again or request a new one.' }), { status: 400, headers: pageHeaders });
  return withSessionCookies(redirect('/app'), sessionCookies(request, data.session));
}
