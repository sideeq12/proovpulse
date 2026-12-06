import test from 'node:test';
import assert from 'node:assert/strict';
import {createClient} from '@supabase/supabase-js';
import {createWorkersHandler} from '../cloudflare/index.mjs';

function fixture() {
  const origin='https://worker.example',env={SUPABASE_URL:'https://project.supabase.co',SUPABASE_PUBLISHABLE_KEY:'public-test'};
  const user={id:'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',email:'owner@example.test',role:'authenticated',user_metadata:{},app_metadata:{provider:'email'}};
  const jwtPart=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
  const access=jwtPart({alg:'HS256',typ:'JWT'})+'.'+jwtPart({sub:user.id,exp:Math.floor(Date.now()/1000)+3600})+'.signature';
  const pending=new Map(),calls=[];let failSend=false;
  const fetch=async(input,init)=>{
    const url=new URL(typeof input==='string'?input:input.url),body=init?.body?JSON.parse(init.body):{};
    calls.push({path:url.pathname,body});
    if(url.pathname.endsWith('/otp')) {
      if(failSend)return Response.json({msg:'rate limited'},{status:429});
      assert.equal(body.code_challenge_method,'s256');assert.ok(body.code_challenge);
      const redirect=new URL(url.searchParams.get('redirect_to'));
      assert.equal(redirect.origin,origin);assert.equal(redirect.pathname,'/auth/callback');
      const code='code-'+pending.size;
      pending.set(code,{challenge:body.code_challenge,flow:redirect.searchParams.get('sb_flow_id'),used:false});
      return Response.json({});
    }
    if(url.pathname.endsWith('/token')) {
      const item=pending.get(body.auth_code);
      const digest=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(body.code_verifier))).toString('base64url');
      if(!item||item.used||item.challenge!==digest)return Response.json({error:'invalid_grant',error_description:'Invalid code'},{status:400});
      item.used=true;return Response.json({access_token:access,refresh_token:'refresh',expires_in:3600,token_type:'bearer',user});
    }
    if(url.pathname.endsWith('/user'))return Response.json(user);
    throw new Error('Unexpected provider route');
  };
  const handler=createWorkersHandler({createSupabaseClient:(url,key,settings)=>createClient(url,key,{...settings,global:{fetch}})});
  const call=(path,options={})=>handler.fetch(new Request(origin+path,{method:options.body?'POST':'GET',headers:{Origin:options.origin||origin,...(options.cookie?{Cookie:options.cookie}:{}),'Content-Type':'application/x-www-form-urlencoded'},...(options.body?{body:options.body}:{})}),env,{});
  const start=()=>call('/auth/email',{body:'email=owner%40example.test'});
  const cookie=response=>response.headers.getSetCookie().find(s=>s.startsWith('__Host-pp_pkce='))?.split(';')[0];
  const callback=(code='code-0',path='/auth/callback')=>path+'?code='+code+(pending.get(code)?.flow?'&sb_flow_id='+pending.get(code).flow:'');
  return {call,start,cookie,callback,pending,calls,setFailSend:()=>{failSend=true;}};
}

test('default Supabase email links use PKCE, verify the user, and establish HttpOnly owner cookies',async()=>{
  const f=fixture(),sent=await f.start();assert.equal(sent.status,200);
  const html=await sent.text();assert.match(html,/We sent a sign-in link/);assert.doesNotMatch(html,/Enter the code|name="token"/);
  const pkce=f.cookie(sent);assert.ok(pkce);assert.ok(!pkce.includes('refresh'));assert.match(sent.headers.getSetCookie()[0],/HttpOnly; SameSite=Lax/);assert.match(sent.headers.getSetCookie()[0],/Secure/);
  const result=await f.call(f.callback(),{cookie:pkce});assert.equal(result.status,303);assert.equal(result.headers.get('Location'),'/app');
  const cookies=result.headers.getSetCookie();assert.ok(cookies.some(c=>c.startsWith('__Host-pp_access=')));assert.ok(cookies.some(c=>c.startsWith('__Host-pp_refresh=')));assert.ok(cookies.some(c=>c.startsWith('__Host-pp_pkce=')&&c.includes('Max-Age=0')));
  const sessionCookie=cookies.filter(c=>!c.startsWith('__Host-pp_pkce')).map(c=>c.split(';')[0]).join('; ');
  const session=await f.call('/api/session',{cookie:sessionCookie});assert.equal(session.status,200);assert.equal((await session.json()).user.email,'owner@example.test');
  assert.equal(result.headers.get('Cache-Control'),'private, no-store');
});

test('root Site URL fallback handles a link when Supabase does not allowlist the callback path',async()=>{
  const f=fixture(),sent=await f.start();
  const result=await f.call('/?code=code-0&next=https://evil.example',{cookie:f.cookie(sent)});
  assert.equal(result.status,303);assert.equal(result.headers.get('Location'),'/app');
});

test('links from another browser, another pending flow, expired links and replays cannot establish a session',async()=>{
  const f=fixture(),sent=await f.start(),cookie=f.cookie(sent);
  const missing=await f.call(f.callback());assert.equal(missing.status,400);assert.match(await missing.text(),/same browser/);assert.ok(!missing.headers.has('Set-Cookie'));
  const badFlow=await f.call('/auth/callback?code=code-0&sb_flow_id=unrelatedflow',{cookie});assert.equal(badFlow.status,400);assert.ok(!badFlow.headers.getSetCookie().some(c=>c.startsWith('__Host-pp_access=')));
  const expired=await f.call('/auth/callback?code=expired-code',{cookie});assert.equal(expired.status,400);assert.match(await expired.text(),/expired/);
  assert.equal((await f.call(f.callback(),{cookie})).status,303);
  const replay=await f.call(f.callback(),{cookie});assert.equal(replay.status,400);assert.ok(!replay.headers.getSetCookie().some(c=>c.startsWith('__Host-pp_access=')));
});

test('email link requests retain CSRF protection and provider errors do not claim a link was sent',async()=>{
  const f=fixture();
  assert.equal((await f.call('/auth/email',{body:'email=owner%40example.test',origin:'https://evil.example'})).status,403);assert.equal(f.calls.length,0);
  f.setFailSend();const failed=await f.start();assert.equal(failed.status,429);assert.match(await failed.text(),/wait a moment/);assert.ok(!failed.headers.has('Set-Cookie'));
  const error=await f.call('/auth/callback?error=access_denied&error_description=secret');assert.equal(error.status,400);assert.doesNotMatch(await error.text(),/error_description|secret/);
});

test('completed callback pages and sign-in forms reuse a valid owner session without needing the old PKCE cookie',async()=>{
  const f=fixture(),sent=await f.start(),verified=await f.call(f.callback(),{cookie:f.cookie(sent)});
  const cookie=verified.headers.getSetCookie().filter(c=>!c.startsWith('__Host-pp_pkce')).map(c=>c.split(';')[0]).join('; ');
  const tokenExchanges=f.calls.filter(c=>c.path.endsWith('/token')).length;
  for(const path of [f.callback(),'/auth/sign-in']){
    const response=await f.call(path,{cookie});assert.equal(response.status,303);assert.equal(response.headers.get('Location'),'/app');
  }
  assert.equal(f.calls.filter(c=>c.path.endsWith('/token')).length,tokenExchanges);
});
