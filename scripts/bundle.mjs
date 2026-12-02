import fs from 'node:fs';
const ui=fs.readFileSync('worker/ui.js','utf8').replaceAll('export const ','const ').replaceAll('export function ','function ');
const icons=fs.readFileSync('worker/icons.js','utf8').replace('export const ','const ');
const gallery=fs.readFileSync('worker/gallery.js','utf8').replaceAll('export const ','const ').replaceAll('export async function ','async function ').replaceAll('export function ','function ');
const auth=fs.readFileSync('worker/auth.js','utf8').replaceAll('export const ','const ').replaceAll('export async function ','async function ').replaceAll('export function ','function ');
const worker=fs.readFileSync('worker/index.js','utf8').replace("import { html, client, customerReviewContent } from './ui.js';",'').replace("import { icons } from './icons.js';",'').replace("import { galleryRoutes, ownerGallery, saveGalleryItem } from './gallery.js';",'').replace("import { requestOwner, accountWorkspace, bindAccountWorkspace, importLegacyWorkspace, publicLanding } from './auth.js';",'');
fs.writeFileSync('dist/server/index.js',ui+'\n'+icons+'\n'+gallery+'\n'+auth+'\n'+worker);
