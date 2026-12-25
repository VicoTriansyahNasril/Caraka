import { PDFDocument, StandardFonts, TextRenderingMode, popGraphicsState, pushGraphicsState, setTextRenderingMode } from '@cantoo/pdf-lib'
import { type Worker as Reader, createWorker } from 'tesseract.js'
import { writeDocx } from './docx'
import { AppError } from './errors'
import { eachPage } from './extra'
import { type Kind, type Output, MIME, baseName } from './files'
import { decode, encode, toCanvas } from './image'
import { type PageData, type Txt, buildDoc } from './layout'
import { type Progress, save } from './pdf'

export type OcrOptions = { lang: 'ind' | 'eng' | 'ind+eng'; to: 'word' | 'pdf' | 'text' }
type Scan = PageData & { canvas: OffscreenCanvas; text: string }

/** Ukuran huruf hasil OCR naik turun tiap baris, jadi yang mirip disamakan dengan ukuran isi. */
function steadySizes(pages: Scan[]) {
  const sizes = pages.flatMap((p) => p.texts.map((t) => t.size)).sort((a, b) => a - b)
  const body = Math.round((sizes[sizes.length >> 1] ?? 11) * 2) / 2
  for (const t of pages.flatMap((p) => p.texts)) t.size = Math.abs(t.size / body - 1) < 0.25 ? body : Math.round(t.size)
}

async function read(reader: Reader, canvas: OffscreenCanvas, width: number, height: number): Promise<Scan> {
  const { data } = await reader.recognize(await canvas.convertToBlob({ type: MIME.png }), {}, { blocks: true, text: true })
  const pt = width / canvas.width
  const texts: Txt[] = []
  for (const line of (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines))) {
    const words = line.words.filter((w) => w.text.trim() && w.confidence > 25)
    if (!words.length) continue
    const y = Math.max(line.baseline.y0, line.baseline.y1) * pt
    const size = line.rowAttributes.rowHeight * pt * 0.85
    for (const w of words) texts.push({ s: w.text, x: w.bbox.x0 * pt, y, w: (w.bbox.x1 - w.bbox.x0) * pt, size, font: 'Arial', bold: false, italic: false })
  }
  return { width, height, texts, pics: [], rules: [], canvas, text: data.text.trim() }
}

/** Gambar halaman tetap terlihat, dengan teks tak terlihat di atasnya supaya bisa dicari dan disalin. */
async function searchable(pages: Scan[]) {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const known = new Set(font.getCharacterSet())
  for (const p of pages) {
    const page = doc.addPage([p.width, p.height])
    page.drawImage(await doc.embedJpg(await encode(p.canvas, 'jpg', 75)), { x: 0, y: 0, width: p.width, height: p.height })
    page.pushOperators(pushGraphicsState(), setTextRenderingMode(TextRenderingMode.Invisible))
    for (const t of p.texts) {
      const s = [...t.s].filter((c) => known.has(c.codePointAt(0)!)).join('')
      const natural = font.widthOfTextAtSize(s, 10)
      if (natural) page.drawText(`${s} `, { x: t.x, y: p.height - t.y, size: (t.w / natural) * 10, font })
    }
    page.pushOperators(popGraphicsState())
  }
  return save(doc)
}

export function openReader(lang: string, assets: string, onRead: (f: number) => void = () => {}) {
  const base = new URL('../ocr', assets).href
  return createWorker(lang, 1, {
    workerPath: `${base}/worker.min.js`, corePath: base, langPath: base, workerBlobURL: false, gzip: false, cacheMethod: 'none',
    logger: (m) => m.status === 'recognizing text' && onRead(m.progress),
  }).catch(() => {
    throw new AppError('Data pembaca teks (OCR) gagal dimuat.', 'Pemakaian pertama di web memerlukan koneksi internet. Setelah itu bisa dipakai offline.')
  })
}

/** Tiap kata beserta letaknya dalam piksel. Kata yang meragukan tetap ikut, karena melewatkan data lebih buruk. */
export async function readWords(reader: Reader, canvas: OffscreenCanvas) {
  const { data } = await reader.recognize(await canvas.convertToBlob({ type: MIME.png }), {}, { blocks: true })
  return (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines.flatMap((l) => l.words))).map(({ text, bbox }) => ({ s: text, x: bbox.x0, y: bbox.y0, w: bbox.x1 - bbox.x0, h: bbox.y1 - bbox.y0 }))
}

export async function ocr(file: File, kind: Kind, options: OcrOptions, assets: string, progress: Progress): Promise<Output> {
  let page = 0
  let total = 1
  const reader = await openReader(options.lang, assets, (f) => progress((page + f) / total))
  const pages: Scan[] = []
  const add = async (canvas: OffscreenCanvas, size: { w: number; h: number }) => {
    pages.push(await read(reader, canvas, size.w, size.h))
    page++
  }
  if (kind === 'pdf') await eachPage(file, assets, 200, '', (canvas, _, size, count) => ((total = count), add(canvas, size)), () => {})
  else {
    const img = await decode(file)
    // Foto dianggap selembar A4; huruf kecil diperbesar karena OCR butuh sekitar 200 dpi.
    const canvas = toCanvas(img, Math.min(2, Math.max(0.5, 1800 / Math.min(img.width, img.height))), '#fff')
    const w = img.width > img.height ? 841.89 : 595.28
    await add(canvas, { w, h: (w * img.height) / img.width })
  }
  await reader.terminate()
  if (!pages.some((p) => p.texts.length)) throw new AppError('Tidak ada tulisan yang terbaca.', 'Pakai foto yang terang, tegak, dan tidak buram, atau rapikan dulu lewat alat Scan dokumen.')
  steadySizes(pages)

  const note = 'Periksa kembali angka dan nama, karena OCR bisa salah baca.'
  const name = baseName(file.name)
  if (options.to === 'text') return { name: `${name}.txt`, type: 'text/plain', data: new TextEncoder().encode(pages.map((p) => p.text).join('\n\n')), note }
  if (options.to === 'pdf') return { name: `${name}-ocr.pdf`, type: MIME.pdf, data: await searchable(pages), note }
  return { name: `${name}.docx`, type: MIME.docx, data: await writeDocx(buildDoc(pages)), note }
}
