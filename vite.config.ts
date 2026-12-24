import { cpSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { type Plugin, defineConfig } from 'vite'

const PDFJS = ['cmaps', 'standard_fonts', 'wasm', 'iccs']

/** Aset pdf.js disajikan dari aplikasi sendiri (bukan CDN), lalu semua file didaftarkan ke service worker. */
function localAssets(): Plugin {
  return {
    name: 'caraka-aset-lokal',
    configureServer(server) {
      server.middlewares.use('/pdfjs', (req, res, next) => {
        const path = decodeURIComponent((req.url ?? '').split('?')[0])
        if (path.includes('..') || !PDFJS.some((d) => path.startsWith(`/${d}/`))) return next()
        try {
          res.end(readFileSync(join('node_modules/pdfjs-dist', path)))
        } catch {
          next()
        }
      })
    },
    writeBundle({ dir }) {
      const out = dir!
      for (const d of PDFJS) cpSync(`node_modules/pdfjs-dist/${d}`, join(out, 'pdfjs', d), { recursive: true })
      const files = readdirSync(out, { recursive: true, withFileTypes: true })
        .filter((f) => f.isFile() && f.name !== 'sw.js' && !/LICENSE/.test(f.name))
        .map((f) => join(f.parentPath, f.name).slice(out.length + 1))
        .sort()
      const hash = createHash('sha256')
      for (const f of files) hash.update(f).update(readFileSync(join(out, f)))
      const sw = readFileSync('src/sw.js', 'utf8')
        .replace('__VERSION__', hash.digest('hex').slice(0, 12)).replace('__FILES__', JSON.stringify(files))
      writeFileSync(join(out, 'sw.js'), sw)
    },
  }
}

export default defineConfig({
  base: './',
  plugins: [react(), tailwind(), localAssets()],
  worker: { format: 'es' },
  build: { target: ['chrome111', 'safari16.4', 'firefox114'], chunkSizeWarningLimit: 2000 },
  optimizeDeps: { exclude: ['@jsquash/jpeg', '@jsquash/webp', '@jsquash/oxipng'] },
})
