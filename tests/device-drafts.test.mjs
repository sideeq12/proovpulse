import test from 'node:test';import assert from 'node:assert/strict';import {IDBFactory} from 'fake-indexeddb';import {draftStoreBrowser} from '../worker/draft-store.js';
const {createDraftStore}=await import('data:text/javascript;base64,'+Buffer.from(draftStoreBrowser).toString('base64'));

test('device drafts preserve photo order and metadata across store instances and stay scoped to the owner',async()=>{
 const db=new IDBFactory(),first=createDraftStore(db),data={submissionId:crypto.randomUUID(),draft:{title:'Unfinished job'},photos:{before:[{id:'one',image:'data:image/jpeg;base64,YQ=='}],after:[{id:'two',image:'data:image/jpeg;base64,Yg=='}]}};
 await first.save('owner-a',data);const restarted=createDraftStore(db),saved=await restarted.load('owner-a');assert.equal(saved.draft.title,'Unfinished job');assert.deepEqual(saved.photos,data.photos);assert.equal(saved.submissionId,data.submissionId);assert.equal(await restarted.load('owner-b'),null);
 await restarted.save('owner-b',{draft:{title:'Other job'}});await restarted.remove('owner-a');assert.equal(await first.load('owner-a'),null);assert.equal((await first.load('owner-b')).draft.title,'Other job');
});

test('draft payload cannot change its account key and unavailable storage fails explicitly',async()=>{
 const store=createDraftStore(new IDBFactory());await store.save('owner-a',{ownerId:'owner-b',version:999,draft:{title:'Test'}});assert.equal((await store.load('owner-a')).version,1);assert.equal(await store.load('owner-b'),null);
 await assert.rejects(createDraftStore(undefined).save('owner-a',{}),/unavailable/);
});
