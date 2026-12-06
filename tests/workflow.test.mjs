import test from 'node:test';import assert from 'node:assert/strict';import worker from '../worker/index.js';import {client} from '../worker/ui.js';import vm from 'node:vm';
const records=new Map;const BUCKET={get:async k=>records.has(k)?{json:async()=>JSON.parse(records.get(k))}:null,put:async(k,v,options={})=>{if(options.onlyIf?.etagDoesNotMatch==='*'&&records.has(k))return null;records.set(k,v);return {key:k}},delete:async k=>records.delete(k),head:async k=>records.has(k),list:async({prefix})=>({objects:[...records.keys()].filter(k=>k.startsWith(prefix)).map(key=>({key})),truncated:false})};
const key='a'.repeat(64);const call=async(path,method='GET',body,token=key)=>worker.fetch(new Request('https://test.local/api/'+path,{method,headers:{Origin:'https://test.local','Content-Type':'application/json',...(token?{'oai-authenticated-user-id':token,'oai-authenticated-user-email':token.slice(0,12)+'@example.test'}:{})},...(body?{body:JSON.stringify(body)}:{})}),{BUCKET});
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
 const {customerReviewScript}=await import('../worker/ui.js');
 const customerReviewContent=vm.runInNewContext(customerReviewScript+';customerReviewContent');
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

test('anonymous visitors get public landing pages and cannot read or mutate owner data using old keys',async()=>{
 const owner='auth-owner',card=await(await call('cards','POST',{title:'Owner-only editing',before:'data:image/jpeg;base64,AAA=',after:'data:image/jpeg;base64,AAA='},'c'.repeat(64))).json();
 const root=await worker.fetch(new Request('https://test.local/'),{BUCKET});assert.equal(root.status,200);assert.match(await root.text(),/Create your free account/);
 const app=await worker.fetch(new Request('https://test.local/app'),{BUCKET});assert.equal(app.status,302);assert.equal(app.headers.get('location'),'/auth/sign-in');
 for(const path of ['/app/settings','/app/jobs'])assert.equal((await worker.fetch(new Request('https://test.local'+path),{BUCKET})).status,302);
 for(const [path,method,body] of [['workspace','GET'],['profile','PUT',{name:'Intruder'}],['cards','POST',{}],['gallery','PUT',{}],['cards/'+card.id,'DELETE'],['cards/'+card.id,'PATCH',{inPortfolio:true}],['account/import','POST',{workspaceKey:'c'.repeat(64)}]])assert.equal((await call(path,method,body,'')).status,401);
 const bearer=await worker.fetch(new Request('https://test.local/api/workspace',{headers:{Authorization:'Bearer '+'c'.repeat(64)}}),{BUCKET});assert.equal(bearer.status,401);
 assert.equal((await call('session','GET',null,'')).status,401);
 // Public cards and feedback still work with no owner identity at all.
 const publicCard=await call('public/'+card.id,'GET',null,'');assert.equal(publicCard.status,200);assert.equal((await publicCard.json()).workspace,undefined);
 assert.equal((await call('public/'+card.id+'/feedback','POST',{message:'Anonymous customer feedback'},'')).status,200);
});

test('verified owner sessions are private, stable across devices, and isolated from other accounts',async()=>{
 const owner='verified-account-one',other='verified-account-two';
 const headers={'oai-authenticated-user-id':owner,'oai-authenticated-user-email':'owner@example.test','oai-authenticated-user-full-name':'Alex%20Rivera','oai-authenticated-user-full-name-encoding':'percent-encoded-utf-8'};
 const session=await worker.fetch(new Request('https://test.local/api/session',{headers}),{BUCKET});assert.equal(session.status,200);assert.match(session.headers.get('cache-control'),/no-store/);assert.equal((await session.json()).user.name,'Alex Rivera');
 const app=await worker.fetch(new Request('https://test.local/app',{headers}),{BUCKET});assert.equal(app.status,200);assert.equal(app.headers.get('cache-control'),'private, no-store');assert.equal(app.headers.get('x-frame-options'),'DENY');assert.equal(app.headers.get('content-security-policy'),"frame-ancestors 'none'");
 const root=await worker.fetch(new Request('https://test.local/',{headers}),{BUCKET});assert.equal(root.status,302);assert.equal(root.headers.get('location'),'/app');
 await call('profile','PUT',{name:'Private Account Business'},owner);
 const created=await(await call('cards','POST',{title:'Protected project',before:'data:image/jpeg;base64,AAA=',after:'data:image/jpeg;base64,AAA='},owner)).json();
 assert.equal((await(await call('workspace','GET',null,owner)).json()).cards[0].id,created.id);
 assert.equal((await(await call('workspace','GET',null,other)).json()).cards.length,0);
 assert.equal((await call('cards/'+created.id,'PATCH',{inPortfolio:true},other)).status,404);
 assert.equal((await call('cards/'+created.id,'DELETE',null,other)).status,404);
 const forgedBody=await call('profile','PUT',{name:'Other business',ownerId:owner,workspace:created.workspace},other);assert.equal(forgedBody.status,200);
 assert.equal((await(await call('workspace','GET',null,owner)).json()).profile.name,'Private Account Business');
 const crossOrigin=await worker.fetch(new Request('https://test.local/api/profile',{method:'PUT',headers:{...headers,Origin:'https://evil.example','Content-Type':'application/json'},body:JSON.stringify({name:'CSRF'})}),{BUCKET});assert.equal(crossOrigin.status,403);
});

