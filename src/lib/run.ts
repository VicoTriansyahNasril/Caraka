import { toAppError } from './errors'
import type { Job, Message, Result } from './worker'

/** Word dirender oleh browser, jadi satu-satunya pekerjaan yang berjalan di luar worker. */
async function fromWord(files: File[], onProgress: (f: number) => void, signal: AbortSignal): Promise<Result[]> {
  const { wordToPdf } = await import('./wordToPdf')
  const results: Result[] = []
  for (const file of files) {
    const base = { source: file.name, size: file.size }
    try {
      results.push({ ...base, outputs: [await wordToPdf(file, signal)] })
    } catch (e) {
      signal.throwIfAborted()
      const { message, hint } = toAppError(e)
      results.push({ ...base, outputs: [], error: { message, hint } })
    }
    onProgress(results.length / files.length)
  }
  return results
}

/** Satu worker per pekerjaan: membatalkan berarti menghentikan worker, dan memorinya langsung dilepas. */
export function runJob(job: Job, files: File[], onProgress: (f: number) => void, signal: AbortSignal): Promise<Result[]> {
  if (job.op === 'fromWord') return fromWord(files, onProgress, signal)
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new DOMException('Dibatalkan', 'AbortError'))
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
    const finish = (settle: () => void) => {
      worker.terminate()
      signal.removeEventListener('abort', abort)
      settle()
    }
    const abort = () => finish(() => reject(new DOMException('Dibatalkan', 'AbortError')))
    signal.addEventListener('abort', abort)
    worker.onmessage = ({ data }: MessageEvent<Message>) => {
      if ('progress' in data) onProgress(data.progress)
      // pdf.js di dalam worker ikut mengirim pesan "ready" miliknya; yang itu diabaikan.
      else if ('results' in data) finish(() => resolve(data.results))
    }
    worker.onerror = (e) => {
      e.preventDefault()
      finish(() => reject(new Error(e.message || 'Worker gagal dimuat: load')))
    }
    worker.postMessage({ job, files })
  })
}
