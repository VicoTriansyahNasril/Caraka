import { expect, it } from 'vitest'
import { type Word, findPrivate, toSpots } from '../../src/lib/find'

/** Tiap huruf selebar 10, tinggi 20. */
const row = (y: number, ...parts: [x: number, s: string][]): Word[] => parts.map(([x, s]) => ({ s, x, y, w: s.length * 10, h: 20 }))
const found = (words: Word[], extra: string[] = []) => findPrivate(words, 1000, 1000, 0, extra).map((b) => [Math.round(b.x * 1000), Math.round((b.x + b.w) * 1000)])

it('menemukan NIK, telepon, email, dan rekening', () => {
  expect(found(row(100, [50, 'NIK'], [90, ':'], [110, '3273011212900001']))).toEqual([[106, 274]])
  expect(found(row(100, [100, '3273'], [150, '0112'], [200, '1290'], [250, '0001']))).toEqual([[96, 294]])
  expect(found(row(100, [100, '+62'], [140, '812-3456-7890']))).toEqual([[96, 274]])
  expect(found(row(100, [100, 'Email:ani@surat.co.id']))).toEqual([[156, 314]])
  // Email yang terpecah saat dibaca OCR tetap tertutup utuh.
  expect(found(row(100, [100, 'contoh'], [162, '1@surat.id']))).toEqual([[96, 266]])
  expect(found(row(100, [100, '01.234.567.8-901.000']))).toHaveLength(1)
})
it('tahan salah baca OCR dan kata tambahan', () => {
  expect(found(row(100, [100, '32730I12129OOOO1']))).toHaveLength(1)
  expect(found(row(100, [100, 'Nama'], [150, 'Ani'], [190, 'Contoh']), ['ani contoh'])).toEqual([[146, 254]])
  expect(found(row(100, [100, 'Aniyah']), ['ani'])).toEqual([])
})
it('tidak menandai harga, tanggal, dan kolom yang berjauhan', () => {
  expect(found(row(100, [100, 'Rp1.250.000,00'], [400, '12-12-1990'], [600, 'Nomor 7']))).toEqual([])
  expect(found([...row(100, [100, '12345'], [300, '67890']), ...row(300, [100, '12345'])])).toEqual([])
})
it('memecah tulisan per kata, urut baca, dengan nomor baris', () => {
  const spots = toSpots([...row(300, [100, 'Alamat']), ...row(100, [200, 'ANI CONTOH'], [100, 'Nama'])], 1000, 1000)
  expect(spots.map((s) => [s.s, s.line, Math.round(s.x * 1000), Math.round(s.w * 1000)])).toEqual([['Nama', 0, 100, 40], ['ANI', 0, 200, 30], ['CONTOH', 0, 240, 60], ['Alamat', 1, 100, 60]])
})