test('earlier workspaces can be claimed once by an authenticated account without changing shared URLs',async()=>{
 const {identityHash}=await import('../worker/auth.js');const legacyKey='f'.repeat(64),legacyWorkspace=await identityHash(legacyKey),id=crypto.randomUUID();
 records.set('profiles/'+legacyWorkspace,JSON.stringify({name:'Early Beta Owner',reviewUrl:''}));
 const card={id,workspace:legacyWorkspace,title:'Earlier job',before:'data:image/jpeg;base64,AAA=',after:'data:image/jpeg;base64,AAA=',date:new Date().toISOString(),business:'Early Beta Owner',reviewUrl:''};
 records.set('cards/'+legacyWorkspace+'/'+id,JSON.stringify(card));records.set('public/'+id,JSON.stringify(card));
 assert.equal((await call('account/import','POST',{workspaceKey:legacyKey},'')).status,401);
 const claims=await Promise.all(['claimant-one','claimant-two'].map(owner=>call('account/import','POST',{workspaceKey:legacyKey},owner)));
 assert.deepEqual(claims.map(r=>r.status).sort(),[200,409]);
 const winner=claims[0].status===200?'claimant-one':'claimant-two',loser=winner==='claimant-one'?'claimant-two':'claimant-one';
 assert.equal((await(await call('workspace','GET',null,winner)).json()).cards[0].id,id);
 assert.equal((await(await call('workspace','GET',null,loser)).json()).cards.length,0);
 assert.equal((await call('account/import','POST',{workspaceKey:legacyKey},winner)).status,200);
 assert.equal((await call('public/'+id,'GET',null,'')).status,200);
 assert.equal((await call('cards/'+id,'DELETE',null,loser)).status,404);
});

test('a new business cannot be replaced by importing another workspace',async()=>{
 const owner='existing-account';await call('profile','PUT',{name:'Keep my business'},owner);
 const result=await call('account/import','POST',{workspaceKey:'f'.repeat(64)},owner);assert.equal(result.status,409);
 assert.equal((await(await call('workspace','GET',null,owner)).json()).profile.name,'Keep my business');
});

test('service worker never caches owner HTML or private API responses',async()=>{
 const sw=await(await worker.fetch(new Request('https://test.local/sw.js'),{BUCKET})).text();new vm.Script(sw);assert.ok(!sw.includes("addAll(['/','"));assert.ok(sw.includes("u.pathname.startsWith('/api/')"));assert.ok(sw.includes("e.request.mode==='navigate'"));
});

test('portfolio search, location filters, and sorting cover all public projects before pagination',async()=>{
 const owner='portfolio-browser';await call('profile','PUT',{name:'Portfolio Business',color:'#234b67'},owner);
 const config=await(await call('gallery','PUT',{enabled:true,autoAdd:true,title:'A better first impression.',serviceArea:'Austin',contactLabel:'Discuss your project',contactUrl:'https://example.com/contact'},owner)).json();
 const base={before:'data:image/jpeg;base64,AAA=',after:'data:image/jpeg;base64,AAA='};
 const first=await(await call('cards','POST',{...base,title:'Driveway restoration',neighborhood:'Oakridge'},owner)).json();
 await call('cards','POST',{...base,title:'Deck refresh',neighborhood:'Barton Hills'},owner);
 await call('cards','POST',{...base,title:'Private job',neighborhood:'Hidden Neighborhood',inPortfolio:false},owner);
 const get=async query=>(await(await worker.fetch(new Request('https://test.local/api/galleries/'+config.id+(query||'')),{BUCKET})).json());
 const all=await get('?limit=1');assert.equal(all.total,2);assert.equal(all.overallTotal,2);assert.deepEqual(all.areas,['Barton Hills','Oakridge']);assert.equal(all.serviceArea,'Austin');assert.equal(all.contactLabel,'Discuss your project');assert.ok(all.featured);assert.ok(all.revision);
 const filtered=await get('?q=DRIVEWAY&area=Oakridge&limit=1');assert.equal(filtered.total,1);assert.equal(filtered.cards[0].id,first.id);
 assert.equal((await get('?q=Private')).total,0);assert.equal((await get('?area=Hidden%20Neighborhood')).total,0);
 const beforeDelete=all.revision;await call('cards/'+first.id,'DELETE',null,owner);assert.notEqual((await get()).revision,beforeDelete);
});

test('standalone portfolios and embedded sections have distinct layouts and safe appearance options',async()=>{
 const id=crypto.randomUUID();const embedded=await(await worker.fetch(new Request('https://test.local/embed/'+id+'?theme=dark&heading=false'),{BUCKET})).text();
 assert.ok(embedded.includes('class="embedded"'));assert.ok(embedded.includes('data-theme="dark"'));assert.ok(embedded.includes('data-heading="false"'));assert.ok(embedded.includes('id="photo-track"'));assert.ok(!embedded.includes('id="search"'));assert.ok(!embedded.includes('id="dialog"'));
 const page=await(await worker.fetch(new Request('https://test.local/g/'+id),{BUCKET})).text();assert.ok(page.includes('id="featured"'));assert.ok(page.includes('Let’s make your project next.'));assert.ok(page.includes('Share portfolio'));
 const invalid=await(await worker.fetch(new Request('https://test.local/embed/'+id+'?theme=%22%3E%3Cscript%3E'),{BUCKET})).text();assert.ok(invalid.includes('data-theme="light"'));assert.ok(!invalid.includes('data-theme=""><script>'));
});
