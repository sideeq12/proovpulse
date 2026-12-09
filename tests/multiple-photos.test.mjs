import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/index.js';
import {prepareJobPhotos,photoStorageKey} from '../worker/photos.js';

const photos=(before=5,after=4)=>Array.from({length:before+after},(_,i)=>({id:crypto.randomUUID(),group:i<before?'before':'after',image:'data:image/jpeg;base64,'+Buffer.from('image-'+i).toString('base64')}));
function fixture(){
 const records=new Map();let failingKey=null;
 const bucket={async get(key){return records.has(key)?{json:async()=>JSON.parse(records.get(key))}:null;},async head(key){return records.has(key)?{key}:null;},async put(key,value,options={}){if(failingKey&&key.startsWith(failingKey))throw new Error('Upload failed');if(options.onlyIf&&records.has(key))return null;records.set(key,value);return {key};},async delete(key){records.delete(key);},async list({prefix=''}){return {objects:[...records.keys()].filter(key=>key.startsWith(prefix)).map(key=>({key})),truncated:false};}};
 const owner={id:'supabase:owner',email:'owner@example.test'},other={id:'supabase:other',email:'other@example.test'};
 const call=(path,method='GET',body,identity=owner)=>worker.fetch(new Request('https://example.test'+path,{method,headers:{Origin:'https://example.test','Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})}),{BUCKET:bucket,AUTH_OWNER:identity});
 return {call,records,other,failImages:()=>{failingKey='images/';}};
}

test('five before and four after photos share one card, preserve chosen comparison, and delete completely',async()=>{
 const f=fixture();await f.call('/api/profile','PUT',{name:'Test'});
 const gallery=await(await f.call('/api/gallery','PUT',{enabled:true,autoAdd:true,title:'Our work'})).json();
 const input=photos();const featured={before:input[4].id,after:input[8].id};
 const created=await f.call('/api/cards','POST',{title:'Complete job',photos:input,featured});assert.equal(created.status,201);const card=await created.json();
 assert.equal(card.photos.length,9);assert.deepEqual(card.featured,featured);assert.equal(card.photos.filter(p=>p.group==='before').length,5);
 const publicCard=await(await f.call('/api/public/'+card.id,'GET',undefined,null)).json();assert.equal(publicCard.photos.length,9);assert.equal(publicCard.workspace,undefined);assert.ok(!JSON.stringify(publicCard).includes('base64'));
 assert.equal(await(await f.call(card.before,'GET',undefined,null)).text(),'image-4');
 assert.equal(await(await f.call(card.after,'GET',undefined,null)).text(),'image-8');
 assert.equal(await(await f.call(card.photos[1].url,'GET',undefined,null)).text(),'image-1');
 assert.equal((await f.call('/media/'+card.id+'/photos/'+crypto.randomUUID()+'.jpg','GET',undefined,null)).status,404);
 const portfolio=await(await f.call('/api/galleries/'+gallery.id,'GET',undefined,null)).json();assert.equal(portfolio.cards[0].photoCount,9);
 assert.equal((await f.call('/api/cards/'+card.id,'DELETE',undefined,f.other)).status,404);
 assert.equal((await f.call('/api/cards/'+card.id,'DELETE')).status,200);
 assert.equal([...f.records.keys()].filter(key=>key.startsWith('images/')).length,0);assert.equal((await f.call('/api/public/'+card.id,'GET',undefined,null)).status,404);
 assert.equal((await f.call(card.photos[1].url,'GET',undefined,null)).status,404);
});

test('photo limits, group requirements, duplicate IDs and invalid featured selections are enforced server-side',()=>{
 assert.equal(prepareJobPhotos({photos:photos(1,9)}).photos.length,10);
 assert.match(prepareJobPhotos({photos:photos(6,5)}).error,/10/);
 assert.match(prepareJobPhotos({photos:photos(0,9)}).error,/one before/);
 assert.match(prepareJobPhotos({photos:photos(9,0)}).error,/one before/);
 assert.match(prepareJobPhotos({photos:[]}).error,/2 and 10/);
 const input=photos();input[1].id=input[0].id;assert.match(prepareJobPhotos({photos:input}).error,/unique/);
 const valid=photos();assert.match(prepareJobPhotos({photos:valid,featured:{before:valid[5].id,after:valid[0].id}}).error,/comparison/);
 valid[0].image='data:text/html;base64,YQ==';assert.match(prepareJobPhotos({photos:valid}).error,/JPEG/);
});

test('legacy two-photo records still resolve their original URLs and new clients accept old request format',async()=>{
 const f=fixture(),id=crypto.randomUUID();
 f.records.set('public/'+id,JSON.stringify({id,before:'/media/'+id+'/before.jpg',after:'/media/'+id+'/after.jpg',imageStorage:'separate'}));
 f.records.set('images/'+id+'/before',JSON.stringify({image:'data:image/jpeg;base64,YQ=='}));
 assert.equal(await(await f.call('/media/'+id+'/before.jpg','GET',undefined,null)).text(),'a');
 assert.equal(photoStorageKey({id},crypto.randomUUID()),null);
 const result=prepareJobPhotos({before:'data:image/jpeg;base64,YQ==',after:'data:image/jpeg;base64,Yg=='});assert.equal(result.photos.length,2);assert.equal(result.photos[0].group,'before');
});

test('failed photo uploads do not publish partial records',async()=>{
 const f=fixture();await f.call('/api/profile','PUT',{name:'Test'});f.failImages();
 const response=await f.call('/api/cards','POST',{title:'Incomplete',photos:photos()});assert.equal(response.status,503);
 assert.ok(![...f.records.keys()].some(key=>/^(cards|public|images)\//.test(key)));
});

test('retrying a published submission returns the same job and a different owner cannot collide with it',async()=>{
 const f=fixture();await f.call('/api/profile','PUT',{name:'Test'});const input={title:'Retry job',submissionId:crypto.randomUUID(),photos:photos(1,1)};
 const first=await f.call('/api/cards','POST',input);assert.equal(first.status,201);const one=await first.json();
 const retry=await f.call('/api/cards','POST',input);assert.equal(retry.status,200);assert.equal((await retry.json()).id,one.id);
 assert.equal([...f.records.keys()].filter(k=>k.startsWith('public/')).length,1);
 await f.call('/api/profile','PUT',{name:'Other'},f.other);const other=await f.call('/api/cards','POST',input,f.other);assert.equal(other.status,201);assert.notEqual((await other.json()).id,one.id);
});
