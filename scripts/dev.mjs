import http from 'node:http';
import fs from 'node:fs/promises';
import worker from '../worker/index.js';
const root='/tmp/proofpulse-dev-data';await fs.mkdir(root,{recursive:true});
const path=k=>root+'/'+Buffer.from(k).toString('base64url');
const BUCKET={async get(k){try{const data=await fs.readFile(path(k),'utf8');return {json:async()=>JSON.parse(data)}}catch{return null}},async put(k,v){await fs.writeFile(path(k),v)},async delete(k){await fs.rm(path(k),{force:true})},async head(k){return this.get(k)},async list({prefix}){return {objects:(await fs.readdir(root)).map(s=>Buffer.from(s,'base64url').toString()).filter(s=>s.startsWith(prefix)).map(key=>({key})),truncated:false}}};
http.createServer(async(req,res)=>{const origin='http://'+req.headers.host;let chunks=[];for await(const c of req)chunks.push(c);const body=Buffer.concat(chunks);const r=await worker.fetch(new Request(origin+req.url,{method:req.method,headers:req.headers,...(body.length?{body}: {})}),{BUCKET});res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()))}).listen(3000,'127.0.0.1',()=>console.log('Local: http://127.0.0.1:3000'));
