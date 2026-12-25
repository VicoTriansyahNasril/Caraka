import { useEffect, useRef, useState } from 'react'
import { type Enhance, enhance, measure } from '../lib/enhance'
import { type AppError, toAppError } from '../lib/errors'
import { Loading } from '../ui/Brand'
import { Alert } from '../ui/controls'
import type { Item } from '../ui/files'

/** Bagian tengah foto pada ukuran asli, karena noise tidak terlihat kalau fotonya diperkecil. */
export function EnhancePreview({ item, options }: { item: Item; options: Enhance }) {
  const [part, setPart] = useState<{ canvas: OffscreenCanvas; levels: ReturnType<typeof measure> } | null>(null)
  const [error, setError] = useState<AppError | null>(null)
  const [split, setSplit] = useState(50)
  const before = useRef<HTMLCanvasElement>(null)
  const after = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    let live = true
    setPart(null)
    setError(null)
    createImageBitmap(item.file, { imageOrientation: 'from-image' }).then((img) => {
      const draw = (w: number, h: number, ...at: [number, number, number, number]) => {
        const canvas = new OffscreenCanvas(w, h)
        canvas.getContext('2d', { willReadFrequently: true })!.drawImage(img, ...at)
        return canvas
      }
      const [w, h, s] = [Math.min(900, img.width), Math.min(640, img.height), Math.min(1, 400 / Math.max(img.width, img.height))]
      const [sw, sh] = [Math.max(1, Math.round(img.width * s)), Math.max(1, Math.round(img.height * s))]
      const small = draw(sw, sh, 0, 0, sw, sh)
      const canvas = draw(w, h, Math.round((w - img.width) / 2), Math.round((h - img.height) / 2), img.width, img.height)
      img.close()
      if (live) setPart({ canvas, levels: measure(small.getContext('2d')!.getImageData(0, 0, sw, sh).data) })
    }).catch((e) => live && setError(toAppError(e)))
    return () => { live = false }
  }, [item])

  useEffect(() => {
    if (!part) return
    const { width, height } = part.canvas
    const show = (to: HTMLCanvasElement | null, from: OffscreenCanvas) => { if (to) { Object.assign(to, { width, height }); to.getContext('2d')!.drawImage(from, 0, 0) } }
    show(before.current, part.canvas)
    const work = new OffscreenCanvas(width, height)
    work.getContext('2d', { willReadFrequently: true })!.drawImage(part.canvas, 0, 0)
    enhance(work, options, part.levels)
    show(after.current, work)
  }, [part, options])

  if (error) return <Alert title={error.message}>{error.hint}</Alert>
  return (
    <figure className="sticky top-[calc(env(safe-area-inset-top)+0.5rem)] z-10 rounded-xl border border-line bg-sunken p-2 lg:static lg:p-3">
      {!part ? <div className="grid min-h-48 place-items-center"><Loading /></div> : (
        <>
          <div className="relative mx-auto w-fit overflow-hidden rounded-lg">
            <canvas ref={after} role="img" aria-label="Sesudah diperbaiki" className="block max-h-[34dvh] max-w-full lg:max-h-[62dvh]" />
            <canvas ref={before} aria-hidden="true" className="absolute inset-0 size-full" style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }} />
            <span className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-white shadow-[0_0_4px_rgb(0_0_0/0.6)]" style={{ left: `${split}%` }} />
            <span className="pointer-events-none absolute bottom-2 left-2 rounded bg-black/65 px-2 py-0.5 text-xs font-semibold text-white">Sebelum</span>
            <span className="pointer-events-none absolute right-2 bottom-2 rounded bg-black/65 px-2 py-0.5 text-xs font-semibold text-white">Sesudah</span>
            <input type="range" min={0} max={100} value={split} onChange={(e) => setSplit(+e.target.value)} aria-label="Geser untuk membandingkan sebelum dan sesudah" className="absolute inset-0 size-full! cursor-ew-resize opacity-0" />
          </div>
          <figcaption className="mt-2 text-center text-sm text-muted">Geser untuk membandingkan. Ini bagian tengah foto pada ukuran asli.</figcaption>
        </>
      )}
    </figure>
  )
}
