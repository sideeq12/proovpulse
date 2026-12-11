import { beginHandoff, getHandoff, ownedHandoff, saveHandoff, verifyHandoff, claimHandoff, handoffCookie, clearHandoffCookie, mobileAuthBrowser } from './mobile-auth.mjs';
import { createClient } from '@supabase/supabase-js';

const escape = value => String(value || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pageHeaders = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store', 'Content-Security-Policy': "frame-ancestors 'none'", 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin' };
export function authPage({ email = '', code = false, linkSent = false, error = '', configured = true, signOut = false, handoff = false, completionCode = '', screen = '', notice = '' } = {}) {
  const content = screen ? accountForm(screen,email,error,notice) : completionCode
    ? '<h1>Email verified.</h1><p>Switch back to the Proovpulse app or tab where you requested sign-in, and enter this one-time completion code:</p><p style="font-size:34px;font-weight:750;letter-spacing:6px;color:#252630">'+escape(completionCode)+'</p><p>Only enter this in your own Proovpulse sign-in screen. Do not share it with anyone.</p>'
    : handoff
      ? '<h1>Check your inbox.</h1><p>Open the sign-in link sent to <strong>'+escape(email)+'</strong>.</p><p id="handoff-status" role="status">If the link opens outside your installed app, it will show an 8-digit completion code. Return here to finish sign-in.</p>'+(error?'<p class="error" role="alert">'+escape(error)+'</p>':'')+'<form id="handoff-form" method="post" action="/auth/handoff/claim" '+(handoff==='verified'?'':'hidden')+'><label for="completion">Completion code</label><input id="completion" name="completion" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{8}" maxlength="8" required placeholder="8-digit code"><button>Finish sign-in</button></form><form method="post" action="/auth/email"><input type="hidden" name="email" value="'+escape(email)+'"><button id="resend-link" class="secondary">Resend sign-in link</button></form><p class="fine">Keep this app open, or return to it after checking your email.</p><a href="/auth/sign-in?new=1">Use another email</a>'
      : !configured
    ? '<h1>Sign-in is being set up.</h1><p>The site owner needs to configure Supabase email authentication before accounts can be created.</p><a href="/">Back to Proovpulse</a>'
    : signOut
      ? '<h1>Sign out?</h1><p>You can sign in again with an email link whenever you need your business.</p><form method="post" action="/auth/sign-out"><button>Sign out</button></form><a href="/app">Keep working</a>'
      : linkSent
        ? '<span class="eyebrow">YOUR WORK. YOUR ACCOUNT.</span><h1>Check your inbox.</h1><p>We sent a sign-in link to <strong>' + escape(email) + '</strong>. Click the link to open your business.</p><p>Open it in the same browser where you requested it. Check your spam folder if needed.</p><form method="post" action="/auth/email"><input type="hidden" name="email" value="' + escape(email) + '"><button>Resend sign-in link</button></form><p class="fine">Your customers don’t need an account.</p><a href="/auth/sign-in">Use another email</a>'
        : '<span class="eyebrow">YOUR WORK. YOUR ACCOUNT.</span><h1>' + (code ? 'Check your inbox.' : 'Welcome to Proovpulse.') + '</h1><p>' + (code ? 'Enter the code sent to <strong>' + escape(email) + '</strong>.' : 'Sign in with Google, an email link, or your password.') + '</p>' + (error ? '<p class="error" role="alert">' + escape(error) + '</p>' : '') + '<form method="post" action="' + (code ? '/auth/verify' : '/auth/email') + '">' + (code ? '<input type="hidden" name="email" value="' + escape(email) + '"><label for="token">Email code</label><input id="token" name="token" type="text" inputmode="numeric" pattern="[0-9]{6,10}" minlength="6" maxlength="10" autocomplete="one-time-code" required autofocus placeholder="Code from your email"><button>Verify & continue</button><button class="secondary" type="submit" formaction="/auth/email" formnovalidate>Send a new code</button>' : '<label for="email">Email address</label><input id="email" name="email" type="email" maxlength="254" required autocomplete="email" value="' + escape(email) + '" placeholder="you@yourbusiness.com"><button>Send me a sign-in link</button>') + '</form>'+accountChoices()+'<p class="fine">Free beta · Your customers don’t need an account.</p><a href="/">Back to Proovpulse</a>';
  return '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="theme-color" content="#e85231"><title>Sign in · Proovpulse</title><link rel="icon" href="/icon.svg"><link rel="manifest" href="/manifest.webmanifest"><link rel="apple-touch-icon" href="/icon-192.png"><meta name="apple-mobile-web-app-capable" content="yes"><style>*{box-sizing:border-box}body{font:16px/1.7 system-ui,sans-serif;background:#f6f6f8;color:#252630;margin:0;padding:35px 20px}main{max-width:480px;margin:7vh auto;background:white;border:1px solid #e1e1e9;border-radius:16px;padding:32px}.brand{font-size:23px;letter-spacing:-1px;font-weight:750;display:flex;align-items:center;gap:9px;margin-bottom:35px}.brand img{height:auto;width:240px;max-width:100%;display:block}.eyebrow{font-size:10px;letter-spacing:1.5px;color:#d14a2c;font-weight:700}h1{font-size:31px;letter-spacing:-1.3px;line-height:1.2;margin:13px 0}p{color:#777985;font-size:15px}strong{overflow-wrap:anywhere}label{display:block;font-size:14px;font-weight:600;margin-top:22px}input{font:inherit;width:100%;border:1px solid #dddde5;border-radius:8px;padding:12px;margin-top:7px}button{font:600 14px system-ui;border:0;border-radius:8px;padding:14px;background:#e85231;color:white;width:100%;margin-top:20px;cursor:pointer}.secondary{background:#f3f3f7;color:#5c5d68;margin-top:10px}.fine{font-size:12px;margin:22px 0}a{font-size:13px;color:#a84630}.error{background:#fff2eb;color:#a6402e;border:1px solid #f0d0c4;border-radius:8px;padding:12px}input:focus-visible,button:focus-visible,a:focus-visible{outline:2px solid #e85231;outline-offset:3px}</style></head><body><main><div class="brand"><img src="/brand-logo.jpg" alt="Proovpulse" width="2466" height="719"></div>' + content + '<nav aria-label="Legal and support" style="display:flex;gap:14px;flex-wrap:wrap;margin-top:25px"><a href="/privacy">Privacy</a><a href="/terms">Terms</a><a href="/support">Support</a></nav></main>'+(handoff?'<script src="/auth/mobile.js" defer></script>':'')+'</body></html>';
}

