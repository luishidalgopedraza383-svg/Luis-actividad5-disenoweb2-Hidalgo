import { defineConfig } from 'tsup'

export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  target: 'node24',
  platform: 'node',
  sourcemap: true,
  clean: true,
  // Bundle the workspace-internal shared package so the published dist is self-contained
  // apart from regular npm dependencies.
  noExternal: [/^@vite-chat\/shared/],
})
