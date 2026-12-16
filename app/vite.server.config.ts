import { defineConfig } from 'vite'
import { fileURLToPath } from 'node:url'

// The production server as one ES module (app/dist-server/main.js), with its dependencies and the shared app
// modules bundled in, so the container image needs no node_modules.
export default defineConfig({
  root: fileURLToPath(new URL('../', import.meta.url)),
  publicDir: false,
  build: {
    ssr: 'app/server/main.ts',
    outDir: 'app/dist-server',
    emptyOutDir: true,
    target: 'node24',
    sourcemap: true,
    minify: false,
  },
  ssr: {
    noExternal: true,
    target: 'node',
  },
})
