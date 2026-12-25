import * as pdfjs from 'pdfjs-dist'
import { type Shape, findDrawings, pathShapes } from './drawing'
import { encode, toCanvas } from './image'
import { type Fill, type PageData, type Pic, type Rule, type Txt, cutAt } from './layout'
import { openPdf } from './pdfOpen'

type Matrix = [number, number, number, number, number, number]
type PdfImage = { width: number; height: number; bitmap?: ImageBitmap; data?: Uint8Array; kind?: number }

const { OPS, Util } = pdfjs
const mul = (a: Matrix, b: Matrix) => Util.transform(a, b) as Matrix
const at = (m: Matrix, x: number, y: number) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]] as const

/** "ABCDEF+TimesNewRomanPS-BoldMT" menjadi "Times New Roman". */
export function cleanFont(raw: string) {
  const base = raw.replace(/^[A-Z]{6}\+/, '').replace(/[-,].*$/, '').replace(/(PS)?(MT)?$/, '')
  if (/^(Helvetica|Arial|LiberationSans|Nimbus.*Sans)/i.test(base)) return 'Arial'
  if (/^(Times|LiberationSerif|Nimbus.*Rom)/i.test(base)) return 'Times New Roman'
  if (/^(Courier|LiberationMono)/i.test(base)) return 'Courier New'
  return base.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ').trim() || 'Calibri'
}

/** Menulis gambar hasil akhir: foto sebagai JPG; gambar transparan atau sedikit warna sebagai PNG agar tajam. */
async function toFile(canvas: OffscreenCanvas): Promise<Pick<Pic, 'type' | 'data'>> {
  const { data } = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
  let opaque = true
  const colors = new Set<number>()
  for (let i = 0; i < data.length && opaque; i += 4) {
    opaque = data[i + 3] > 250
    if (colors.size < 300) colors.add((data[i] << 16) | (data[i + 1] << 8) | data[i + 2])
  }
  const type = opaque && colors.size >= 300 ? 'jpg' : 'png'
  return { type, data: await encode(canvas, type, 90) }
}

/** Warna dengan transparansi, seperti terlihat di atas kertas putih. */
const onPaper = (hex: string, alpha: number) =>
  `#${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * alpha + 255 * (1 - alpha)).toString(16).padStart(2, '0')).join('')}`

/** Hitam dan abu-abu sangat tua dianggap warna otomatis, supaya mengikuti tema Word. */
const inkOf = (color?: string) => (color && [1, 3, 5].some((i) => parseInt(color.slice(i, i + 2), 16) >= 0x40) ? color : undefined)

type Glyph = number | { width: number; isSpace?: boolean } | null
type Ink = { x1: number; x2: number; y: number; color?: string }
type Paint = { ctm: Matrix; clip: Rule; fill?: string; alpha: number; font: string; size: number; char: number; word: number; scale: number; leading: number; rise: number }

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
  return { x, y, w, h, ...(await toFile(canvas)) }
}

const within = (b: Rule, x: number, y: number) => x >= b.x1 && x <= b.x2 && y >= b.y1 && y <= b.y2

