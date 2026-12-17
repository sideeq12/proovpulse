import { requestOwner, accountWorkspace, bindAccountWorkspace, importLegacyWorkspace, publicLanding } from './auth.js';
import { galleryRoutes, ownerGallery, saveGalleryItem } from './gallery.js';
import { html, client, customerReviewScript } from './ui.js';
import { icons, brandSymbol, brandLogo } from './icons.js';
import { legalPage } from './legal.js';
import { marketingImages } from './marketing-images.js';
import { draftStoreBrowser } from './draft-store.js';
import { prepareJobPhotos, jobPhotoMetadata, jobPhotoKeys } from './photos.js';
import { seoResponse, isSeoPath, sitemap, robots } from './seo.js';
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const safe=s=>String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const read=async(b,k)=>{const o=await b.get(k);return o?o.json():null};
const hash=async t=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(t)))).map(x=>x.toString(16).padStart(2,'0')).join('');
export default {async fetch(req,env){try{
 const u=new URL(req.url),p=u.pathname,owner=Object.hasOwn(env,'AUTH_OWNER')?env.AUTH_OWNER:requestOwner(req);
 if(p==='/sitemap.xml')return new Response(sitemap(),{headers:{'Content-Type':'application/xml; charset=utf-8','Cache-Control':'public, max-age=3600','X-Content-Type-Options':'nosniff'}});
 if(p==='/robots.txt')return new Response(robots(),{headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'public, max-age=3600','X-Content-Type-Options':'nosniff'}});
 if(isSeoPath(p)){const page=seoResponse(p);return new Response(page||'Not found',{status:page?200:404,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'public, max-age=3600, s-maxage=86400','X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin'}});}
 const legal=legalPage(p);if(legal){if(!['GET','HEAD'].includes(req.method))return new Response('Method not allowed',{status:405,headers:{Allow:'GET, HEAD'}});return new Response(req.method==='HEAD'?null:legal,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin','Content-Security-Policy':"frame-ancestors 'none'",'X-Frame-Options':'DENY'}});}
 if(p==='/')return owner?new Response(null,{status:302,headers:{Location:'/app','Cache-Control':'private, no-store'}}):new Response(publicLanding,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 if((p==='/app'||p.startsWith('/app/'))&&!owner)return new Response(null,{status:302,headers:{Location:'/auth/sign-in','Cache-Control':'private, no-store'}});
 if(p==='/api/session'&&req.method!=='GET')return json({error:'Method not allowed'},405);
 if(p==='/api/session')return owner?json({user:{id:owner.id,name:owner.name,email:owner.email},localPreview:env.LOCAL_PREVIEW===true}):json({error:'Sign in to manage your business.',signInUrl:'/auth/sign-in'},401);
 const galleryResponse=await galleryRoutes(req,env);if(galleryResponse)return galleryResponse;
 if(p==='/draft-store.js')return new Response(draftStoreBrowser,{headers:{'Content-Type':'text/javascript','Cache-Control':'public, max-age=60'}});
 if(p==='/app.js')return new Response(customerReviewScript+'\n'+client,{headers:{'Content-Type':'text/javascript'}});
 if(/^\/icon-(192|512)\.png$/.test(p))return new Response(Uint8Array.from(atob(icons[p.match(/(192|512)/)[1]]),c=>c.charCodeAt(0)),{headers:{'Content-Type':'image/png','Cache-Control':'public, max-age=86400'}});
 if(p.startsWith('/examples/')){const name=p.slice('/examples/'.length);if(!Object.hasOwn(marketingImages,name))return new Response('Not found',{status:404});return new Response(req.method==='HEAD'?null:Uint8Array.from(atob(marketingImages[name]),c=>c.charCodeAt(0)),{headers:{'Content-Type':'image/webp','Cache-Control':'public, max-age=86400','X-Content-Type-Options':'nosniff'}});}
 if(p==='/brand-logo.jpg')return new Response(Uint8Array.from(atob(brandLogo),c=>c.charCodeAt(0)),{headers:{'Content-Type':'image/jpeg','Cache-Control':'public, max-age=3600'}});
 if(p==='/icon.svg')return new Response(brandSymbol,{headers:{'Content-Type':'image/svg+xml'}});
 if(p==='/manifest.webmanifest')return new Response(JSON.stringify({id:'/',name:'Proovpulse — Your work speaks.',short_name:'Proovpulse',description:'Publish job photos, share your work, and keep your website gallery current.',start_url:'/app',scope:'/',display:'standalone',background_color:'#f6f6f8',theme_color:'#e85231',prefer_related_applications:false,icons:[{src:'/icon-192.png',sizes:'192x192',type:'image/png',purpose:'any'},{src:'/icon-512.png',sizes:'512x512',type:'image/png',purpose:'any'},{src:'/icon-512.png',sizes:'512x512',type:'image/png',purpose:'maskable'}],shortcuts:[{name:'New job',short_name:'New job',url:'/app?new=1',icons:[{src:'/icon-192.png',sizes:'192x192'}]}]}),{headers:{'Content-Type':'application/manifest+json','Cache-Control':'no-cache'}});
 if(p==='/sw.js')return new Response(`const C='proovpulse-pwa-v3';self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(C).then(c=>c.addAll(['/app.js','/draft-store.js','/icon.svg','/icon-192.png','/icon-512.png'])))});self.addEventListener('activate',e=>e.waitUntil(Promise.all([self.clients.claim(),caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==C).map(k=>caches.delete(k))))])));self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin||u.pathname.startsWith('/api/'))return;if(e.request.mode==='navigate'){e.respondWith(fetch(e.request).catch(()=>new Response('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Proovpulse is offline</title><main style="font:18px system-ui;max-width:500px;margin:15vh auto;padding:24px"><h1>You’re offline.</h1><p>Saved drafts remain on this device. Reconnect to sign in and continue your job. Publishing requires a connection.</p></main>',{headers:{'Content-Type':'text/html'}})));return}e.respondWith(fetch(e.request).catch(()=>caches.match(e.request)))});`,{headers:{'Content-Type':'text/javascript','Cache-Control':'no-cache'}});
 if(p.startsWith('/api/')){
  if(!env.BUCKET)return json({error:'Cloud storage is not configured.'},503);
  if(req.method!=='GET'&&req.headers.get('Origin')!==u.origin)return json({error:'Invalid request origin'},403);
  const publicMatch=p.match(/^\/api\/public\/([a-f0-9-]{36})(?:\/(view|click|feedback))?$/);
  if(publicMatch){const id=publicMatch[1],action=publicMatch[2],card=await read(env.BUCKET,'public/'+id);if(!card)return json({error:'Card not found'},404);
   if(req.method==='GET'&&!action){const {workspace,...visible}=card;return json({...visible,before:'/media/'+card.id+'/before.jpg',after:'/media/'+card.id+'/after.jpg'});}
   if(req.method==='POST'&&['view','click','feedback'].includes(action)){
    if(action==='click'&&!card.reviewUrl)return json({error:'This card has no Google review link.'},400);
    if(action==='feedback'){const d=await req.json();if(typeof d.message!=='string'||!d.message.trim()||d.message.length>3000)return json({error:'Please enter feedback (up to 3,000 characters).'},400);await env.BUCKET.put('feedback/'+card.workspace+'/'+crypto.randomUUID(),JSON.stringify({cardId:id,title:card.title,name:String(d.name||'Customer').slice(0,100),message:d.message.trim(),date:new Date().toISOString()}));}
    else await env.BUCKET.put('events/'+card.workspace+'/'+id+'/'+action+'/'+crypto.randomUUID(),JSON.stringify({date:new Date().toISOString()}));
    return json({ok:true});
   }return json({error:'Method not allowed'},405);
  }
  if(!owner)return json({error:'Sign in to manage your business.'},401);
  if(p==='/api/account/import')return importLegacyWorkspace(req,env,owner);
  const account=await accountWorkspace(env.BUCKET,owner);
  const workspace=req.method==='GET'?account.workspace:await bindAccountWorkspace(env.BUCKET,owner);
  if(p==='/api/workspace'&&req.method==='GET'){
   const profile=await read(env.BUCKET,'profiles/'+workspace);
   const gallery=await read(env.BUCKET,'gallery-config/'+workspace);
   const all=async prefix=>{let objs=[],cursor;do{const list=await env.BUCKET.list({prefix,cursor});objs.push(...list.objects);cursor=list.truncated?list.cursor:undefined;}while(cursor);return objs};
   const [items,feedback,events]=await Promise.all([all('cards/'+workspace+'/'),all('feedback/'+workspace+'/'),all('events/'+workspace+'/')]);
   const cards=(await Promise.all(items.map(i=>read(env.BUCKET,i.key)))).filter(Boolean).sort((a,b)=>b.date.localeCompare(a.date));
   for(const c of cards){c.views=events.filter(e=>e.key.includes('/'+c.id+'/view/')).length;c.clicks=events.filter(e=>e.key.includes('/'+c.id+'/click/')).length;}
   return json({profile,gallery,cards:cards.map(c=>({...c,before:'/media/'+c.id+'/before.jpg',after:'/media/'+c.id+'/after.jpg'})),feedback:(await Promise.all(feedback.map(i=>read(env.BUCKET,i.key)))).filter(Boolean).sort((a,b)=>b.date.localeCompare(a.date))});
  }
  if(p==='/api/gallery')return ownerGallery(req,env,workspace);
  if(p==='/api/profile'&&req.method==='PUT'){const d=await req.json();let reviewUrl=String(d.reviewUrl||'').trim();if(reviewUrl){let v;try{v=new URL(reviewUrl)}catch{return json({error:'Enter a valid Google review URL'},400)}if(v.protocol!=='https:'||!['google.com','www.google.com','g.page','maps.app.goo.gl','search.google.com'].includes(v.hostname))return json({error:'Use a Google review link (google.com, g.page or maps.app.goo.gl).'},400)}const profile={name:String(d.name||'My business').slice(0,100),reviewUrl,color:/^#[a-f0-9]{6}$/i.test(d.color)?d.color:'#e85231'};await env.BUCKET.put('profiles/'+workspace,JSON.stringify(profile));return json(profile);}
  if(p==='/api/cards'&&req.method==='POST'){
   if(Number(req.headers.get('Content-Length'))>21000000)return json({error:'The photo collection is too large.'},413);
   const reader=req.body?.getReader();let size=0,raw='';const decoder=new TextDecoder();if(reader){while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>21000000){await reader.cancel();return json({error:'The photo collection is too large.'},413)}raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();}
   let d;try{d=JSON.parse(raw)}catch{return json({error:'Invalid job details.'},400)}if(!d.title?.trim()||d.title.length>120)return json({error:'Add a job title (up to 120 characters).'},400);
   const prepared=prepareJobPhotos(d);if(prepared.error)return json({error:prepared.error},400);
   const profile=await read(env.BUCKET,'profiles/'+workspace);if(!profile?.name)return json({error:'Save your business name first.'},400);
   const gallery=await read(env.BUCKET,'gallery-config/'+workspace);
   const inPortfolio=typeof d.inPortfolio==='boolean'?d.inPortfolio:gallery?.autoAdd===true;
   let id=crypto.randomUUID(),uploadLock=null;
   if(d.submissionId!==undefined){
    if(typeof d.submissionId!=='string'||!/^[a-f0-9-]{36}$/.test(d.submissionId))return json({error:'Invalid submission ID. Please reload your saved draft.'},400);
    const digest=await hash(workspace+':'+d.submissionId);id=digest.slice(0,8)+'-'+digest.slice(8,12)+'-4'+digest.slice(13,16)+'-a'+digest.slice(17,20)+'-'+digest.slice(20,32);
    const existing=await read(env.BUCKET,'cards/'+workspace+'/'+id);if(existing)return json(existing);
    uploadLock='uploads/'+workspace+'/'+d.submissionId;const pending=await read(env.BUCKET,uploadLock);
    if(pending&&Date.parse(pending.expiresAt)>Date.now())return json({error:'This job is still publishing. Wait a few seconds and retry the same draft.'},409);
    if(pending)await env.BUCKET.delete(uploadLock);
    const reserved=await env.BUCKET.put(uploadLock,JSON.stringify({id,expiresAt:new Date(Date.now()+600000).toISOString()}),{onlyIf:{etagDoesNotMatch:'*'}});
    if(!reserved)return json({error:'This job is already publishing. Please retry in a few seconds.'},409);
   }
   const card={id,workspace,inPortfolio,title:d.title.trim(),neighborhood:String(d.neighborhood||'').slice(0,100),before:'/media/'+id+'/before.jpg',after:'/media/'+id+'/after.jpg',imageStorage:'separate',photos:jobPhotoMetadata(id,prepared.photos),featured:prepared.featured,date:new Date().toISOString(),business:profile.name,reviewUrl:profile.reviewUrl,color:profile.color};
   const uploads=await Promise.allSettled(prepared.photos.map(photo=>env.BUCKET.put('images/'+id+'/'+photo.id,JSON.stringify({image:photo.image}))));
   if(uploads.some(result=>result.status==='rejected')){await Promise.allSettled([...jobPhotoKeys(card),...(uploadLock?[uploadLock]:[])].map(key=>env.BUCKET.delete(key)));return json({error:'Some photos could not be uploaded. Please try again.'},503);}
   try{await env.BUCKET.put('cards/'+workspace+'/'+id,JSON.stringify(card));await env.BUCKET.put('public/'+id,JSON.stringify(card));await saveGalleryItem(env.BUCKET,workspace,card);}catch(error){await Promise.allSettled([...jobPhotoKeys(card),'cards/'+workspace+'/'+id,'public/'+id,'gallery-items/'+workspace+'/'+id,...(uploadLock?[uploadLock]:[])].map(key=>env.BUCKET.delete(key)));throw error;}
   if(uploadLock)await env.BUCKET.delete(uploadLock).catch(()=>{});
   return json(card,201);
  }
  const patch=p.match(/^\/api\/cards\/([a-f0-9-]{36})$/);if(patch&&req.method==='PATCH'){const card=await read(env.BUCKET,'cards/'+workspace+'/'+patch[1]);if(!card)return json({error:'Card not found'},404);const d=await req.json();if(typeof d.inPortfolio!=='boolean')return json({error:'Choose whether to show this job in your gallery.'},400);card.inPortfolio=d.inPortfolio;await env.BUCKET.put('cards/'+workspace+'/'+card.id,JSON.stringify(card));await env.BUCKET.put('public/'+card.id,JSON.stringify(card));await saveGalleryItem(env.BUCKET,workspace,card);return json({...card,before:'/media/'+card.id+'/before.jpg',after:'/media/'+card.id+'/after.jpg'});}
  const del=p.match(/^\/api\/cards\/([a-f0-9-]{36})$/);if(del&&req.method==='DELETE'){const card=await read(env.BUCKET,'cards/'+workspace+'/'+del[1]);if(!card)return json({error:'Card not found'},404);await Promise.all([...jobPhotoKeys(card),'cards/'+workspace+'/'+del[1],'public/'+del[1],'gallery-items/'+workspace+'/'+del[1]].map(key=>env.BUCKET.delete(key)));await env.BUCKET.put('gallery-version/'+workspace,JSON.stringify({version:crypto.randomUUID()}));return json({ok:true})}
  return json({error:'Not found'},404);
 }
 const publicCard=p.match(/^\/p\/([a-f0-9-]{36})$/);if(p!=='/app'&&!p.startsWith('/app/')&&!publicCard)return new Response('Not found',{status:404,headers:{'Content-Type':'text/plain'}});
 let meta='Your work speaks. Make it count.';const m=p.match(/^\/p\/([a-f0-9-]{36})$/);if(m&&env.BUCKET){const c=await read(env.BUCKET,'public/'+m[1]);if(c)meta=c.title+' · '+c.business;}
 return new Response(html.replace('<!--META-->',`<meta property="og:title" content="${safe(meta)}"><meta name="description" content="Create and share beautiful before-and-after job cards. Turn great work into honest customer reviews.">`),{headers:{'Content-Type':'text/html; charset=utf-8','X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin','Cache-Control':owner?'private, no-store':'no-store','Vary':'Cookie',...(p==='/app'||p.startsWith('/app/')?{'Content-Security-Policy':"frame-ancestors 'none'",'X-Frame-Options':'DENY'}:{})}});
 }catch(e){console.error('Proovpulse application request failed',{type:e?.name||'Error'});return json({error:'Something went wrong. Please try again.'},500)}}};
