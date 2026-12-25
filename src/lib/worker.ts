import './polyfill'
import jakarta from '@fontsource-variable/plus-jakarta-sans/files/plus-jakarta-sans-latin-wght-normal.woff2?url'
import unbounded from '@fontsource-variable/unbounded/files/unbounded-latin-wght-normal.woff2?url'
import { AppError, toAppError } from './errors'
import { type ImageExt, type Kind, type Output, isVideo, sniff } from './files'
import type { Enhance } from './enhance'
import type { CompressOptions } from './image'
import type { Box, ImageEdit, NumberStyle, PagePlan } from './extra'
import type { OcrOptions } from './ocr'
import type { Look, Point } from './scan'
import type { Watermark } from './watermark'

export type Job =
  | { op: 'watermark'; mark: Watermark; pages: string; logo?: Blob }
  | { op: 'compress'; options: CompressOptions }
  | { op: 'word' }
  | { op: 'merge' }
  | { op: 'split'; mode: 'each' | 'ranges' | 'extract'; ranges: string }
  | { op: 'toPdf'; page: 'a4' | 'fit' }
  | { op: 'organize'; plan?: PagePlan[] }
  | { op: 'number'; style: NumberStyle }
  | { op: 'sign'; box: Box; ink?: Blob }
  | { op: 'redact'; boxes: Box[] }
  | { op: 'toImages'; format: ImageExt; dpi: number; pages: string }
  | { op: 'edit'; edit: ImageEdit }
  | { op: 'strip' }
  | { op: 'enhance'; options: Enhance }
  | { op: 'ocr'; options: OcrOptions }
  | { op: 'scan'; corners: Point[]; look: Look; to: 'pdf' | 'jpg' }
  | { op: 'password'; mode: 'lock' | 'unlock'; password: string }
  | { op: 'fromWord' }

export type Result = { source: string; size: number; outputs: Output[]; error?: { message: string; hint: string } }
export type Message = { progress: number } | { results: Result[] }

type Progress = (f: number) => void
// Hasil build menaruh worker di assets/, sejajar dengan pdfjs/.
const assets = new URL(import.meta.env.DEV ? '/pdfjs/' : '../pdfjs/', self.location.href).href

async function loadFonts() {
  const fonts = (self as unknown as { fonts: FontFaceSet }).fonts
  for (const [family, url] of [['Plus Jakarta Sans Variable', jakarta], ['Unbounded Variable', unbounded]]) {
    const face = new FontFace(family, `url(${url})`, { weight: '200 900' })
    fonts.add(await face.load())
  }
}

async function kindOf(file: File, allowed: 'pdf' | 'image' | 'any'): Promise<Kind> {
  if (!file.size) throw new AppError('File ini kosong (0 byte).', 'Salin ulang atau unduh lagi file aslinya.')
  const kind = await sniff(file)
  if (!kind || kind === 'docx' || isVideo(kind) || (allowed === 'pdf' && kind !== 'pdf') || (allowed === 'image' && kind === 'pdf'))
    throw new AppError(`Isi file ini bukan ${allowed === 'pdf' ? 'PDF' : allowed === 'image' ? 'JPG, PNG, atau WebP' : 'PDF, JPG, PNG, atau WebP'}.`, 'Ekstensi namanya mungkin tidak sesuai dengan isinya.')
  return kind
}

async function perFile(files: File[], progress: Progress, fn: (file: File, p: Progress) => Promise<Output | Output[]>): Promise<Result[]> {
  const results: Result[] = []
  for (const [i, file] of files.entries()) {
    const base = { source: file.name, size: file.size }
    try {
      const out = await fn(file, (f) => progress((i + f) / files.length))
      results.push({ ...base, outputs: [out].flat() })
    } catch (e) {
      console.warn(e)
      const { message, hint } = toAppError(e)
      results.push({ ...base, outputs: [], error: { message, hint } })
    }
    progress((i + 1) / files.length)
  }
  return results
}

