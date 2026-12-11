import test from 'node:test';import assert from 'node:assert/strict';import {parseHTML} from 'linkedom';import worker from '../worker/index.js';import {legalPage} from '../worker/legal.js';import {publicLanding} from '../worker/landing.js';import {authPage} from '../server/auth.mjs';
test('privacy, terms, support and deletion pages are public without storage or authentication',async()=>{
 for(const path of ['/privacy','/terms','/support','/delete-account']){
  const response=await worker.fetch(new Request('https://proovpulse.com'+path),{AUTH_OWNER:null});assert.equal(response.status,200);assert.match(response.headers.get('Content-Type'),/text\/html/);assert.equal(response.headers.get('Cache-Control'),'no-store');
  const html=await response.text(),{document}=parseHTML(html);assert.equal(document.querySelectorAll('h1').length,1);assert.ok(html.includes('hello@proovpulse.com'));assert.ok(!html.includes('being configured'));assert.ok(document.querySelector('a[href="/privacy"]'));
  assert.equal((await worker.fetch(new Request('https://proovpulse.com'+path,{method:'POST'}),{AUTH_OWNER:null})).status,405);
 }
});
test('policies state current deletion limits and legal links are reachable from signup and homepage',()=>{
 assert.match(legalPage('/delete-account'),/does not have a self-service account deletion button/);assert.match(legalPage('/privacy'),/Removing a project from your portfolio does not make its individual link private/);assert.match(legalPage('/terms'),/No payment is authorized merely by creating a beta account/);
 for(const page of [publicLanding,authPage()])for(const path of ['/privacy','/terms','/support'])assert.ok(page.includes('href="'+path+'"'));
 assert.equal(legalPage('/unrelated'),null);
});
