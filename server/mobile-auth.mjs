// Private, short-lived records in the existing server-only Postgres repository.
// The requesting app holds a secret cookie. A different email browser must show
// a completion code, never silently deliver a victim's session to a requester.
const TTL = 15 * 60 * 1000;
const digest = async value => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)))).map(n=>n.toString(16).padStart(2,'0')).join('');
const random = () => crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','');
const name = request => new URL(request.url).protocol==='https:'?'__Host-pp_handoff':'pp_handoff';
const cookie = (request,value='',clear=false) => name(request)+'='+encodeURIComponent(value)+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+(clear?'0':'900')+(new URL(request.url).protocol==='https:'?'; Secure':'');
const read = async(store,key)=>{const row=await store.get(key);return row?row.json():null;};
const key = id => 'auth-flows/'+id;
export function handoffCookie(request,cookies){const value=cookies[name(request)]||'';const match=value.match(/^([a-f0-9]{32})\.([a-f0-9]{64})$/);return match?{id:match[1],secret:match[2]}:null;}
export async function beginHandoff(request,store,email){const id=crypto.randomUUID().replaceAll('-',''),secret=random();const flow={id,email,origin:new URL(request.url).origin,claimHash:await digest(secret),state:'pending',expiresAt:new Date(Date.now()+TTL).toISOString()};await store.put(key(id),JSON.stringify(flow),{onlyIf:{etagDoesNotMatch:'*'}});return {flow,cookie:cookie(request,id+'.'+secret)};}
export async function getHandoff(store,id){if(!/^[a-f0-9]{32}$/.test(id||''))return null;const flow=await read(store,key(id));if(!flow||Date.parse(flow.expiresAt)<=Date.now())return null;return flow;}
export async function ownedHandoff(request,store,cookies){const claim=handoffCookie(request,cookies);if(!claim)return null;const flow=await getHandoff(store,claim.id);return flow&&flow.origin===new URL(request.url).origin&&flow.claimHash===await digest(claim.secret)?flow:null;}
export async function saveHandoff(store,flow){await store.put(key(flow.id),JSON.stringify(flow));}
export async function verifyHandoff(store,flow,session){const bytes=new Uint32Array(1);crypto.getRandomValues(bytes);const code=String(bytes[0]%100000000).padStart(8,'0');flow={...flow,state:'verified',session,codeHash:await digest(flow.id+':'+code)};delete flow.verifiers;await saveHandoff(store,flow);return {flow,code};}
export async function claimHandoff(store,flow,code,{sameBrowser=false}={}){
 if(flow.state!=='verified'||!flow.session)return {error:'This sign-in request is no longer available.'};
 if(!sameBrowser){
  let slot=false;for(let i=0;i<5;i++){const result=await store.put(key(flow.id)+'/attempt-'+i,JSON.stringify({expiresAt:flow.expiresAt}),{onlyIf:{etagDoesNotMatch:'*'}});if(result){slot=true;break;}}
  if(!slot){await saveHandoff(store,{id:flow.id,origin:flow.origin,claimHash:flow.claimHash,state:'expired',expiresAt:flow.expiresAt});return {error:'Too many attempts. Request a new sign-in link.'};}
  if(!/^[0-9]{8}$/.test(code||'')||await digest(flow.id+':'+code)!==flow.codeHash)return {error:'That completion code is incorrect. Use the code shown after opening your email link.'};
 }
 const won=await store.put(key(flow.id)+'/claimed',JSON.stringify({expiresAt:flow.expiresAt}),{onlyIf:{etagDoesNotMatch:'*'}});
 if(!won)return {error:'This sign-in was already completed. Open Proovpulse again.'};
 const session=flow.session;await saveHandoff(store,{id:flow.id,origin:flow.origin,claimHash:flow.claimHash,state:'consumed',expiresAt:flow.expiresAt});return {session};
}
export const clearHandoffCookie=request=>cookie(request,'',true);
export const mobileAuthBrowser=String.raw`
const status=document.querySelector('#handoff-status'),form=document.querySelector('#handoff-form');let stopped=false,checking=false;
async function check(){if(stopped||checking||document.hidden)return;checking=true;try{const response=await fetch('/auth/handoff/status',{credentials:'same-origin',cache:'no-store'});const data=await response.json();if(data.state==='signed-in'){stopped=true;location.replace('/app');return;}if(data.state==='verified'){status.textContent='Email verified. Enter the 8-digit code shown in the browser where your email link opened.';form.hidden=false;}else if(data.state==='expired'){stopped=true;form.hidden=true;status.textContent='This request expired. Request a new sign-in link below.';}}catch{}finally{checking=false;}}
document.addEventListener('visibilitychange',check);window.addEventListener('pageshow',check);window.addEventListener('online',check);setInterval(check,5000);check();
const resend=document.querySelector('#resend-link');if(resend){let remaining=60;resend.disabled=true;const timer=setInterval(()=>{remaining--;resend.textContent=remaining>0?'Resend link in '+remaining+'s':'Resend sign-in link';if(remaining<=0){clearInterval(timer);resend.disabled=false;}},1000);}
if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});
`;
