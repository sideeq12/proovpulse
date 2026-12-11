import sharp from 'sharp';
import {mkdir,writeFile} from 'node:fs/promises';
await mkdir('assets/home',{recursive:true});
const images={};
for(const group of ['A','B','C','A1','B1','C1'])for(const stage of ['Before','After']){
 const name=(stage+'-'+group).toLowerCase()+'.webp';
 const bytes=await sharp(`assets/${stage}${group}.jpeg`).rotate().resize({width:800,withoutEnlargement:true}).webp({quality:70}).toBuffer();
 await writeFile('assets/home/'+name,bytes);images[name]=bytes.toString('base64');
 console.log(name,Math.round(bytes.length/1024)+' KB');
}
for(const name of ['app-home','project-detail','project-library','app-feed']){
 const bytes=await sharp(`assets/screenshots/${name}.jpeg`).rotate().resize({width:640,withoutEnlargement:true}).webp({quality:85}).toBuffer();
 await writeFile(`assets/home/${name}.webp`,bytes);images[name+'.webp']=bytes.toString('base64');
 console.log(name,Math.round(bytes.length/1024)+' KB');
}
await writeFile('worker/marketing-images.js','// Generated from user-supplied homepage examples by scripts/build-marketing-images.mjs.\nexport const marketingImages='+JSON.stringify(images)+';\n');
