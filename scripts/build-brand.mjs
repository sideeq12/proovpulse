import sharp from 'sharp';
import {readFile,writeFile} from 'node:fs/promises';
// Vector rendition of the supplied overlapping-frame mark; padded for maskable icons.
const svg='<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512"><rect width="512" height="512" fill="#fff"/><g transform="translate(115 95) scale(.54)" fill="#ff604b"><path fill-rule="evenodd" d="M0 0H378V70L268 280H336V164H378V350H214L336 121V42H42V280H121V121H286L264 164H181V593H121V350H0ZM181 401H476V164H378L400 121H518V472H181Z"/></g></svg>';
await writeFile('assets/brand/proovpulse-symbol.svg',svg);
const icons={};
for(const size of [192,512]){const png=await sharp(Buffer.from(svg)).resize(size,size).png().toBuffer();icons[size]=png.toString('base64');await writeFile(`assets/brand/icon-${size}.png`,png);}
const logo=(await readFile('assets/brand/proovpulse-logo.jpg')).toString('base64');
await writeFile('worker/icons.js',`// Generated brand assets. Source: assets/brand/.\nexport const icons=${JSON.stringify(icons)};\nexport const brandSymbol=${JSON.stringify(svg)};\nexport const brandLogo=${JSON.stringify(logo)};\n`);
