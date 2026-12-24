import { describe, expect, it } from 'vitest'
import { AppError, toAppError } from '../../src/lib/errors'
import { baseName, formatSize, parseRanges, uniqueNames } from '../../src/lib/files'
import { unpredict } from '../../src/lib/pdf'
import { cleanFont } from '../../src/lib/pdfRead'

describe('parseRanges', () => {
  it('membaca halaman, rentang, dan rentang terbuka', () => {
    expect(parseRanges('1-3, 5; 8-', 10)).toEqual([[0, 1, 2], [4], [7, 8, 9]])
    expect(parseRanges(' 2 - 2 ,', 2)).toEqual([[1]])
  })
  it.each([['', /belum diisi/], ['abc', /bukan penulisan/], ['1-2-3', /bukan penulisan/], ['-3', /bukan penulisan/], ['0', /di luar jangkauan/], ['4-11', /di luar jangkauan/], ['5-2', /terbalik/]])('menolak "%s"', (input, message) => {
    expect(() => parseRanges(input, 10)).toThrow(message)
  })
})

it('uniqueNames memberi nomor tanpa bentrok, tidak peka huruf besar', () => {
  expect(uniqueNames(['a.pdf', 'A.pdf', 'a (2).pdf', 'a.pdf', 'tanpa'])).toEqual(['a.pdf', 'A (2).pdf', 'a (2) (2).pdf', 'a (3).pdf', 'tanpa'])
})

it('nama dan ukuran file', () => {
  expect(baseName('laporan.akhir.pdf')).toBe('laporan.akhir')
  expect([999, 1500, 1_250_000].map(formatSize)).toEqual(['999 B', '1,5 KB', '1,3 MB'])
})

it('unpredict membalik kelima filter baris PNG', () => {
  const [rowBytes, bpp] = [6, 3]
  const raw = Uint8Array.from({ length: rowBytes * 5 }, (_, i) => (i * 37 + 11) % 256)
  const at = (y: number, x: number) => (y < 0 || x < 0 ? 0 : raw[y * rowBytes + x])
  const paeth = (a: number, b: number, c: number) => { const p = a + b - c; const d = [a, b, c].map((v) => Math.abs(p - v)); return d[0] <= d[1] && d[0] <= d[2] ? a : d[1] <= d[2] ? b : c }
  const encoded = Array.from({ length: 5 }, (_, y) => [y, ...Array.from({ length: rowBytes }, (_, x) => {
    const [a, b, c] = [at(y, x - bpp), at(y - 1, x), at(y - 1, x - bpp)]
    return (at(y, x) - [0, a, b, (a + b) >> 1, paeth(a, b, c)][y]) & 255
  })]).flat()
  expect(unpredict(Uint8Array.from(encoded), rowBytes, bpp)).toEqual(raw)
})

it.each([['ABCDEF+TimesNewRomanPS-BoldMT', 'Times New Roman'], ['TimesNewRomanPSMT', 'Times New Roman'], ['ArialMT', 'Arial'], ['Helvetica-Bold', 'Arial'], ['CourierNew', 'Courier New'],
  ['BCDEEE+Calibri-Light', 'Calibri'], ['BCDEEE+Calibri,Bold', 'Calibri'], ['BookmanOldStyle', 'Bookman Old Style'], ['Bookman_Old', 'Bookman Old'], ['', 'Calibri']])('cleanFont %s', (raw, want) => {
  expect(cleanFont(raw)).toBe(want)
})

describe('toAppError', () => {
  it.each([
    [new Error('Input document to `PDFDocument.load` is encrypted.'), /password/], [Object.assign(new Error('No password given'), { name: 'PasswordException' }), /password/],
    [new RangeError('Array buffer allocation failed'), /Memori/], [Object.assign(new Error('x'), { name: 'InvalidPDFException' }), /rusak/],
    [new TypeError('Failed to fetch dynamically imported module'), /gagal dimuat/], ['aneh', /gagal diproses/],
  ])('%s', (error, message) => {
    const { message: said, hint } = toAppError(error)
    expect(said).toMatch(message)
    expect(hint.length).toBeGreaterThan(10)
  })
  it('meneruskan AppError apa adanya', () => {
    const e = new AppError('a', 'b')
    expect(toAppError(e)).toBe(e)
  })
})
