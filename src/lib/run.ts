import type { Job, Message, Result } from './worker'

/** Satu worker per pekerjaan: membatalkan berarti menghentikan worker, dan memorinya langsung dilepas. */
export function runJob(job: Job, files: File[], onProgress: (f: number) => void, signal: AbortSignal): Promise<Result[]> {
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
