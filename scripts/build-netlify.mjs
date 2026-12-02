import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { publicLanding } from '../worker/auth.js';
import { build } from 'esbuild';

await fs.rm('dist', { recursive: true, force: true });
await fs.mkdir('dist', { recursive: true });
// Only the safe static fallback is published. All server code is a Function.
await fs.writeFile('dist/index.html', publicLanding);
const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'proovpulse-netlify-build-'));
try {
  const entry = path.join(temporary, 'proovpulse.mjs');
  await build({ entryPoints: ['netlify/functions/proovpulse.mjs'], bundle: true, platform: 'node', target: 'node22', format: 'esm', outfile: entry, logLevel: 'warning' });
  const deployed = await import(pathToFileURL(entry).href);
  const root = await deployed.default(new Request('https://build-check.example/'));
  if (root.status !== 200 || !(await root.text()).includes('Create your free account')) throw new Error('Public landing build check failed');
  const protectedPage = await deployed.default(new Request('https://build-check.example/app'));
  if (protectedPage.status !== 302 || protectedPage.headers.get('Location') !== '/auth/sign-in') throw new Error('Owner route build check failed');
  if (deployed.config.path !== '/*') throw new Error('Function routing build check failed');
} finally {
  await fs.rm(temporary, { recursive: true, force: true });
}
console.log('Netlify build ready: publish dist; function netlify/functions/proovpulse.mjs.');
