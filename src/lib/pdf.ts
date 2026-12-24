import { PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream, PDFRef, decodePDFRawStream, degrees } from '@cantoo/pdf-lib'
import { AppError, toAppError } from './errors'
import { type Bytes, type ImageExt, type Output, MIME, baseName, formatSize, parseRanges } from './files'
import { type CompressOptions, LEVELS, decode, encode, toCanvas } from './image'
import { type Watermark, drawWatermark } from './watermark'

export type Progress = (fraction: number) => void

export async function load(file: File) {
  const bytes = await file.arrayBuffer()
  try {
    const doc = await PDFDocument.load(bytes, { updateMetadata: false })
    doc.getPageCount()
    return doc
  } catch (e) {
    // pdf-lib melempar pesan internal yang beragam untuk PDF rusak; selain terkunci dan memori, artinya sama.
    const known = toAppError(e)
    // Bisa dibuka tanpa password tetapi tetap terenkripsi: pemiliknya melarang perubahan, dan itu dihormati.
    if (/password/.test(known.message) && (await PDFDocument.load(bytes, { updateMetadata: false, password: '' }).then(() => true, () => false)))
      throw new AppError('Pemilik PDF ini membatasi perubahan.', 'Kalau kamu tahu password pemiliknya, buka dulu lewat alat Password PDF.')
    throw /password|Memori/.test(known.message) ? known : new AppError('PDF tidak bisa dibaca, kemungkinan rusak.', 'Coba buka file aslinya. Kalau bisa terbuka, simpan ulang sebagai PDF lalu coba lagi.')
  }
}
export const save = async (doc: PDFDocument) => new Uint8Array(await doc.save({ useObjectStreams: true }))
const output = (file: File, suffix: string, data: Bytes, note?: string): Output =>
  ({ name: `${baseName(file.name)}-${suffix}.pdf`, type: MIME.pdf, data, note })

export async function watermarkPdf(file: File, mark: Watermark, pages: string, logo: ImageBitmap | undefined, progress: Progress) {
  const doc = await load(file)
  const all = doc.getPages()
  const picked = pages.trim() ? [...new Set(parseRanges(pages, all.length).flat())] : all.map((_, i) => i)
  const overlays = new Map<string, Awaited<ReturnType<typeof doc.embedPng>>>()

  for (const [n, index] of picked.entries()) {
    const page = all[index]
    const box = page.getCropBox()
    const turn = ((page.getRotation().angle % 360) + 360) % 360
    // Watermark digambar sesuai arah halaman saat dilihat, lalu diputar balik ke koordinat PDF.
    const [w, h] = turn % 180 ? [box.height, box.width] : [box.width, box.height]
    const key = `${Math.round(w)}x${Math.round(h)}`
    let overlay = overlays.get(key)
    if (!overlay) {
      const scale = Math.min(3, 3000 / Math.max(w, h))
      const canvas = new OffscreenCanvas(Math.ceil(w * scale), Math.ceil(h * scale))
      drawWatermark(canvas.getContext('2d')!, canvas.width, canvas.height, mark, logo && { source: logo, width: logo.width, height: logo.height })
      overlay = await doc.embedPng(await (await canvas.convertToBlob({ type: MIME.png })).arrayBuffer())
      overlays.set(key, overlay)
    }
    page.drawImage(overlay, {
      x: box.x + (turn === 90 || turn === 180 ? box.width : 0),
      y: box.y + (turn === 180 || turn === 270 ? box.height : 0),
      width: w, height: h, rotate: degrees(turn),
    })
    progress((n + 1) / picked.length)
  }
  return output(file, 'watermark', await save(doc))
}

export async function mergePdf(files: File[], progress: Progress): Promise<Output> {
  const doc = await PDFDocument.create()
  for (const [i, file] of files.entries()) {
    try {
      const src = await load(file)
      for (const page of await doc.copyPages(src, src.getPageIndices())) doc.addPage(page)
    } catch (e) {
      const locked = /encrypt|password/i.test(String(e))
      throw new AppError(`"${file.name}" ${locked ? 'dikunci dengan password' : 'tidak bisa dibaca'}.`, 'Keluarkan file itu dari daftar, lalu gabungkan lagi.')
    }
    progress((i + 1) / files.length)
  }
  return { name: `${baseName(files[0].name)}-gabungan.pdf`, type: MIME.pdf, data: await save(doc) }
}

