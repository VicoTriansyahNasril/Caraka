import type { Sizes } from './convert'
import { AppError, toAppError } from './errors'
import { type FileKind, type OfficeExt, type Output, isOffice, sniff } from './files'
import type { Guess, Job, Message, Result } from './worker'

type Progress = (f: number, stage?: string) => void
const aborted = () => new DOMException('Dibatalkan', 'AbortError')

/** Satu worker per pekerjaan: membatalkan berarti menghentikan worker, dan memorinya langsung dilepas. */
function ask<K extends 'results' | 'sizes' | 'found' | 'spots'>(key: K, message: { job?: Job; guess?: Guess; find?: string[]; read?: number; files: File[] }, onProgress: Progress, signal: AbortSignal) {
  return new Promise<Extract<Message, Record<K, unknown>>[K]>((resolve, reject) => {
    if (signal.aborted) return reject(aborted())
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    const finish = (settle: () => void) => {
      worker.terminate()
      signal.removeEventListener('abort', abort)
      settle()
    }
    const abort = () => finish(() => reject(aborted()))
    signal.addEventListener('abort', abort)
    worker.onmessage = ({ data }: MessageEvent<Message>) => {
      if ('progress' in data) onProgress(data.progress, data.stage)
      else if ('failed' in data) finish(() => reject(new AppError(data.failed.message, data.failed.hint)))
      // pdf.js di dalam worker ikut mengirim pesan "ready" miliknya; yang itu diabaikan.
      else if (key in data) finish(() => resolve((data as never)[key]))
    }
    worker.onerror = (e) => {
      e.preventDefault()
      finish(() => reject(new Error(e.message || 'Worker gagal dimuat: load')))
    }
    worker.postMessage(message)
  })
}

/** Word, Excel, dan CSV ditata oleh browser, jadi berjalan di halaman. Hasil gambar melewati PDF dulu, lalu diteruskan ke worker. */
async function fromOffice(file: File, kind: OfficeExt, job: Extract<Job, { op: 'convert' }>, onProgress: Progress, signal: AbortSignal): Promise<Output[]> {
  const { convertOffice } = await import('./office')
  const to = job.to!
  if (to !== 'jpg' && to !== 'png' && to !== 'webp') return convertOffice(file, kind, to, signal, onProgress)
  const [pdf] = await convertOffice(file, kind, 'pdf', signal, (f, stage) => onProgress(f / 2, stage))
  const [{ outputs, error }] = await ask('results', { job, files: [new File([pdf.data], file.name)] }, (f) => onProgress(0.5 + f / 2, 'Menggambar halaman'), signal)
  if (error) throw new AppError(error.message, error.hint)
  return outputs
}

export async function runJob(job: Job, files: File[], onProgress: Progress, signal: AbortSignal): Promise<Result[]> {
  const convert = job.op === 'fromWord' ? { op: 'convert' as const, to: 'pdf' as const, quality: 'high' as const } : job.op === 'convert' ? job : null
  const kinds: (FileKind | null)[] = convert ? await Promise.all(files.map((f) => sniff(f))) : []
  if (!convert || (job.op === 'convert' && !kinds.some(isOffice))) return ask('results', { job, files }, onProgress, signal)
  const results: Result[] = []
  for (const [i, file] of files.entries()) {
    const base = { source: file.name, size: file.size }
    const step: Progress = (f, stage) => onProgress((i + f) / files.length, [files.length > 1 && `File ${i + 1} dari ${files.length}`, stage].filter(Boolean).join(': ') || undefined)
    try {
      const kind = kinds[i]
      if (isOffice(kind)) results.push({ ...base, outputs: await fromOffice(file, kind, convert, step, signal) })
      else if (job.op === 'fromWord') throw new AppError('File Word ini tidak bisa dibaca.', 'Pastikan formatnya .docx (bukan .doc lama) dan bisa dibuka di Word.')
      else results.push(...(await ask('results', { job, files: [file] }, (f, stage) => step(f, stage), signal)))
    } catch (e) {
      signal.throwIfAborted()
      console.warn(e)
      const { message, hint } = toAppError(e)
      results.push({ ...base, outputs: [], error: { message, hint } })
    }
    step(1)
  }
  return results
}

export const guessSizes = (guess: Guess, files: File[], signal: AbortSignal): Promise<Sizes> => ask('sizes', { guess, files }, () => {}, signal)

/** Letak data pribadi di tiap file, sebagai usulan untuk alat Sensor. */
export const findData = (files: File[], words: string[], onProgress: Progress, signal: AbortSignal) => ask('found', { find: words, files }, onProgress, signal)

/** Tulisan di satu halaman beserta letaknya, supaya bisa dipilih dengan ketukan. */
export const readSpots = (file: File, page: number, signal: AbortSignal) => ask('spots', { read: page, files: [file] }, () => {}, signal)
