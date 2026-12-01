import test from 'node:test';import assert from 'node:assert/strict';import worker from '../worker/index.js';import {client} from '../worker/ui.js';import vm from 'node:vm';
const records=new Map;const BUCKET={get:async k=>records.has(k)?{json:async()=>JSON.parse(records.get(k))}:null,put:async(k,v)=>records.set(k,v),delete:async k=>records.delete(k),head:async k=>records.has(k),list:async({prefix})=>({objects:[...records.keys()].filter(k=>k.startsWith(prefix)).map(key=>({key})),truncated:false})};
const key='a'.repeat(64);const call=async(path,method='GET',body,token=key)=>worker.fetch(new Request('https://test.local/api/'+path,{method,headers:{Origin:'https://test.local',Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})}),{BUCKET});
test('client script parses',()=>{new vm.Script(client.replace(/type="module"/g,''))});
test('complete owner and customer workflow with isolated workspaces',async()=>{assert.equal((await call('workspace','GET',null,'')).status,401);assert.equal((await call('profile','PUT',{name:'Test',reviewUrl:'https://evil.example'})).status,400);assert.equal((await call('cards','POST',{title:'Job',before:'data:image/jpeg;base64,AAA=',after:'data:image/jpeg;base64,AAA='})).status,400);assert.equal((await call('profile','PUT',{name:'Evergreen',reviewUrl:'https://g.page/r/test/review',color:'#193f37'})).status,200);let r=await call('cards','POST',{title:'Driveway',neighborhood:'Oakridge',before:'data:image/jpeg;base64,AAA=',after:'data:image/jpeg;base64,AAA='});assert.equal(r.status,201);const c=await r.json();r=await call('public/'+c.id);assert.equal((await r.json()).title,'Driveway');await call('public/'+c.id+'/view','POST',{});await call('public/'+c.id+'/click','POST',{});await call('public/'+c.id+'/feedback','POST',{name:'Alex',message:'Thank you!'});let w=await(await call('workspace')).json();assert.equal(w.cards.length,1);assert.equal(w.cards[0].views,1);assert.equal(w.cards[0].clicks,1);assert.equal(w.feedback[0].message,'Thank you!');assert.equal((await(await call('workspace','GET',null,'b'.repeat(64))).json()).cards.length,0);assert.equal((await call('cards/'+c.id,'DELETE',null,'b'.repeat(64))).status,404);assert.equal((await call('cards/'+c.id,'DELETE')).status,200);assert.equal((await call('public/'+c.id)).status,404)});

test('cards without Google links support feedback and reject review-click events',async()=>{
 const owner='c'.repeat(64);
 assert.equal((await call('profile','PUT',{name:'Solo Detailer'},owner)).status,200);
 const created=await call('cards','POST',{title:'Interior detail',before:'data:image/jpeg;base64,AAA=',after:'data:image/jpeg;base64,AAA='},owner);
 assert.equal(created.status,201);
 const card=await created.json();
 assert.equal(card.reviewUrl,'');
 assert.equal((await call('public/'+card.id)).status,200);
 assert.equal((await call('public/'+card.id+'/feedback','POST',{message:'Looks great!'})).status,200);
 assert.equal((await call('public/'+card.id+'/click','POST',{})).status,400);
 let workspace=await(await call('workspace','GET',null,owner)).json();
 assert.equal(workspace.feedback.length,1);assert.equal(workspace.cards[0].clicks,0);
 assert.equal((await call('profile','PUT',{name:'Solo Detailer',reviewUrl:'https://g.page/r/test/review'},owner)).status,200);
 assert.equal((await call('profile','PUT',{name:'Solo Detailer',reviewUrl:''},owner)).status,200);
 workspace=await(await call('workspace','GET',null,owner)).json();assert.equal(workspace.profile.reviewUrl,'');
});

test('customer page offers Google reviews only when a link exists',async()=>{
 const {customerReviewContent}=await import('../worker/ui.js');
 const noLink=customerReviewContent({color:'#e85231',reviewUrl:''});
 assert.ok(noLink.includes('id="private-feedback"'));assert.ok(!noLink.includes('id="google-review"'));assert.ok(!noLink.includes('Google account'));
 const linked=customerReviewContent({color:'#e85231',reviewUrl:'https://g.page/r/test/review'});
 assert.ok(linked.includes('id="google-review"'));assert.ok(linked.includes('id="private-feedback"'));assert.ok(linked.includes('https://g.page/r/test/review'));
});

test('PWA metadata and app branding use Proovpulse',async()=>{
 const manifest=await(await worker.fetch(new Request('https://test.local/manifest.webmanifest'),{BUCKET})).json();assert.equal(manifest.short_name,'Proovpulse');
 const appScript=await(await worker.fetch(new Request('https://test.local/app.js'),{BUCKET})).text();new vm.Script(appScript);assert.ok(appScript.includes('Proovpulse'));assert.ok(!appScript.includes('ProofPulse'));
});
