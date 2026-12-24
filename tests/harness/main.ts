import * as pdfjs from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.mjs?url'
import { renderAsync } from 'docx-preview'
import { runJob } from '../../src/lib/run'
import type { Job } from '../../src/lib/worker'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

export type Sample = { name: string; path: string }
export type Ran = { ms: number; progress: number[]; results: { source: string; size: number; error?: { message: string; hint: string }; outputs: { name: string; type: string; note?: string; base64: string }[] }[] }

const toBase64 = (data: Uint8Array<ArrayBuffer>) => new Promise<string>((done) => {
  const r = new FileReader()
  r.onload = () => done((r.result as string).split(',')[1])
  r.readAsDataURL(new Blob([data]))
})
const get = async (path: string) => (await fetch(`/sampel/${path}`)).blob()
const load = (samples: Sample[]) => Promise.all(samples.map(async (s) => new File([await get(s.path)], s.name)))
const open = (bytes: Uint8Array) => pdfjs.getDocument({ data: bytes, cMapUrl: '/pdfjs/cmaps/', standardFontDataUrl: '/pdfjs/standard_fonts/', wasmUrl: '/pdfjs/wasm/' }).promise
const fromBase64 = async (b: string) => new Uint8Array(await (await fetch(`data:application/octet-stream;base64,${b}`)).arrayBuffer())

const api = {
  async run(job: Job, samples: Sample[], logo?: string): Promise<Ran> {
    const files = await load(samples)
    const before = await Promise.all(files.map(async (f) => toBase64(new Uint8Array(await f.arrayBuffer()))))
    if (logo && job.op === 'watermark') job.logo = await get(logo)
    const progress: number[] = []
    const start = performance.now()
    const results = await runJob(job, files, (f) => progress.push(f), new AbortController().signal)
    const ms = Math.round(performance.now() - start)
    const after = await Promise.all(files.map(async (f) => toBase64(new Uint8Array(await f.arrayBuffer()))))
    if (before.some((b, i) => b !== after[i])) throw new Error('File asli berubah')
    return { ms, progress, results: await Promise.all(results.map(async (r) => ({ ...r, outputs: await Promise.all(r.outputs.map(async ({ data, ...o }) => ({ ...o, base64: await toBase64(data) }))) }))) }
  },
  /** Membatalkan setelah `ms`; nilai negatif berarti sinyal sudah dibatalkan sejak awal. */
  async cancel(job: Job, samples: Sample[], ms: number) {
    const control = new AbortController()
    if (ms < 0) control.abort()
    else setTimeout(() => control.abort(), ms)
    const start = performance.now()
    const name = await runJob(job, await load(samples), () => {}, control.signal).then(() => 'selesai', (e: Error) => e.name)
    return { name, ms: performance.now() - start }
  },
  async pdfInfo(base64: string) {
    const doc = await open(await fromBase64(base64))
    const pages = []
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n)
      const { width, height } = page.getViewport({ scale: 1 })
      const { items } = await page.getTextContent()
      pages.push({ width, height, text: items.map((i) => ('str' in i ? i.str : '')).join(' ').replace(/\s+/g, ' ').trim() })
    }
    return pages
  },
  async pdfPng(base64: string, n = 1, scale = 1) {
    const page = await (await open(await fromBase64(base64))).getPage(n)
    const viewport = page.getViewport({ scale })
    const canvas = Object.assign(document.createElement('canvas'), { width: Math.ceil(viewport.width), height: Math.ceil(viewport.height) })
    await page.render({ canvas, viewport }).promise
    return canvas.toDataURL('image/png').split(',')[1]
  },
  /** Titik berat dan kotak piksel yang lolos `r-g-b` batas; dipakai mencari letak watermark. */
  async findColor(base64: string, type: string, [min, max]: [number[], number[]]) {
    const img = await createImageBitmap(new Blob([await fromBase64(base64)], { type }))
    const ctx = new OffscreenCanvas(img.width, img.height).getContext('2d')!
    ctx.drawImage(img, 0, 0)
    const { data } = ctx.getImageData(0, 0, img.width, img.height)
    let [n, sx, sy, x1, y1, x2, y2] = [0, 0, 0, Infinity, Infinity, 0, 0]
    for (let i = 0; i < data.length; i += 4) {
      if ([0, 1, 2].some((c) => data[i + c] < min[c] || data[i + c] > max[c]) || data[i + 3] < 128) continue
      const [x, y] = [(i / 4) % img.width, Math.floor(i / 4 / img.width)]
      n++; sx += x; sy += y
      x1 = Math.min(x1, x); y1 = Math.min(y1, y); x2 = Math.max(x2, x); y2 = Math.max(y2, y)
    }
    const f = (v: number, size: number) => v / size
    return { width: img.width, height: img.height, count: n, x: f(sx / n, img.width), y: f(sy / n, img.height), box: [f(x1, img.width), f(y1, img.height), f(x2, img.width), f(y2, img.height)] }
  },
  async showDocx(base64: string) {
    await renderAsync(await fromBase64(base64), document.getElementById('out')!, undefined, { inWrapper: false })
  },
}

declare global { interface Window { caraka: typeof api } }
window.caraka = api
