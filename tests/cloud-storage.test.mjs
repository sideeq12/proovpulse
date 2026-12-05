import test from 'node:test';
import assert from 'node:assert/strict';
import { postgresRecords, r2Photos, cloudBucket, storageNamespace, applicationBucket } from '../netlify/lib/cloud-storage.mjs';
import worker from '../worker/index.js';
import { migrateStorage } from '../scripts/migrate-cloud-storage.mjs';

function database() {
  const rows = new Map();
  return { rows, from(name) {
    assert.equal(name, 'proovpulse_records');
    const filters = []; let operation = 'select', payload, single = false, limit = Infinity;
    const q = {
      select() { return q; }, eq(k,v) { filters.push(r=>r[k]===v); return q; },
      gte(k,v) { filters.push(r=>r[k]>=v); return q; }, lt(k,v) { filters.push(r=>r[k]<v); return q; }, gt(k,v) { filters.push(r=>r[k]>v); return q; },
      order() { return q; }, limit(n) { limit=n; return q; }, maybeSingle() { single=true; return q; },
      insert(v) { operation='insert';payload=v;return q; }, upsert(v) { operation='upsert';payload=v;return q; }, delete() { operation='delete';return q; },
      then(resolve,reject) { return Promise.resolve().then(()=>{
        if (payload) { const id=payload.namespace+'/'+payload.key;if(operation==='insert'&&rows.has(id)) return {error:{code:'23505'}};rows.set(id,payload);return {data:null}; }
        const found=[...rows.values()].filter(r=>filters.every(f=>f(r))).sort((a,b)=>a.key<b.key?-1:a.key>b.key?1:0).slice(0,limit);
        if(operation==='delete')for(const r of found)rows.delete(r.namespace+'/'+r.key);
        return {data:single?(found[0]||null):found};
      }).then(resolve,reject); },
    };return q;
  }};
}
const id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', key='images/'+id+'/before';
test('Postgres records isolate namespaces, preserve atomic claims, and paginate without losing keys',async()=>{
  const db=database(),a=postgresRecords(db,'production'),b=postgresRecords(db,'preview-1');
  const claims=await Promise.all([a.put('account-workspaces/owner','{"workspace":"a"}',{onlyIf:{etagDoesNotMatch:'*'}}),a.put('account-workspaces/owner','{"workspace":"b"}',{onlyIf:{etagDoesNotMatch:'*'}})]);
  assert.equal(claims.filter(Boolean).length,1);assert.equal(await b.get('account-workspaces/owner'),null);
  for(let i=0;i<505;i++)await a.put('cards/business/'+String(i).padStart(4,'0'),JSON.stringify({id:i}));
  const first=await a.list({prefix:'cards/business/'}),second=await a.list({prefix:'cards/business/',cursor:first.cursor});
  assert.equal(first.objects.length,500);assert.equal(second.objects.length,5);assert.equal(second.truncated,false);
  assert.equal(await a.head('missing'),null);await a.delete('cards/business/0000');assert.equal(await a.get('cards/business/0000'),null);
  await assert.rejects(a.put(key,'{}'),/Photos/);
});
test('R2 stores binary JPEGs and signs short-lived downloads; metadata never contains photo bytes',async()=>{
  const commands=[],client={async fetch(url,options){commands.push({url,options});return new Response(null,{status:200});}, async sign(request,options){assert.equal(options.aws.signQuery,true);assert.equal(new URL(request.url).searchParams.get('X-Amz-Expires'),'60');assert.equal(new URL(request.url).pathname,'/photos/production/'+key);return {url:'https://example.r2.cloudflarestorage.com/signed'};}};
  const photos=r2Photos(client,'photos','production','https://example.r2.cloudflarestorage.com');
  const records=postgresRecords(database(),'production'),bucket=cloudBucket(records,photos);
  await bucket.put(key,JSON.stringify({image:'data:image/jpeg;base64,/9j/2Q=='}));
  assert.ok(Buffer.isBuffer(commands[0].options.body));assert.equal(commands[0].options.headers['Content-Type'],'image/jpeg');assert.equal(commands[0].url.pathname,'/photos/production/'+key);
  assert.equal((await(await bucket.get(key)).json()).redirectUrl,'https://example.r2.cloudflarestorage.com/signed');
  assert.deepEqual((await bucket.list({prefix:'images/'})).objects,[]);
  await bucket.delete(key);assert.equal(commands[1].options.method,'DELETE');
  await assert.rejects(bucket.put(key,JSON.stringify({image:'data:text/html;base64,YQ=='})),/Invalid JPEG/);
  await assert.rejects(photos.get('images/../../private'),/Invalid photo/);
});
test('public media checks the card before redirecting to R2 and stops serving deleted cards',async()=>{
  const records=postgresRecords(database(),'production'),bucket=cloudBucket(records,{async get(){return {json:async()=>({redirectUrl:'https://example.r2.cloudflarestorage.com/signed'})};}});
  const request=()=>worker.fetch(new Request('https://app.example/media/'+id+'/before.jpg'),{BUCKET:bucket,AUTH_OWNER:null});
  assert.equal((await request()).status,404);
  await bucket.put('public/'+id,JSON.stringify({id,before:'/media/'+id+'/before.jpg',imageStorage:'separate'}));
  const response=await request();assert.equal(response.status,302);assert.match(response.headers.get('Location'),/^https:/);assert.equal(response.headers.get('Cache-Control'),'private, no-store');
  await bucket.delete('public/'+id);assert.equal((await request()).status,404);
});
test('previews cannot use the production namespace and incomplete cutovers fail closed',()=>{
  assert.equal(storageNamespace({},{}),'production');
  assert.equal(storageNamespace({}, {CONTEXT:'deploy-preview',DEPLOY_ID:'test',PROOVPULSE_DATA_NAMESPACE:'production'}),'preview-test');
  assert.throws(()=>storageNamespace({}, {CONTEXT:'deploy-preview'}));
  assert.throws(()=>applicationBucket({}, {PROOVPULSE_STORAGE_BACKEND:'supabase-r2'}),/incomplete/);
});
test('migration is dry-run by default, preserves source, resumes, and refuses conflicting records',async()=>{
  const source=postgresRecords(database(),'old'),target=postgresRecords(database(),'production');
  await source.put('profiles/business','{"name":"Test"}');
  assert.equal((await migrateStorage(source,target)).dryRun,true);assert.equal(await target.get('profiles/business'),null);
  assert.equal((await migrateStorage(source,target,{apply:true})).recordsCopied,1);
  assert.equal((await migrateStorage(source,target,{apply:true})).recordsCopied,1);
  await target.put('profiles/business','{"name":"Changed"}');
  await assert.rejects(migrateStorage(source,target,{apply:true}),/conflicts/);
  assert.equal((await(await source.get('profiles/business')).json()).name,'Test');
});

