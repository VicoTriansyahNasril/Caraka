import { cpSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { gunzipSync } from 'node:zlib'
import { dirname, join } from 'node:path'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { type Plugin, defineConfig } from 'vite'

const PDFJS = ['cmaps', 'standard_fonts', 'wasm', 'iccs']
/** Data OCR tidak dikompres gzip, karena Android membongkar sendiri file .gz di dalam aplikasi. */
const OCR: Record<string, string> = {
  'worker.min.js': 'tesseract.js/dist/worker.min.js',
  ...Object.fromEntries(['', '-simd', '-relaxedsimd'].map((v) => [`tesseract-core${v}-lstm.wasm.js`, `tesseract.js-core/tesseract-core${v}-lstm.wasm.js`])),
  ...Object.fromEntries(['ind', 'eng'].map((l) => [`${l}.traineddata`, `@tesseract.js-data/${l}/4.0.0_best_int/${l}.traineddata.gz`])),
}
const ocrFile = (name: string) => {
  const data = readFileSync(join('node_modules', OCR[name]))
  return OCR[name].endsWith('.gz') ? gunzipSync(data) : data
}

/** Aset pdf.js dan OCR disajikan dari aplikasi sendiri (bukan CDN), lalu semua file didaftarkan ke service worker. */
function localAssets(): Plugin {
  return {
    name: 'caraka-aset-lokal',
    configureServer(server) {
      server.middlewares.use('/ocr', (req, res, next) => {
        const name = (req.url ?? '').slice(1).split('?')[0]
        if (!OCR[name]) return next()
        if (name.endsWith('.js')) res.setHeader('Content-Type', 'text/javascript')
        res.end(ocrFile(name))
      })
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
      for (const name of Object.keys(OCR)) {
        mkdirSync(dirname(join(out, 'ocr', name)), { recursive: true })
        writeFileSync(join(out, 'ocr', name), ocrFile(name))
      }
      const files = readdirSync(out, { recursive: true, withFileTypes: true })
        .filter((f) => f.isFile() && f.name !== 'sw.js' && !/LICENSE/.test(f.name))
        .map((f) => join(f.parentPath, f.name).slice(out.length + 1))
        // Yang besar dan jarang dipakai disimpan saat pertama kali dibutuhkan saja.
        .filter((f) => !/^ocr\/|heic-to/.test(f))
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
  // Build modern pdf.js butuh Chrome 128 / Safari 18.2; build legacy tetap jalan di WebView Android dan iPhone yang lebih lama.
  resolve: {
    alias: [
      { find: /^pdfjs-dist$/, replacement: 'pdfjs-dist/legacy/build/pdf.mjs' },
      { find: /^pdfjs-dist\/build\//, replacement: 'pdfjs-dist/legacy/build/' },
    ],
  },
  plugins: [react(), tailwind(), localAssets()],
  worker: { format: 'es' },
  build: { target: ['chrome111', 'safari16.4', 'firefox114'], chunkSizeWarningLimit: 2000 },
  optimizeDeps: { exclude: ['@jsquash/jpeg', '@jsquash/webp', '@jsquash/oxipng'] },
})
