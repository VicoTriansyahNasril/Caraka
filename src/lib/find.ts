/* Mencari data pribadi di gambar dan PDF untuk alat Sensor. Hasilnya usulan yang tetap harus diperiksa. */
import type { PDFPageProxy } from 'pdfjs-dist'
import type { Box } from './extra'
import type { Kind } from './files'

export type Word = { s: string; x: number; y: number; w: number; h: number }
type Progress = (f: number, stage?: string) => void

/** Huruf yang sering tertukar dengan angka saat dibaca OCR. Jumlah karakternya tetap, supaya letaknya tidak bergeser. */
const digits = (s: string) => ((s.match(/\d/g)?.length ?? 0) >= s.replace(/[^\w?]/g, '').length * 0.6 ? s.replace(/[OoQD]/g, '0').replace(/[Il|]/g, '1').replace(/[?]/g, '7').replace(/[S]/g, '5').replace(/[B]/g, '8').replace(/[b]/g, '6') : s)

const PATTERNS = [
  // NIK, nomor KK, nomor rekening, dan kartu: deret angka panjang, boleh dipisah spasi, titik, atau strip.
  /(?<![\d.,])\d(?:[ .-]?\d){9,18}(?![\d]|[.,]\d)/g,
  /(?<!\d)\d{2}\.\d{3}\.\d{3}\.\d-\d{3}\.\d{3}/g,
  /(?<!\d)(?:\+?62|0)[ -]?8(?:[ -]?\d){7,11}(?!\d)/g,
  /[\w.+-]+ ?@ ?[\w-]+(?:\.[\w-]+)+/g,
]
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Kata dikelompokkan per baris, dari kiri ke kanan. */
function toLines(words: Word[]) {
  const lines: Word[][] = []
  for (const w of [...words].filter((w) => w.s.trim()).sort((a, b) => a.y - b.y || a.x - b.x)) {
    const line = lines.findLast((l) => Math.abs(l[0].y + l[0].h / 2 - w.y - w.h / 2) < Math.min(l[0].h, w.h) * 0.6)
    if (line) line.push(w)
    else lines.push([w])
  }
  return lines.map((l) => l.sort((a, b) => a.x - b.x))
}

/** `words` satu halaman, dalam satuan apa pun. Hasilnya dalam pecahan lebar dan tinggi halaman. */
export function findPrivate(words: Word[], width: number, height: number, page: number, extra: string[] = []): Box[] {
  const custom = extra.map((t) => t.trim()).filter((t) => t.length > 1).map((t) => new RegExp(`(?<![\\p{L}\\d])${escape(t).replace(/\s+/g, '\\s+')}(?![\\p{L}\\d])`, 'giu'))
  const boxes: Box[] = []
  for (const line of toLines(words)) {
    let text = ''
    const at = line.map((w, i) => {
      // Celah lebar berarti kolom lain, jadi angkanya tidak disambung.
      const before = line[i - 1]
      // Celah yang lebih sempit dari spasi berarti satu kata yang terpecah saat dibaca.
      const gap = before ? (w.x - before.x - before.w) / Math.max(w.h, before.h) : 0
      if (before) text += gap > 1.5 ? '\t' : gap < 0.2 ? '' : ' '
      const start = text.length
      text += w.s
      return { w, start }
    })
    const plain = text.split(/([\t ])/).map(digits).join('')
    const hits = [...PATTERNS.flatMap((p) => [...plain.matchAll(p)]), ...custom.flatMap((p) => [...text.matchAll(p)])].map((m) => [m.index, m.index + m[0].length])
    for (const [from, to] of hits) {
      const parts = at.flatMap(({ w, start }) => {
        const [a, b] = [Math.max(0, from - start), Math.min(w.s.length, to - start)]
        return b > a ? [{ x1: w.x + (w.w * a) / w.s.length, x2: w.x + (w.w * b) / w.s.length, y1: w.y, y2: w.y + w.h }] : []
      })
      if (!parts.length) continue
      const pad = Math.max(...parts.map((p) => p.y2 - p.y1)) * 0.2
      const [x1, y1] = [Math.max(0, Math.min(...parts.map((p) => p.x1)) - pad), Math.max(0, Math.min(...parts.map((p) => p.y1)) - pad)]
      const [x2, y2] = [Math.min(width, Math.max(...parts.map((p) => p.x2)) + pad), Math.min(height, Math.max(...parts.map((p) => p.y2)) + pad)]
      const box = { page, x: x1 / width, y: y1 / height, w: (x2 - x1) / width, h: (y2 - y1) / height }
      const inside = (a: Box, b: Box) => a.x >= b.x - 0.002 && a.y >= b.y - 0.002 && a.x + a.w <= b.x + b.w + 0.002 && a.y + a.h <= b.y + b.h + 0.002
      if (boxes.some((b) => inside(box, b))) continue
      boxes.splice(0, boxes.length, ...boxes.filter((b) => !inside(b, box)), box)
    }
  }
  return boxes
}

