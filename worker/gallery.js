import { imageEmbedHTML, imageEmbedBrowser } from './embed-view.js';
import { photoStorageKey } from './photos.js';
import { embedLoader, galleryBrowser, galleryHTML } from './portfolio-view.js';
export { embedLoader, galleryBrowser, galleryHTML } from './portfolio-view.js';
const galleryJSON=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const galleryRead=async(bucket,key)=>{const obj=await bucket.get(key);return obj?obj.json():null};
const galleryEscape=value=>String(value||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export async function saveGalleryItem(bucket,workspace,card){const key='gallery-items/'+workspace+'/'+card.id;if(card.inPortfolio)await bucket.put(key,JSON.stringify({id:card.id,title:card.title,neighborhood:card.neighborhood,date:card.date,photoCount:card.photos?.length||2}));else await bucket.delete(key);await bucket.put('gallery-version/'+workspace,JSON.stringify({version:crypto.randomUUID()}));}
export async function ownerGallery(request,env,workspace){
 if(request.method!=='PUT')return galleryJSON({error:'Method not allowed'},405);
 const d=await request.json(),old=await galleryRead(env.BUCKET,'gallery-config/'+workspace);
 if(typeof d.enabled!=='boolean'||typeof d.autoAdd!=='boolean')return galleryJSON({error:'Choose whether the gallery and automatic additions are enabled.'},400);
 const contactUrl=String(d.contactUrl||'').trim();if(contactUrl){let url;try{url=new URL(contactUrl)}catch{return galleryJSON({error:'Enter a valid contact page or WhatsApp URL.'},400)}if(url.protocol!=='https:'||url.username||url.password)return galleryJSON({error:'Use an HTTPS contact link.'},400);}
 const config={id:old?.id||crypto.randomUUID(),enabled:d.enabled,autoAdd:d.autoAdd,title:String(d.title||'Our recent work').trim().slice(0,100),description:String(d.description||'').trim().slice(0,400),serviceArea:String(d.serviceArea??old?.serviceArea??'').trim().slice(0,120),contactLabel:String(d.contactLabel??old?.contactLabel??'Get in touch').trim().slice(0,40)||'Get in touch',contactUrl};
 await env.BUCKET.put('gallery-config/'+workspace,JSON.stringify(config));await env.BUCKET.put('gallery-ids/'+config.id,JSON.stringify({workspace}));await env.BUCKET.put('gallery-version/'+workspace,JSON.stringify({version:crypto.randomUUID()}));return galleryJSON(config);
}
export async function galleryRoutes(request,env){
 const url=new URL(request.url),path=url.pathname;
 if(path==='/embed.js'||path==='/gallery.js')return new Response(path==='/embed.js'?embedLoader:(url.searchParams.get('view')==='embed'?imageEmbedBrowser:galleryBrowser),{headers:{'Content-Type':'text/javascript','Cache-Control':'public, max-age=60','X-Content-Type-Options':'nosniff'}});
 const page=path.match(/^\/(embed|g)\/([a-f0-9-]{36})$/);if(page&&request.method==='GET')return new Response((page[1]==='embed'?imageEmbedHTML(page[2],Math.max(1,Math.min(3,parseInt(url.searchParams.get('columns'))||3)),url.searchParams.get('theme')):galleryHTML(page[2],false,Math.max(1,Math.min(3,parseInt(url.searchParams.get('columns'))||3)),url.searchParams.get('theme'),url.searchParams.get('heading')!=='false')),{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Content-Security-Policy':"frame-ancestors *",'Referrer-Policy':'strict-origin-when-cross-origin'}});
 const api=path.match(/^\/api\/galleries\/([a-f0-9-]{36})$/);
 const media=path.match(/^\/media\/([a-f0-9-]{36})\/(?:(before|after)|photos\/([a-f0-9-]{36}))\.jpg$/);
 if(!api&&!media)return null;if(!env.BUCKET)return galleryJSON({error:'Gallery storage is unavailable.'},503);
 if(request.method!=='GET')return galleryJSON({error:'Method not allowed'},405);
 if(media){const card=await galleryRead(env.BUCKET,'public/'+media[1]);const selector=media[2]||media[3];if(!card)return new Response('Photo not found',{status:404});const key=photoStorageKey(card,selector);if(!key)return new Response('Photo not found',{status:404});const stored=card.imageStorage==='separate'?await galleryRead(env.BUCKET,key):null;if(stored?.redirectUrl)return new Response(null,{status:302,headers:{Location:stored.redirectUrl,'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'}});const image=stored?.image||card[selector];if(!image?.startsWith('data:image/jpeg;base64,'))return new Response('Photo not found',{status:404});return new Response(Uint8Array.from(atob(image.split(',')[1]),c=>c.charCodeAt(0)),{headers:{'Content-Type':'image/jpeg','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});}
 const pointer=await galleryRead(env.BUCKET,'gallery-ids/'+api[1]);if(!pointer)return galleryJSON({error:'Gallery not found'},404);
 const config=await galleryRead(env.BUCKET,'gallery-config/'+pointer.workspace);if(!config?.enabled||config.id!==api[1])return galleryJSON({error:'Gallery not found'},404);
 const profile=await galleryRead(env.BUCKET,'profiles/'+pointer.workspace);const version=await galleryRead(env.BUCKET,'gallery-version/'+pointer.workspace);let objects=[],cursor;do{const page=await env.BUCKET.list({prefix:'gallery-items/'+pointer.workspace+'/',cursor});objects.push(...page.objects);cursor=page.truncated?page.cursor:undefined;}while(cursor);
 const cards=(await Promise.all(objects.map(o=>galleryRead(env.BUCKET,o.key)))).filter(Boolean).sort((a,b)=>b.date.localeCompare(a.date)||a.id.localeCompare(b.id));
 const limit=Math.max(1,Math.min(24,parseInt(url.searchParams.get('limit'))||6)),offset=Math.max(0,parseInt(url.searchParams.get('offset'))||0);
 const q=(url.searchParams.get('q')||'').slice(0,200).toLocaleLowerCase(),area=(url.searchParams.get('area')||'').slice(0,100);
 const areas=[...new Set(cards.map(c=>c.neighborhood).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
 const selected=cards.filter(c=>(!q||(c.title+' '+c.neighborhood).toLocaleLowerCase().includes(q))&&(!area||c.neighborhood===area));
 if(url.searchParams.get('sort')==='old')selected.reverse();

 return galleryJSON({business:profile?.name||'Our business',color:profile?.color||'#e85231',title:config.title,description:config.description,contactUrl:config.contactUrl,contactLabel:config.contactLabel||'Get in touch',serviceArea:config.serviceArea||'',areas,featured:cards[0]||null,revision:version?.version||'legacy-'+cards.map(c=>c.id).join('-'),cards:selected.slice(offset,offset+limit),nextOffset:offset+limit<selected.length?offset+limit:null,total:selected.length,overallTotal:cards.length});
}