test('complete owner workflow uses Postgres records and R2 photos without mixing bytes into records',async()=>{
  const db=database(),objects=new Map(),photos={
    async put(key,value){objects.set(key,JSON.parse(value));return {key};},
    async get(key){return {json:async()=>({redirectUrl:'https://photos.example/'+key})};},
    async delete(key){objects.delete(key);},
  },bucket=cloudBucket(postgresRecords(db,'production'),photos);
  const owner={id:'supabase:one',email:'one@example.test',name:'One'};
  const call=(path,method='GET',body,identity=owner)=>worker.fetch(new Request('https://app.example'+path,{method,headers:{Origin:'https://app.example','Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})}),{BUCKET:bucket,AUTH_OWNER:identity});
  assert.equal((await call('/api/profile','PUT',{name:'Test Business'})).status,200);
  const created=await call('/api/cards','POST',{title:'Clean driveway',before:'data:image/jpeg;base64,/9j/2Q==',after:'data:image/jpeg;base64,/9j/2Q==',consent:true});
  assert.equal(created.status,201);const card=await created.json();assert.equal(objects.size,2);
  assert.ok([...db.rows.values()].every(r=>!JSON.stringify(r.value).includes('data:image')));
  const own=await(await call('/api/workspace')).json();assert.equal(own.cards.length,1);
  const other=await(await call('/api/workspace','GET',undefined,{id:'supabase:two',email:'two@example.test'})).json();assert.equal(other.cards.length,0);
  assert.equal((await call('/media/'+card.id+'/before.jpg','GET',undefined,null)).status,302);
  assert.equal((await call('/api/cards/'+card.id,'DELETE')).status,200);assert.equal(objects.size,0);
  assert.equal((await call('/media/'+card.id+'/before.jpg','GET',undefined,null)).status,404);
});

test('real R2 signer generates a scoped 60-second S3 URL without a network request',async()=>{
  const {AwsClient}=await import('aws4fetch');
  const photos=r2Photos(new AwsClient({service:'s3',region:'auto',accessKeyId:'test-access',secretAccessKey:'test-secret'}),'photos','production','https://example.r2.cloudflarestorage.com');
  const url=new URL((await(await photos.get(key)).json()).redirectUrl);
  assert.equal(url.pathname,'/photos/production/'+key);assert.equal(url.searchParams.get('X-Amz-Expires'),'60');assert.ok(url.searchParams.get('X-Amz-Signature'));assert.equal(url.searchParams.get('X-Amz-SignedHeaders'),'host');
  assert.equal(url.searchParams.get('response-content-type'),'image/jpeg');assert.ok(!url.href.includes('test-secret'));
});

test('photo migration verifies bytes and refuses a conflicting R2 object',async()=>{
  const source={async list(){return {objects:[{key}],truncated:false};},async get(){return {json:async()=>({image:'data:image/jpeg;base64,/9j/2Q=='})};}};
  let image=null,uploads=0;
  const target={async get(){return {json:async()=>({redirectUrl:'https://photos.example/object'})};},async put(k,value,options){assert.equal(options.onlyIf.etagDoesNotMatch,'*');image=Buffer.from(JSON.parse(value).image.split(',')[1],'base64');uploads++;}};
  const fetchPhoto=async()=>image?new Response(image):new Response(null,{status:404});
  await migrateStorage(source,target,{apply:true,fetchPhoto});assert.equal(uploads,1);
  await migrateStorage(source,target,{apply:true,fetchPhoto});assert.equal(uploads,1);
  image=Buffer.from('different');await assert.rejects(migrateStorage(source,target,{apply:true,fetchPhoto}),/verification/);assert.equal(uploads,1);
});

test('maintenance freezes application writes before storage access while leaving public reads available',async()=>{
  const {createNetlifyHandler}=await import('../netlify/lib/runtime.mjs');
  const handler=createNetlifyHandler({env:{PROOVPULSE_READ_ONLY:'true'},bucketFactory:()=>{throw new Error('Storage must not be touched');}});
  const response=await handler(new Request('https://app.example/api/public/'+id+'/feedback',{method:'POST',body:'{}'}));
  assert.equal(response.status,503);assert.equal(response.headers.get('Retry-After'),'120');
  assert.equal((await handler(new Request('https://app.example/'))).status,200);
});

test('R2 accepts per-photo UUID keys for multi-photo jobs',async()=>{
  const {AwsClient}=await import('aws4fetch');
  const photos=r2Photos(new AwsClient({service:'s3',region:'auto',accessKeyId:'test-access',secretAccessKey:'test-secret'}),'photos','production','https://example.r2.cloudflarestorage.com');
  const photoId=crypto.randomUUID(),photoKey='images/'+id+'/'+photoId;
  const url=new URL((await(await photos.get(photoKey)).json()).redirectUrl);
  assert.equal(url.pathname,'/photos/production/'+photoKey);
});