/** Tulisan yang memang ada di halaman PDF, tanpa OCR. */
async function pageText(page: PDFPageProxy) {
  const view = page.getViewport({ scale: 1 })
  const words: Word[] = (await page.getTextContent()).items.flatMap((t) => {
    if (!('str' in t) || !t.str.trim()) return []
    const [x, y] = view.convertToViewportPoint(t.transform[4], t.transform[5])
    const h = Math.hypot(t.transform[2], t.transform[3]) || t.height
    return [{ s: t.str, x, y: y - h, w: t.width, h: h * 1.2 }]
  })
  return { view, words }
}
/** Foto dibaca OCR paling baik saat sisi pendeknya sekitar 1800 piksel. */
async function photoCanvas(file: File) {
  const { decode, toCanvas } = await import('./image')
  const img = await decode(file)
  return toCanvas(img, Math.min(2, Math.max(0.5, 1800 / Math.min(img.width, img.height))), '#fff')
}

/** Kata di satu halaman untuk dipilih dengan ketukan: urut baca, `line` nomor barisnya, letaknya pecahan lebar dan tinggi halaman. */
export type Spot = Word & { line: number }
export const toSpots = (words: Word[], width: number, height: number): Spot[] => {
  // Satu potongan teks PDF bisa berisi sebaris penuh, jadi dipecah per kata menurut panjang hurufnya.
  const single = words.flatMap((t) => [...t.s.matchAll(/\S+/g)].map((m) => ({ ...t, s: m[0], x: t.x + (t.w * m.index) / t.s.length, w: (t.w * m[0].length) / t.s.length })))
  return toLines(single).flatMap((l, line) => l.map((w) => ({ s: w.s, line, x: w.x / width, y: w.y / height, w: w.w / width, h: w.h / height })))
}
export async function readPage(file: File, kind: Kind, page: number, assets: string): Promise<Spot[]> {
  if (kind === 'pdf') {
    const { openPdf } = await import('./pdfOpen')
    const task = await openPdf(file, assets)
    const { view, words } = await pageText(await (await task.promise).getPage(page + 1))
    await task.destroy()
    if (words.length) return toSpots(words, view.width, view.height)
  }
  const { openReader, readWords } = await import('./ocr')
  const reader = await openReader('ind+eng', assets)
  let spots: Spot[] = []
  const scan = async (canvas: OffscreenCanvas) => { spots = toSpots(await readWords(reader, canvas), canvas.width, canvas.height) }
  if (kind === 'pdf') await (await import('./extra')).eachPage(file, assets, 200, `${page + 1}`, scan, () => {})
  else await scan(await photoCanvas(file))
  await reader.terminate()
  return spots
}

export async function findInFiles(files: { file: File; kind: Kind }[], extra: string[], assets: string, progress: Progress): Promise<Box[][]> {
  const { openReader, readWords } = await import('./ocr')
  let reader: Awaited<ReturnType<typeof openReader>> | undefined
  const out: Box[][] = []
  for (const [i, { file, kind }] of files.entries()) {
    const say = (f: number) => progress((i + f) / files.length, `${files.length > 1 ? `File ${i + 1} dari ${files.length}: ` : ''}Mencari data pribadi`)
    say(0)
    const boxes: Box[] = []
    const scan = async (canvas: OffscreenCanvas, page: number) => { boxes.push(...findPrivate(await readWords((reader ??= await openReader('ind+eng', assets)), canvas), canvas.width, canvas.height, page, extra)) }
    if (kind !== 'pdf') await scan(await photoCanvas(file), 0)
    else {
      const { openPdf } = await import('./pdfOpen')
      const task = await openPdf(file, assets)
      const doc = await task.promise
      const images: number[] = []
      for (let n = 0; n < doc.numPages; n++) {
        const { view, words } = await pageText(await doc.getPage(n + 1))
        if (words.length) boxes.push(...findPrivate(words, view.width, view.height, n, extra))
        else images.push(n)
        say((n + 1) / doc.numPages / (images.length ? 2 : 1))
      }
      await task.destroy()
      // Halaman hasil scan tidak punya teks, jadi dibaca dengan OCR.
      if (images.length) await (await import('./extra')).eachPage(file, assets, 200, images.map((n) => n + 1).join(','), scan, (f) => say(0.5 + f / 2))
    }
    out.push(boxes)
  }
  await reader?.terminate()
  return out
}
