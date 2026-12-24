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
  build: {
    target: ['chrome111', 'edge111', 'firefox114', 'safari16.4', 'ios16.4'],
    license: { fileName: 'licenses.txt' }, // shown in "О программе"
  },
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
        // Android: share a screenshot from the game straight to this app (public/sw-extra.js).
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
        globIgnores: ['preview.png', 'sw-extra.js'], // for other sites; loaded by the service worker itself
        importScripts: ['sw-extra.js'],
        // The dictionaries for 4 to 8 letters, so that these games work offline after the first visit.
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}', 'licenses.txt', 'dict/*-[4-8].txt', 'dict/*-5.m0.bin'],
        // Kept after the first use: dictionaries for longer words, and the first moves, which only save some seconds.
        runtimeCaching: [{ urlPattern: /\/dict\/.*\.(txt|m0\.bin)$/, handler: 'StaleWhileRevalidate', options: { cacheName: 'first-moves' } }],
      },
    }),
  ],
})
