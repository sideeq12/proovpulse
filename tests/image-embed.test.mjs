import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {setImmediate} from 'node:timers/promises';
import {parseHTML} from 'linkedom';
import {imageEmbedHTML,imageEmbedBrowser} from '../worker/embed-view.js';
import {galleryHTML} from '../worker/portfolio-view.js';

const id='aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
function card(index){return {id:'aaaaaaaa-aaaa-aaaa-aaaa-'+String(index).padStart(12,'0'),title:'Job '+index,photoCount:9};}
async function fixture(){
 const {document}=parseHTML(imageEmbedHTML(id,3));const messages=[],calls=[];let version='one',unavailable=false;
 const track=document.querySelector('#photo-track');Object.defineProperties(track,{clientWidth:{value:600},scrollWidth:{get:()=>track.querySelectorAll('.slide').length*200}});track.scrollLeft=0;track.scrollBy=({left})=>{track.scrollLeft+=left;};
 document.querySelector('#gallery-root').getBoundingClientRect=()=>({height:210});
 const window={addEventListener(){}};const context=vm.createContext({document,window,parent:{postMessage:m=>messages.push(m)},location:{search:'?limit=3'},getComputedStyle:()=>({}),URLSearchParams,AbortController,setTimeout,clearTimeout,setInterval:()=>0,console,fetch:async input=>{const url=new URL(input,'https://example.test');calls.push(url);if(unavailable)return Response.json({error:'missing'},{status:404});const offset=Number(url.searchParams.get('offset'));return Response.json({cards:offset===0?[card(1),card(2),card(3)]:[card(4)],nextOffset:offset===0?3:null,revision:version});}});
 vm.runInContext(imageEmbedBrowser,context);await setImmediate();await setImmediate();
 return {document,context,track,messages,calls,changeVersion:()=>{version='two';},disable:()=>{unavailable=true;}};
}

test('website embeds contain only a photo carousel, not portfolio headings, filters, or business text',()=>{
 const {document}=parseHTML(imageEmbedHTML(id,3,'dark'));
 assert.equal(document.querySelectorAll('h1,h2,select,input,footer,nav,svg').length,0);
 assert.equal(document.querySelector('#photo-track').getAttribute('tabindex'),'0');
 assert.equal(document.documentElement.dataset.theme,'dark');
 const standalone=parseHTML(galleryHTML(id,false)).document;assert.ok(standalone.querySelector('h1'));assert.ok(standalone.querySelector('#search'));assert.ok(standalone.querySelector('#area'));
});

test('embedded images scroll horizontally, open jobs, load additional slides, and resize the parent',async()=>{
 const f=await fixture();assert.equal(f.track.querySelectorAll('.slide').length,3);assert.equal(f.track.querySelectorAll('img').length,6);
 assert.equal(f.track.querySelector('a').getAttribute('target'),'_blank');assert.equal(f.track.querySelectorAll('.tag.before').length,3);
 assert.ok(f.messages.some(m=>m.type==='proovpulse:resize'&&m.height===210));
 await vm.runInContext('more()',f.context);assert.equal(f.track.querySelectorAll('.slide').length,4);
 f.track.scrollLeft=0;f.document.querySelector('#next').onclick();assert.ok(f.track.scrollLeft>0);
 assert.ok(f.calls.every(url=>!url.searchParams.has('area')&&!url.searchParams.has('q')));
});

test('embed refresh preserves loaded slides, and disabling a gallery removes its images',async()=>{
 const f=await fixture();await vm.runInContext('more()',f.context);f.changeVersion();await vm.runInContext('refresh()',f.context);assert.equal(f.track.querySelectorAll('.slide').length,4);
 f.disable();await vm.runInContext('refresh()',f.context);assert.equal(f.track.querySelectorAll('.slide').length,0);assert.match(f.document.querySelector('#status').textContent,/unavailable/);
});

test('previously published Netlify script snippets load and resize the current Workers image carousel',async()=>{
 const {embedLoader}=await import('../worker/portfolio-view.js');let frame,listener;
 const script={src:'https://proovpulse.netlify.app/embed.js',dataset:{},getAttribute:()=>id,insertAdjacentElement:(_where,iframe)=>{frame=iframe;}};
 const context=vm.createContext({document:{currentScript:script,createElement:()=>({style:{},contentWindow:{},setAttribute(){}})},window:{addEventListener:(_event,callback)=>{listener=callback;}},URL,URLSearchParams});
 vm.runInContext(embedLoader,context);
 assert.equal(new URL(frame.src).origin,'https://proovpulse.fastbraeen.workers.dev');
 listener({origin:'https://proovpulse.fastbraeen.workers.dev',source:frame.contentWindow,data:{type:'proovpulse:resize',gallery:id,height:180}});
 assert.equal(frame.style.height,'180px');
});
