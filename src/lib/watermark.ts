/** Dipakai bersama oleh pratinjau dan hasil akhir, sehingga keduanya selalu sama. */
export type Watermark = {
  kind: 'text' | 'logo'
  text: string
  font: string
  color: string
  /** Persen dari sisi terpendek halaman. */
  size: number
  opacity: number
  rotate: number
  /** Berulang memenuhi halaman, atau satu saja. */
  tile: boolean
  /** Jarak antar watermark saat berulang, dalam kelipatan ukuran. */
  gap: number
  /** Baris genap digeser setengah langkah, seperti susunan bata. */
  stagger: boolean
  outline: boolean
  /** Bingkai seperti stempel. */
  frame: boolean
  /** Posisi 0 sampai 1; tepinya dijaga agar watermark tidak terpotong. */
  x: number
  y: number
}

export const defaultWatermark: Watermark = {
  kind: 'text', text: 'Caraka', font: 'Plus Jakarta Sans Variable', color: '#1F2FB8', size: 10, opacity: 0.35, rotate: -30,
  tile: false, gap: 1.6, stagger: true, outline: false, frame: false, x: 0.5, y: 0.5,
}

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
export type Logo = { source: CanvasImageSource; width: number; height: number }

export function drawWatermark(ctx: Ctx, w: number, h: number, mark: Watermark, logo?: Logo) {
  const isLogo = mark.kind === 'logo'
  if (isLogo ? !logo : !mark.text.trim()) return
  const short = Math.min(w, h)
  const px = (short * mark.size) / 100
  const lines = mark.text.split('\n')
  const leading = px * 1.25
  ctx.save()
  ctx.globalAlpha = mark.opacity
  ctx.fillStyle = ctx.strokeStyle = mark.color
  ctx.lineWidth = px * (mark.outline ? 0.035 : 0.09)
  ctx.lineJoin = 'round'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = `700 ${px}px "${mark.font}", sans-serif`

  const pad = mark.frame ? px * 0.45 : 0
  // Ukuran logo dibuat 3x ukuran teks supaya satu slider terasa wajar untuk keduanya.
  const mw = (isLogo ? px * 3 : Math.max(...lines.map((l) => ctx.measureText(l).width))) + pad * 2
  const mh = (isLogo ? (px * 3 * logo!.height) / logo!.width : leading * lines.length) + pad * 2

  const stamp = (x: number, y: number) => {
    if (isLogo) ctx.drawImage(logo!.source, x - mw / 2 + pad, y - mh / 2 + pad, mw - pad * 2, mh - pad * 2)
    else lines.forEach((l, i) => ctx[mark.outline ? 'strokeText' : 'fillText'](l, x, y + (i - (lines.length - 1) / 2) * leading))
    if (mark.frame) {
      ctx.beginPath()
      ctx.roundRect(x - mw / 2, y - mh / 2, mw, mh, px * 0.2)
      ctx.stroke()
    }
  }

  const angle = (mark.rotate * Math.PI) / 180
  if (mark.tile) {
    ctx.translate(w / 2, h / 2)
    ctx.rotate(angle)
    const reach = Math.hypot(w, h) / 2
    const [dx, dy] = [mw + px * mark.gap, mh + px * mark.gap]
    const [rows, cols] = [Math.ceil(reach / dy), Math.ceil(reach / dx) + 1]
    for (let r = -rows; r <= rows; r++)
      for (let c = -cols; c <= cols; c++) stamp((c + (mark.stagger && r % 2 ? 0.5 : 0)) * dx, r * dy)
  } else {
    const [cos, sin] = [Math.abs(Math.cos(angle)), Math.abs(Math.sin(angle))]
    const place = (at: number, full: number, half: number) => {
      const edge = half + short * 0.03
      return edge * 2 > full ? full / 2 : Math.min(full - edge, Math.max(edge, at * full))
    }
    ctx.translate(place(mark.x, w, (mw * cos + mh * sin) / 2), place(mark.y, h, (mw * sin + mh * cos) / 2))
    ctx.rotate(angle)
    stamp(0, 0)
  }
  ctx.restore()
}
