import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { createNetlifyHandler } from '../netlify/lib/runtime.mjs';
import { blobBucket, netlifyBucket } from '../netlify/lib/storage.mjs';

function memoryStore() {
  const records = new Map();
  return {
    records,
    async get(key) { return records.get(key) ?? null; },
    async getMetadata(key) { return records.has(key) ? { etag: 'etag' } : null; },
    async set(key, value, options = {}) {
      if (options.onlyIfNew && records.has(key)) return { modified: false };
      records.set(key, value); return { modified: true, etag: 'etag' };
    },
    async delete(key) { records.delete(key); },
    async list({ prefix = '' } = {}) { return { blobs: [...records.keys()].filter(k => k.startsWith(prefix)).map(key => ({ key })) }; },
  };
}
const settings = { SUPABASE_URL: 'https://test-project.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'public-test-key' };
function fixture() {
  const store = memoryStore(), calls = [];
  let validUser = { id: 'owner-1', email: 'owner@example.test', user_metadata: { full_name: 'Test Owner' } };
  const auth = {
    async signInWithOtp(value) { calls.push(['send', value]); return { error: null }; },
    async verifyOtp(value) {
      calls.push(['verify', value]);
      return value.token === '123456' ? { data: { user: validUser, session: { user: validUser, access_token: 'valid-access', refresh_token: 'valid-refresh', expires_in: 3600 } }, error: null } : { data: {}, error: { status: 400 } };
    },
    async getUser(token) { calls.push(['user', token]); return token === 'valid-access' ? { data: { user: validUser }, error: null } : { data: { user: null }, error: { status: 401 } }; },
    async refreshSession({ refresh_token }) { calls.push(['refresh', refresh_token]); return refresh_token === 'valid-refresh' ? { data: { session: { access_token: 'valid-access', refresh_token: 'rotated-refresh', expires_in: 3600 } }, error: null } : { data: { session: null }, error: { status: 401 } }; },
    admin: { async signOut(token, scope) { calls.push(['logout', token, scope]); return { error: null }; } },
  };
  const factory = () => ({ auth });
  const handler = createNetlifyHandler({ env: settings, createSupabaseClient: factory, bucketFactory: () => blobBucket(store) });
  const call = (path, { method = 'GET', body, cookie, origin = 'https://example.test', extraHeaders = {} } = {}) => handler(new Request('https://example.test' + path, {
    method, headers: { Origin: origin, ...(body ? { 'Content-Type': typeof body === 'string' ? 'application/x-www-form-urlencoded' : 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}), ...extraHeaders },
    ...(body ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}),
  }));
  return { handler, call, calls, store, setUser: user => validUser = user };
}
const sessionCookie = '__Host-pp_access=valid-access; __Host-pp_refresh=valid-refresh';

test('Netlify serves public pages but ignores forged native identity headers and old bearer keys', async () => {
  const { call } = fixture();
  assert.equal((await call('/')).status, 200);
  const spoofed = await call('/api/workspace', { extraHeaders: { 'oai-authenticated-user-id': 'owner-1', 'oai-authenticated-user-email': 'owner@example.test', Authorization: 'Bearer ' + 'a'.repeat(64) } });
  assert.equal(spoofed.status, 401);
  const protectedPage = await call('/app'); assert.equal(protectedPage.status, 302); assert.equal(protectedPage.headers.get('Location'), '/auth/sign-in');
  const legacy = await call('/signin-with-chatgpt?return_to=https://evil.example');assert.equal(legacy.headers.get('Location'), '/auth/sign-in');
});

