import { defineConfig } from 'vitest/config'

export default defineConfig({
  // quality.test.ts works with the real data and takes about 15 seconds.
  test: { include: ['{src,bin}/**/*.test.ts'], testTimeout: 120_000 },
})
