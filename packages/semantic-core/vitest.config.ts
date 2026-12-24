import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: { include: ['{src,bin}/**/*.test.ts'], exclude: ['src/benchmark.test.ts'] },
})
