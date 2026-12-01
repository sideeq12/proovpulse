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

test('gallery exposes selected jobs only and automatically reflects additions, removals, deletion and settings',async()=>{
 const owner='d'.repeat(64),other='e'.repeat(64);
 await call('profile','PUT',{name:'Gallery Cleaners'},owner);
 const base={enabled:true,autoAdd:false,title:'Driveways we restored',description:'Recent projects',contactUrl:'https://example.com/contact'};
 assert.equal((await call('gallery','PUT',{...base,contactUrl:'javascript:alert(1)'},owner)).status,400);
 let response=await call('gallery','PUT',base,owner);assert.equal(response.status,200);const config=await response.json();
 const cardData={title:'Private handoff',before:'data:image/jpeg;base64,AAA=',after:'data:image/jpeg;base64,AAA='};
 const first=await(await call('cards','POST',cardData,owner)).json();
 const gallery=async query=>worker.fetch(new Request('https://test.local/api/galleries/'+config.id+(query||'')),{BUCKET});
 assert.equal((await(await gallery()).json()).total,0);
 assert.equal((await call('cards/'+first.id,'PATCH',{inPortfolio:true},other)).status,404);
 assert.equal((await call('cards/'+first.id,'PATCH',{inPortfolio:true},owner)).status,200);
 let data=await(await gallery()).json();assert.equal(data.total,1);assert.equal(data.cards[0].title,'Private handoff');assert.ok(!JSON.stringify(data).includes('workspace'));assert.ok(!JSON.stringify(data).includes(owner));assert.ok(!JSON.stringify(data).includes('base64'));
 await call('gallery','PUT',{...base,autoAdd:true},owner);
 const second=await(await call('cards','POST',{...cardData,title:'Auto-added job'},owner)).json();assert.equal(second.inPortfolio,true);
 const excluded=await(await call('cards','POST',{...cardData,title:'Keep off website',inPortfolio:false},owner)).json();assert.equal(excluded.inPortfolio,false);
 data=await(await gallery('?limit=1')).json();assert.equal(data.cards.length,1);assert.equal(data.total,2);assert.equal(data.nextOffset,1);
 data=await(await gallery('?limit=1&offset=1')).json();assert.equal(data.cards.length,1);assert.equal(data.nextOffset,null);
 await call('cards/'+first.id,'PATCH',{inPortfolio:false},owner);assert.equal((await(await gallery()).json()).total,1);
 await call('cards/'+second.id,'DELETE',null,owner);assert.equal((await(await gallery()).json()).total,0);
 assert.equal((await worker.fetch(new Request('https://test.local/media/'+second.id+'/before.jpg'),{BUCKET})).status,404);
 await call('profile','PUT',{name:'Renamed Cleaners'},owner);assert.equal((await(await gallery()).json()).business,'Renamed Cleaners');
 const disabled=await(await call('gallery','PUT',{...base,enabled:false},owner)).json();assert.equal(disabled.id,config.id);assert.equal((await gallery()).status,404);
 await call('gallery','PUT',base,owner);assert.equal((await gallery()).status,200);
 const workspace=await(await call('workspace','GET',null,owner)).json();assert.equal(workspace.gallery.id,config.id);
});

test('embed loader and public portfolio pages are browser-ready without owner credentials',async()=>{
 for(const path of ['/embed.js','/gallery.js']){const result=await worker.fetch(new Request('https://test.local'+path),{BUCKET});assert.equal(result.status,200);assert.match(result.headers.get('content-type'),/javascript/);new vm.Script(await result.text());}
 const id=crypto.randomUUID();for(const path of ['/embed/'+id,'/g/'+id]){const result=await worker.fetch(new Request('https://test.local'+path),{BUCKET});assert.equal(result.status,200);const text=await result.text();assert.ok(text.includes('data-gallery="'+id+'"'));assert.ok(text.includes('/gallery.js'));assert.ok(!text.includes('proofpulse-key'));}
 const result=await worker.fetch(new Request('https://test.local/embed/'+id),{BUCKET});assert.equal(result.headers.get('content-security-policy'),'frame-ancestors *');assert.equal(result.headers.get('x-frame-options'),null);
});