/** Memberi warna pada teks; satu potongan yang berisi beberapa warna dipecah di batas kata. */
function paintText(t: Txt, inks: Ink[]): Txt[] {
  const own = inks.filter((k) => Math.abs(k.y - t.y) < 1 && k.x2 > t.x + 0.5 && k.x1 < t.x + t.w - 0.5)
  if (new Set(own.map((k) => k.color)).size < 2) return [{ ...t, color: own[0]?.color }]
  const share = (p: Txt, k: Ink) => Math.min(k.x2, p.x + p.w) - Math.max(k.x1, p.x)
  return cutAt(t, own.slice(1).filter((k, i) => k.color !== own[i].color).map((k) => k.x1)).map((p) => ({ ...p, color: own.reduce((a, b) => (share(p, b) > share(p, a) ? b : a)).color }))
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
    const shapes: Shape[] = []
    const fills: Fill[] = []
    const inks: Ink[] = []
    const tilted: { x: number; y: number }[] = []

    for (const item of content.items) {
      if (!('str' in item) || !item.str) continue
      const m = mul(view.transform as Matrix, item.transform as Matrix)
      // Celah lebar dikirim pdf.js sebagai satu spasi panjang; dibuang supaya kolom dan tab tetap terbaca.
      if (!item.str.trim() && item.width > Math.hypot(m[2], m[3])) continue
      if (Math.abs(m[1]) > Math.abs(m[0]) * 0.05) {
        if (item.str.trim()) tilted.push({ x: m[4], y: m[5] })
        continue
      }
      const font = page.commonObjs.has(item.fontName) ? page.commonObjs.get(item.fontName) : null
      const raw: string = font?.name ?? ''
      texts.push({
        s: item.str, x: m[4], y: m[5], w: item.width, size: Math.round(Math.hypot(m[2], m[3]) * 2) / 2 || 10,
        font: cleanFont(raw), bold: !!font?.bold || /bold|black|heavy|semibold/i.test(raw), italic: !!font?.italic || /italic|oblique/i.test(raw),
      })
    }

    let now: Paint = { ctm: view.transform as Matrix, clip: { x1: 0, y1: 0, x2: view.width, y2: view.height }, fill: '#000000', alpha: 1, font: '', size: 1, char: 0, word: 0, scale: 1, leading: 0, rise: 0 }
    let clipNext = false
    let [line, cursor]: Matrix[] = [[1, 0, 0, 1, 0, 0], [1, 0, 0, 1, 0, 0]]
    const stack: Paint[] = []
    const moveText = (x: number, y: number) => (cursor = line = mul(line, [1, 0, 0, 1, x, y]))
    // Kelonggaran 2 pt menjaga garis tepi tabel yang tepat berada di batas area potong.
    const clipped = <T extends Rule>(r: T): T => ({ ...r, x1: Math.max(r.x1, now.clip.x1 - 2), y1: Math.max(r.y1, now.clip.y1 - 2), x2: Math.min(r.x2, now.clip.x2 + 2), y2: Math.min(r.y2, now.clip.y2 + 2) })
    const visible = (r: Rule) => r.x2 >= r.x1 && r.y2 >= r.y1
    const image = async (img: PdfImage | null) => {
      try {
        const pic = img && (await toPic(img, now.ctm))
        if (pic) pics.push(pic)
      } catch (e) {
        console.warn(e)
        lost++
      }
    }
    for (const [i, fn] of ops.fnArray.entries()) {
      const args = ops.argsArray[i]
      if (fn === OPS.save) stack.push({ ...now })
      else if (fn === OPS.restore || fn === OPS.paintFormXObjectEnd) now = stack.pop() ?? now
      else if (fn === OPS.transform) now.ctm = mul(now.ctm, args as Matrix)
      else if (fn === OPS.paintFormXObjectBegin) {
        stack.push({ ...now })
        if (args[0]) now.ctm = mul(now.ctm, args[0])
      } else if (fn === OPS.setFillRGBColor) now.fill = args[0]
      else if (fn === OPS.setFillTransparent || fn === OPS.setFillColorN) now.fill = undefined
      else if (fn === OPS.setGState) {
        for (const [key, value] of args[0]) if (key === 'ca') now.alpha = value
      } else if (fn === OPS.beginText) cursor = line = [1, 0, 0, 1, 0, 0]
      else if (fn === OPS.setFont) [now.font, now.size] = args
      else if (fn === OPS.setCharSpacing) now.char = args[0]
      else if (fn === OPS.setWordSpacing) now.word = args[0]
      else if (fn === OPS.setHScale) now.scale = args[0] / 100
      else if (fn === OPS.setLeading) now.leading = args[0]
      else if (fn === OPS.setTextRise) now.rise = args[0]
      else if (fn === OPS.setTextMatrix) cursor = line = [...(args[0] as Float32Array)] as Matrix
      else if (fn === OPS.moveText) moveText(args[0], args[1])
      else if (fn === OPS.setLeadingMoveText) {
        now.leading = -args[1]
        moveText(args[0], args[1])
      } else if (fn === OPS.nextLine) moveText(0, -now.leading)
      else if (fn === OPS.showText) {
        const font = page.commonObjs.has(now.font) ? page.commonObjs.get(now.font) : null
        const unit = now.size * (font?.fontMatrix?.[0] ?? 0.001)
        const wide = (args[0] as Glyph[]).reduce<number>((sum, g) => sum + (typeof g === 'number' ? (-g * now.size) / 1000 : g ? g.width * unit + now.char + (g.isSpace ? now.word : 0) : 0), 0) * now.scale
        const m = mul(now.ctm, cursor)
        inks.push({ x1: at(m, 0, now.rise)[0], x2: at(m, wide, now.rise)[0], y: at(m, 0, now.rise)[1], color: inkOf(now.fill && onPaper(now.fill, now.alpha)) })
        cursor = mul(cursor, [1, 0, 0, 1, wide, 0])
      } else if (fn === OPS.clip || fn === OPS.eoClip) clipNext = true
      else if (fn === OPS.constructPath && args[1]?.[0]) {
        const paint = args[0]
        const filled = ([OPS.fill, OPS.eoFill, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke] as number[]).includes(paint)
        const color = filled ? (now.fill ? onPaper(now.fill, now.alpha) : '#c0c0c0') : undefined
        const found = pathShapes(args[1][0], (x, y) => at(now.ctm, x, y), paint !== OPS.fill && paint !== OPS.eoFill, color)
        if (paint !== OPS.endPath && (!filled || now.alpha > 0.02)) {
          rules.push(...found.rules.map(clipped).filter(visible))
          dots.push(...found.dots.filter((d) => visible(clipped(d))))
          const seen = found.shapes.map(clipped).filter(visible)
          shapes.push(...seen)
          for (const s of seen) if (s.color && now.fill) fills.push(s as Fill)
        }
        if (clipNext && found.shapes.length) {
          const all = found.shapes
          now.clip = clipped({ x1: Math.min(...all.map((s) => s.x1)), y1: Math.min(...all.map((s) => s.y1)), x2: Math.max(...all.map((s) => s.x2)), y2: Math.max(...all.map((s) => s.y2)) })
        }
        clipNext = false
      } else if (fn === OPS.paintInlineImageXObject) await image(args[0])
      else if (fn === OPS.paintImageXObject) {
        const store = (args[0] as string).startsWith('g_') ? page.commonObjs : page.objs
        await image(await new Promise((done) => store.get(args[0], done)))
      }
    }
    for (const d of dots) {
      // Bulatan yang menempel pada bentuk lain adalah bagian logo, bukan butir daftar.
      if (shapes.some((s) => s.kind === 'free' && (s.x1 !== d.x1 || s.y1 !== d.y1) && s.x1 < d.x2 + 6 && s.x2 > d.x1 - 6 && s.y1 < d.y2 + 3 && s.y2 > d.y1 - 3)) continue
      const t = texts.find((t) => t.s.trim() && t.x > d.x2 && t.x - d.x2 < t.size * 1.6 && Math.abs(t.y - t.size * 0.35 - (d.y1 + d.y2) / 2) < t.size * 0.25)
      if (t) texts.push({ ...t, s: '•', x: d.x1, w: d.x2 - d.x1, bold: false, italic: false })
    }
    // Hampir seluruh halaman berupa gambar dan nyaris tanpa teks: ini hasil scan.
    const letters = texts.reduce((sum, t) => sum + t.s.trim().length, 0)
    if (letters < 20 && pics.some((p) => p.w * p.h > view.width * view.height * 0.6)) scanned++

    const drawn: Rule[] = []
    for (const box of findDrawings({ width: view.width, height: view.height, texts, pics, rules, shapes })) {
      try {
        const [w, h] = [box.x2 - box.x1, box.y2 - box.y1]
        const scale = Math.min(3, 2400 / Math.max(w, h))
        const canvas = new OffscreenCanvas(Math.ceil(w * scale), Math.ceil(h * scale))
        await page.render({ canvas: canvas as unknown as HTMLCanvasElement, viewport: page.getViewport({ scale, offsetX: -box.x1 * scale, offsetY: -box.y1 * scale }) }).promise
        const pic = { x: box.x1, y: box.y1, w, h, ...(await toFile(canvas)) }
        for (let i = pics.length; i--; ) if (within(box, pics[i].x + pics[i].w / 2, pics[i].y + pics[i].h / 2)) pics.splice(i, 1)
        pics.push(pic)
        drawn.push(box)
      } catch (e) {
        console.warn(e)
        lost++
      }
    }
    // Yang sudah ikut tergambar tidak ditulis lagi sebagai teks, garis, atau latar.
    const loose = (x: number, y: number) => !drawn.some((b) => within(b, x, y))
    const free = <T extends Rule>(list: T[]) => list.filter((r) => loose((r.x1 + r.x2) / 2, (r.y1 + r.y2) / 2))
    slanted += tilted.filter((t) => loose(t.x, t.y)).length
    pages.push({ width: view.width, height: view.height, texts: texts.filter((t) => loose(t.x + t.w / 2, t.y - t.size * 0.3)).flatMap((t) => paintText(t, inks)), pics, rules: free(rules), fills: free(fills) })
    page.cleanup()
    progress(n / doc.numPages)
  }
  await task.destroy()
  return { pages, slanted, scanned, lost }
}

