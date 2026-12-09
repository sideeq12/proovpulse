import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {setImmediate} from 'node:timers/promises';
import {parseHTML} from 'linkedom';
import {client,customerReviewScript} from '../worker/ui.js';

const makeCard=()=>({id:crypto.randomUUID(),title:'Complete job',business:'Test',date:'2026-12-04',before:'/before.jpg',after:'/after.jpg',photos:Array.from({length:9},(_,i)=>({id:crypto.randomUUID(),group:i<5?'before':'after',url:'/photo-'+i+'.jpg'}))});
async function page(){
 const card=makeCard(),requests=[],{document}=parseHTML('<html><body><div id="app"></div><div id="modal-root"></div><div id="toast"></div></body></html>');
 const context=vm.createContext({document,location:{origin:'https://example.test',pathname:'/p/'+card.id},window:{addEventListener(){}},navigator:{},localStorage:{getItem(){return null;}},sessionStorage:{getItem(){return '1';}},crypto,URL,setTimeout,clearTimeout,console,Image:function(){return document.createElement('img');},fetch:async(path,options)=>{requests.push({path,options});return Response.json(path==='/api/profile'?{name:'Test'}:path==='/api/cards'?{...card,id:crypto.randomUUID()}:card);},FormData:class{constructor(form){this.entries=[...form.querySelectorAll('input[name]')].filter(el=>el.type!=='checkbox'||el.checked).map(el=>[el.name,el.value]);}[Symbol.iterator](){return this.entries[Symbol.iterator]();}}});
 vm.runInContext(customerReviewScript+'\n'+client,context);await setImmediate();await setImmediate();
 return {card,document,context,requests};
}

test('nine-photo customer gallery has tags, swipe track, filters and a keyboard-capable full-size viewer',async()=>{
 const f=await page(),d=f.document;
 assert.equal(d.querySelectorAll('[data-album-open]').length,9);
 assert.equal(d.querySelector('[data-photo-filter="before"]').textContent,'Before (5)');assert.equal(d.querySelector('[data-photo-filter="after"]').textContent,'After (4)');
 d.querySelector('[data-photo-filter="after"]').onclick();
 assert.equal([...d.querySelectorAll('[data-album-open]')].filter(el=>!el.hidden).length,4);
 assert.equal(d.querySelector('[data-photo-filter="after"]').getAttribute('aria-pressed'),'true');
 const dialog=d.querySelector('#photo-lightbox');dialog.showModal=()=>{dialog.open=true;};dialog.close=()=>{dialog.open=false;};
 d.querySelector('[data-album-open="5"]').onclick();assert.equal(dialog.open,true);assert.equal(d.querySelector('#lightbox-tag').textContent,'AFTER');assert.equal(d.querySelector('#lightbox-position').textContent,'1 / 4');
 d.querySelector('#lightbox-next').onclick();assert.equal(d.querySelector('#lightbox-image').getAttribute('src'),'/photo-6.jpg');
 d.querySelector('#lightbox-close').onclick();assert.equal(dialog.open,false);
 assert.ok(d.querySelector('#compare'));assert.ok(d.querySelector('#private-feedback'));
});

test('owner can select the slider pair, reorder, retag and remove photos without losing the draft',async()=>{
 const f=await page(),d=f.document;
 const before=[{id:crypto.randomUUID(),image:'data:image/jpeg;base64,YQ=='},{id:crypto.randomUUID(),image:'data:image/jpeg;base64,Yg=='}],after=[{id:crypto.randomUUID(),image:'data:image/jpeg;base64,Yw=='}];
 const firstId=before[0].id,featuredId=before[1].id,featuredImage=before[1].image,afterId=after[0].id;
 f.context.initialPhotos={before,after};
 vm.runInContext('photos=initialPhotos;state.profile={name:"Test"};composer(app);',f.context);
 assert.equal(d.querySelectorAll('input[type="file"][multiple]').length,2);assert.equal(d.querySelector('#photo-count').textContent,'3 / 10 photos');
 const click=(action,id)=>{const button=d.querySelector('[data-photo-action="'+action+'"][data-id="'+id+'"]');assert.ok(button);d.querySelector('#photo-manager').onclick({target:button,preventDefault(){}});};
 click('feature',featuredId);assert.equal(vm.runInContext('photos.before[0].id',f.context),featuredId);assert.equal(d.querySelector('#preview-before img').getAttribute('src'),featuredImage);
 click('later',featuredId);assert.equal(vm.runInContext('photos.before[1].id',f.context),featuredId);click('earlier',featuredId);
 click('move',firstId);assert.equal(vm.runInContext('photos.after.length',f.context),2);
 click('remove',afterId);assert.equal(d.querySelector('#photo-count').textContent,'2 / 10 photos');
});

