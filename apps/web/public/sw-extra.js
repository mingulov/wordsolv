// Part of the service worker (see vite.config.ts).

// Caches that only older versions of the app used.
self.addEventListener('activate', (event) => {
  event.waitUntil(Promise.all(['dict-assets', 'move1-books', 'semantic-meta'].map((name) => caches.delete(name))))
})

// On Android, "Share" in another app sends the screenshots here as a form. Keep them until the page asks for them:
// takeSharedPictures() in src/state/pictures.ts.
self.addEventListener('fetch', (event) => {
  const scope = self.registration.scope
  if (event.request.method !== 'POST' || event.request.url !== `${scope}shared`) return
  event.respondWith(
    (async () => {
      const pictures = (await event.request.formData()).getAll('picture')
      await caches.delete('shared-pictures')
      const cache = await caches.open('shared-pictures')
      await Promise.all(pictures.map((p, i) => cache.put(`${scope}shared/${i}`, new Response(p))))
      return Response.redirect(`${scope}#/shared`, 303)
    })(),
  )
})
