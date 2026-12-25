import { PDFDocument, PDFName, type PDFPage, StandardFonts, degrees } from '@cantoo/pdf-lib'
import { AppError } from './errors'
import { type Bytes, type ImageExt, type Kind, type Output, type VideoExt, MIME, baseName, formatSize, isVideo, parseRanges } from './files'
import { decode, encode, toCanvas } from './image'
import { describe, stripImage, stripJpeg, stripVideo } from './metadata'
import { type Progress, load, save } from './pdf'
import { openPdf } from './pdfOpen'
import { type Look, type Point, straighten } from './scan'

/** Kotak dalam pecahan 0 sampai 1 dari halaman yang terlihat, titik (0,0) di kiri atas. */
export type Box = { page: number; x: number; y: number; w: number; h: number }
export type PagePlan = { index: number; turn: number }
export type NumberStyle = { spot: 'left' | 'center' | 'right'; top: boolean; start: number; skipFirst: boolean; total: boolean }
export type ImageEdit = { turn: number; flip: boolean; maxSide?: number; crop?: Omit<Box, 'page'> }

const out = (file: File, suffix: string, ext: keyof typeof MIME, data: Bytes, note?: string): Output =>
  ({ name: `${baseName(file.name)}-${suffix}.${ext}`, type: MIME[ext], data, note })

/** Ukuran halaman seperti yang terlihat, dan pengubah koordinat terlihat (dari kiri bawah) ke koordinat PDF. */
function visible(page: PDFPage) {
  const box = page.getCropBox()
  const turn = ((page.getRotation().angle % 360) + 360) % 360
  const [w, h] = turn % 180 ? [box.height, box.width] : [box.width, box.height]
  const at = (x: number, y: number) => {
    if (turn === 90) return { x: box.x + box.width - y, y: box.y + x }
    if (turn === 180) return { x: box.x + box.width - x, y: box.y + box.height - y }
    if (turn === 270) return { x: box.x + y, y: box.y + box.height - x }
    return { x: box.x + x, y: box.y + y }
  }
  return { w, h, at, rotate: degrees(turn) }
}

export async function organizePdf(file: File, plan: PagePlan[]): Promise<Output> {
  if (!plan.length) throw new AppError('Semua halaman sudah dihapus.', 'Sisakan minimal satu halaman.')
  const src = await load(file)
  const doc = await PDFDocument.create()
  const pages = await doc.copyPages(src, plan.map((p) => p.index))
  pages.forEach((page, i) => {
    page.setRotation(degrees((page.getRotation().angle + plan[i].turn) % 360))
    doc.addPage(page)
  })
  return out(file, 'diatur', 'pdf', await save(doc))
}

export async function numberPdf(file: File, style: NumberStyle): Promise<Output> {
  const doc = await load(file)
  const font = await doc.embedFont(StandardFonts.Helvetica)
  const pages = doc.getPages().slice(style.skipFirst ? 1 : 0)
  if (!pages.length) throw new AppError('Tidak ada halaman untuk diberi nomor.', 'PDF ini hanya satu halaman dan halaman pertama dilewati.')
  pages.forEach((page, i) => {
    const { w, h, at, rotate } = visible(page)
    const text = `${style.start + i}${style.total ? ` / ${style.start + pages.length - 1}` : ''}`
    const width = font.widthOfTextAtSize(text, 10)
    const x = style.spot === 'left' ? 36 : style.spot === 'right' ? w - 36 - width : (w - width) / 2
    page.drawText(text, { ...at(x, style.top ? h - 32 : 24), size: 10, font, rotate })
  })
  return out(file, 'bernomor', 'pdf', await save(doc))
}

/** Menempel tanda tangan (PNG transparan) pada kotak yang dipilih. */
export async function signFile(file: File, kind: Kind, box: Box, ink: Blob): Promise<Output> {
  // Tanda tangan bisa berupa JPG atau WebP pilihan pengguna, jadi diseragamkan menjadi PNG.
  const mark = toCanvas(await decode(ink))
  if (kind === 'pdf') {
    const doc = await load(file)
    const page = doc.getPages()[box.page]
    const { w, h, at, rotate } = visible(page)
    page.drawImage(await doc.embedPng(await encode(mark, 'png', 100)), { ...at(box.x * w, h - (box.y + box.h) * h), width: box.w * w, height: box.h * h, rotate })
    return out(file, 'ttd', 'pdf', await save(doc))
  }
  const canvas = toCanvas(await decode(file))
  canvas.getContext('2d')!.drawImage(mark, box.x * canvas.width, box.y * canvas.height, box.w * canvas.width, box.h * canvas.height)
  return out(file, 'ttd', kind, await encode(canvas, kind, 92))
}

/* ---------- Merender halaman PDF di dalam worker ---------- */

