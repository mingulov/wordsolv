import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

/** GitHub Pages serves project sites at /<repo>/; user sites (<name>.github.io) at /. */
export function pagesBase(repository = process.env.GITHUB_REPOSITORY): string {
  const repo = repository?.split('/')[1]
  if (!repo || repo.endsWith('.github.io')) return '/'
  return `/${repo}/`
}

/** Link previews need the full address of the picture, which only the deployment knows. */
function linkPreview(repository = process.env.GITHUB_REPOSITORY): Plugin {
  const owner = repository?.split('/')[0]
  return {
    name: 'link-preview',
    transformIndexHtml: () =>
      owner ? [{ tag: 'meta', attrs: { property: 'og:image', content: `https://${owner}.github.io${pagesBase()}preview.png` }, injectTo: 'head' }] : [],
  }
}

export default defineConfig({
  base: pagesBase(),
  // Fixed on purpose: Vite's default moves forward with every major version and would silently drop older phones.
  build: { target: ['chrome111', 'edge111', 'firefox114', 'safari16.4', 'ios16.4'] },
  plugins: [
    react(),
    linkPreview(),
    VitePWA({
      registerType: 'prompt',
      manifest: {
        id: pagesBase(), // the identity of installed apps: never change it
        lang: 'ru',
        name: 'wordsolv — помощник для «Квордли» и Contexto',
        short_name: 'wordsolv',
        description: 'Подсказывает лучшее слово в «Квордли», «Вордли», Wordle и Contexto',
        categories: ['games'],
        theme_color: '#0e1014',
        background_color: '#0e1014',
        display: 'standalone',
        // Android: share a screenshot from the game straight to this app (public/share.js).
        share_target: {
          action: 'shared', method: 'POST', enctype: 'multipart/form-data',
          params: { files: [{ name: 'picture', accept: ['image/*'] }] },
        },
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any maskable' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
        ],
      },
      workbox: {
        globIgnores: ['preview.png', 'share.js'], // for other sites; loaded by the service worker itself
        importScripts: ['share.js'],
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}', 'dict/ru-5.txt', 'dict/en-5.txt', 'dict/*.m0.bin', 'dict/SOURCES.md'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        runtimeCaching: [
          {
            urlPattern: /\/dict\/[a-z]{2}-\d\.txt$/,
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'dict-assets' },
          },
          {
            urlPattern: /\/dict\/[a-z]{2}-\d\.m1\.bin\.gz$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'move1-books',
              // `cleanupOutdatedCaches` only prunes the revisioned precache, not
              // this named runtime cache, and CacheFirst never revalidates on
              // its own. `parseMove1`'s dictHash check already rejects a stale
              // book after a dictionary change, so this only bounds the rarer
              // case of a book regenerated without a dictionary change (e.g. a
              // scoring-constant tweak or opener regeneration per CLAUDE.md).
              // 30 days keeps that window small while avoiding frequent
              // re-fetches of these large assets (en-6 is 5.52 MB) on GitHub
              // Pages bandwidth.
              expiration: { maxEntries: 6, maxAgeSeconds: 30 * 24 * 60 * 60 },
            },
          },
          {
            // 27.5 MB — far over the precache limit, so it is fetched and cached on demand.
            urlPattern: /\/semantic\/ru\.vec\.bin$/,
            handler: 'CacheFirst',
            options: {
              cacheName: 'semantic-vectors',
              expiration: { maxEntries: 2, maxAgeSeconds: 60 * 60 * 24 * 30 },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
          {
            // JSON metadata plus the ~11 KB suggestable bitmap — all small enough that
            // revalidating on every load is cheap, unlike the 27.5 MB vector asset above.
            urlPattern: /\/semantic\/(ru\.probes\.json|profiles\.json|ru\.suggestable\.bin)$/,
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'semantic-meta' },
          },
        ],
      },
    }),
  ],
})
