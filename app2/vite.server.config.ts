import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'

// The production server as one ES module (app2/dist-server/main.mjs), with its dependencies and the shared app
// modules bundled in, so the container image needs no node_modules.
export default defineConfig({
  root: fileURLToPath(new URL('./', import.meta.url)),
  publicDir: false,
  build: {
    ssr: 'server/main.ts',
    outDir: 'dist-server',
    emptyOutDir: true,
    target: 'node24',
    sourcemap: true,
    minify: false,
    rollupOptions: {
      output: {
        entryFileNames: '[name].mjs',
        chunkFileNames: 'assets/[name]-[hash].mjs',
      },
    },
  },
  ssr: {
    noExternal: true,
    target: 'node',
  },
})
