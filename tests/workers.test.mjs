import test from 'node:test';
import assert from 'node:assert/strict';
import {createWorkersHandler} from '../cloudflare/index.mjs';
import fs from 'node:fs/promises';
import {build} from 'esbuild';

const env={SUPABASE_URL:'https://test.supabase.co',SUPABASE_PUBLISHABLE_KEY:'public-test',PROOVPULSE_DATA_NAMESPACE:'test'};
function fixture() {
  const records=new Map(),calls=[];
  const bucket={async get(key){return records.has(key)?{json:async()=>JSON.parse(records.get(key))}:null;},async head(key){return records.has(key)?{key}:null;},async put(key,value,options){if(options?.onlyIf&&records.has(key))return null;records.set(key,value);return {key};},async delete(key){records.delete(key);},async list({prefix=''}){return {objects:[...records.keys()].filter(k=>k.startsWith(prefix)).map(key=>({key})),truncated:false};}};
  const user={id:'owner-one',email:'owner@example.test',user_metadata:{}};
  const auth={
    async signInWithOtp(v){calls.push(['send',v]);return {error:null};},
    async verifyOtp(v){return v.token==='123456'?{data:{user,session:{access_token:'valid',refresh_token:'refresh',expires_in:3600}},error:null}:{data:{},error:{status:400}};},
    async getUser(token){return {data:{user:token==='valid'?user:null},error:token==='valid'?null:{status:401}};},
    async refreshSession(){return {data:{session:null},error:{status:401}};},
  };
  const handler=createWorkersHandler({createSupabaseClient:()=>({auth}),bucketFactory:()=>bucket});
  const call=(path,{method='GET',body,cookie,origin='https://worker.example',headers={}}={})=>handler.fetch(new Request('https://worker.example'+path,{method,headers:{Origin:origin,...(cookie?{Cookie:cookie}:{}),...headers},...(body?{body}: {})}),env,{});
  return {call,calls};
}

test('Workers authenticates Supabase email codes, sets protected cookies, and isolates the owner routes',async()=>{
  const {call,calls}=fixture();
  assert.equal((await call('/')).status,200);
  const redirect=await call('/app');assert.equal(redirect.status,302);assert.equal(redirect.headers.get('Location'),'/auth/sign-in');
  assert.equal((await call('/api/session',{headers:{'oai-authenticated-user-id':'forged'}})).status,401);
  assert.equal((await call('/auth/email',{method:'POST',body:'email=owner%40example.test',origin:'https://evil.example'})).status,403);assert.equal(calls.length,0);
  assert.equal((await call('/auth/email',{method:'POST',body:'email=owner%40example.test'})).status,200);assert.equal(calls.length,1);
  const verified=await call('/auth/verify',{method:'POST',body:'email=owner%40example.test&token=123456'});assert.equal(verified.status,303);assert.equal(verified.headers.get('Location'),'/app');
  const cookies=verified.headers.getSetCookie();assert.equal(cookies.length,2);for(const cookie of cookies){assert.match(cookie,/HttpOnly/);assert.match(cookie,/Secure/);assert.match(cookie,/SameSite=Lax/);}
  const cookie='__Host-pp_access=valid; __Host-pp_refresh=refresh';
  assert.equal((await call('/api/profile',{method:'PUT',cookie,body:JSON.stringify({name:'Worker Business'})})).status,200);
  const workspace=await(await call('/api/workspace',{cookie})).json();assert.equal(workspace.profile.name,'Worker Business');
  assert.equal((await call('/api/workspace')).status,401);
});

test('Workers has no Netlify fallback and fails closed without cloud configuration',async()=>{
  const handler=createWorkersHandler();
  assert.equal((await handler.fetch(new Request('https://worker.example/'),{},{})).status,200);
  // A public media request exercises lazy storage without requiring a login.
  const response=await handler.fetch(new Request('https://worker.example/media/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa/before.jpg'),{},{});
  assert.equal(response.status,500);
});

test('Workers bundle excludes Netlify adapters and contains no environment-file credentials',async()=>{
  const result=await build({entryPoints:['cloudflare/index.mjs'],bundle:true,platform:'browser',target:'es2022',format:'esm',write:false,metafile:true,external:['node:*'],logLevel:'silent'});
  assert.ok(Object.keys(result.metafile.inputs).every(path=>!path.includes('@netlify/')&&!path.startsWith('netlify/')));
  assert.ok(Object.keys(result.metafile.inputs).every(path=>!path.includes('.env')&&!path.includes('.dev.vars')));
  assert.ok(result.outputFiles[0].text.includes('createWorkersHandler'));
  const config=JSON.parse(await fs.readFile(new URL('../wrangler.jsonc',import.meta.url),'utf8'));
  assert.equal(config.main,'cloudflare/index.mjs');assert.equal(config.preview_urls,false);
  assert.notEqual(config.env.staging.vars.PROOVPULSE_DATA_NAMESPACE,config.vars.PROOVPULSE_DATA_NAMESPACE);
});
