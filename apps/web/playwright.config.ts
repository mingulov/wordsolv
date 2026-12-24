import { defineConfig } from '@playwright/test'

// Test the files that get deployed: production base path, real 404s, no fallback to index.html.
const repository = process.env.GITHUB_REPOSITORY ?? 'owner/wordsolv'
const base = `/${repository.split('/')[1]}/`
const port = Number(process.env.E2E_PORT ?? 4173)

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  use: { baseURL: `http://localhost:${port}${base}` },
  webServer: {
    command: `npm run build && node scripts/serve-dist.mjs ${base} ${port}`,
    env: { GITHUB_REPOSITORY: repository },
    port,
    reuseExistingServer: false,
    timeout: 180_000,
  },
})