test('email-code sign-in validates origin and code before issuing protected session cookies', async () => {
  const { call, calls } = fixture();
  const signIn = await call('/auth/sign-in');
  assert.equal(signIn.status, 200);
  // Preserve Origin on same-site form POSTs so the CSRF check accepts them.
  assert.equal(signIn.headers.get('Referrer-Policy'), 'same-origin');
  assert.equal((await call('/auth/email', { method: 'POST', body: 'email=owner%40example.test', origin: 'null' })).status, 403);
  assert.equal((await call('/auth/email', { method: 'POST', body: 'email=owner%40example.test', origin: 'https://evil.example' })).status, 403);
  assert.equal((await call('/auth/email', { method: 'POST', body: 'email=bad' })).status, 400);
  const sent = await call('/auth/email', { method: 'POST', body: 'email=owner%40example.test' });
  assert.equal(sent.status, 200); assert.match(await sent.text(), /Check your inbox/);
  const invalid = await call('/auth/verify', { method: 'POST', body: 'email=owner%40example.test&token=000000' }); assert.equal(invalid.status, 400);assert.equal(invalid.headers.get('Set-Cookie'), null);
  const verified = await call('/auth/verify', { method: 'POST', body: 'email=owner%40example.test&token=123456' });
  assert.equal(verified.status, 303); assert.equal(verified.headers.get('Location'), '/app');
  const cookies = verified.headers.getSetCookie();assert.equal(cookies.length, 2);
  for (const cookie of cookies) { assert.match(cookie, /HttpOnly/);assert.match(cookie, /SameSite=Lax/);assert.match(cookie, /Secure/);assert.match(cookie, /Path=\//); }
  assert.deepEqual(calls.find(([type]) => type === 'send')[1], { email: 'owner@example.test', options: { shouldCreateUser: true, emailRedirectTo: 'https://example.test/auth/callback' } });
  const user = await (await call('/api/session', { cookie: sessionCookie })).json();assert.equal(user.user.email, 'owner@example.test');
});

test('expired sessions refresh through Supabase; invalid sessions do not become owners', async () => {
  const { call } = fixture();
  const refreshed = await call('/api/session', { cookie: '__Host-pp_access=expired; __Host-pp_refresh=valid-refresh' });
  assert.equal(refreshed.status, 200);assert.ok(refreshed.headers.getSetCookie().some(c => c.includes('rotated-refresh')));
  const invalid = await call('/api/workspace', { cookie: '__Host-pp_access=forged; __Host-pp_refresh=forged' });assert.equal(invalid.status, 401);assert.ok(invalid.headers.getSetCookie().every(c => c.includes('Max-Age=0')));
});

test('logout is POST-only, origin checked, revokes the session, and clears cookies', async () => {
  const { call, calls } = fixture();
  const confirm = await call('/auth/sign-out', { cookie: sessionCookie });assert.equal(confirm.status, 200);assert.equal(confirm.headers.get('Set-Cookie'), null);
  assert.equal((await call('/auth/sign-out', { method: 'POST', cookie: sessionCookie, origin: 'https://evil.example' })).status, 403);
  const logout = await call('/auth/sign-out', { method: 'POST', cookie: sessionCookie });assert.equal(logout.status, 303);assert.equal(logout.headers.get('Location'), '/');assert.equal(logout.headers.getSetCookie().length, 2);assert.ok(logout.headers.getSetCookie().every(c => c.includes('Max-Age=0')));assert.ok(calls.some(c => c[0] === 'logout' && c[1] === 'valid-access' && c[2] === 'local'));
});

test('Netlify supports the full job workflow without putting image bytes in workspace or public JSON', async () => {
  const { call, store, setUser } = fixture();
  assert.equal((await call('/api/profile', { method: 'PUT', body: { name: 'Netlify Owner' }, cookie: sessionCookie })).status, 200);
  const photo = 'data:image/jpeg;base64,AAA=';
  const card = await (await call('/api/cards', { method: 'POST', body: { title: 'Driveway', before: photo, after: photo }, cookie: sessionCookie })).json();
  assert.equal(card.before, '/media/' + card.id + '/before.jpg');
  assert.equal((await call(card.before)).status, 200);
  const workspace = await (await call('/api/workspace', { cookie: sessionCookie })).text();assert.ok(!workspace.includes('base64'));assert.ok(workspace.length < 5000);
  const publicCard = await (await call('/api/public/' + card.id)).text();assert.ok(!publicCard.includes('base64'));assert.ok(!publicCard.includes('workspace'));
  assert.equal((await call('/api/public/' + card.id + '/feedback', { method: 'POST', body: { message: 'Thank you!' } })).status, 200);
  setUser({ id: 'owner-2', email: 'other@example.test' });assert.equal((await (await call('/api/workspace', { cookie: sessionCookie })).json()).cards.length, 0);
  assert.equal((await call('/api/cards/' + card.id, { method: 'DELETE', cookie: sessionCookie })).status, 404);
  setUser({ id: 'owner-1', email: 'owner@example.test' });assert.equal((await call('/api/cards/' + card.id, { method: 'DELETE', cookie: sessionCookie })).status, 200);assert.equal((await call(card.before)).status, 404);assert.equal(store.records.has('images/' + card.id + '/before'), false);
});

test('Blobs conditional ownership writes have exactly one winner and listings contain no image bytes', async () => {
  const store = memoryStore(), bucket = blobBucket(store);
  const writes = await Promise.all([bucket.put('owner-claim', '{"owner":"one"}', { onlyIf: { etagDoesNotMatch: '*' } }), bucket.put('owner-claim', '{"owner":"two"}', { onlyIf: { etagDoesNotMatch: '*' } })]);
  assert.equal(writes.filter(Boolean).length, 1);
  assert.deepEqual(await (await bucket.get('owner-claim')).json(), { owner: 'one' });
  assert.equal((await bucket.list({ prefix: 'owner-' })).objects[0].key, 'owner-claim');
  assert.ok(await bucket.head('owner-claim'));await bucket.delete('owner-claim');assert.equal(await bucket.head('owner-claim'), null);
});

test('deploy previews use an isolated store rather than the production store', () => {
  const calls = [], store = memoryStore(), factories = { getStore: o => { calls.push(['production', o]);return store; }, getDeployStore: o => { calls.push(['preview', o]);return store; } };
  netlifyBucket({ deploy: { context: 'production' } }, {}, factories);
  netlifyBucket({ deploy: { context: 'deploy-preview' } }, {}, factories);
  assert.deepEqual(calls.map(c => c[0]), ['production', 'preview']);assert.ok(calls.every(c => c[1].consistency === 'strong'));
});

test('missing auth configuration is explicit and does not prevent the landing page from deploying', async () => {
  const handler = createNetlifyHandler({ env: {}, bucketFactory: () => { throw Error('unused'); } });
  assert.equal((await handler(new Request('https://example.test/'))).status, 200);
  const login = await handler(new Request('https://example.test/auth/sign-in'));assert.equal(login.status, 503);assert.match(await login.text(), /being set up/);
});

test('authentication-provider outages fail closed without erasing a recoverable session', async t => {
  const logs=[];t.mock.method(console,'error',(...args)=>logs.push(args));
  const store = memoryStore();
  const handler = createNetlifyHandler({ env: settings, bucketFactory: () => blobBucket(store), createSupabaseClient: () => ({ auth: { getUser: async () => ({ data: { user: null }, error: { status: 503 } }) } }) });
  const result = await handler(new Request('https://example.test/api/workspace', { headers: { Cookie: sessionCookie } }));
  assert.equal(result.status, 503);assert.equal(result.headers.get('Set-Cookie'), null);assert.equal(store.records.size, 0);assert.ok(!JSON.stringify(logs).includes('valid-access'));
});

test('retired Netlify sign-in routes redirect to Workers before sending any email',async()=>{
  let calls=0;
  const handler=createNetlifyHandler({createSupabaseClient:()=>{calls++;throw new Error('Provider must not be called');},bucketFactory:()=>{throw new Error('Storage must not be used');}});
  for(const [path,method,body] of [['/auth/sign-in','GET'],['/auth/email','POST','email=owner%40example.test'],['/?code=secret','GET'],['/auth/callback?code=secret','GET']]){
    const response=await handler(new Request('https://proovpulse.netlify.app'+path,{method,...(body?{body}:{})}));
    assert.equal(response.status,303);assert.equal(response.headers.get('Location'),'https://proovpulse.fastbraeen.workers.dev/auth/sign-in');assert.equal(response.headers.get('Set-Cookie'),null);
  }
  assert.equal(calls,0);
  const publicLink=await handler(new Request('https://proovpulse.netlify.app/p/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'));
  assert.equal(publicLink.status,308);assert.equal(publicLink.headers.get('Location'),'https://proovpulse.fastbraeen.workers.dev/p/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
});

test('an expired access cookie is refreshed when returning to a completed email callback',async()=>{
  const {call}=fixture();
  const response=await call('/auth/callback?code=old-completed-code',{cookie:'__Host-pp_access=expired; __Host-pp_refresh=valid-refresh'});
  assert.equal(response.status,303);assert.equal(response.headers.get('Location'),'/app');
  assert.ok(response.headers.getSetCookie().some(cookie=>cookie.includes('rotated-refresh')));
});
