import test from 'node:test';import assert from 'node:assert/strict';import worker from '../worker/index.js';import {cleanupEphemeralRecords} from '../server/cleanup.mjs';

test('home-screen manifest opens the owner app, provides install icons and a New job shortcut',async()=>{
 const response=await worker.fetch(new Request('https://example.test/manifest.webmanifest'),{});assert.match(response.headers.get('Content-Type'),/application\/manifest\+json/);const manifest=await response.json();assert.equal(manifest.id,'/');assert.equal(manifest.start_url,'/app');assert.equal(manifest.scope,'/');assert.equal(manifest.display,'standalone');assert.ok(manifest.icons.some(icon=>icon.sizes==='192x192'));assert.ok(manifest.icons.some(icon=>icon.sizes==='512x512'&&icon.purpose==='maskable'));assert.equal(manifest.shortcuts[0].url,'/app?new=1');
 const sw=await(await worker.fetch(new Request('https://example.test/sw.js'),{})).text();assert.ok(sw.includes('/draft-store.js'));assert.ok(sw.includes('Saved drafts remain on this device'));assert.ok(!sw.includes("c.addAll(['/app'"));
});

test('scheduled cleanup only removes expired auth/upload records in the configured namespace',async()=>{
 const calls=[],query={delete(){calls.push(['delete']);return query;},eq(...args){calls.push(['eq',...args]);return query;},or(...args){calls.push(['or',...args]);return query;},lt(...args){calls.push(['lt',...args]);return Promise.resolve({error:null});}};
 await cleanupEphemeralRecords({SUPABASE_URL:'https://example.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'secret-test',PROOVPULSE_DATA_NAMESPACE:'staging'},()=>({from:name=>{assert.equal(name,'proovpulse_records');return query;}}));
 assert.ok(calls.some(c=>c[0]==='eq'&&c[1]==='namespace'&&c[2]==='staging'));assert.ok(calls.some(c=>c[0]==='or'&&c[1]==='key.like.auth-flows/%,key.like.uploads/%'));assert.ok(calls.some(c=>c[0]==='lt'&&c[1]==='value->>expiresAt'));
});