export async function eachPage(file: File, assets: string, dpi: number, pick: string, use: (canvas: OffscreenCanvas, index: number, size: { w: number; h: number }, count: number) => Promise<void>, progress: Progress) {
  const task = await openPdf(file, assets)
  const doc = await task.promise
  const wanted = pick.trim() ? [...new Set(parseRanges(pick, doc.numPages).flat())] : Array.from({ length: doc.numPages }, (_, i) => i)
  for (const [n, index] of wanted.entries()) {
    const page = await doc.getPage(index + 1)
    const { width: w, height: h } = page.getViewport({ scale: 1 })
    // Halaman raksasa (poster, denah) dibatasi agar kanvas tidak melebihi kemampuan perangkat.
    const viewport = page.getViewport({ scale: Math.min(dpi / 72, Math.sqrt(16_000_000 / (w * h))) })
    const canvas = new OffscreenCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height))
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    await page.render({ canvas: canvas as unknown as HTMLCanvasElement, viewport }).promise
    await use(canvas, index, { w, h }, wanted.length)
    page.cleanup()
    progress((n + 1) / wanted.length)
  }
  await task.destroy()
}

export async function pdfToImages(file: File, assets: string, format: ImageExt, dpi: number, pages: string, progress: Progress) {
  const list: Output[] = []
  await eachPage(file, assets, dpi, pages, async (canvas, i) => {
    list.push(out(file, `hal-${i + 1}`, format, await encode(canvas, format, 88)))
  }, progress)
  return list
}

/** Seluruh PDF dijadikan gambar: teks, lampiran, dan objek tersembunyi dari file asli tidak ada yang terbawa. */
export async function redact(file: File, kind: Kind, boxes: Box[], assets: string, progress: Progress): Promise<Output> {
  const cover = (canvas: OffscreenCanvas, page: number) => {
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#000'
    for (const b of boxes.filter((b) => b.page === page)) ctx.fillRect(Math.floor(b.x * canvas.width), Math.floor(b.y * canvas.height), Math.ceil(b.w * canvas.width) + 1, Math.ceil(b.h * canvas.height) + 1)
  }
  if (kind !== 'pdf') {
    const canvas = toCanvas(await decode(file))
    cover(canvas, 0)
    return out(file, 'sensor', kind, await encode(canvas, kind, 92))
  }
  const doc = await PDFDocument.create()
  await eachPage(file, assets, 170, '', async (canvas, i, { w, h }) => {
    cover(canvas, i)
    doc.addPage([w, h]).drawImage(await doc.embedJpg(await encode(canvas, 'jpg', 82)), { x: 0, y: 0, width: w, height: h })
  }, progress)
  return out(file, 'sensor', 'pdf', await save(doc), 'Semua halaman menjadi gambar, supaya data yang ditutup tidak bisa diambil kembali.')
}

export async function editImage(file: File, kind: ImageExt, edit: ImageEdit): Promise<Output> {
  const img = await decode(file)
  const c = edit.crop ?? { x: 0, y: 0, w: 1, h: 1 }
  const [sw, sh] = [Math.max(1, Math.round(c.w * img.width)), Math.max(1, Math.round(c.h * img.height))]
  const s = edit.maxSide ? Math.min(1, edit.maxSide / Math.max(sw, sh)) : 1
  const [w, h] = [Math.max(1, Math.round(sw * s)), Math.max(1, Math.round(sh * s))]
  const canvas = new OffscreenCanvas(edit.turn % 180 ? h : w, edit.turn % 180 ? w : h)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.imageSmoothingQuality = 'high'
  ctx.translate(canvas.width / 2, canvas.height / 2)
  if (edit.flip) ctx.scale(-1, 1)
  ctx.rotate((edit.turn * Math.PI) / 180)
  ctx.drawImage(img, c.x * img.width, c.y * img.height, sw, sh, -w / 2, -h / 2, w, h)
  img.close()
  return out(file, 'edit', kind, await encode(canvas, kind, 92), `${canvas.width} x ${canvas.height} piksel.`)
}

/* ---------- Hapus metadata tanpa menurunkan kualitas ---------- */

/** Seluruh video dibaca ke memori, dan memori HP lebih kecil. */
const MAX_VIDEO = /iPhone|iPad|Android|Macintosh.*Mobile/.test(navigator.userAgent) ? 300e6 : 1e9
const found = (gone: Uint8Array[]) => { const list = describe(gone); return list.length ? `Ditemukan dan dihapus: ${list.join(', ')}. ` : '' }

