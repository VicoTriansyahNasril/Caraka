import { mergeConfig } from 'vite'
import base from '../../vite.config'

// Mesin diuji dari hasil build, supaya jalur wasm, font, dan aset pdf.js sama dengan yang dipakai pengguna.
export default mergeConfig(base, {
  build: { outDir: 'node_modules/.cache/caraka/dist', emptyOutDir: true, rollupOptions: { input: 'tests/harness/index.html' } },
  preview: { port: 5199, strictPort: true },
})
