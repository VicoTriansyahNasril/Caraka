import * as pdfjs from 'pdfjs-dist'

/** Membuka PDF dengan pdf.js di dalam worker kita sendiri, tanpa membuat worker kedua. */
export async function openPdf(file: Blob, assets: string, options: Record<string, unknown> = {}) {
  Object.assign(globalThis, { pdfjsWorker: await import('pdfjs-dist/build/pdf.worker.mjs') })
  return pdfjs.getDocument({
    data: new Uint8Array(await file.arrayBuffer()), disableFontFace: true, useSystemFonts: false,
    // Tanpa dua opsi ini pdf.js mencari `document`, yang tidak ada di worker.
    useWorkerFetch: true, disableWorkerRendering: true,
    cMapUrl: `${assets}cmaps/`, standardFontDataUrl: `${assets}standard_fonts/`, wasmUrl: `${assets}wasm/`, iccUrl: `${assets}iccs/`,
    ...options,
  })
}
