import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {setImmediate} from 'node:timers/promises';
import {client,customerReviewContent} from '../worker/ui.js';

const card={id:'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',title:'Completed job',business:'Test business',date:'2026-12-04T00:00:00Z',before:'/before.jpg',after:'/after.jpg',color:'#e85231',reviewUrl:''};
async function render({readBlocked=false,writeBlocked=false,trackingFails=false,status=200}={}){
  const app={innerHTML:''},node={style:{}},requests=[];
  const context=vm.createContext({
    document:{querySelector:s=>s==='#app'?app:s==='#google-review'?null:node,querySelectorAll:()=>[],addEventListener(){}},
    location:{origin:'https://example.test',pathname:'/p/'+card.id},window:{addEventListener(){}},navigator:{},
    localStorage:{getItem(){return null;}},
    sessionStorage:{getItem(){if(readBlocked)throw new Error('Storage denied');return null;},setItem(){if(writeBlocked)throw new Error('Storage denied');}},
    setTimeout,clearTimeout,URL,console,
    fetch:async(path,options)=>{requests.push({path,method:options?.method||'GET'});if(path.endsWith('/view')){if(trackingFails)throw new Error('Tracking unavailable');return Response.json({ok:true});}return Response.json(status===200?card:{error:'Request failed'},{status});},
  });
  vm.runInContext('const customerReviewContent='+customerReviewContent.toString()+';\n'+client,context);
  await setImmediate();await setImmediate();
  return {html:app.innerHTML,requests};
}

test('public proof remains readable when browser storage reads and writes are blocked',async()=>{
  const result=await render({readBlocked:true,writeBlocked:true});
  assert.match(result.html,/Completed job/);assert.match(result.html,/Send private feedback/);assert.doesNotMatch(result.html,/isn’t available|couldn’t open/);
  assert.ok(result.requests.some(r=>r.path.endsWith('/view')));
});

test('optional view tracking failures never replace a valid proof page',async()=>{
  for(const settings of [{writeBlocked:true},{trackingFails:true}]){
    const result=await render(settings);assert.match(result.html,/customer-head/);assert.doesNotMatch(result.html,/isn’t available|couldn’t open/);
  }
});

test('public proof distinguishes missing records from temporary loading failures',async()=>{
  assert.match((await render({status:404})).html,/That card isn’t available/);
  const failed=await render({status:503});assert.match(failed.html,/We couldn’t open this proof/);assert.doesNotMatch(failed.html,/That card isn’t available/);
});