function accountChoices(){return '<form method="post" action="/auth/google"><button class="secondary">Continue with Google</button></form><p><a href="/auth/password">Sign in with a password</a> · <a href="/auth/sign-up">Create account</a></p><p><a href="/auth/forgot-password">Forgot password?</a></p>';}
function accountForm(screen,email,error,notice){
 const signup=screen==='sign-up',forgot=screen==='forgot-password',reset=screen==='reset-password';
 const title=signup?'Create your account.':forgot?'Forgot your password?':reset?'Choose a new password.':'Sign in with a password.';
 const action=signup?'sign-up':forgot?'forgot-password':reset?'reset-password':'password';
 return '<h1>'+title+'</h1>'+(error?'<p class="error" role="alert">'+escape(error)+'</p>':'')+(notice?'<p role="status">'+escape(notice)+'</p>':'')+'<form method="post" action="/auth/'+action+'">'+(!reset?'<label for="email">Email address</label><input id="email" name="email" type="email" autocomplete="email" required maxlength="254" value="'+escape(email)+'">':'')+(!forgot?'<label for="password">'+(reset?'New password':'Password')+'</label><input id="password" name="password" type="password" autocomplete="'+(signup||reset?'new-password':'current-password')+'" '+(signup||reset?'minlength="12"':'')+' maxlength="128" required>':'')+(reset?'<label for="confirm">Confirm new password</label><input id="confirm" name="confirm" type="password" autocomplete="new-password" minlength="12" maxlength="128" required>':'')+((signup||reset)?'<p class="fine">Use at least 12 characters.</p>':'')+'<button>'+(forgot?'Send reset link':reset?'Save new password':signup?'Create account':'Sign in')+'</button></form><p><a href="/auth/sign-in?new=1">Sign in with an email link</a></p>'+(!reset?accountChoices():'');
}
function recoveryCookie(request,value=''){
 const secure=new URL(request.url).protocol==='https:';
 return (secure?'__Host-pp_recovery':'pp_recovery')+'='+encodeURIComponent(value)+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+(value?'900':'0')+(secure?'; Secure':'');
}
async function resetSession(request,store){
 const id=requestCookies(request)[cookieNames(request).secure?'__Host-pp_recovery':'pp_recovery'];
 if(!store||!id||!/^[a-f0-9]{64}$/.test(id))return null;
 const object=await store.get('auth-flows/reset/'+id),value=object?await object.json():null;
 if(value?.kind!=='password-reset'||!value.session?.access_token||!(Date.parse(value.expiresAt)>Date.now()))return null;
 return {...value,id};
}
async function accountCallback(request,config,factory,scope,store){
 const fail=message=>new Response(authPage({screen:scope==='recovery'?'forgot-password':'password',error:message}),{status:400,headers:pageHeaders});
 if(!config)return fail('Sign-in is not configured.');
 const url=new URL(request.url),pkce=pkceProvider(request,config,factory,null,scope),code=url.searchParams.get('code');
 if(url.searchParams.has('error')||!code||!pkce.hasVerifier())return fail('This link expired or was opened in another browser. Start again in this browser.');
 const result=await pkce.client.auth.exchangeCodeForSession(code);
 const session=result.data?.session;
 if(result.error||!session?.access_token||!session?.refresh_token)return withSessionCookies(fail('This link is invalid or expired. Please start again.'),[pkce.cookie(true)]);
 const checked=await pkce.client.auth.getUser(session.access_token);
 if(checked.error||!userIdentity(checked.data?.user))return fail('We could not verify this account.');
 if(scope==='recovery'){
  if(!store)return fail('Password recovery storage is unavailable. Please try again later.');
  const id=Array.from(crypto.getRandomValues(new Uint8Array(32)),v=>v.toString(16).padStart(2,'0')).join('');
  await store.put('auth-flows/reset/'+id,JSON.stringify({session:{access_token:session.access_token,refresh_token:session.refresh_token},expiresAt:new Date(Date.now()+900000).toISOString(),kind:'password-reset'}));
  return withSessionCookies(redirect('/auth/reset-password'),[pkce.cookie(true),recoveryCookie(request,id)]);
 }
 return withSessionCookies(redirect('/app'),[...sessionCookies(request,session),pkce.cookie(true),clearHandoffCookie(request)]);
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

// The SDK keeps PKCE verifiers in request-local storage. Only verifier entries
// cross requests in a short-lived HttpOnly cookie; sessions never enter it.
function pkceProvider(request, config, factory, saved, scope = 'email') {
  const name = new URL(request.url).protocol === 'https:' ? '__Host-pp_pkce'+(scope==='email'?'':'_'+scope) : 'pp_pkce'+(scope==='email'?'':'_'+scope);
  const raw = requestCookies(request)[name];
  let initial = saved || {};
  try { if (!saved && raw && raw.length <= 4096) initial = JSON.parse(raw); } catch {}
  const storageKey='pp-'+scope;
  const validKey = key => new RegExp('^'+storageKey+'(?:-flow-[a-zA-Z0-9_-]{8,64}|-flows)?-code-verifier$').test(key);
  const entries = new Map(Object.entries(initial && typeof initial === 'object' && !Array.isArray(initial) ? initial : {}).filter(([key, value]) => validKey(key) && typeof value === 'string' && value.length <= 1024).slice(0, 10));
  const storage = {
    getItem: key => entries.get(key) ?? null,
    setItem: (key, value) => { entries.set(key, value); },
    removeItem: key => { entries.delete(key); },
  };
  const client = factory(config.url, config.key, { auth: { flowType: 'pkce', storageKey, storage, persistSession: true, autoRefreshToken: false, detectSessionInUrl: false } });
  return {
    client,
    snapshot: () => Object.fromEntries([...entries].filter(([key])=>validKey(key))),
    hasVerifier: () => [...entries.keys()].some(key => validKey(key) && !key.endsWith('-flows-code-verifier')),
    cookie: (clear = false) => {
      const values = Object.fromEntries([...entries].filter(([key]) => validKey(key)));
      const empty = !Object.keys(values).some(key => !key.endsWith('-flows-code-verifier'));
      const encoded = clear || empty ? '' : encodeURIComponent(JSON.stringify(values));
      if (encoded.length > 3800) throw new Error('Too many pending sign-in attempts');
      return name + '=' + encoded + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + (clear || empty ? '0' : '900') + (new URL(request.url).protocol === 'https:' ? '; Secure' : '');
    },
  };
}

async function emailLinkCallback(request, config, factory, store) {
  const url = new URL(request.url), code = url.searchParams.get('code'), flowId = url.searchParams.get('sb_flow_id');
  const fail = message => new Response(authPage({ error: message }), { status: 400, headers: pageHeaders });
  if (!config) return new Response(authPage({ configured: false }), { status: 503, headers: pageHeaders });
  if (url.searchParams.has('error') || !code || !/^[a-zA-Z0-9_-]{1,2048}$/.test(code)) return fail('This sign-in link is invalid or has expired. Request a new link below.');
  const flowIdFromCookie = handoffCookie(request,requestCookies(request))?.id;
  const handoffId = url.searchParams.get('flow') || flowIdFromCookie;
  if (store && handoffId) {
    const flow = await getHandoff(store,handoffId);
    if (!flow || flow.origin!==url.origin || flow.state!=='pending' || !flow.verifiers) return fail('This sign-in link has expired or was already used. Return to Proovpulse and request a new link.');
    const client=pkceProvider(request,config,factory,flow.verifiers).client;
    const exchanged=await client.auth.exchangeCodeForSession(code,flowId?{flowId}:undefined);
    if(exchanged.error||!exchanged.data.session?.access_token||!exchanged.data.session?.refresh_token)return fail('This sign-in link is invalid or has expired. Request a new link.');
    const checked=await client.auth.getUser(exchanged.data.session.access_token);
    if(checked.error||!userIdentity(checked.data.user)||checked.data.user?.email?.toLowerCase()!==flow.email)return fail('We could not verify this sign-in. Request a new link.');
    const verified=await verifyHandoff(store,flow,exchanged.data.session);
    const owned=await ownedHandoff(request,store,requestCookies(request));
    if(owned?.id===verified.flow.id){const claimed=await claimHandoff(store,verified.flow,'',{sameBrowser:true});if(claimed.session)return withSessionCookies(redirect('/app'),[...sessionCookies(request,claimed.session),clearHandoffCookie(request),pkceProvider(request,config,factory).cookie(true)]);}
    return new Response(authPage({completionCode:verified.code}),{headers:pageHeaders});
  }
  const pkce = pkceProvider(request, config, factory);
  if (!pkce.hasVerifier()) {
    // Reopening a completed callback must not lock out an existing session.
    const session = await ownerSession(request, { SUPABASE_URL: config.url, SUPABASE_PUBLISHABLE_KEY: config.key }, factory);
    if (session.owner) return withSessionCookies(redirect('/app'), session.cookies);
    return withSessionCookies(fail('This sign-in request has expired or its browser cookie is missing. Request a new link below on this page, then open the newest email in the same browser.'), session.cookies);
  }
  if (flowId && !/^[a-zA-Z0-9_-]{8,64}$/.test(flowId)) return fail('This sign-in link is invalid. Request a new link below.');
  const { data, error } = await pkce.client.auth.exchangeCodeForSession(code, flowId ? { flowId } : undefined);
  if (error || !data.session?.access_token || !data.session?.refresh_token) return withSessionCookies(fail('This sign-in link is invalid or has expired. Request a new link below.'), [pkce.cookie()]);
  const checked = await pkce.client.auth.getUser(data.session.access_token);
  if (checked.error || !userIdentity(checked.data.user)) return withSessionCookies(fail('We couldn’t verify your account. Request a new sign-in link below.'), [pkce.cookie(true)]);
  return withSessionCookies(redirect('/app'), [...sessionCookies(request, data.session), pkce.cookie(true)]);
}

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

export async function authenticationRoute(request, env, factory = createClient, store = null) {
  const url = new URL(request.url), path = url.pathname;
  const rootCallback = path === '/' && (url.searchParams.has('code') || url.searchParams.has('error'));
  if (!path.startsWith('/auth/') && !rootCallback) return null;
  const config = authConfiguration(env);
  if(path==='/auth/mobile.js'&&request.method==='GET')return new Response(mobileAuthBrowser,{headers:{'Content-Type':'text/javascript','Cache-Control':'public, max-age=60'}});
  if(path==='/auth/handoff/status'&&request.method==='GET'){
    const existing=config?await ownerSession(request,env,factory):{owner:null,cookies:[]};
    if(existing.owner)return withSessionCookies(Response.json({state:'signed-in'},{headers:{'Cache-Control':'no-store'}}),existing.cookies);
    const flow=store?await ownedHandoff(request,store,requestCookies(request)):null;
    return withSessionCookies(Response.json({state:flow?.state==='pending'?'pending':flow?.state==='verified'?'verified':'expired'},{headers:{'Cache-Control':'private, no-store'}}),existing.cookies);
  }
  const callbackScopes={'/auth/google/callback':'google','/auth/recovery/callback':'recovery','/auth/password/callback':'password'};
  if(callbackScopes[path])return request.method==='GET'?accountCallback(request,config,factory,callbackScopes[path],store):new Response('Method not allowed',{status:405});
  if(request.method==='GET'&&['/auth/password','/auth/sign-up','/auth/forgot-password','/auth/reset-password'].includes(path)){
   const screen=path.slice(6);
   if(screen==='reset-password'){
    const recovery=await resetSession(request,store);
    if(!recovery)return withSessionCookies(new Response(authPage({screen:'forgot-password',error:'Request a fresh reset link to change your password.'}),{status:400,headers:pageHeaders}),[recoveryCookie(request)]);
   }
   return new Response(authPage({screen,configured:!!config}),{headers:pageHeaders});
  }
  // Supabase falls back to Site URL when a redirect path is not allowlisted.
  // Supporting the root callback keeps default email templates working too.
  if (path === '/auth/callback' || rootCallback) {
    if (request.method !== 'GET') return new Response('Method not allowed', { status: 405 });
    return emailLinkCallback(request, config, factory, store);
  }
  if (request.method === 'GET' && path === '/auth/sign-in') {
    const session = config ? await ownerSession(request, env, factory) : { owner: null, cookies: [] };
    if(session.owner)return withSessionCookies(redirect('/app'),session.cookies);
    const flow=store&&!url.searchParams.has('new')?await ownedHandoff(request,store,requestCookies(request)):null;
    return withSessionCookies(new Response(authPage({configured:!!config,email:flow?.email||'',handoff:flow&&['pending','verified'].includes(flow.state)?flow.state:false}),{status:config?200:503,headers:pageHeaders}),session.cookies);
  }
  if (request.method === 'GET' && path === '/auth/sign-out') return new Response(authPage({ signOut: true }), { headers: pageHeaders });
  if (!['/auth/email', '/auth/verify', '/auth/sign-out', '/auth/handoff/claim', '/auth/google', '/auth/password', '/auth/sign-up', '/auth/forgot-password', '/auth/reset-password'].includes(path)) return new Response('Not found', { status: 404 });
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
  const form = new URLSearchParams(raw);
  if(path==='/auth/google'){
   const pkce=pkceProvider(request,config,factory,null,'google');
   const result=await pkce.client.auth.signInWithOAuth({provider:'google',options:{redirectTo:url.origin+'/auth/google/callback',skipBrowserRedirect:true}});
   if(result.error||!result.data?.url)return new Response(authPage({error:'Google sign-in is unavailable. Try email sign-in.'}),{status:400,headers:pageHeaders});
   const destination=new URL(result.data.url);if(destination.origin!==new URL(config.url).origin)return new Response('Invalid provider destination',{status:502});
   return withSessionCookies(redirect(destination.href),[pkce.cookie()]);
  }
  if(path==='/auth/reset-password'){
   const recovery=await resetSession(request,store);
   const reply=(error,status=400)=>new Response(authPage({screen:'reset-password',error}),{status,headers:pageHeaders});
   if(!recovery)return withSessionCookies(new Response(authPage({screen:'forgot-password',error:'Your reset session expired. Request a new link.'}),{status:400,headers:pageHeaders}),[recoveryCookie(request)]);
   const password=form.get('password')||'';
   if(password.length<12||password.length>128||password!==form.get('confirm'))return reply('Use 12–128 characters and make sure both passwords match.');
   const claimKey='auth-flows/reset-claimed/'+recovery.id;
   if(!await store.put(claimKey,JSON.stringify({expiresAt:recovery.expiresAt}),{onlyIf:{etagDoesNotMatch:'*'}}))return reply('This reset link has already been used. Request a new link.');
   const client=provider(config,factory),restored=await client.auth.setSession(recovery.session);
   if(restored.error||!restored.data?.session){await store.delete('auth-flows/reset/'+recovery.id);return reply('Your reset link expired. Request a new link.');}
   const updated=await client.auth.updateUser({password});
   if(updated.error){await store.delete(claimKey);return reply('We could not save that password. Choose a different password or request a fresh reset link.');}
   await store.delete('auth-flows/reset/'+recovery.id);
   // Do not leave a reusable recovery session after the password is changed.
   try{await client.auth.signOut({scope:'global'})}catch{}
   return withSessionCookies(new Response(authPage({screen:'password',notice:'Password updated. Sign in with your new password.'}),{headers:pageHeaders}),[recoveryCookie(request),...sessionCookies(request,null)]);
  }
  if(path==='/auth/handoff/claim'){
    const flow=store?await ownedHandoff(request,store,requestCookies(request)):null;
    if(!flow)return new Response(authPage({error:'This sign-in request has expired. Request a new link.'}),{status:400,headers:pageHeaders});
    const result=await claimHandoff(store,flow,(form.get('completion')||'').trim());
    if(!result.session)return new Response(authPage({email:flow.email,handoff:'verified',error:result.error}),{status:400,headers:pageHeaders});
    const checked=await provider(config,factory).auth.getUser(result.session.access_token);
    if(checked.error||!userIdentity(checked.data.user))return new Response(authPage({error:'We could not finish sign-in. Request a new link.'}),{status:400,headers:pageHeaders});
    return withSessionCookies(redirect('/app'),[...sessionCookies(request,result.session),clearHandoffCookie(request)]);
  }
  const email = (form.get('email') || '').trim().toLowerCase();
  if (!validEmail(email)) return new Response(authPage({ error: 'Enter a valid email address.' }), { status: 400, headers: pageHeaders });
  if(['/auth/password','/auth/sign-up','/auth/forgot-password'].includes(path)){
   const screen=path.slice(6),reply=(error,notice='',status=400)=>new Response(authPage({screen,email,error,notice}),{status,headers:pageHeaders});
   if(screen==='forgot-password'){
    const pkce=pkceProvider(request,config,factory,null,'recovery');
    const result=await pkce.client.auth.resetPasswordForEmail(email,{redirectTo:url.origin+'/auth/recovery/callback'});
    if(result.error?.status===429)return reply('Please wait before requesting another reset link.','',429);
    if(result.error)return reply('Reset email is temporarily unavailable. Please try again later.');
    return withSessionCookies(reply('','If an account exists for this email, you’ll receive a reset link. Open it in this browser, where you requested it.',200),[pkce.cookie()]);
   }
   const password=form.get('password')||'';
   if(!password||password.length>128||(screen==='sign-up'&&password.length<12))return reply('Use a password with '+(screen==='sign-up'?'12–128':'at most 128')+' characters.');
   const pkce=pkceProvider(request,config,factory,null,'password');
   const result=screen==='sign-up'?await pkce.client.auth.signUp({email,password,options:{emailRedirectTo:url.origin+'/auth/password/callback'}}):await pkce.client.auth.signInWithPassword({email,password});
   if(result.error)return reply(result.error.status===429?'Please wait before trying again.':screen==='sign-up'?'We could not create the account. Try email-link sign-in if you already have an account.':'Email or password is incorrect, or the email is not yet confirmed.');
   if(result.data?.session){const checked=await pkce.client.auth.getUser(result.data.session.access_token);if(checked.error||!userIdentity(checked.data?.user))return reply('We could not verify your account.');return withSessionCookies(redirect('/app'),[...sessionCookies(request,result.data.session),clearHandoffCookie(request)]);}
   return withSessionCookies(reply('','Check your email to confirm your account. Open the confirmation link in this browser.',200),[pkce.cookie()]);
  }
  if (path === '/auth/email') {
    const pkce = pkceProvider(request, config, factory);
    const handoff=store?await beginHandoff(request,store,email):null;
    const { error } = await pkce.client.auth.signInWithOtp({ email, options: { shouldCreateUser: true, emailRedirectTo: url.origin + '/auth/callback'+(handoff?'?flow='+handoff.flow.id:'') } });
    if(handoff&&!error)await saveHandoff(store,{...handoff.flow,verifiers:pkce.snapshot()});
    if(handoff&&error)await store.delete('auth-flows/'+handoff.flow.id);
    const response = new Response(authPage({ email, handoff:handoff&&!error?'pending':false, linkSent: !error, error: error ? (error.status === 429 ? 'Please wait a moment before requesting another link.' : 'We couldn’t send a sign-in link. Please try again or contact the site owner.') : '' }), { status: error ? (error.status === 429 ? 429 : 400) : 200, headers: pageHeaders });
    return error ? response : withSessionCookies(response, [pkce.cookie(),...(handoff?[handoff.cookie]:[])]);
  }
  const token = (form.get('token') || '').trim();
  if (!/^[0-9]{6,10}$/.test(token)) return new Response(authPage({ email, code: true, error: 'Enter the code from your email.' }), { status: 400, headers: pageHeaders });
  const { data, error } = await provider(config, factory).auth.verifyOtp({ email, token, type: 'email' });
  if (error || !data.session?.access_token || !data.session?.refresh_token || !userIdentity(data.user || data.session?.user)) return new Response(authPage({ email, code: true, error: 'That code is invalid or has expired. Try again or request a new one.' }), { status: 400, headers: pageHeaders });
  return withSessionCookies(redirect('/app'), sessionCookies(request, data.session));
}
