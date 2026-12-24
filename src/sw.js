// VERSION dan FILES diisi saat build oleh vite.config.ts.
const CACHE = 'caraka-__VERSION__'
const FILES = __FILES__

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', ...FILES])).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()))
})

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return
  e.respondWith((async () => {
    const cache = await caches.open(CACHE)
    // Banyak server mengirim Vary: Origin, yang membuat file tersimpan dianggap berbeda.
    const hit = await cache.match(e.request, { ignoreSearch: true, ignoreVary: true })
    if (hit) return hit
    const res = await fetch(e.request)
    // OCR dan pembaca HEIC berukuran besar, jadi baru disimpan setelah dipakai pertama kali.
    if (res.ok && /\/ocr\/|heic-to/.test(e.request.url)) await cache.put(e.request, res.clone())
    return res
  })())
})
