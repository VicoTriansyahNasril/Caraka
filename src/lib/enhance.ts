/* Perbaiki foto: kurangi noise, ratakan cahaya, pertajam. Dikerjakan per petak supaya foto besar tidak menghabiskan memori. */

export type Enhance = { denoise: 0 | 1 | 2 | 3; light: boolean; sharpen: boolean }
export type Levels = { low: number; gain: number; gamma: number }
type Pixels = Uint8ClampedArray

const TILE = 512
const RADIUS = { light: 3, color: 8 }
const MARGIN = 2 * RADIUS.color

/** Rata-rata kotak (2r+1) x (2r+1), waktunya tidak bergantung pada r. */
function box(src: Float32Array, w: number, h: number, r: number) {
  const mid = new Float32Array(src.length)
  const out = new Float32Array(src.length)
  const pass = (from: Float32Array, to: Float32Array, lines: number, n: number, line: number, step: number) => {
    for (let l = 0; l < lines; l++) {
      const at = l * line
      let sum = 0
      for (let i = 0; i < Math.min(r, n); i++) sum += from[at + i * step]
      for (let i = 0; i < n; i++) {
        if (i + r < n) sum += from[at + (i + r) * step]
        if (i - r > 0) sum -= from[at + (i - r - 1) * step]
        to[at + i * step] = sum / (Math.min(n - 1, i + r) - Math.max(0, i - r) + 1)
      }
    }
  }
  pass(src, mid, h, w, w, 1)
  pass(mid, out, w, h, 1, w)
  return out
}

/** Guided filter: meratakan bintik, tetapi tepi pada `guide` tetap tajam. */
function smooth(src: Float32Array, guide: Float32Array, w: number, h: number, r: number, noise: number) {
  const mul = (a: Float32Array, b: Float32Array) => a.map((v, i) => v * b[i])
  const [mg, ms, gg, gs] = [guide, src, mul(guide, guide), mul(guide, src)].map((x) => box(x, w, h, r))
  const a = gs.map((v, i) => (v - mg[i] * ms[i]) / (gg[i] - mg[i] * mg[i] + noise * noise))
  const b = ms.map((v, i) => v - a[i] * mg[i])
  const [ma, mb] = [box(a, w, h, r), box(b, w, h, r)]
  return guide.map((v, i) => ma[i] * v + mb[i])
}

/** Batas gelap dan terang dari foto yang sudah diperkecil. Koreksinya dibatasi supaya tetap alami. */
export function measure(px: Pixels): Levels {
  const count = new Uint32Array(256)
  let total = 0
  for (let i = 0; i < px.length; i += 4) if (px[i + 3] > 127) count[Math.round(0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2])]++, total++
  const at = (part: number) => { let sum = 0; for (let v = 0; v < 256; v++) if ((sum += count[v]) >= total * part) return v; return 255 }
  if (!total) return { low: 0, gain: 1, gamma: 1 }
  const low = Math.min(40, at(0.005))
  const gain = Math.min(1.8, 255 / Math.max(1, Math.max(at(0.995), low + 60) - low))
  const middle = Math.min(0.95, Math.max(0.05, ((at(0.5) - low) * gain) / 255))
  // Hanya foto gelap yang diangkat; foto terang tidak digelapkan.
  return { low, gain, gamma: Math.min(1, Math.max(0.65, Math.log(0.45) / Math.log(middle))) }
}

function tile(px: Pixels, w: number, h: number, o: Enhance, lv: Levels) {
  const n = w * h
  let y = new Float32Array(n)
  let [cb, cr] = [new Float32Array(n), new Float32Array(n)]
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    y[i] = 0.299 * px[p] + 0.587 * px[p + 1] + 0.114 * px[p + 2]
    cb[i] = px[p + 2] - y[i]
    cr[i] = px[p] - y[i]
  }
  if (o.denoise) {
    const noise = [0, 7, 14, 24][o.denoise]
    y = smooth(y, y, w, h, RADIUS.light, noise)
    // Bintik warna paling mengganggu dan paling aman diratakan, jadi radiusnya lebih besar.
    cb = smooth(cb, y, w, h, RADIUS.color, noise * 1.5)
    cr = smooth(cr, y, w, h, RADIUS.color, noise * 1.5)
  }
  if (o.sharpen) {
    const soft = box(y, w, h, 1)
    // Selisih sangat kecil dianggap sisa noise, tidak ikut dipertajam.
    y = y.map((v, i) => { const d = v - soft[i]; return Math.abs(d) < 1.5 ? v : v + Math.max(-24, Math.min(24, d * 0.9)) })
  }
  for (let i = 0, p = 0; i < n; i++, p += 4) {
    const v = Math.max(0, Math.min(1, ((y[i] - lv.low) * lv.gain) / 255))
    const l = o.light ? 255 * v ** lv.gamma : y[i]
    const color = o.light ? Math.min(1.5, l / Math.max(8, y[i])) : 1
    const [r, b] = [l + cr[i] * color, l + cb[i] * color]
    px[p] = r
    px[p + 2] = b
    px[p + 1] = (l - 0.299 * r - 0.114 * b) / 0.587
  }
}

/** Mengubah isi kanvas di tempat. */
export function enhance(canvas: OffscreenCanvas, o: Enhance, levels: Levels, progress: (f: number) => void = () => {}) {
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  const source = new OffscreenCanvas(canvas.width, canvas.height)
  const from = source.getContext('2d', { willReadFrequently: true })!
  from.drawImage(canvas, 0, 0)
  const { width, height } = canvas
  for (let y = 0; y < height; y += TILE) {
    for (let x = 0; x < width; x += TILE) {
      const [x0, y0] = [Math.max(0, x - MARGIN), Math.max(0, y - MARGIN)]
      const [w, h] = [Math.min(width, x + TILE + MARGIN) - x0, Math.min(height, y + TILE + MARGIN) - y0]
      const part = from.getImageData(x0, y0, w, h)
      tile(part.data, w, h, o, levels)
      ctx.putImageData(part, x0, y0, x - x0, y - y0, Math.min(TILE, width - x), Math.min(TILE, height - y))
    }
    progress(Math.min(1, (y + TILE) / height))
  }
}
