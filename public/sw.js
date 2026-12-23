const REVISION = "99b2ad8ca3ed4530"
const FILES = ["assets/index-cxQpQzrX.js","assets/index-i0pU-MCN.css","bank-icons/rokin.png","bank-icons/shonai.png","bank-icons/yamagata.png","companions/art-v2/bloom.webp","companions/art-v2/cloud.webp","companions/art-v2/drop.webp","companions/art-v2/leaf.webp","companions/art-v2/moon.webp","companions/art-v2/pudding.webp","companions/art-v2/ribbon.webp","companions/art-v2/sprout.webp","companions/art-v2/stars.webp","companions/notifications/bloom.png","companions/notifications/cloud.png","companions/notifications/drop.png","companions/notifications/leaf.png","companions/notifications/moon.png","companions/notifications/pudding.png","companions/notifications/ribbon.png","companions/notifications/sprout.png","companions/notifications/stars.png","icons/apple-touch-icon.png","icons/icon-192.png","icons/icon-512.png","icons/icon.svg","index.html","manifest.webmanifest"]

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

