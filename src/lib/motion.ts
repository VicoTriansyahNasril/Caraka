/* Membaca goyangan kamera dari bingkai kecil hitam putih, lalu menghitung koreksinya. */

/** Pergeseran dalam pecahan lebar gambar, putaran dalam radian, keduanya terhadap titik tengah. */
export type Move = { x: number; y: number; turn: number }
export type Plan = { zoom: number; fixes: Move[] }

const BLOCK = 16
const REACH = 14

/** Menyelesaikan 3 persamaan linear (kuadrat terkecil) dengan aturan Cramer. */
function solve(m: number[], v: number[]) {
  const det = (a: number[]) => a[0] * (a[4] * a[8] - a[5] * a[7]) - a[1] * (a[3] * a[8] - a[5] * a[6]) + a[2] * (a[3] * a[7] - a[4] * a[6])
  const d = det(m)
  if (Math.abs(d) < 1e-9) return null
  return [0, 1, 2].map((c) => det(m.map((x, i) => (i % 3 === c ? v[(i / 3) | 0] : x))) / d)
}

/** Gerakan dari `a` ke `b`, atau null bila gambarnya terlalu berbeda (misalnya ganti adegan) atau terlalu polos. */
export function estimate(a: Uint8Array, b: Uint8Array, w: number, h: number): Move | null {
  const cost = (x: number, y: number, dx: number, dy: number, limit = Infinity) => {
    let sum = 0
    for (let j = 0; j < BLOCK && sum < limit; j++) {
      const [p, q] = [(y + j) * w + x, (y + dy + j) * w + x + dx]
      for (let i = 0; i < BLOCK; i++) { const d = a[p + i] - b[q + i]; sum += d * d }
    }
    return sum
  }
  const found: { x: number; y: number; u: number; v: number }[] = []
  const [cols, rows] = [Math.min(9, Math.floor((w - 2 * REACH) / BLOCK)), Math.min(7, Math.floor((h - 2 * REACH) / BLOCK))]
  let blocks = 0
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const x = REACH + Math.round((c * (w - 2 * REACH - BLOCK)) / Math.max(1, cols - 1))
    const y = REACH + Math.round((r * (h - 2 * REACH - BLOCK)) / Math.max(1, rows - 1))
    // Blok tanpa sudut (langit, dinding, garis lurus) tidak bisa menunjukkan arah gerak.
    let [gx, gy] = [0, 0]
    for (let j = 0; j < BLOCK; j++) for (let i = 0; i < BLOCK; i++) { const p = (y + j) * w + x + i; gx += Math.abs(a[p + 1] - a[p - 1]); gy += Math.abs(a[p + w] - a[p - w]) }
    if (Math.min(gx, gy) < BLOCK * BLOCK * 3) continue
    blocks++
    let [best, u, v] = [cost(x, y, 0, 0), 0, 0]
    for (let dy = -REACH + 1; dy < REACH; dy++) for (let dx = -REACH + 1; dx < REACH; dx++) {
      const s = cost(x, y, dx, dy, best)
      if (s < best) [best, u, v] = [s, dx, dy]
    }
    // Ketelitian di bawah satu piksel lewat parabola.
    const part = (l: number, r: number) => { const d = l + r - 2 * best; return d > 0 ? Math.max(-0.5, Math.min(0.5, (l - r) / (2 * d))) : 0 }
    found.push({ x: x + BLOCK / 2 - w / 2, y: y + BLOCK / 2 - h / 2, u: u + part(cost(x, y, u - 1, v), cost(x, y, u + 1, v)), v: v + part(cost(x, y, u, v - 1), cost(x, y, u, v + 1)) })
  }
  if (found.length < 6) return null
  const median = (k: 'u' | 'v') => found.map((f) => f[k]).sort((p, q) => p - q)[found.length >> 1]
  let [tx, ty, turn] = [median('u'), median('v'), 0]
  // Benda yang bergerak sendiri diberi bobot kecil, sehingga yang terbaca adalah gerak kamera.
  for (let step = 0; step < 8; step++) {
    const [m, r] = [Array(9).fill(0), [0, 0, 0]]
    for (const f of found) {
      const miss = Math.hypot(f.u - (tx - turn * f.y), f.v - (ty + turn * f.x))
      const k = 1 / (1 + (miss / 0.4) ** 2)
      for (const [row, value] of [[[1, 0, -f.y], f.u], [[0, 1, f.x], f.v]] as const) for (let i = 0; i < 3; i++) { r[i] += k * row[i] * value; for (let j = 0; j < 3; j++) m[i * 3 + j] += k * row[i] * row[j] }
    }
    const next = solve(m, r)
    if (!next) return null
    ;[tx, ty, turn] = next
  }
  const agree = found.filter((f) => Math.hypot(f.u - (tx - turn * f.y), f.v - (ty + turn * f.x)) < 1).length
  return agree >= Math.max(5, blocks * 0.35) ? { x: tx / w, y: ty / w, turn } : null
}

const soften = (list: number[], sigma: number) => {
  const reach = Math.ceil(sigma * 3)
  const weight = Array.from({ length: reach + 1 }, (_, d) => Math.exp(-(d * d) / (2 * sigma * sigma)))
  return list.map((_, i) => {
    let [sum, total] = [0, 0]
    for (let k = Math.max(0, i - reach); k <= Math.min(list.length - 1, i + reach); k++) { const v = weight[Math.abs(k - i)]; sum += v * list[k]; total += v }
    return sum / total
  })
}

/** `steps[i]` = gerakan dari bingkai i-1 ke i. `margin` = bagian tepi terbesar yang boleh terpotong, `ratio` = tinggi / lebar. */
export function plan(steps: (Move | null)[], sigma: number, margin: number, ratio: number): Plan {
  const keys = ['x', 'y', 'turn'] as const
  const raw = keys.map((k) => { let at = 0; return steps.map((s) => (at += s?.[k] ?? 0)) })
  const smooth = raw.map((path) => soften(path, sigma))
  const fixes = steps.map((_, i) => ({ x: smooth[0][i] - raw[0][i], y: smooth[1][i] - raw[1][i], turn: smooth[2][i] - raw[2][i] }))
  const need = fixes.map((f) => Math.max(Math.abs(f.x) + (ratio / 2) * Math.abs(f.turn), (Math.abs(f.y) + Math.abs(f.turn) / 2) / ratio))
  // Guncangan yang melebihi batas dikoreksi sebagian, dengan peralihan halus supaya tidak menyentak.
  const share = need.map((n) => Math.min(1, margin / Math.max(n, 1e-9)))
  const near = Math.ceil(sigma)
  const eased = soften(share.map((_, i) => Math.min(...share.slice(Math.max(0, i - near), i + near + 1))), Math.max(1, sigma / 2)).map((v, i) => Math.min(v, share[i]))
  const used = Math.max(0, ...need.map((n, i) => n * eased[i]))
  return { zoom: 1 / (1 - 2 * used), fixes: fixes.map((f, i) => ({ x: f.x * eased[i], y: f.y * eased[i], turn: f.turn * eased[i] })) }
}