async function run(job: Job, files: File[], progress: Progress): Promise<Result[]> {
  switch (job.op) {
    case 'watermark': {
      const { watermarkImage, decode } = await import('./image')
      const { watermarkPdf } = await import('./pdf')
      if (job.mark.kind === 'text') await loadFonts()
      const logo = job.logo && (await decode(job.logo))
      return perFile(files, progress, async (f, p) => {
        const kind = await kindOf(f, 'any')
        return kind === 'pdf' ? watermarkPdf(f, job.mark, job.pages, logo, p) : watermarkImage(f, kind, job.mark, logo)
      })
    }
    case 'compress': {
      const { compressImage } = await import('./image')
      const { compressPdf } = await import('./pdf')
      return perFile(files, progress, async (f, p) => {
        const kind = await kindOf(f, 'any')
        return kind === 'pdf' ? compressPdf(f, job.options, p) : compressImage(f, kind, job.options)
      })
    }
    case 'enhance': {
      const { enhanceImage } = await import('./image')
      return perFile(files, progress, async (f, p) => enhanceImage(f, (await kindOf(f, 'image')) as ImageExt, job.options, p))
    }
    case 'word': {
      const { pdfToDocx } = await import('./docx')
      return perFile(files, progress, async (f, p) => (await kindOf(f, 'pdf'), pdfToDocx(f, assets, p)))
    }
    case 'split': {
      const { splitPdf } = await import('./pdf')
      return perFile(files, progress, async (f, p) => (await kindOf(f, 'pdf'), splitPdf(f, job.mode, job.ranges, p)))
    }
    case 'organize':
    case 'number':
    case 'toImages': {
      const extra = await import('./extra')
      return perFile(files, progress, async (f, p) => {
        await kindOf(f, 'pdf')
        if (job.op === 'organize') return extra.organizePdf(f, job.plan!)
        if (job.op === 'number') return extra.numberPdf(f, job.style)
        return extra.pdfToImages(f, assets, job.format, job.dpi, job.pages, p)
      })
    }
    case 'sign':
    case 'redact':
    case 'strip': {
      const extra = await import('./extra')
      return perFile(files, progress, async (f, p) => {
        const seen = job.op === 'strip' ? await sniff(f) : null
        if (isVideo(seen)) return extra.stripMetadata(f, seen)
        const kind = await kindOf(f, 'any')
        if (job.op === 'sign') return extra.signFile(f, kind, job.box, job.ink!)
        return job.op === 'redact' ? extra.redact(f, kind, job.boxes, assets, p) : extra.stripMetadata(f, kind)
      })
    }
    case 'ocr': {
      const { ocr } = await import('./ocr')
      return perFile(files, progress, async (f, p) => ocr(f, await kindOf(f, 'any'), job.options, assets, p))
    }
    case 'scan': {
      const { scanDocument } = await import('./extra')
      return perFile(files, progress, async (f) => (await kindOf(f, 'image'), scanDocument(f, job.corners, job.look, job.to)))
    }
    case 'password': {
      const { lockPdf, unlockPdf } = await import('./extra')
      return perFile(files, progress, async (f) => (await kindOf(f, 'pdf'), (job.mode === 'lock' ? lockPdf : unlockPdf)(f, job.password)))
    }
    case 'fromWord':
      throw new AppError('Word ke PDF tidak dijalankan di worker.')
    case 'edit': {
      const { editImage } = await import('./extra')
      return perFile(files, progress, async (f) => editImage(f, (await kindOf(f, 'image')) as ImageExt, job.edit))
    }
    case 'merge':
    case 'toPdf': {
      const { mergePdf, imagesToPdf } = await import('./pdf')
      const checked = []
      for (const file of files) {
        try {
          checked.push({ file, kind: await kindOf(file, job.op === 'merge' ? 'pdf' : 'image') })
        } catch (e) {
          throw new AppError(`"${file.name}": ${(e as AppError).message}`, 'Keluarkan file itu dari daftar, lalu coba lagi.')
        }
      }
      const out = job.op === 'merge' ? await mergePdf(files, progress) : await imagesToPdf(checked as { file: File; kind: ImageExt }[], job.page, progress)
      return [{ source: `${files.length} file`, size: files.reduce((n, f) => n + f.size, 0), outputs: [out] }]
    }
  }
}

self.onmessage = async ({ data: { job, files } }: MessageEvent<{ job: Job; files: File[] }>) => {
  const send = (m: Message, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(m, transfer)
  let results: Result[]
  try {
    results = await run(job, files, (progress) => send({ progress }))
  } catch (e) {
    console.warn(e)
    const { message, hint } = toAppError(e)
    results = [{ source: files[0]?.name ?? '', size: 0, outputs: [], error: { message, hint } }]
  }
  send({ results }, results.flatMap((r) => r.outputs.map((o) => o.data.buffer)))
}
