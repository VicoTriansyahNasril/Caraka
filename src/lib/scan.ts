/** Titik sudut dalam pecahan 0 sampai 1: kiri atas, kanan atas, kanan bawah, kiri bawah. */
export type Point = { x: number; y: number }
export type Look = 'clean' | 'bw' | 'original'

export const WHOLE: Point[] = [{ x: 0.03, y: 0.03 }, { x: 0.97, y: 0.03 }, { x: 0.97, y: 0.97 }, { x: 0.03, y: 0.97 }]

const quadArea = (q: Point[]) => Math.abs(q.reduce((sum, p, i) => sum + p.x * q[(i + 1) % 4].y - q[(i + 1) % 4].x * p.y, 0)) / 2

/** Mencari kertas sebagai bidang terang terbesar. Bila ragu, mengembalikan hampir seluruh gambar. */
export function findCorners({ data, width: w, height: h }: ImageData): Point[] {
  const gray = new Uint8Array(w * h)
  const histogram = new Array<number>(256).fill(0)
  for (let i = 0; i < gray.length; i++) histogram[(gray[i] = (data[i * 4] * 3 + data[i * 4 + 1] * 6 + data[i * 4 + 2]) / 10)]++
  // Metode Otsu: ambang yang paling memisahkan terang dan gelap.
  const sum = histogram.reduce((n, c, v) => n + c * v, 0)
  let [below, belowSum, best, threshold] = [0, 0, 0, 127]
  for (let v = 0; v < 256; v++) {
    below += histogram[v]
    belowSum += histogram[v] * v
    const above = gray.length - below
    if (!below || !above) continue
    const spread = below * above * (belowSum / below - (sum - belowSum) / above) ** 2
    if (spread > best) [best, threshold] = [spread, v]
  }

  const seen = new Uint8Array(w * h)
  let found: { count: number; corners: Point[] } = { count: 0, corners: WHOLE }
  const stack: number[] = []
  for (let start = 0; start < gray.length; start++) {
    if (seen[start] || gray[start] <= threshold) continue
    let count = 0
    const edge = [Infinity, -Infinity, -Infinity, Infinity]
    const at = [0, 0, 0, 0]
    seen[start] = 1
    stack.push(start)
    while (stack.length) {
      const i = stack.pop()!
      const [x, y] = [i % w, (i / w) | 0]
      count++
      if (x + y < edge[0]) [edge[0], at[0]] = [x + y, i]
      if (x - y > edge[1]) [edge[1], at[1]] = [x - y, i]
      if (x + y > edge[2]) [edge[2], at[2]] = [x + y, i]
      if (x - y < edge[3]) [edge[3], at[3]] = [x - y, i]
      for (const j of [x > 0 ? i - 1 : i, x < w - 1 ? i + 1 : i, i - w, i + w])
        if (j >= 0 && j < gray.length && !seen[j] && gray[j] > threshold) {
          seen[j] = 1
          stack.push(j)
        }
    }
    if (count > found.count) found = { count, corners: at.map((i) => ({ x: (i % w) / (w - 1), y: ((i / w) | 0) / (h - 1) })) }
  }
  const area = quadArea(found.corners)
  const filled = found.count / (w * h) / area
  return area > 0.15 && filled > 0.7 && filled < 1.15 ? found.corners : WHOLE
}

/** Koefisien perspektif yang memetakan persegi satuan ke empat titik. */
export function project([a, b, c, d]: Point[]) {
  const [sx, sy] = [a.x - b.x + c.x - d.x, a.y - b.y + c.y - d.y]
  const [dx1, dx2, dy1, dy2] = [b.x - c.x, d.x - c.x, b.y - c.y, d.y - c.y]
  const det = dx1 * dy2 - dx2 * dy1
  const g = (sx * dy2 - dx2 * sy) / det
  const k = (dx1 * sy - sx * dy1) / det
  return (u: number, v: number): Point => {
    const z = g * u + k * v + 1
    return { x: ((b.x - a.x + g * b.x) * u + (d.x - a.x + k * d.x) * v + a.x) / z, y: ((b.y - a.y + g * b.y) * u + (d.y - a.y + k * d.y) * v + a.y) / z }
  }
}

export function straighten(src: ImageData, corners: Point[], look: Look): ImageData {
  const px = corners.map((p) => ({ x: p.x * (src.width - 1), y: p.y * (src.height - 1) }))
  const side = (i: number, j: number) => Math.hypot(px[i].x - px[j].x, px[i].y - px[j].y)
  const [w0, h0] = [Math.max(side(0, 1), side(3, 2)), Math.max(side(0, 3), side(1, 2))]
  const s = Math.min(1, 2400 / Math.max(w0, h0))
  const [w, h] = [Math.max(1, Math.round(w0 * s)), Math.max(1, Math.round(h0 * s))]
  const out = new ImageData(w, h)
  const map = project(px)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const p = map(x / w, y / h)
      const [x0, y0] = [Math.min(src.width - 2, Math.max(0, p.x | 0)), Math.min(src.height - 2, Math.max(0, p.y | 0))]
      const [fx, fy] = [p.x - x0, p.y - y0]
      const [i, o] = [(y0 * src.width + x0) * 4, (y * w + x) * 4]
      for (let c = 0; c < 3; c++) {
        const [a, b] = [src.data[i + c], src.data[i + 4 + c]]
        const [d, e] = [src.data[i + src.width * 4 + c], src.data[i + src.width * 4 + 4 + c]]
        out.data[o + c] = (a * (1 - fx) + b * fx) * (1 - fy) + (d * (1 - fx) + e * fx) * fy
      }
      out.data[o + 3] = 255
    }
  if (look !== 'original') flatten(out, look === 'bw')
  return out
}

/** Membagi tiap piksel dengan terang rata-rata di sekitarnya, sehingga bayangan hilang dan kertas menjadi putih. */
function flatten({ data, width: w, height: h }: ImageData, bw: boolean) {
  const total = new Float64Array((w + 1) * (h + 1))
  for (let y = 0; y < h; y++)
    for (let x = 0, row = 0; x < w; x++) {
      const i = (y * w + x) * 4
      row += (data[i] * 3 + data[i + 1] * 6 + data[i + 2]) / 10
      total[(y + 1) * (w + 1) + x + 1] = total[y * (w + 1) + x + 1] + row
    }
  const r = Math.max(8, Math.round(Math.max(w, h) / 40))
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const [l, t, e, b] = [Math.max(0, x - r), Math.max(0, y - r), Math.min(w, x + r + 1), Math.min(h, y + r + 1)]
      const mean = (total[b * (w + 1) + e] - total[t * (w + 1) + e] - total[b * (w + 1) + l] + total[t * (w + 1) + l]) / ((e - l) * (b - t))
      const i = (y * w + x) * 4
      const light = (data[i] * 3 + data[i + 1] * 6 + data[i + 2]) / 10 / mean
      if (bw) data[i] = data[i + 1] = data[i + 2] = light < 0.85 ? 0 : 255
      else {
        const gain = (255 / mean) * 1.08
        for (let c = 0; c < 3; c++) data[i + c] = Math.min(255, data[i + c] * gain)
      }
    }
}
