// Receives what other apps share with DrawRadar (see share_target in app/manifest.ts). Pictures stay on
// the phone, where /check picks them up. Everything else goes to the network as if this were not here.

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()))

self.addEventListener('fetch', (event) => {
  const { method, url } = event.request
  if (method === 'POST' && new URL(url).pathname === '/check/shared') event.respondWith(receive(event.request))
})

async function receive(request) {
  const form = await request.formData()
  const pictures = form.getAll('pictures').filter((picture) => picture.size > 0)
  const box = await caches.open('shared-pictures')
  await Promise.all(pictures.map((picture, i) => box.put(`/check/shared/${i}`, new Response(picture))))
  // A link says nothing about the games, but it does have the code in it.
  const text = ['title', 'text', 'url'].map((name) => form.get(name)).filter(Boolean).join(' ')
  return Response.redirect(pictures.length ? '/check' : `/check?shared=${encodeURIComponent(text)}`, 303)
}
