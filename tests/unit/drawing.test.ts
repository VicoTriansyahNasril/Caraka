import { describe, expect, it } from 'vitest'
import { type Shape, findDrawings } from '../../src/lib/drawing'
import type { Txt } from '../../src/lib/layout'

const txt = (s: string, x: number, y: number, size = 10) => ({ s, x, y, w: s.length * size * 0.5, size, bold: false, italic: false, font: 'Arial' }) as Txt
const shape = (kind: Shape['kind'], x1: number, y1: number, x2: number, y2: number, color?: string): Shape => ({ kind, x1, y1, x2, y2, color })
const find = (texts: Txt[], shapes: Shape[]) => findDrawings({ width: 595, height: 842, texts, pics: [], rules: [], shapes })
const holds = (r: { x1: number; y1: number; x2: number; y2: number }, s: Shape) => r.x1 <= s.x1 && r.y1 <= s.y1 && r.x2 >= s.x2 && r.y2 >= s.y2

describe('findDrawings', () => {
  it('memisahkan ikon per baris dan tidak menelan kepala tabel atau nama barisnya', () => {
    const icons = [100, 140, 180].map((y) => shape('free', 300, y + 6, 330, y + 34))
    const lines = [140, 180, 220].flatMap((y) => [shape('rule', 50, y, 290, y), shape('rule', 290, y, 545, y)])
    const band = [shape('rect', 50, 80, 290, 100, '#666666'), shape('rect', 290, 80, 545, 100, '#666666')]
    const texts = [txt('Negara', 55, 94), txt('Tanda sertifikasi', 300, 94), txt('Indonesia', 55, 120), txt('Malaysia', 55, 160), txt('Singapura', 55, 200)]
    const found = find(texts, [...band, ...lines, ...icons])
    expect(found).toHaveLength(3)
    for (const icon of icons) expect(found.filter((r) => holds(r, icon))).toHaveLength(1)
    for (const t of texts) expect(found.some((r) => t.x < r.x2 && t.x + t.w > r.x1 && t.y > r.y1 && t.y - t.size < r.y2)).toBe(false)
  })

  it('mengambil diagram batang utuh beserta label sumbunya', () => {
    const bars = [60, 110, 80].map((h, i) => shape('rect', 120 + i * 60, 300 - h, 150 + i * 60, 300, '#2255aa'))
    const axes = [shape('rule', 100, 300, 320, 300), shape('rule', 100, 180, 100, 300)]
    const labels = ['Jan', 'Feb', 'Mar'].map((s, i) => txt(s, 126 + i * 60, 312, 8))
    const found = find([txt('Penjualan tiga bulan pertama tahun ini naik dibanding tahun lalu.', 60, 100), ...labels], [...axes, ...bars])
    expect(found).toHaveLength(1)
    for (const s of [...bars, ...axes]) expect(holds(found[0], s)).toBe(true)
    expect(found[0].y2).toBeGreaterThan(312)
    expect(found[0].y1).toBeGreaterThan(100)
  })

  it('mengabaikan garis pemisah dan kotak berisi paragraf', () => {
    const prose = txt('Paragraf panjang di dalam kotak catatan yang harus tetap menjadi teks.', 60, 200)
    expect(find([prose], [shape('rule', 50, 120, 545, 120), shape('rect', 50, 180, 545, 220, '#eeeeee')])).toEqual([])
  })
})
