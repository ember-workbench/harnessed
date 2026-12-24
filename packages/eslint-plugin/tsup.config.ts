import { defineConfig } from 'tsup'

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm', 'cjs'],
  target: 'es2022',
  dts: false,
  sourcemap: true,
  clean: false,
  // The CJS build has no `import.meta.url`.
  shims: true,
  external: ['eslint', '@harnessed-ts/config'],
})
