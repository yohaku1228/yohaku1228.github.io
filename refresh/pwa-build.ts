import { createHash } from 'node:crypto'
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { Plugin } from 'vite'

const worker = String.raw`
const scope = self.registration.scope
const cachePrefix = 'household-shell:' + scope + ':'
const cacheName = cachePrefix + REVISION
const shell = new URL('index.html', scope).href
const assets = new Set(FILES.map(path => new URL(path, scope).href))

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll([...assets])))
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith(cachePrefix) && name !== cacheName) await caches.delete(name)
    }
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', event => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  const isAppEntry = url.href.startsWith(scope) &&
    (url.pathname === new URL(scope).pathname || url.pathname === new URL(shell).pathname)
  if (request.mode === 'navigate' && isAppEntry) {
    event.respondWith(fetch(request).catch(async () => {
      const cache = await caches.open(cacheName)
      return await cache.match(shell) || Response.error()
    }))
  } else if (assets.has(request.url)) {
    // These files are immutable build output, independent of headers such as Origin.
    event.respondWith(caches.open(cacheName).then(async cache => await cache.match(request.url, { ignoreVary: true }) || fetch(request)))
  }
})
self.addEventListener('push', event => {
  let message = { title: 'MoneyFlow Manager', body: 'アプリを開いてご確認ください。', path: '/?view=home', tag: 'moneyflow' }
  try { if (event.data) message = { ...message, ...event.data.json() } } catch {}
  let target = new URL('/?view=home', self.location.origin)
  try { const url = new URL(message.path, self.location.origin); if (url.origin === self.location.origin && url.pathname === '/') target = url } catch {}
  const characters = ['cloud','moon','bloom','ribbon','pudding','leaf','drop','sprout','stars']
  const character = characters[Math.floor(Math.random() * characters.length)]
  const ios = /iPhone|iPad|iPod/.test(self.navigator?.userAgent || '') || /Macintosh/.test(self.navigator?.userAgent || '')
  const options = {
    body: String(message.body || '').slice(0,1200), icon: new URL('companions/notifications/' + character + '.png', scope).href,
    badge: new URL('icons/icon-192.png', scope).href, tag: String(message.tag || 'moneyflow'), renotify: message.kind === 'arrival',
    data: { url: target.href }
  }
  if (ios) { delete options.icon; delete options.badge }
  event.waitUntil((async () => {
    try { await self.registration.showNotification(String(message.title).slice(0,120), options) }
    catch {
      await self.registration.showNotification(String(message.title).slice(0,120), {
        body: options.body, data: options.data
      })
    }
  })())
})
self.addEventListener('notificationclick', event => {
  event.notification.close()
  event.waitUntil((async () => {
    let url = new URL('/?view=home', self.location.origin)
    try { const target = new URL(event.notification.data?.url); if (target.origin === self.location.origin && target.pathname === '/') url = target } catch {}
    const view = ['home','records','dinner'].includes(url.searchParams.get('view')) ? url.searchParams.get('view') : 'home'
    for (const client of await self.clients.matchAll({type:'window',includeUncontrolled:true})) {
      if (new URL(client.url).origin === self.location.origin && 'focus' in client) { client.postMessage({type:'notification-navigation',view}); await client.focus(); return }
    }
    await self.clients.openWindow(url.href)
  })())
})

`

export function offlineBuild(): Plugin {
  let outDir: string
  let base: string
  return {
    name: 'household-offline-shell',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir)
      base = config.base
    },
    async closeBundle() {
      const manifestPath = resolve(outDir, 'manifest.webmanifest')
      const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
      await writeFile(manifestPath, JSON.stringify({ ...manifest, id: base, start_url: base, scope: base }, null, 2))
      const files = (await readdir(outDir, { recursive: true, withFileTypes: true }))
        .filter(file => file.isFile() && file.name !== 'sw.js')
        .map(file => resolve(file.parentPath, file.name).slice(outDir.length + 1).replaceAll('\\', '/'))
        .sort()
      const digest = createHash('sha256').update(worker)
      for (const file of files) digest.update(file).update(await readFile(resolve(outDir, file)))
      const revision = digest.digest('hex').slice(0, 16)
      await writeFile(resolve(outDir, 'sw.js'), `const REVISION = "${revision}"\nconst FILES = ${JSON.stringify(files)}\n` + worker)
    },
  }
}
