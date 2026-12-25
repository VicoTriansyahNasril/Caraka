import encodeJpeg from '@jsquash/jpeg/encode'
import encodeWebp from '@jsquash/webp/encode'
import initOxipng, { optimise } from '@jsquash/oxipng/codec/pkg/squoosh_oxipng.js'
import { type Enhance, enhance, measure } from './enhance'
import { AppError } from './errors'
import { type Bytes, type ImageExt, type Output, MIME, baseName, formatSize } from './files'
import { type Watermark, drawWatermark } from './watermark'

export type Level = 'light' | 'medium' | 'strong'
export type CompressOptions = { level: Level; targetKB?: number; format?: ImageExt }

export const LEVELS = {
  light: { quality: 82, maxSide: Infinity, dpi: 220 },
  medium: { quality: 70, maxSide: 2560, dpi: 150 },
  strong: { quality: 50, maxSide: 1600, dpi: 100 },
} satisfies Record<Level, object>

/** Safari di iPhone/iPad menghasilkan kanvas kosong di atas batas ini. */
const MAX_PIXELS = /iPhone|iPad|Macintosh.*Mobile/.test(navigator.userAgent) ? 16_000_000 : 100_000_000

export async function decode(blob: Blob) {
  try {
    return await createImageBitmap(blob, { imageOrientation: 'from-image' })
  } catch {
    throw new AppError('Gambar tidak bisa dibaca, kemungkinan rusak.', 'Coba buka file aslinya, lalu simpan ulang sebagai JPG atau PNG.')
  }
}

export function toCanvas(img: ImageBitmap | OffscreenCanvas, scale = 1, background?: string) {
  const s = Math.min(scale, Math.sqrt(MAX_PIXELS / (img.width * img.height)))
  const canvas = new OffscreenCanvas(Math.max(1, Math.round(img.width * s)), Math.max(1, Math.round(img.height * s)))
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  if (background) {
    ctx.fillStyle = background
    ctx.fillRect(0, 0, canvas.width, canvas.height)
  }
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
  return canvas
}

let oxipng: Promise<unknown> | undefined

export async function encode(canvas: OffscreenCanvas, format: ImageExt, quality: number): Promise<Bytes> {
  if (format === 'png') {
    const raw = new Uint8Array(await (await canvas.convertToBlob({ type: MIME.png })).arrayBuffer())
    await (oxipng ??= initOxipng())
    return new Uint8Array(optimise(raw, 2, false, true))
  }
  // Mutu tinggi memakai encoder peramban: sekitar 10 kali lebih cepat dari MozJPEG, dengan file yang lebih besar.
  if (format === 'jpg' && quality >= 90) return new Uint8Array(await (await canvas.convertToBlob({ type: MIME.jpg, quality: quality / 100 })).arrayBuffer())
  const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)
  return new Uint8Array(format === 'jpg' ? await encodeJpeg(pixels, { quality }) : await encodeWebp(pixels, { quality }))
}

/** Mencari kualitas tertinggi yang muat; kalau tidak ada, resolusi diturunkan bertahap. */
async function encodeToTarget(img: ImageBitmap, format: ImageExt, limit: number, background?: string) {
  for (let scale = 1; Math.max(img.width, img.height) * scale >= 160; scale *= 0.75) {
    const canvas = toCanvas(img, scale, background)
    let best = await encode(canvas, format, 35)
    // Uji batas bawah dulu: kalau ini saja tidak muat, langsung turunkan resolusi.
    if (best.length > limit) continue
    if (format === 'png') return { data: best, canvas }
    // Ukuran naik kira-kira eksponensial terhadap kualitas, jadi titik berikutnya ditaksir, bukan dibelah dua.
    let [low, lowSize, high, highSize] = [35, best.length, 90, 0]
    while (high - low > 1 && best.length < limit * 0.93) {
      const slope = highSize ? Math.log(limit / lowSize) / Math.log(highSize / lowSize) : 1
      const q = Math.min(high - 1, Math.max(low + 1, highSize ? Math.floor(low + (high - low) * slope) : 80))
      const data = await encode(canvas, format, q)
      if (data.length <= limit) [best, low, lowSize] = [data, q, data.length]
      else [high, highSize] = [q, data.length]
    }
    return { data: best, canvas }
  }
  throw new AppError(`Tidak bisa mencapai ${formatSize(limit)} tanpa merusak gambar.`, 'Naikkan target ukuran, atau pilih format JPG.')
}

export async function compressImage(file: File, kind: ImageExt, opts: CompressOptions): Promise<Output> {
  const format = opts.format ?? kind
  const img = await decode(file)
  const background = format === 'jpg' ? '#fff' : undefined
  const level = LEVELS[opts.level]
  const limit = opts.targetKB ? opts.targetKB * 1000 : 0

  if (format === kind && limit && file.size <= limit)
    return { ...(await keep(file, kind)), note: 'Sudah di bawah target, jadi tidak diubah.' }

  let data: Bytes
  let canvas: OffscreenCanvas
  if (limit) ({ data, canvas } = await encodeToTarget(img, format, limit, background))
  else {
    canvas = toCanvas(img, Math.min(1, level.maxSide / Math.max(img.width, img.height)), background)
    data = await encode(canvas, format, level.quality)
  }
  if (format === kind && !limit && data.length >= file.size)
    return { ...(await keep(file, kind)), note: 'Sudah optimal, jadi tidak diubah.' }

  const resized = canvas.width !== img.width
  img.close()
  return {
    name: `${baseName(file.name)}-kompres.${format}`, type: MIME[format], data,
    note: resized ? `Resolusi menjadi ${canvas.width} x ${canvas.height}.` : undefined,
  }
}

const keep = async (file: File, kind: ImageExt): Promise<Output> => ({
  name: `${baseName(file.name)}-kompres.${kind}`, type: MIME[kind], data: new Uint8Array(await file.arrayBuffer()),
})

export async function enhanceImage(file: File, kind: ImageExt, options: Enhance, progress: (f: number) => void): Promise<Output> {
  const img = await decode(file)
  const canvas = toCanvas(img)
  const small = toCanvas(img, Math.min(1, 400 / Math.max(img.width, img.height)))
  img.close()
  enhance(canvas, options, measure(small.getContext('2d')!.getImageData(0, 0, small.width, small.height).data), (f) => progress(f * 0.9))
  return { name: `${baseName(file.name)}-diperbaiki.${kind}`, type: MIME[kind], data: await encode(canvas, kind, 92), note: `${canvas.width} x ${canvas.height} piksel.` }
}

export async function watermarkImage(file: File, kind: ImageExt, mark: Watermark, logo?: ImageBitmap): Promise<Output> {
  const img = await decode(file)
  const canvas = toCanvas(img)
  drawWatermark(canvas.getContext('2d')!, canvas.width, canvas.height, mark, logo && { source: logo, width: logo.width, height: logo.height })
  const resized = canvas.width !== img.width
  img.close()
  return {
    name: `${baseName(file.name)}-watermark.${kind}`, type: MIME[kind], data: await encode(canvas, kind, 92),
    note: resized ? `Resolusi menjadi ${canvas.width} x ${canvas.height} karena batas perangkat.` : undefined,
  }
}
