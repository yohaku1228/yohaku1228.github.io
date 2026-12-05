import { cp, mkdir, writeFile } from 'node:fs/promises';
await mkdir(new URL('./public/', import.meta.url), { recursive: true });
await cp(new URL('./refresh/dist/', import.meta.url), new URL('./public/', import.meta.url), { recursive: true });
await writeFile(new URL('./public/_routes.json', import.meta.url), JSON.stringify({version:1,include:['/api/*'],exclude:[]}));
await writeFile(new URL('./public/_headers', import.meta.url), `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
/index.html
  Cache-Control: no-cache
/sw.js
  Cache-Control: no-cache
`);
console.log('Pages frontend ready: public/');
