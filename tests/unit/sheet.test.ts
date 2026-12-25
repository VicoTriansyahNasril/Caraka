import { strFromU8, unzipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { hasQuality, sourcesFor, targetsFor } from '../../src/lib/convert'
import { colName, parseCsv, sheetNames, show, tableSheet, toCsv, toNumber, writeXlsx } from '../../src/lib/sheet'

const csv = (text: string) => parseCsv(new TextEncoder().encode(text))

describe('CSV', () => {
  it('mengenali pemisah, kutip, dan baris di dalam sel', () => {
    expect(csv('a;b\n"x;1";"kata ""ini"""\r\n"dua\nbaris";2\n')).toEqual([['a', 'b'], ['x;1', 'kata "ini"'], ['dua\nbaris', '2']])
    expect(csv('a,b\r1,2')).toEqual([['a', 'b'], ['1', '2']])
    expect(csv('sep=|\na|b,c')).toEqual([['a', 'b,c']])
  })
  it('membaca UTF-16 dan Windows-1252', () => {
    expect(parseCsv(Uint8Array.from([0xff, 0xfe, 0x61, 0, 0x2c, 0, 0xe9, 0]))).toEqual([['a', 'é']])
    expect(parseCsv(Uint8Array.from([0x61, 0x2c, 0xe9]))).toEqual([['a', 'é']])
  })
})

it('angka hanya diubah bila tidak ada yang hilang', () => {
  expect(['12', '-3.5', '1,234.5', '0'].map((t) => toNumber(t))).toEqual([12, -3.5, 1234.5, 0])
  expect(['1.500.000', '1.234,5', '7,25'].map((t) => toNumber(t, ','))).toEqual([1_500_000, 1234.5, 7.25])
  for (const t of ['3273011212900001', '08123456789', '007', '1-2', '', 'a1', '12.345.6']) expect(toNumber(t), t).toBeNull()
})

it('rupiah dan persen menjadi angka dengan format yang sama', () => {
  const cells = tableSheet('x', [['Nama', 'Harga', 'Porsi'], ['A', 'Rp12.500,50', '2,5%'], ['B', 'Rp 25.000', '10%']]).rows.slice(1).map((r) => r.cells.slice(1).map((c) => [c!.value, c!.style.format]))
  expect(cells).toEqual([[[12500.5, '"Rp"#,##0.00'], [0.025, '0.0%']], [[25000, '"Rp "#,##0'], [0.1, '0%']]])
})

it('tampilan angka mengikuti format Excel', () => {
  expect(show(1234567.5, '"Rp"#,##0.00')).toBe('Rp1.234.567,50')
  expect(show(1234.5, '#,##0.0', false, false)).toBe('1,234.5')
  expect(show(46381, 'd mmmm yyyy', false, true)).toBe('25 Desember 2026')
  expect([show(true, 'General'), show(null, 'General'), show('0012', '@')]).toEqual(['TRUE', '', '0012'])
})

it('xlsx dan csv ditulis dengan benar', () => {
  const sheet = tableSheet('Data/1', [['Nama', 'Nilai'], ['A & <b>', '1234.5'], ['"x", y', '']])
  const files = unzipSync(writeXlsx([sheet, sheet]))
  const xml = strFromU8(files['xl/worksheets/sheet1.xml'])
  expect(xml).toContain('A &amp; &lt;b&gt;')
  expect(xml).toContain('<v>1234.5</v>')
  expect(strFromU8(files['xl/workbook.xml'])).toMatch(/name="Data 1".*name="Data 1 \(2\)"/)
  expect(new TextDecoder('utf-8', { ignoreBOM: true }).decode(toCsv(sheet))).toBe('\ufeffNama,Nilai\r\nA & <b>,1234.5\r\n"""x"", y",\r\n')
  expect([0, 25, 26, 701, 702].map(colName)).toEqual(['A', 'Z', 'AA', 'ZZ', 'AAA'])
  expect(sheetNames(['', 'a'.repeat(40)])).toEqual(['Lembar', 'a'.repeat(31)])
})

it('format tujuan mengikuti jenis file', () => {
  expect(targetsFor([{ kind: 'xlsx' }])[0]).toBe('pdf')
  expect(targetsFor([{ kind: 'jpg' }])).not.toContain('jpg')
  expect(targetsFor([{ kind: 'jpg', from: 'HEIC' }])[0]).toBe('jpg')
  expect(targetsFor([{ kind: 'jpg' }, { kind: 'pdf' }])).toEqual(['png', 'webp'])
  expect(targetsFor([{ kind: 'mp4' }, { kind: 'pdf' }])).toEqual([])
  expect(sourcesFor('xlsx')).toEqual(['pdf', 'csv'])
  expect([hasQuality('png', [{ kind: 'jpg' }]), hasQuality('png', [{ kind: 'pdf' }])]).toEqual([false, true])
})
