export const draftStoreBrowser=String.raw`
export function createDraftStore(indexedDB){
 let opening;
 function open(){if(!indexedDB)return Promise.reject(new Error('Device storage is unavailable'));if(!opening)opening=new Promise((resolve,reject)=>{const request=indexedDB.open('proovpulse-drafts',1);request.onupgradeneeded=()=>{if(!request.result.objectStoreNames.contains('drafts'))request.result.createObjectStore('drafts',{keyPath:'ownerId'});};request.onsuccess=()=>resolve(request.result);request.onerror=()=>{opening=null;reject(request.error||new Error('Device storage is unavailable'));};request.onblocked=()=>{opening=null;reject(new Error('Close other Proovpulse tabs and retry saving'));};});return opening;}
 async function transaction(ownerId,mode,action){if(!ownerId)throw new Error('Sign in before opening a draft');const db=await open();return new Promise((resolve,reject)=>{const tx=db.transaction('drafts',mode),store=tx.objectStore('drafts');let result;const request=action(store);request.onsuccess=()=>{result=request.result;};tx.oncomplete=()=>resolve(result??null);tx.onerror=tx.onabort=()=>reject(tx.error||request.error||new Error('Draft could not be saved'));});}
 return {
  async load(ownerId){return transaction(ownerId,'readonly',store=>store.get(ownerId));},
  async save(ownerId,data){return transaction(ownerId,'readwrite',store=>store.put({...data,ownerId,version:1,updatedAt:Date.now()}));},
  async remove(ownerId){return transaction(ownerId,'readwrite',store=>store.delete(ownerId));},
 };
}
`;
