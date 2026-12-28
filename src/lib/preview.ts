import workerUrl from './previewWorker?worker&url'
import type { Item } from '../ui/files'

const assets = new URL(`${import.meta.env.BASE_URL}pdfjs/`, document.baseURI).href

export type Preview = { count: number; render: (index: number, maxSide?: number) => Promise<HTMLCanvasElement>; close: () => void }

/** Membuka PDF atau gambar untuk pratinjau; gambar dianggap dokumen satu halaman. */
export async function openDoc({ file, kind }: { file: Blob; kind: Item['kind'] }): Promise<Preview> {
  if (kind !== 'pdf') {
    const img = await createImageBitmap(file, { imageOrientation: 'from-image' })
    return {
      count: 1, close: () => img.close(),
      async render(_, maxSide = 1200) {
        const s = Math.min(1, maxSide / Math.max(img.width, img.height))
        const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(img.width * s), height: Math.round(img.height * s) })
        canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
        return canvas
      },
    }
  }
  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()), cMapUrl: `${assets}cmaps/`, standardFontDataUrl: `${assets}standard_fonts/`, wasmUrl: `${assets}wasm/`, iccUrl: `${assets}iccs/` })
  const doc = await task.promise.catch((e) => {
    void task.destroy()
    throw e
  })
  return {
    count: doc.numPages, close: () => void task.destroy(),
    async render(index, maxSide = 1200) {
      const page = await doc.getPage(index + 1)
      const base = page.getViewport({ scale: 1 })
      const viewport = page.getViewport({ scale: maxSide / Math.max(base.width, base.height) })
      const canvas = Object.assign(document.createElement('canvas'), { width: Math.ceil(viewport.width), height: Math.ceil(viewport.height) })
      await page.render({ canvas, viewport }).promise
      return canvas
    },
  }
}
