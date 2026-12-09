// The shared core accepts legacy gateway/local-test identity headers only when an
// adapter has not supplied AUTH_OWNER. Netlify always supplies a verified owner
// (or null) and removes all client-supplied identity headers.
const authRead=async(bucket,key)=>{const object=await bucket.get(key);return object?object.json():null};
const authJSON=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store','Vary':'Cookie','X-Content-Type-Options':'nosniff'}});
export async function identityHash(value){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)))).map(n=>n.toString(16).padStart(2,'0')).join('');}
export function requestOwner(request){
 const id=request.headers.get('oai-authenticated-user-id'),email=request.headers.get('oai-authenticated-user-email');if(!id||!email)return null;
 let name=request.headers.get('oai-authenticated-user-full-name');if(name&&request.headers.get('oai-authenticated-user-full-name-encoding')==='percent-encoded-utf-8'){try{name=decodeURIComponent(name)}catch{name=null}}
 return {id,email,name:name||email};
}
export async function accountWorkspace(bucket,owner){const id=await identityHash('owner:'+owner.id),record=await authRead(bucket,'account-workspaces/'+id);return {accountId:id,workspace:record?.workspace||id,linked:!!record};}
export async function importLegacyWorkspace(request,env,owner){
 if(request.method!=='POST')return authJSON({error:'Method not allowed'},405);
 const body=await request.json(),key=String(body.workspaceKey||'').trim();if(!/^[a-f0-9]{64}$/.test(key))return authJSON({error:'Enter the 64-character key from your earlier workspace.'},400);
 const target=await identityHash(key),account=await accountWorkspace(env.BUCKET,owner);
 if(account.linked)return account.workspace===target?authJSON({ok:true}):authJSON({error:'This account is already linked to a workspace.'},409);
 // Reserve this account's destination before allowing writes. All owner mutations
 // bind through this same record, so a claim cannot race with a new workspace.
 const existingProfile=await env.BUCKET.head('profiles/'+target);if(!existingProfile)return authJSON({error:'No earlier workspace was found for this key.'},404);
 const ownProfile=await env.BUCKET.head('profiles/'+account.workspace),ownGallery=await env.BUCKET.head('gallery-config/'+account.workspace);
 if(ownProfile||ownGallery)return authJSON({error:'Import into a new account before creating a business or gallery.'},409);
 const reservation=await env.BUCKET.put('workspace-owners/'+target,JSON.stringify({accountId:account.accountId}),{onlyIf:{etagDoesNotMatch:'*'}});
 if(!reservation){const existing=await authRead(env.BUCKET,'workspace-owners/'+target);if(existing?.accountId!==account.accountId)return authJSON({error:'This workspace has already been linked to another account.'},409);}
 const linked=await env.BUCKET.put('account-workspaces/'+account.accountId,JSON.stringify({workspace:target,importedAt:new Date().toISOString()}),{onlyIf:{etagDoesNotMatch:'*'}});
 if(!linked){const current=await authRead(env.BUCKET,'account-workspaces/'+account.accountId);if(current?.workspace!==target)return authJSON({error:'This account already has a workspace. Reload before continuing.'},409);}
 return authJSON({ok:true});
}
export async function bindAccountWorkspace(bucket,owner){const account=await accountWorkspace(bucket,owner);if(account.linked)return account.workspace;await bucket.put('account-workspaces/'+account.accountId,JSON.stringify({workspace:account.workspace,createdAt:new Date().toISOString()}),{onlyIf:{etagDoesNotMatch:'*'}});return (await accountWorkspace(bucket,owner)).workspace;}
export { publicLanding } from './landing.js';
