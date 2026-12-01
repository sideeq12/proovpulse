import fs from 'node:fs';
const ui=fs.readFileSync('worker/ui.js','utf8').replaceAll('export const ','const ');
const icons=fs.readFileSync('worker/icons.js','utf8').replace('export const ','const ');
const worker=fs.readFileSync('worker/index.js','utf8').replace("import { html, client } from './ui.js';",'').replace("import { icons } from './icons.js';",'');
fs.writeFileSync('dist/server/index.js',ui+'\n'+icons+'\n'+worker);
