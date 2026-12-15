import { defineConfig } from 'vitest/config'
import { resolve } from 'node:path'
// Production compiles to CJS. Exercise Koishi's CJS entry; its optional ESM loader
// currently wraps a CJS Loader class as a namespace on Node 24.
export default defineConfig({
  resolve: { alias: [{ find: /^koishi$/, replacement: resolve('node_modules/koishi/lib/index.cjs') }] },
  test: {
    include: ['test/**/*.test.ts'],
    testTimeout: 20000, hookTimeout: 20000, fileParallelism: false,
  },
})