export async function splitPdf(file: File, mode: 'each' | 'ranges' | 'extract', ranges: string, progress: Progress): Promise<Output[]> {
  const src = await load(file)
  const total = src.getPageCount()
  const groups = mode === 'each' ? src.getPageIndices().map((i) => [i])
    : mode === 'ranges' ? parseRanges(ranges, total) : [parseRanges(ranges, total).flat()]
  const out: Output[] = []
  for (const group of groups) {
    const doc = await PDFDocument.create()
    for (const page of await doc.copyPages(src, group)) doc.addPage(page)
    const consecutive = group.every((p, i) => !i || p === group[i - 1] + 1)
    const label = group.length === 1 ? `hal-${group[0] + 1}` : consecutive ? `hal-${group[0] + 1}-${group.at(-1)! + 1}` : 'pilihan'
    out.push(output(file, label, await save(doc)))
    progress(out.length / groups.length)
  }
  return out
}

const A4 = [595.28, 841.89] as const

export async function imagesToPdf(files: { file: File; kind: ImageExt }[], page: 'a4' | 'fit', progress: Progress): Promise<Output> {
  const doc = await PDFDocument.create()
  for (const [i, { file, kind }] of files.entries()) {
    let bytes: Bytes = new Uint8Array(await file.arrayBuffer())
    let png = kind === 'png'
    // Foto dengan EXIF bisa tersimpan miring dan membawa lokasi GPS, jadi diluruskan dan ditulis ulang.
    const hasExif = kind === 'jpg' && String.fromCharCode(...bytes.subarray(0, 4096)).includes('Exif')
    if (kind === 'webp' || hasExif) {
      bytes = await encode(toCanvas(await decode(file), 1, '#fff'), 'jpg', 92)
      png = false
    }
    const img = png ? await doc.embedPng(bytes) : await doc.embedJpg(bytes)
    if (page === 'fit') {
      // 96 px per inci menjadi 72 pt per inci, dibatasi ukuran maksimal halaman PDF.
      const s = Math.min(0.75, 14400 / Math.max(img.width, img.height))
      doc.addPage([img.width * s, img.height * s]).drawImage(img, { x: 0, y: 0, width: img.width * s, height: img.height * s })
    } else {
      const [w, h] = img.width > img.height ? [A4[1], A4[0]] : A4
      const s = Math.min((w - 48) / img.width, (h - 48) / img.height)
      doc.addPage([w, h]).drawImage(img, { x: (w - img.width * s) / 2, y: (h - img.height * s) / 2, width: img.width * s, height: img.height * s })
    }
    progress((i + 1) / files.length)
  }
  return { name: `${baseName(files[0].file.name)}.pdf`, type: MIME.pdf, data: await save(doc) }
}

/* ---------- Kompres: hanya gambar di dalam PDF yang ditulis ulang, teks tetap teks. ---------- */

const name = (s: string) => PDFName.of(s)
const num = (dict: PDFDict, key: string) => {
  const v = dict.lookup(name(key))
  return v instanceof PDFNumber ? v.asNumber() : 0
}

function channels(dict: PDFDict): number {
  const cs = dict.lookup(name('ColorSpace'))
  if (cs === name('DeviceRGB')) return 3
  if (cs === name('DeviceGray')) return 1
  if (cs instanceof PDFArray && cs.lookup(0) === name('ICCBased')) {
    const profile = cs.lookup(1)
    return profile instanceof PDFRawStream ? num(profile.dict, 'N') : 0
  }
  return cs instanceof PDFArray && cs.lookup(0) === name('CalRGB') ? 3 : 0
}

/** Membatalkan filter baris PNG (Predictor >= 10) yang tidak ditangani pdf-lib. */
export function unpredict(src: Uint8Array, rowBytes: number, bpp: number) {
  const rows = Math.floor(src.length / (rowBytes + 1))
  const out = new Uint8Array(rows * rowBytes)
  for (let y = 0; y < rows; y++) {
    const filter = src[y * (rowBytes + 1)]
    const from = y * (rowBytes + 1) + 1
    const to = y * rowBytes
    for (let x = 0; x < rowBytes; x++) {
      const a = x >= bpp ? out[to + x - bpp] : 0
      const b = y ? out[to + x - rowBytes] : 0
      const c = y && x >= bpp ? out[to + x - rowBytes - bpp] : 0
      let guess = 0
      if (filter === 1) guess = a
      else if (filter === 2) guess = b
      else if (filter === 3) guess = (a + b) >> 1
      else if (filter === 4) {
        const [pa, pb, pc] = [Math.abs(b - c), Math.abs(a - c), Math.abs(a + b - 2 * c)]
        guess = pa <= pb && pa <= pc ? a : pb <= pc ? b : c
      }
      out[to + x] = src[from + x] + guess
    }
  }
  return out
}

/** Pembaca PDF mengabaikan orientasi EXIF, sedangkan peramban menerapkannya; penandanya dirusak supaya sama. */
function withoutExif(jpg: Uint8Array) {
  const out = new Uint8Array(jpg)
  const at = String.fromCharCode(...out.subarray(0, 4096)).indexOf('Exif\0')
  if (at > 0) out.fill(0, at, at + 4)
  return out
}

