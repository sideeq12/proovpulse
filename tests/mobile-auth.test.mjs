import test from 'node:test';import assert from 'node:assert/strict';import {createClient} from '@supabase/supabase-js';import {createWorkersHandler} from '../cloudflare/index.mjs';
function fixture(){
 const records=new Map(),pending=new Map(),origin='https://worker.example';
 const bucket={async get(k){return records.has(k)?{json:async()=>JSON.parse(records.get(k))}:null;},async put(k,v,opts={}){if(opts.onlyIf&&records.has(k))return null;records.set(k,v);return {key:k};},async delete(k){records.delete(k);}};
 const user={id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',email:'owner@example.test',user_metadata:{},app_metadata:{provider:'email'}};
 const part=v=>Buffer.from(JSON.stringify(v)).toString('base64url');const token=part({alg:'HS256'})+'.'+part({sub:user.id,exp:Math.floor(Date.now()/1000)+3600})+'.signature';
 const providerFetch=async(input,init)=>{const url=new URL(typeof input==='string'?input:input.url),body=init?.body?JSON.parse(init.body):{};
 if(url.pathname.endsWith('/otp')){const code='code-'+pending.size;pending.set(code,{challenge:body.code_challenge,url:new URL(url.searchParams.get('redirect_to')),used:false});return Response.json({});}
 if(url.pathname.endsWith('/token')){const p=pending.get(body.auth_code);const digest=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(body.code_verifier))).toString('base64url');if(!p||p.used||digest!==p.challenge)return Response.json({error:'invalid_grant'},{status:400});p.used=true;return Response.json({access_token:token,refresh_token:'private-refresh',expires_in:3600,token_type:'bearer',user});}
 if(url.pathname.endsWith('/user'))return Response.json(user);throw new Error('Unexpected provider request');};
 const handler=createWorkersHandler({bucketFactory:()=>bucket,createSupabaseClient:(url,key,opts)=>createClient(url,key,{...opts,global:{fetch:providerFetch}})});
 const env={SUPABASE_URL:'https://test.supabase.co',SUPABASE_PUBLISHABLE_KEY:'public',SUPABASE_SERVICE_ROLE_KEY:'private-test'};
 const call=(path,cookie,body,from=origin)=>handler.fetch(new Request(origin+path,{method:body?'POST':'GET',headers:{Origin:from,...(cookie?{Cookie:cookie}:{}),'Content-Type':'application/x-www-form-urlencoded'},...(body?{body}:{})}),env,{});
 const cookies=response=>response.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
 const start=async(cookie)=>{const response=await call('/auth/email',cookie,'email=owner%40example.test');assert.equal(response.status,200);return {cookie:cookies(response),response};};
 const callback=code=>{const url=new URL(pending.get(code).url);url.searchParams.set('code',code);return url.pathname+url.search;};
 return {records,call,start,callback,cookies,pending};
}

test('email opened outside the PWA requires a completion code and only the original app can claim the session',async()=>{
 const f=fixture(),app=await f.start();assert.match(await app.response.text(),/handoff-status/);
 assert.equal((await(await f.call('/auth/handoff/status',app.cookie)).json()).state,'pending');
 const verified=await f.call(f.callback('code-0'));assert.equal(verified.status,200);assert.equal(verified.headers.has('Set-Cookie'),false);
 const html=await verified.text(),code=html.match(/>([0-9]{8})<\/p>/)?.[1];assert.ok(code);assert.match(html,/Switch back to the Proovpulse app/);
 const status=await(await f.call('/auth/handoff/status',app.cookie)).json();assert.deepEqual(status,{state:'verified'});assert.ok(!JSON.stringify(status).includes('private-refresh'));
 const stranger=await f.call('/auth/handoff/claim',undefined,'completion='+code);assert.equal(stranger.status,400);
 const csrf=await f.call('/auth/handoff/claim',app.cookie,'completion='+code,'https://evil.example');assert.equal(csrf.status,403);
 const result=await f.call('/auth/handoff/claim',app.cookie,'completion='+code);assert.equal(result.status,303);assert.equal(result.headers.get('Location'),'/app');
 assert.equal((await f.call('/api/session',f.cookies(result))).status,200);
 const replay=await f.call('/auth/handoff/claim',app.cookie,'completion='+code);assert.equal(replay.status,400);assert.ok(!replay.headers.getSetCookie().some(c=>c.startsWith('__Host-pp_access=')));
 assert.ok(![...f.records.values()].some(raw=>raw.includes('private-refresh')));
});

test('normal browser email links complete immediately and a closed app can recover its pending screen',async()=>{
 const f=fixture(),app=await f.start();const resumed=await f.call('/auth/sign-in',app.cookie);assert.match(await resumed.text(),/handoff-status/);
 const result=await f.call(f.callback('code-0'),app.cookie);assert.equal(result.status,303);assert.equal(result.headers.get('Location'),'/app');
 assert.equal((await(await f.call('/auth/handoff/status',f.cookies(result))).json()).state,'signed-in');
});

test('another pending flow cookie cannot approve the emailed flow and wrong completion guesses are bounded',async()=>{
 const f=fixture(),first=await f.start(),second=await f.start(first.cookie);
 const verified=await f.call(f.callback('code-0'),second.cookie);assert.equal(verified.status,200);assert.equal(verified.headers.has('Set-Cookie'),false);
 const code=(await verified.text()).match(/>([0-9]{8})<\/p>/)[1];
 assert.equal((await f.call('/auth/handoff/claim',second.cookie,'completion='+code)).status,400);
 const wrong=code==='00000000'?'11111111':'00000000';for(let i=0;i<5;i++)assert.equal((await f.call('/auth/handoff/claim',first.cookie,'completion='+wrong)).status,400);
 const blocked=await f.call('/auth/handoff/claim',first.cookie,'completion='+code);assert.equal(blocked.status,400);
 assert.ok(![...f.records.values()].some(raw=>raw.includes('private-refresh')));
});

test('expired mobile sign-in requests cannot release credentials',async()=>{
 const f=fixture(),app=await f.start();for(const [key,raw] of f.records){const value=JSON.parse(raw);value.expiresAt='2000-01-01T00:00:00.000Z';f.records.set(key,JSON.stringify(value));}
 assert.equal((await f.call(f.callback('code-0'))).status,400);assert.equal((await(await f.call('/auth/handoff/status',app.cookie)).json()).state,'expired');
});
