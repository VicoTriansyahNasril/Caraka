import * as pdfjs from 'pdfjs-dist'
import { encode, toCanvas } from './image'
import type { PageData, Pic, Rule, Txt } from './layout'
import { openPdf } from './pdfOpen'

type Matrix = [number, number, number, number, number, number]
type PdfImage = { width: number; height: number; bitmap?: ImageBitmap; data?: Uint8Array; kind?: number }

const { OPS, Util } = pdfjs
const mul = (a: Matrix, b: Matrix) => Util.transform(a, b) as Matrix
const near = (a: number, b: number) => Math.abs(a - b) < 0.6
const at = (m: Matrix, x: number, y: number) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]] as const

/** "ABCDEF+TimesNewRomanPS-BoldMT" menjadi "Times New Roman". */
export function cleanFont(raw: string) {
  const base = raw.replace(/^[A-Z]{6}\+/, '').replace(/[-,].*$/, '').replace(/(PS)?(MT)?$/, '')
  if (/^(Helvetica|Arial|LiberationSans|Nimbus.*Sans)/i.test(base)) return 'Arial'
  if (/^(Times|LiberationSerif|Nimbus.*Rom)/i.test(base)) return 'Times New Roman'
  if (/^(Courier|LiberationMono)/i.test(base)) return 'Courier New'
  return base.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ').trim() || 'Calibri'
}

/** Garis tipis dan kotak dari sebuah path, sebagai calon garis tabel atau garis bawah. */
function pathRules(data: Float32Array, m: Matrix, stroked: boolean) {
  const rules: Rule[] = []
  const dots: Rule[] = []
  const add = (a: readonly number[], b: readonly number[]) => {
    const r = { x1: Math.min(a[0], b[0]), y1: Math.min(a[1], b[1]), x2: Math.max(a[0], b[0]), y2: Math.max(a[1], b[1]) }
    if (r.x2 - r.x1 < 1 || r.y2 - r.y1 < 1) rules.push(r)
  }
  let points: (readonly [number, number])[] = []
  const flush = () => {
    if (points.length > 1) {
      const xs = points.map((p) => p[0])
      const ys = points.map((p) => p[1])
      const [l, r, t, b] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
      // Peramban menggambar bulatan daftar sebagai bentuk kecil, bukan huruf.
      if (r - l > 1.5 && r - l < 8 && near(r - l, b - t)) dots.push({ x1: l, y1: t, x2: r, y2: b })
      else if (r - l <= 3 && b - t > 3) add([(l + r) / 2, t], [(l + r) / 2, b])
      else if (b - t <= 3 && r - l > 3) add([l, (t + b) / 2], [r, (t + b) / 2])
      else if (stroked) points.slice(1).forEach((p, i) => add(points[i], p))
    }
    points = []
  }
  for (let i = 0; i < data.length; ) {
    const op = data[i++]
    if (op === 0) flush()
    if (op <= 1) points.push(at(m, data[i++], data[i++]))
    else if (op === 2) points.push(at(m, data[(i += 6) - 2], data[i - 1]))
    else if (op === 3) points.push(at(m, data[(i += 4) - 2], data[i - 1]))
    else if (points.length) points.push(points[0])
  }
  flush()
  return { rules, dots }
}

async function toPic(img: PdfImage, m: Matrix): Promise<Pic | null> {
  const corners = [at(m, 0, 0), at(m, 1, 0), at(m, 0, 1), at(m, 1, 1)]
  const [xs, ys] = [corners.map((c) => c[0]), corners.map((c) => c[1])]
  const [x, y] = [Math.min(...xs), Math.min(...ys)]
  const [w, h] = [Math.max(...xs) - x, Math.max(...ys) - y]
  if (w < 6 || h < 6) return null
  // Di Chrome, isinya bisa berupa VideoFrame yang tidak punya width dan height.
  let bitmap = img.bitmap && !('width' in img.bitmap) ? await createImageBitmap(img.bitmap) : img.bitmap
  if (!bitmap && img.data) {
    const px = new ImageData(img.width, img.height)
    const n = img.kind === 3 ? 4 : img.kind === 2 ? 3 : 0
    if (n) for (let i = 0, j = 0; i < px.data.length; i += 4, j += n) {
      px.data[i] = img.data[j]
      px.data[i + 1] = img.data[j + 1]
      px.data[i + 2] = img.data[j + 2]
      px.data[i + 3] = n === 4 ? img.data[j + 3] : 255
    }
    else for (let py = 0, stride = (img.width + 7) >> 3; py < img.height; py++)
      for (let cx = 0; cx < img.width; cx++) {
        const v = (img.data[py * stride + (cx >> 3)] >> (7 - (cx & 7))) & 1 ? 255 : 0
        px.data.set([v, v, v, 255], (py * img.width + cx) * 4)
      }
    bitmap = await createImageBitmap(px)
  }
  if (!bitmap) return null
  let canvas = toCanvas(bitmap)
  if (m[0] < 0 || m[3] > 0 || Math.abs(m[1]) > 0.01 || Math.abs(m[2]) > 0.01) {
    // Gambar yang diputar atau dicerminkan di PDF digambar ulang sesuai tampilannya.
    const s = Math.min(4, Math.max(canvas.width, canvas.height) / Math.max(w, h))
    const turned = new OffscreenCanvas(Math.ceil(w * s), Math.ceil(h * s))
    const ctx = turned.getContext('2d', { willReadFrequently: true })!
    ctx.scale(s, s)
    ctx.translate(-x, -y)
    ctx.transform(...m)
    ctx.scale(1, -1)
    ctx.drawImage(canvas, 0, -1, 1, 1)
    canvas = turned
  }
  const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
  let opaque = true
  const colors = new Set<number>()
  for (let i = 0; i < data.length && opaque; i += 4) {
    opaque = data[i + 3] > 250
    if (colors.size < 300) colors.add((data[i] << 16) | (data[i + 1] << 8) | data[i + 2])
  }
  // Foto disimpan sebagai JPG; gambar transparan atau sedikit warna sebagai PNG agar tajam.
  const type = opaque && colors.size >= 300 ? 'jpg' : 'png'
  return { x, y, w, h, type, data: await encode(canvas, type, 90) }
}