async function decodePdfImage(stream: PDFRawStream) {
  const { dict } = stream
  const [w, h, n] = [num(dict, 'Width'), num(dict, 'Height'), channels(dict)]
  let filter = dict.lookup(name('Filter'))
  if (filter instanceof PDFArray) filter = filter.size() === 1 ? filter.lookup(0) : undefined
  if ((n !== 1 && n !== 3) || num(dict, 'BitsPerComponent') !== 8 || dict.has(name('Decode')) || dict.lookup(name('Mask')) instanceof PDFArray) return
  if (filter === name('DCTDecode')) return { n, img: await createImageBitmap(new Blob([withoutExif(stream.getContents())])) }
  if (filter !== name('FlateDecode')) return

  let raw = decodePDFRawStream(stream).decode()
  let parms = dict.lookup(name('DecodeParms'))
  if (parms instanceof PDFArray) parms = parms.lookup(0)
  if (parms instanceof PDFDict) {
    const predictor = num(parms, 'Predictor')
    if (predictor >= 10) raw = unpredict(raw, w * n, n)
    else if (predictor > 1) return
  }
  if (raw.length < w * h * n) return
  const px = new ImageData(w, h)
  for (let i = 0, j = 0; i < w * h; i++, j += n) {
    px.data[i * 4] = raw[j]
    px.data[i * 4 + 1] = raw[n === 3 ? j + 1 : j]
    px.data[i * 4 + 2] = raw[n === 3 ? j + 2 : j]
    px.data[i * 4 + 3] = 255
  }
  return { n, img: await createImageBitmap(px) }
}

async function shrinkImages(file: File, quality: number, dpi: number, progress: Progress) {
  const doc = await load(file)
  // Lebar halaman terbesar dipakai sebagai batas wajar resolusi gambar.
  const inches = Math.max(...doc.getPages().map((p) => Math.max(p.getWidth(), p.getHeight()))) / 72
  const maxSide = Math.max(600, inches * dpi)
  const images = doc.context.enumerateIndirectObjects().filter((entry): entry is [PDFRef, PDFRawStream] =>
    entry[1] instanceof PDFRawStream && entry[1].dict.lookup(name('Subtype')) === name('Image'))
  // Masker transparansi harus tetap tanpa kompresi JPG agar tepinya bersih.
  const masks = new Set(images.map(([, s]) => s.dict.get(name('SMask'))).filter(Boolean))

  for (const [i, [ref, stream]] of images.entries()) {
    progress((i + 1) / images.length)
    if (masks.has(ref) || stream.getContentsSize() < 8000) continue
    try {
      const decoded = await decodePdfImage(stream)
      if (!decoded) continue
      const { img } = decoded
      const canvas = toCanvas(img, Math.min(1, maxSide / Math.max(img.width, img.height)))
      img.close()
      const data = await encode(canvas, 'jpg', quality)
      if (data.length >= stream.getContentsSize() * 0.95) continue
      const dict = stream.dict.clone(doc.context)
      dict.set(name('Width'), PDFNumber.of(canvas.width))
      dict.set(name('Height'), PDFNumber.of(canvas.height))
      dict.set(name('Filter'), name('DCTDecode'))
      if (decoded.n === 1) dict.set(name('ColorSpace'), name('DeviceRGB'))
      dict.delete(name('DecodeParms'))
      doc.context.assign(ref, PDFRawStream.of(dict, data))
    } catch {
      // Gambar yang tidak dikenali dibiarkan apa adanya; dokumen tetap utuh.
    }
  }
  return save(doc)
}

export async function compressPdf(file: File, opts: CompressOptions, progress: Progress): Promise<Output> {
  const limit = opts.targetKB ? opts.targetKB * 1000 : 0
  const original = async (note: string) => output(file, 'kompres', new Uint8Array(await file.arrayBuffer()), note)
  if (limit && file.size <= limit) return original('Sudah di bawah target, jadi tidak diubah.')

  const steps = limit ? [[82, 220], [70, 150], [55, 110], [40, 80], [30, 55]] : [[LEVELS[opts.level].quality, LEVELS[opts.level].dpi]]
  let smallest: Bytes | undefined
  for (const [i, [quality, dpi]] of steps.entries()) {
    const data = await shrinkImages(file, quality, dpi, (p) => progress((i + p) / steps.length))
    if (!smallest || data.length < smallest.length) smallest = data
    if (limit && data.length <= limit) break
  }
  if (limit && smallest!.length > limit)
    throw new AppError(`Target ${formatSize(limit)} tidak tercapai. Ukuran terkecil yang bisa dibuat: ${formatSize(Math.min(smallest!.length, file.size))}.`,
      'Naikkan target, atau pisahkan PDF menjadi beberapa bagian.')
  if (smallest!.length >= file.size * 0.98) return original('Isi PDF ini sudah ringkas, jadi tidak diubah.')
  return output(file, 'kompres', smallest!)
}
