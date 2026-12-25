import { expect, it } from 'vitest'
import { measure } from '../../src/lib/enhance'
import { GUIDES } from '../../src/guide'
import { TOOLS, search } from '../../src/tools'

const flat = (...values: number[]) => Uint8ClampedArray.from(values.flatMap((v) => Array(50).fill([v, v, v, 255]).flat()))

it('foto gelap diangkat, foto yang sudah baik hampir tidak diubah', () => {
  const dark = measure(flat(10, 20, 30, 40, 90))
  expect(dark.gain).toBeGreaterThan(1.5)
  expect(dark.gamma).toBeLessThan(1)
  const good = measure(flat(0, 60, 130, 200, 255))
  expect(good).toEqual({ low: 0, gain: 1, gamma: 1 })
})

it('foto polos atau transparan tidak menghasilkan angka rusak', () => {
  for (const px of [flat(0), flat(255), flat(128), new Uint8ClampedArray(400)])
    for (const v of Object.values(measure(px))) expect(Number.isFinite(v)).toBe(true)
})

it.each([['kecilkan foto', 'kompres'], ['ttd', 'tanda-tangan'], ['jpg ke pdf', 'gambar-ke-pdf'], ['pdf ke jpg', 'pdf-ke-gambar'], ['prompt', 'hapus-metadata'], ['noise', 'perbaiki-foto'], ['satukan', 'gabung-pdf'], ['gabung', 'gabung-pdf']])('cari "%s"', (query, id) => {
  expect(search(TOOLS, query)[0]?.id).toBe(id)
})

it('setiap alat punya penjelasan lengkap', () => {
  expect(Object.keys(GUIDES).sort()).toEqual(TOOLS.map((t) => t.id).sort())
  for (const t of TOOLS) {
    const { about, uses, steps, note } = GUIDES[t.id]
    expect([uses.length, steps.length]).toEqual([3, 3])
    expect(about && note).toBeTruthy()
    // Langkahnya harus menyebut tombol yang benar-benar ada.
    expect(steps.join(' ')).toContain(`Tekan ${t.action}`.replace('Tekan Buat hasil scan', 'tekan Buat hasil scan'))
  }
})
