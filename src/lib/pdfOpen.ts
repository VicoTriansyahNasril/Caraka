import * as pdfjs from 'pdfjs-dist'

class CanvasFactory {
  create(width: number, height: number) {
    const canvas = new OffscreenCanvas(width, height)
    return { canvas, context: canvas.getContext('2d', { willReadFrequently: true })! }
  }
  reset(entry: { canvas: OffscreenCanvas }, width: number, height: number) {
    entry.canvas.width = width
    entry.canvas.height = height
  }
  destroy(entry: { canvas: OffscreenCanvas | null; context: unknown }) {
    entry.canvas = entry.context = null
  }
  getNoAlphaContext(canvas: OffscreenCanvas) {
    return canvas.getContext('2d', { alpha: false, willReadFrequently: true })
  }
}
/** Filter SVG membutuhkan DOM; tanpa filter, hanya efek masker langka yang berbeda. */
class FilterFactory {
  addFilter() { return 'none' }
  addHCMFilter() { return 'none' }
  addAlphaFilter() { return 'none' }
  addLuminosityFilter() { return 'none' }
  addKnockoutFilter() { return 'none' }
  addHighlightHCMFilter() { return 'none' }
  destroy() {}
}

/** Membuka PDF dengan pdf.js di dalam worker kita sendiri, tanpa membuat worker kedua. */
export async function openPdf(file: Blob, assets: string, options: Record<string, unknown> = {}) {
  Object.assign(globalThis, { pdfjsWorker: await import('pdfjs-dist/build/pdf.worker.mjs') })
  return pdfjs.getDocument({
    data: new Uint8Array(await file.arrayBuffer()), disableFontFace: true, useSystemFonts: false, CanvasFactory, FilterFactory,
    // Tanpa dua opsi ini pdf.js mencari `document`, yang tidak ada di worker.
    useWorkerFetch: true, disableWorkerRendering: true,
    cMapUrl: `${assets}cmaps/`, standardFontDataUrl: `${assets}standard_fonts/`, wasmUrl: `${assets}wasm/`, iccUrl: `${assets}iccs/`,
    ...options,
  })
}