test('owner file selection enforces ten total photos before compression and sends tagged metadata',async()=>{
 const f=await page(),d=f.document;
 vm.runInContext('photos={};state.profile={name:"Test"};composer(app);compress=async()=>"data:image/jpeg;base64,YQ==";',f.context);
 const before=d.querySelector('[data-upload="before"]'),after=d.querySelector('[data-upload="after"]');
 before.files=Array.from({length:5},()=>({}));await before.onchange();after.files=Array.from({length:4},()=>({}));await after.onchange();
 assert.equal(d.querySelector('#photo-count').textContent,'9 / 10 photos');assert.equal(d.querySelectorAll('.photo-tile').length,9);
 after.files=[{},{}];await after.onchange();assert.match(d.querySelector('#create-error').textContent,/at most 10/);assert.equal(vm.runInContext('jobPhotoCount()',f.context),9);
 const form=d.querySelector('#create-form');Object.defineProperty(form,'elements',{value:{consent:{checked:true},inPortfolio:{checked:false}}});d.querySelector('#job-title').value='Full job';
 vm.runInContext('shell=()=>{};share=()=>{};',f.context);
 await form.onsubmit({preventDefault(){},submitter:form.querySelector('button[type="submit"]')});
 const request=f.requests.find(r=>r.path==='/api/cards');assert.ok(request);const body=JSON.parse(request.options.body);assert.equal(body.photos.length,9);assert.equal(body.photos.filter(p=>p.group==='before').length,5);assert.ok(body.featured.before);assert.ok(body.featured.after);
});

test('device draft restores selected photos for the same owner and clears in-memory data when accounts change',async()=>{
 const {IDBFactory}=await import('fake-indexeddb');const {draftStoreBrowser}=await import('../worker/draft-store.js');const {createDraftStore}=await import('data:text/javascript;base64,'+Buffer.from(draftStoreBrowser).toString('base64'));
 const f=await page();f.context.indexedDB=new IDBFactory();f.context.createDraftStore=createDraftStore;
 await vm.runInContext('(async()=>{account={user:{id:"owner-a"}};await initializeDrafts(createDraftStore);draft.title="Saved job";photos={before:[{id:crypto.randomUUID(),image:"data:image/jpeg;base64,YQ=="}],after:[{id:crypto.randomUUID(),image:"data:image/jpeg;base64,Yg=="}]};await saveDraftNow();photos={};draft=defaultDraft();await initializeDrafts(createDraftStore);})()',f.context);
 assert.equal(vm.runInContext('draft.title',f.context),'Saved job');assert.equal(vm.runInContext('jobPhotoCount()',f.context),2);
 await vm.runInContext('(async()=>{account={user:{id:"owner-b"}};await initializeDrafts(createDraftStore);})()',f.context);
 assert.equal(vm.runInContext('jobPhotoCount()',f.context),0);assert.equal(vm.runInContext('draft.title',f.context),'');
});

test('failed uploads retain a saved draft, expose real upload progress, and retry the same submission ID',async()=>{
 const {IDBFactory}=await import('fake-indexeddb');const {draftStoreBrowser}=await import('../worker/draft-store.js');const {createDraftStore}=await import('data:text/javascript;base64,'+Buffer.from(draftStoreBrowser).toString('base64'));
 const f=await page(),d=f.document;f.context.indexedDB=new IDBFactory();f.context.createDraftStore=createDraftStore;const payloads=[];let attempt=0;
 f.context.XMLHttpRequest=class{constructor(){this.upload={};}open(method,url){assert.equal(method,'POST');assert.equal(url,'/api/cards');}setRequestHeader(){}send(body){payloads.push(JSON.parse(body));this.upload.onprogress({lengthComputable:true,loaded:50,total:100});assert.match(d.querySelector('#publish-status').textContent,/50%/);queueMicrotask(()=>{if(attempt++===0)this.onerror();else{this.upload.onload();this.status=201;this.responseText=JSON.stringify(f.card);this.onload();}});}};
 await vm.runInContext('(async()=>{account={user:{id:"owner"}};await initializeDrafts(createDraftStore);state.profile={name:"Test"};draft.title="Publish job";photos={before:[{id:crypto.randomUUID(),image:"data:image/jpeg;base64,YQ=="}],after:[{id:crypto.randomUUID(),image:"data:image/jpeg;base64,Yg=="}]};composer(app);shell=()=>{};share=()=>{};})()',f.context);
 const form=d.querySelector('#create-form');Object.defineProperty(form,'elements',{value:{consent:{checked:true},inPortfolio:{checked:false}}});const submit=form.querySelector('button[type="submit"]');
 await form.onsubmit({preventDefault(){},submitter:submit});assert.equal(submit.textContent,'Retry publish');assert.equal(vm.runInContext('jobPhotoCount()',f.context),2);assert.match(d.querySelector('#publish-status').textContent,/saved on this device/);
 const store=createDraftStore(f.context.indexedDB);assert.equal((await store.load('owner')).draft.title,'Publish job');
 await form.onsubmit({preventDefault(){},submitter:submit});assert.equal(payloads.length,2);assert.equal(payloads[0].submissionId,payloads[1].submissionId);assert.equal(await store.load('owner'),null);
});

test('draft storage errors are visible and install banners stay hidden inside an installed app',async()=>{
 const f=await page();f.context.brokenStore=()=>({load:async()=>null,save:async()=>{throw new Error('QuotaExceeded');}});
 await vm.runInContext('(async()=>{account={user:{id:"owner"}};await initializeDrafts(brokenStore);draft.title="Job";await saveDraftNow();})()',f.context);
 assert.equal(vm.runInContext('draftSaved',f.context),false);assert.match(vm.runInContext('draftMessage',f.context),/could not save/);
 f.context.navigator.standalone=true;assert.equal(vm.runInContext('installBanner()',f.context),'');
});
