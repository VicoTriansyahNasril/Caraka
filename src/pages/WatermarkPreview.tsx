import { type PointerEvent, useEffect, useRef, useState } from 'react'
import { type AppError, toAppError } from '../lib/errors'
import { openDoc } from '../lib/preview'
import { type Logo, type Watermark, drawWatermark } from '../lib/watermark'
import { Loading } from '../ui/Brand'
import { Alert } from '../ui/controls'
import type { Item } from '../ui/files'

export function WatermarkPreview({ item, mark, logo, onMove }: { item: Item; mark: Watermark; logo?: Blob; onMove: (x: number, y: number) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [page, setPage] = useState<HTMLCanvasElement | null>(null)
  const [image, setImage] = useState<Logo>()
  const [error, setError] = useState<AppError | null>(null)
  const [fontsReady, setFontsReady] = useState(0)

  useEffect(() => {
    let live = true
    setPage(null)
    setError(null)
    const doc = openDoc(item)
    doc.then((d) => d.render(0)).then((c) => live && setPage(c), (e) => live && setError(toAppError(e)))
    return () => {
      live = false
      doc.then((d) => d.close(), () => {})
    }
  }, [item])

  useEffect(() => {
    if (!logo) return
    let live = true
    createImageBitmap(logo).then((b) => live && setImage({ source: b, width: b.width, height: b.height }), () => live && setError(toAppError(new Error('Logo tidak bisa dibaca'))))
    return () => { live = false }
  }, [logo])

  // Kanvas tidak menunggu font seperti HTML, jadi digambar ulang setelah font siap.
  useEffect(() => {
    void document.fonts.load(`700 20px "${mark.font}"`).then(() => setFontsReady((n) => n + 1))
  }, [mark.font])

  useEffect(() => {
    const c = canvas.current
    if (!page || !c) return
    c.width = page.width
    c.height = page.height
    const ctx = c.getContext('2d')!
    ctx.drawImage(page, 0, 0)
    drawWatermark(ctx, c.width, c.height, mark, image)
  }, [page, mark, image, fontsReady])

  const drag = (e: PointerEvent<HTMLCanvasElement>) => {
    if (mark.tile || !e.buttons) return
    if (e.type === 'pointerdown') e.currentTarget.setPointerCapture(e.pointerId)
    const box = e.currentTarget.getBoundingClientRect()
    const unit = (v: number) => Math.min(1, Math.max(0, v))
    onMove(unit((e.clientX - box.left) / box.width), unit((e.clientY - box.top) / box.height))
  }

  const empty = mark.kind === 'text' ? !mark.text.trim() : !logo
  return (
    // Di layar kecil pratinjau menempel di atas, supaya perubahan slider langsung terlihat.
    <div className="sticky top-0 z-10 -mx-4 bg-bg px-4 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 sm:-mx-6 sm:px-6 lg:static lg:m-0 lg:p-0">
    <div className="relative grid min-h-48 place-items-center rounded-xl border border-line bg-sunken p-2 lg:min-h-60 lg:p-3">
      {error ? <Alert title={error.message}>{error.hint}</Alert> : !page ? <Loading /> : (
        <canvas ref={canvas} role="img" aria-label={`Pratinjau watermark pada ${item.file.name}`} onPointerDown={drag} onPointerMove={drag}
          className={`max-h-[36dvh] max-w-full bg-white lg:max-h-[68dvh] ${mark.tile ? '' : 'cursor-move touch-none'}`} />
      )}
      {page && !error && empty && <p className="pointer-events-none absolute inset-x-4 bottom-4 mx-auto w-fit rounded-lg bg-[#161c4a]/90 px-3 py-1.5 text-center text-sm font-semibold text-[#fff6e9]">{mark.kind === 'text' ? 'Tulis teksnya dulu untuk melihat watermark' : 'Pilih logonya dulu untuk melihat watermark'}</p>}
    </div>
    </div>
  )
}
