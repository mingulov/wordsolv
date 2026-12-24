import { defineConfig } from '@playwright/test'

// Test the files that get deployed: production base path, real 404s, no fallback to index.html.
const repository = process.env.GITHUB_REPOSITORY ?? 'owner/wordsolv'
const base = `/${repository.split('/')[1]}/`
const port = Number(process.env.E2E_PORT ?? 4173)

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  // pages.spec.ts deploys new and even broken releases on the server that all tests share, so it has to run alone.
  projects: [
    { name: 'app', testIgnore: 'pages.spec.ts' },
    { name: 'deployment', testMatch: 'pages.spec.ts', dependencies: ['app'] },
  ],
  // The typical user: a Russian phone, held upright.
  use: { baseURL: `http://localhost:${port}${base}`, locale: 'ru-RU', viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true },
  webServer: {
    // E2E_BUILT=1: dist/ is already built with this base path, so several runs can share it.
    command: `${process.env.E2E_BUILT ? '' : 'npm run build && '}node scripts/serve-dist.mjs ${base} ${port}`,
    env: { GITHUB_REPOSITORY: repository },
    port,
    reuseExistingServer: false,
    timeout: 180_000,
  },
})
