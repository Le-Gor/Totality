// Headless server build (Docker): `npx vite build --config vite.server.config.ts`
// Bundles the main process for plain Node with `electron` replaced by src/server/electron-shim.ts.
// npm packages stay external and are loaded from node_modules at runtime.
import { defineConfig } from 'vite'
import path from 'node:path'
import pkg from './package.json'

const shim = path.resolve(__dirname, 'src/server/electron-shim.ts')

export default defineConfig({
  define: {
    __TOTALITY_VERSION__: JSON.stringify(pkg.version),
  },
  resolve: {
    alias: {
      'electron-updater': shim,
      electron: shim,
      '@main': path.resolve(__dirname, 'src/main'),
    },
  },
  publicDir: false,
  build: {
    ssr: true,
    target: 'node22',
    outDir: 'dist-server/main', // WebServerService serves ../../dist relative to this
    emptyOutDir: true,
    minify: false,
    rollupOptions: {
      input: {
        index: path.resolve(__dirname, 'src/server/main.ts'),
        'ffprobe-worker': path.resolve(__dirname, 'src/main/workers/ffprobe-worker.ts'),
      },
      output: {
        format: 'cjs',
        entryFileNames: '[name].cjs',
        chunkFileNames: '[name]-[hash].cjs',
      },
    },
  },
})
