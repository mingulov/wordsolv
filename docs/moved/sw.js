// Takes the place of the app's service worker: removes the stored app, itself, and opens the page about the move.
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const own = ['first-moves', 'semantic-vectors', 'shared-pictures']
    for (const name of await caches.keys())
      if (own.includes(name) || name.endsWith(`-${self.registration.scope}`)) await caches.delete(name)
    await self.clients.claim()
    const open = await self.clients.matchAll({ type: 'window' })
    await self.registration.unregister()
    for (const client of open) client.navigate(self.registration.scope).catch(() => {})
  })())
})
