import { type PointerEvent, useRef, useState } from 'react'
import { Button, Choices } from '../ui/controls'

const [W, H] = [900, 420]
const INKS = [{ value: '#111111', label: 'Hitam' }, { value: '#1F2FB8', label: 'Biru' }]

export function SignaturePad({ onChange }: { onChange: (ink?: Blob) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const last = useRef({ x: 0, y: 0 })
  const area = useRef({ l: W, t: H, r: 0, b: 0 })
  const [color, setColor] = useState(INKS[0].value)
  const [empty, setEmpty] = useState(true)

  const draw = (e: PointerEvent<HTMLCanvasElement>) => {
    const c = e.currentTarget
    const box = c.getBoundingClientRect()
    if (e.type === 'pointerdown') c.setPointerCapture(e.pointerId)
    else if (!e.buttons) return
    const ctx = c.getContext('2d')!
    ctx.strokeStyle = color
    ctx.lineWidth = 7
    ctx.lineCap = ctx.lineJoin = 'round'
    // Titik antara dua frame ikut dipakai, supaya coretan cepat tetap halus.
    const moves = e.nativeEvent.getCoalescedEvents?.() ?? []
    for (const m of moves.length ? moves : [e.nativeEvent]) {
      const at = { x: ((m.clientX - box.left) / box.width) * W, y: ((m.clientY - box.top) / box.height) * H }
      if (e.type === 'pointerdown') last.current = at
      ctx.beginPath()
      ctx.moveTo(last.current.x, last.current.y)
      ctx.lineTo(at.x, at.y)
      ctx.stroke()
      last.current = at
      const a = area.current
      area.current = { l: Math.min(a.l, at.x), t: Math.min(a.t, at.y), r: Math.max(a.r, at.x), b: Math.max(a.b, at.y) }
    }
    setEmpty(false)
  }

  const finish = () => {
    const a = area.current
    const [x, y] = [Math.max(0, a.l - 8), Math.max(0, a.t - 8)]
    const [w, h] = [Math.min(W, a.r + 8) - x, Math.min(H, a.b + 8) - y]
    if (w <= 0 || h <= 0) return
    const cut = Object.assign(document.createElement('canvas'), { width: w, height: h })
    cut.getContext('2d')!.drawImage(canvas.current!, -x, -y)
    cut.toBlob((blob) => blob && onChange(blob))
  }

  const clear = () => {
    canvas.current!.getContext('2d')!.clearRect(0, 0, W, H)
    area.current = { l: W, t: H, r: 0, b: 0 }
    setEmpty(true)
    onChange(undefined)
  }

  return (
    <div className="space-y-3">
      <Choices label="Tinta" value={color} onChange={setColor} options={INKS} />
      <div className="relative">
        <canvas ref={canvas} width={W} height={H} role="img" aria-label="Papan tanda tangan" onPointerDown={draw} onPointerMove={draw} onPointerUp={finish} className="w-full touch-none rounded-lg border border-line bg-white" />
        {empty && <span className="pointer-events-none absolute inset-0 grid place-items-center text-sm text-[#565a7c]">Tanda tangan di sini</span>}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button disabled={empty} onClick={clear}>Ulangi</Button>
        <label className="grid min-h-11 place-items-center rounded-lg border border-line bg-surface text-center font-semibold hover:border-primary">
          Pakai gambar
          <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" data-testid="ttd" onChange={(e) => e.target.files?.[0] && onChange(e.target.files[0])} />
        </label>
      </div>
    </div>
  )
}
