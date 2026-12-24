import { build } from 'esbuild';
import { injectManifest } from 'workbox-build';
import { mkdir, writeFile, rm } from 'node:fs/promises';
for (const tag of ['a','b','c']) {
  const out = `.test-artifacts/pwa/${tag}`, version = `pwa-${tag.repeat(16)}`;
  await rm(out, { recursive: true, force: true }); // Fixed generated fixture directories only.
  await mkdir(out + '/assets', { recursive: true });
  const app = await build({ entryPoints: ['tests/fixtures/pwa-harness.tsx'], bundle: true, write: true, outdir: out + '/assets', entryNames: 'index-[hash]', metafile: true, minify: true, define: { __APP_VERSION__: JSON.stringify(version) }, jsx: 'automatic', format: 'esm' });
  const filename = Object.keys(app.metafile.outputs).find(p => p.endsWith('.js')).split('/').pop();
  await writeFile(out + '/index.html', `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="dabao-build" content="${version}"><link rel="stylesheet" href="/assets/main-01234567.css"><link rel="manifest" href="/manifest.webmanifest"></head><body><div id="root"></div><script type="module" src="/assets/${filename}"></script></body></html>`);
  await writeFile(out + '/assets/main-01234567.css', 'body{font:16px sans-serif;padding:24px}button{padding:12px}aside{background:#eef;border:1px solid blue;padding:12px}');
  await writeFile(out + '/manifest.webmanifest', JSON.stringify({name:'虛構更新測試',start_url:'/',display:'standalone'}));
  await build({ entryPoints: ['src/pwa/sw.js'], bundle: true, outfile: out + '/sw-input.js', minify: true, format: 'iife', define: { __APP_VERSION__: JSON.stringify(version), 'process.env.NODE_ENV': '"production"' } });
  await injectManifest({ swSrc: out + '/sw-input.js', swDest: out + '/sw.js', globDirectory: out, globPatterns: ['index.html','assets/*','manifest.webmanifest'], maximumFileSizeToCacheInBytes: 4*1024*1024 });
}
