import { expect, it } from 'vitest'
import { createEta, sayLeft } from '../../src/lib/eta'
import { type Move, estimate, plan } from '../../src/lib/motion'

const [W, H] = [320, 180]
const scene = (x: number, y: number) => 128 + 45 * Math.sin(x * 0.19) * Math.cos(y * 0.23) + 40 * Math.sin(x * 0.07 + y * 0.11) + 30 * Math.cos(x * 0.05 - y * 0.31)
const shot = (dx: number, dy: number, turn = 0, of = scene) => Uint8Array.from({ length: W * H }, (_, i) => {
  const [x, y] = [(i % W) - W / 2 - dx, ((i / W) | 0) - H / 2 - dy]
  return of(x * Math.cos(turn) + y * Math.sin(turn), y * Math.cos(turn) - x * Math.sin(turn))
})

it('estimate membaca geseran dan putaran kamera', () => {
  const m = estimate(shot(0, 0), shot(5, -3, 0.01), W, H)!
  expect(m.x * W).toBeCloseTo(5, 0)
  expect(m.y * W).toBeCloseTo(-3, 0)
  expect(m.turn).toBeCloseTo(0.01, 2)
})
it('estimate menolak adegan yang berganti dan gambar polos', () => {
  expect(estimate(shot(0, 0), shot(0, 0, 0, (x, y) => (Math.sin(x * 12.9 + y * 78.2) * 43758.5) % 1 * 127 + 128), W, H)).toBeNull()
  expect(estimate(shot(0, 0, 0, () => 90), shot(0, 0, 0, () => 90), W, H)).toBeNull()
})
it('plan meredam getaran tanpa melewati batas tepi', () => {
  const steps: Move[] = Array.from({ length: 120 }, (_, i) => ({ x: 0.002 + (i % 2 ? 0.01 : -0.01), y: 0, turn: 0 }))
  const { fixes, zoom } = plan(steps, 20, 0.07, 9 / 16)
  const path = steps.map(((at) => (s: Move, i: number) => (at += s.x) + fixes[i].x)(0))
  const jumps = path.slice(20, 100).map((v, i) => Math.abs(path[21 + i] - v - 0.002))
  expect(Math.max(...jumps)).toBeLessThan(0.0015)
  expect(1 - 1 / zoom).toBeLessThanOrEqual(0.141)
})
it('perkiraan waktu menunggu data cukup dan mengabaikan tahap persiapan', () => {
  const eta = createEta(0)
  for (let t = 100; t <= 3000; t += 100) eta.prepare(t, (t / 3000) * 0.35)
  expect(eta.left(3000)).toBeNull()
  for (let t = 3100; t <= 13_000; t += 100) eta.add(t, 0.35 + ((t - 3000) / 30_000) * 0.65)
  expect(eta.left(13_000)! / 1000).toBeCloseTo(20, 0)
  expect([3000, 21_000, 130_000].map(sayLeft)).toEqual(['Sebentar lagi selesai', 'Kira-kira 25 detik lagi', 'Kira-kira 2 menit lagi'])
})