export async function stripMetadata(file: File, kind: Kind | VideoExt): Promise<Output> {
  if (kind === 'pdf') {
    const doc = await load(file)
    doc.context.trailerInfo.Info = undefined
    doc.catalog.delete(PDFName.of('Metadata'))
    doc.getPages().forEach((p) => p.node.delete(PDFName.of('Metadata')))
    // Menyalin ke dokumen baru membuang objek lama yang masih tertinggal di file.
    const clean = await PDFDocument.create({ updateMetadata: false })
    for (const page of await clean.copyPages(doc, doc.getPageIndices())) clean.addPage(page)
    return out(file, 'tanpa-metadata', 'pdf', await save(clean), 'Judul, penulis, dan riwayat pembuatan dihapus. Daftar isi samping ikut hilang.')
  }
  if (isVideo(kind) && file.size > MAX_VIDEO) throw new AppError(`Video ini terlalu besar (${formatSize(file.size)}).`, `Batas di perangkat ini ${formatSize(MAX_VIDEO)}. Potong videonya dulu, atau pakai komputer.`)
  const bytes = new Uint8Array(await file.arrayBuffer())
  const gone: Uint8Array[] = []
  if (isVideo(kind)) {
    if (!stripVideo(bytes, kind, gone)) throw new AppError('Video tidak bisa dibaca, kemungkinan rusak atau belum selesai diunduh.', 'Coba putar file aslinya, lalu unduh atau salin ulang.')
    return out(file, 'tanpa-metadata', kind, bytes, `${found(gone)}Kualitas video dan suara tidak berubah.`)
  }
  const clean = stripImage(bytes, kind, gone)
  if (kind === 'jpg') {
    // Orientasi foto disimpan di EXIF: bila foto bergantung padanya, putarannya dijadikan permanen dulu.
    const [shown, raw] = await Promise.all([decode(file), createImageBitmap(new Blob([clean]))])
    if (shown.width !== raw.width || orientation(bytes) > 1)
      return out(file, 'tanpa-metadata', 'jpg', stripJpeg(await encode(toCanvas(shown), 'jpg', 95)), `${found(gone)}Arah foto disimpan permanen.`)
  }
  return out(file, 'tanpa-metadata', kind, clean, `${found(gone)}Kualitas gambar tidak berubah.`)
}

/** Nilai orientasi EXIF 1 sampai 8, atau 1 bila tidak ada. */
export function orientation(b: Uint8Array) {
  const start = String.fromCharCode(...b.subarray(0, 4096)).indexOf('Exif\0\0') + 6
  if (start < 6) return 1
  const view = new DataView(b.buffer, b.byteOffset + start, Math.min(b.length - start, 65_000))
  const little = view.getUint16(0) === 0x4949
  const ifd = view.getUint32(4, little)
  for (let i = 0, n = view.getUint16(ifd, little); i < n; i++) {
    const at = ifd + 2 + i * 12
    if (view.getUint16(at, little) === 0x0112) return view.getUint16(at + 8, little)
  }
  return 1
}

export async function scanDocument(file: File, corners: Point[], look: Look, to: 'pdf' | 'jpg'): Promise<Output> {
  const canvas = toCanvas(await decode(file))
  const flat = straighten(canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height), corners, look)
  const page = new OffscreenCanvas(flat.width, flat.height)
  page.getContext('2d')!.putImageData(flat, 0, 0)
  const data = await encode(page, 'jpg', 85)
  if (to === 'jpg') return out(file, 'scan', 'jpg', data)
  const doc = await PDFDocument.create()
  const [w, h] = flat.width > flat.height ? [841.89, 595.28] : [595.28, 841.89]
  const s = Math.min(w / flat.width, h / flat.height)
  doc.addPage([w, h]).drawImage(await doc.embedJpg(data), { x: (w - flat.width * s) / 2, y: (h - flat.height * s) / 2, width: flat.width * s, height: flat.height * s })
  return out(file, 'scan', 'pdf', await save(doc))
}

export async function lockPdf(file: File, password: string): Promise<Output> {
  const doc = await load(file)
  doc.encrypt({ userPassword: password, ownerPassword: password })
  return out(file, 'terkunci', 'pdf', await save(doc), 'Simpan password ini baik-baik. Caraka tidak bisa memulihkannya.')
}

export async function unlockPdf(file: File, password: string): Promise<Output> {
  const bytes = await file.arrayBuffer()
  let locked = false
  try {
    await PDFDocument.load(bytes, { updateMetadata: false })
  } catch {
    locked = true
  }
  if (!locked) throw new AppError('PDF ini tidak dikunci.', 'Tidak ada password yang perlu dibuka.')
  const doc = await PDFDocument.load(bytes, { updateMetadata: false, password }).catch((e) => {
    throw /password/i.test(String(e)) ? new AppError('Password salah.', 'Periksa huruf besar dan kecilnya, lalu coba lagi.') : e
  })
  // Disalin ke dokumen baru, supaya pengaturan enkripsi lama tidak ikut tersimpan.
  const open = await PDFDocument.create()
  for (const page of await open.copyPages(doc, doc.getPageIndices())) open.addPage(page)
  return out(file, 'terbuka', 'pdf', await save(open))
}
