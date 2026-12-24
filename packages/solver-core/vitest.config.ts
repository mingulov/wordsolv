import { defineConfig } from 'vitest/config'
export default defineConfig({
  test: {
    include: ['{src,bin,dict}/**/*.test.ts'],
    testTimeout: 120_000,
  },
})