export async function readPdf(file: Blob, assets: string, progress: (f: number) => void) {
  const task = await openPdf(file, assets, { fontExtraProperties: true })
  const doc = await task.promise
  const pages: PageData[] = []
  let slanted = 0
  let scanned = 0
  let lost = 0
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n)
    const view = page.getViewport({ scale: 1 })
    const ops = await page.getOperatorList()
    const content = await page.getTextContent()
    const texts: Txt[] = []
    const pics: Pic[] = []
    const rules: Rule[] = []
    const dots: Rule[] = []

    for (const item of content.items) {
      if (!('str' in item) || !item.str) continue
      const m = mul(view.transform as Matrix, item.transform as Matrix)
      // Celah lebar dikirim pdf.js sebagai satu spasi panjang; dibuang supaya kolom dan tab tetap terbaca.
      if (!item.str.trim() && item.width > Math.hypot(m[2], m[3])) continue
      if (Math.abs(m[1]) > Math.abs(m[0]) * 0.05) {
        if (item.str.trim()) slanted++
        continue
      }
      const font = page.commonObjs.has(item.fontName) ? page.commonObjs.get(item.fontName) : null
      const raw: string = font?.name ?? ''
      texts.push({
        s: item.str, x: m[4], y: m[5], w: item.width, size: Math.round(Math.hypot(m[2], m[3]) * 2) / 2 || 10,
        font: cleanFont(raw), bold: !!font?.bold || /bold|black|heavy|semibold/i.test(raw), italic: !!font?.italic || /italic|oblique/i.test(raw),
      })
    }

    let ctm = view.transform as Matrix
    const stack: Matrix[] = []
    const image = async (img: PdfImage | null) => {
      try {
        const pic = img && (await toPic(img, ctm))
        if (pic) pics.push(pic)
      } catch (e) {
        console.warn(e)
        lost++
      }
    }
    for (const [i, fn] of ops.fnArray.entries()) {
      const args = ops.argsArray[i]
      if (fn === OPS.save) stack.push(ctm)
      else if (fn === OPS.restore) ctm = stack.pop() ?? ctm
      else if (fn === OPS.transform) ctm = mul(ctm, args as Matrix)
      else if (fn === OPS.paintFormXObjectBegin) {
        stack.push(ctm)
        if (args[0]) ctm = mul(ctm, args[0])
      } else if (fn === OPS.paintFormXObjectEnd) ctm = stack.pop() ?? ctm
      else if (fn === OPS.constructPath && args[1]?.[0]) {
        const paint = args[0]
        if (paint !== OPS.endPath && paint !== OPS.clip) {
          const found = pathRules(args[1][0], ctm, paint !== OPS.fill && paint !== OPS.eoFill)
          rules.push(...found.rules)
          dots.push(...found.dots)
        }
      } else if (fn === OPS.paintInlineImageXObject) await image(args[0])
      else if (fn === OPS.paintImageXObject) {
        const store = (args[0] as string).startsWith('g_') ? page.commonObjs : page.objs
        await image(await new Promise((done) => store.get(args[0], done)))
      }
    }
    for (const d of dots) {
      const t = texts.find((t) => t.s.trim() && t.x > d.x2 && t.x - d.x2 < t.size * 1.6 && Math.abs(t.y - t.size * 0.35 - (d.y1 + d.y2) / 2) < t.size * 0.25)
      if (t) texts.push({ ...t, s: '•', x: d.x1, w: d.x2 - d.x1, bold: false, italic: false })
    }
    // Hampir seluruh halaman berupa gambar dan nyaris tanpa teks: ini hasil scan.
    const letters = texts.reduce((sum, t) => sum + t.s.trim().length, 0)
    if (letters < 20 && pics.some((p) => p.w * p.h > view.width * view.height * 0.6)) scanned++
    pages.push({ width: view.width, height: view.height, texts, pics, rules })
    page.cleanup()
    progress(n / doc.numPages)
  }
  await task.destroy()
  return { pages, slanted, scanned, lost }
}

