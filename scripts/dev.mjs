import http from 'node:http';
import fs from 'node:fs/promises';
import {createHash,randomBytes} from 'node:crypto';
import worker from '../worker/index.js';
const root='/tmp/proofpulse-dev-data';await fs.mkdir(root,{recursive:true});
const path=k=>root+'/'+Buffer.from(k).toString('base64url');
const BUCKET={async get(k){try{const data=await fs.readFile(path(k),'utf8');return {json:async()=>JSON.parse(data)}}catch{return null}},async put(k,v,options={}){try{await fs.writeFile(path(k),v,options.onlyIf?.etagDoesNotMatch==='*'?{flag:'wx'}:{});return {key:k}}catch(error){if(error.code==='EEXIST')return null;throw error}},async delete(k){await fs.rm(path(k),{force:true})},async head(k){return this.get(k)},async list({prefix}){return {objects:(await fs.readdir(root)).map(s=>Buffer.from(s,'base64url').toString()).filter(s=>s.startsWith(prefix)).map(key=>({key})),truncated:false}}};
const sessions=new Map();
const cookieName='proovpulse_local_session';
const signInHTML=`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Local test sign-in · Proovpulse</title><style>body{font:16px/1.7 system-ui;background:#f6f6f8;color:#252630;margin:0;padding:45px 20px}main{max-width:470px;margin:5vh auto;background:white;border:1px solid #e1e1e8;border-radius:16px;padding:30px}h1{font-size:29px;letter-spacing:-1px;line-height:1.2}p{color:#777985}label{display:block;margin-top:18px;font-size:14px;font-weight:600}input{font:inherit;width:100%;box-sizing:border-box;border:1px solid #dedee6;border-radius:8px;padding:11px;margin:7px 0}button{border:0;border-radius:8px;background:#e85231;color:white;padding:13px;font:600 15px system-ui;width:100%;margin-top:22px;cursor:pointer}small{font-size:12px;color:#9a6a52}</style><main><small>DEVELOPMENT ONLY · NOT A VERIFIED ACCOUNT</small><h1>Try the owner account flow.</h1><p>This local preview simulates a signed-in owner. The hosted beta uses verified ChatGPT sign-in.</p><form method="post" action="/__local-signin"><label for="name">Name</label><input id="name" name="name" required maxlength="100" placeholder="Your name"><label for="email">Test email</label><input id="email" name="email" type="email" required maxlength="200" placeholder="owner@example.com"><button>Open local test account</button></form></main></html>`;
http.createServer(async(req,res)=>{try{
 if(!['127.0.0.1:3000','localhost:3000'].includes(req.headers.host)){res.writeHead(403);res.end('Invalid local host');return;}
 const origin='http://'+req.headers.host,url=new URL(req.url,origin);let chunks=[],size=0;for await(const chunk of req){size+=chunk.length;if(size>4500000){res.writeHead(413);res.end('Request too large');return}chunks.push(chunk);}const body=Buffer.concat(chunks);
 const cookie=(req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(cookieName+'='))?.slice(cookieName.length+1),user=sessions.get(cookie);
 if(url.pathname==='/signin-with-chatgpt'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});res.end(signInHTML);return;}
 if(url.pathname==='/__local-signin'){
  if(req.method!=='POST'||req.headers.origin!==origin){res.writeHead(403);res.end('Invalid sign-in request');return;}
  const data=new URLSearchParams(body.toString()),email=(data.get('email')||'').trim().toLowerCase(),name=(data.get('name')||'').trim();if(!email.includes('@')||!name||email.length>200||name.length>100){res.writeHead(400);res.end('Enter a name and test email.');return;}
  const id='local-'+createHash('sha256').update(email).digest('hex'),token=randomBytes(32).toString('hex');sessions.set(token,{id,email,name});res.writeHead(303,{'Location':'/app','Cache-Control':'no-store','Set-Cookie':cookieName+'='+token+'; HttpOnly; SameSite=Lax; Path=/'});res.end();return;
 }
 if(url.pathname==='/signout-with-chatgpt'){sessions.delete(cookie);res.writeHead(303,{'Location':'/','Cache-Control':'no-store','Set-Cookie':cookieName+'=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0'});res.end();return;}
 const headers=new Headers(req.headers);for(const name of [...headers.keys()])if(name.startsWith('oai-authenticated-'))headers.delete(name);
 if(user){headers.set('oai-authenticated-user-id',user.id);headers.set('oai-authenticated-user-email',user.email);headers.set('oai-authenticated-user-full-name',encodeURIComponent(user.name));headers.set('oai-authenticated-user-full-name-encoding','percent-encoded-utf-8');}
 const response=await worker.fetch(new Request(origin+req.url,{method:req.method,headers,...(body.length?{body}: {})}),{BUCKET,LOCAL_PREVIEW:true});res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
 }catch(error){console.error(error);res.writeHead(500);res.end('Local preview failed.');}
}).listen(3000,'127.0.0.1',()=>console.log('Local: http://127.0.0.1:3000 · Development-only account simulator'));
