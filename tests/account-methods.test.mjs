import test from 'node:test';
import assert from 'node:assert/strict';
import {createClient} from '@supabase/supabase-js';
import {authenticationRoute} from '../server/auth.mjs';
function fixture(){
 const origin='https://proovpulse.com',records=new Map(),requests=[],pending=new Map();let changed=0;
 const user={id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',email:'owner@example.test',user_metadata:{}};
 const part=v=>Buffer.from(JSON.stringify(v)).toString('base64url');
 const access=part({alg:'HS256'})+'.'+part({sub:user.id,exp:Math.floor(Date.now()/1000)+3600})+'.c2lnbmF0dXJl';
 const session={access_token:access,refresh_token:'test-private-refresh',expires_in:3600,token_type:'bearer',user};
 const fetcher=async(input,init={})=>{
  const url=new URL(typeof input==='string'?input:input.url),body=init.body?JSON.parse(init.body):{};requests.push({url,body,method:init.method});
  if(url.pathname.endsWith('/recover')||url.pathname.endsWith('/signup')){pending.set('email-code',{challenge:body.code_challenge,redirect:url.searchParams.get('redirect_to')});return Response.json({user});}
  if(url.pathname.endsWith('/token')){
   if(url.searchParams.get('grant_type')==='password')return body.password==='valid-password-123'?Response.json(session):Response.json({msg:'Invalid credentials'},{status:400});
   const entry=pending.get(body.auth_code),digest=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(body.code_verifier))).toString('base64url');
   if(!entry||entry.challenge!==digest)return Response.json({msg:'Bad code verifier'},{status:400});pending.delete(body.auth_code);return Response.json(session);
  }
  if(url.pathname.endsWith('/user')){if(init.method==='PUT')changed++;return Response.json(user);}
  if(url.pathname.endsWith('/logout'))return new Response(null,{status:204});
  throw Error('Unexpected provider request '+url.pathname);
 };
 const factory=(url,key,opts)=>createClient(url,key,{...opts,global:{fetch:fetcher}});
 const store={async get(k){return records.has(k)?{json:async()=>JSON.parse(records.get(k))}:null},async put(k,v,o={}){if(o.onlyIf&&records.has(k))return null;records.set(k,v);return {key:k}},async delete(k){records.delete(k)}};
 const env={SUPABASE_URL:'https://test.supabase.co',SUPABASE_PUBLISHABLE_KEY:'public'};
 const call=(path,{body,cookie,from=origin}={})=>authenticationRoute(new Request(origin+path,{method:body===undefined?'GET':'POST',headers:{Origin:from,'Content-Type':'application/x-www-form-urlencoded',...(cookie?{Cookie:cookie}:{})},...(body===undefined?{}:{body})}),env,factory,store);
 const cookies=r=>r.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
 return {call,cookies,pending,requests,records,get changed(){return changed}};
}
const form=(data)=>new URLSearchParams(data).toString();
test('all account options render and credential submissions reject cross-origin requests',async()=>{
 const f=fixture(),html=await(await f.call('/auth/sign-in')).text();for(const path of ['google','password','sign-up','forgot-password'])assert.ok(html.includes('/auth/'+path));
 for(const path of ['google','password','sign-up','forgot-password','reset-password'])assert.equal((await f.call('/auth/'+path,{body:'email=x',from:'https://evil.test'})).status,403);
 assert.equal(f.requests.length,0);
});
test('password login verifies provider identity and issues only HttpOnly owner cookies',async()=>{
 const f=fixture();assert.equal((await f.call('/auth/password',{body:form({email:'owner@example.test',password:'wrong'})})).status,400);
 const r=await f.call('/auth/password',{body:form({email:'owner@example.test',password:'valid-password-123'})});assert.equal(r.status,303);assert.equal(r.headers.get('Location'),'/app');assert.ok(r.headers.getSetCookie().some(c=>c.startsWith('__Host-pp_access=')&&c.includes('HttpOnly')&&c.includes('Secure')));
});
test('Google OAuth uses isolated PKCE and rejects missing or mismatched callback cookies',async()=>{
 const f=fixture(),start=await f.call('/auth/google',{body:''});assert.equal(start.status,303);
 const url=new URL(start.headers.get('Location'));assert.equal(url.searchParams.get('provider'),'google');assert.equal(url.searchParams.get('redirect_to'),'https://proovpulse.com/auth/google/callback');assert.ok(url.searchParams.get('code_challenge'));
 f.pending.set('google-code',{challenge:url.searchParams.get('code_challenge')});
 assert.equal((await f.call('/auth/google/callback?code=google-code')).status,400);
 assert.equal((await f.call('/auth/google/callback?error=access_denied',{cookie:f.cookies(start)})).status,400);
 const result=await f.call('/auth/google/callback?code=google-code',{cookie:f.cookies(start)});assert.equal(result.status,303);assert.equal(result.headers.get('Location'),'/app');
 assert.ok(result.headers.getSetCookie().some(c=>c.startsWith('__Host-pp_access=')));
});
test('password signup confirms email through its own PKCE callback',async()=>{
 const f=fixture();assert.equal((await f.call('/auth/sign-up',{body:form({email:'owner@example.test',password:'short'})})).status,400);
 const start=await f.call('/auth/sign-up',{body:form({email:'owner@example.test',password:'valid-password-123'})});assert.equal(start.status,200);assert.match(await start.text(),/Check your email to confirm/);
 assert.equal(f.pending.get('email-code').redirect,'https://proovpulse.com/auth/password/callback');
 const r=await f.call('/auth/password/callback?code=email-code',{cookie:f.cookies(start)});assert.equal(r.status,303);
});
test('recovery requires the initiating browser, grants no owner access, and cannot reset twice',async()=>{
 const f=fixture(),start=await f.call('/auth/forgot-password',{body:'email=owner%40example.test'});assert.equal(start.status,200);assert.match(await start.text(),/If an account exists/);
 assert.equal(f.pending.get('email-code').redirect,'https://proovpulse.com/auth/recovery/callback');
 assert.equal((await f.call('/auth/recovery/callback?code=email-code')).status,400);
 const verified=await f.call('/auth/recovery/callback?code=email-code',{cookie:f.cookies(start)});assert.equal(verified.status,303);assert.equal(verified.headers.get('Location'),'/auth/reset-password');
 assert.ok(!verified.headers.getSetCookie().some(c=>c.startsWith('__Host-pp_access=')));assert.ok(!f.cookies(verified).includes('test-private-refresh'));
 const cookie=f.cookies(verified);assert.equal((await f.call('/auth/reset-password',{cookie})).status,200);
 const resetBody=form({password:'new-valid-password-123',confirm:'new-valid-password-123'});
 assert.equal((await f.call('/auth/reset-password',{body:resetBody})).status,400);
 assert.equal((await f.call('/auth/reset-password',{cookie,body:form({password:'short',confirm:'short'})})).status,400);assert.equal(f.changed,0);
 const changed=await f.call('/auth/reset-password',{cookie,body:resetBody});const changedHtml=await changed.text();assert.equal(changed.status,200,changedHtml);assert.match(changedHtml,/Password updated/);assert.equal(f.changed,1);
 assert.equal((await f.call('/auth/reset-password',{cookie,body:resetBody})).status,400);assert.equal(f.changed,1);
 assert.ok(![...f.records.values()].some(v=>v.includes('test-private-refresh')));
 assert.ok(f.requests.some(r=>r.url.pathname.endsWith('/logout')&&r.url.searchParams.get('scope')==='global'));
});
test('expired recovery grants cannot show the form or update a password',async()=>{
 const f=fixture(),start=await f.call('/auth/forgot-password',{body:'email=owner%40example.test'}),verified=await f.call('/auth/recovery/callback?code=email-code',{cookie:f.cookies(start)});
 for(const [key,raw]of f.records){const v=JSON.parse(raw);v.expiresAt='2000-01-01T00:00:00Z';f.records.set(key,JSON.stringify(v));}
 assert.equal((await f.call('/auth/reset-password',{cookie:f.cookies(verified)})).status,400);assert.equal(f.changed,0);
});
test('concurrent reset submissions have only one winner',async()=>{
 const f=fixture(),start=await f.call('/auth/forgot-password',{body:'email=owner%40example.test'}),verified=await f.call('/auth/recovery/callback?code=email-code',{cookie:f.cookies(start)});
 const request={cookie:f.cookies(verified),body:form({password:'new-valid-password-123',confirm:'new-valid-password-123'})};
 const results=await Promise.all([f.call('/auth/reset-password',request),f.call('/auth/reset-password',request)]);
 assert.deepEqual(results.map(r=>r.status).sort(),[200,400]);assert.equal(f.changed,1);
});
