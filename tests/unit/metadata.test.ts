import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { describe as report, stripJpeg, stripMp4, stripPng, stripVideo, stripWebp } from '../../src/lib/metadata'

const bytes = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0))
const text = (b: Uint8Array) => Buffer.from(b).toString('latin1')
const u32 = (n: number) => text(Uint8Array.of(n >>> 24, n >>> 16, n >>> 8, n))
const AI = ['tanda asal konten (C2PA)', 'data pembuatan AI']

it('PNG: C2PA dan prompt dibuang, gambar dan transparansi tetap', () => {
  const chunk = (type: string, data: string) => `${u32(data.length)}${type}${data}CRC!`
  const [head, art, end] = ['\x89PNG\r\n\x1a\n' + chunk('IHDR', 'x'.repeat(13)), chunk('tRNS', 'ab') + chunk('IDAT', 'isi'), chunk('IEND', '')]
  const gone: Uint8Array[] = []
  const clean = stripPng(bytes(head + chunk('caBX', 'jumbfc2pa') + chunk('tEXt', 'parameters\0kucing, Steps: 20') + art + end + 'ekor'), gone)
  expect(text(clean)).toBe(head + art + end)
  expect(report(gone)).toEqual(AI)
})

it('JPG: C2PA di APP11 dan EXIF dibuang, profil warna tetap', () => {
  const part = (marker: number, data: string) => `\xff${String.fromCharCode(marker, (data.length + 2) >> 8, (data.length + 2) & 255)}${data}`
  const [icc, scan] = [part(0xe2, 'ICC_PROFILE\0warna'), part(0xda, 'x') + 'piksel\xff\xd9']
  const gone: Uint8Array[] = []
  const gps = part(0xe1, 'Exif\0\0MM\0*\0\0\0\x08\0\x01\x88\x25\0\x04\0\0\0\x01\0\0\0\x20')
  const clean = stripJpeg(bytes('\xff\xd8' + part(0xeb, 'JP\0\0jumbc2pa') + gps + part(0xe1, 'xmp trainedAlgorithmicMedia') + part(0xe2, 'MPF\0') + icc + scan), gone)
  expect(text(clean)).toBe('\xff\xd8' + icc + scan)
  expect(report(gone)).toEqual([...AI, 'lokasi GPS'])
})

it('WebP: C2PA dibuang dan ukuran RIFF diperbarui', () => {
  const chunk = (type: string, data: string) => `${type}${String.fromCharCode(data.length)}\0\0\0${data}${data.length % 2 ? '\0' : ''}`
  const clean = stripWebp(bytes(`RIFF\0\0\0\0WEBP${chunk('VP8 ', 'piksel')}${chunk('C2PA', 'jumbf')}`))
  expect(text(clean)).toBe(`RIFF\x12\0\0\0WEBP${chunk('VP8 ', 'piksel')}`)
})

it.each([['mp4', [...AI, 'lokasi GPS']], ['mov', ['data pembuatan AI', 'lokasi GPS']], ['webm', ['data pembuatan AI']]] as const)('%s: metadata kosong, ukuran file tetap', (kind, want) => {
  const b = new Uint8Array(readFileSync(new URL(`../sampel/asal.${kind}`, import.meta.url)))
  const [size, gone] = [b.length, [] as Uint8Array[]]
  expect(text(b)).toMatch(/kucing astronot/)
  expect(stripVideo(b, kind, gone)).toBe(true)
  expect(report(gone)).toEqual(want)
  expect(b.length).toBe(size)
  expect(text(b)).not.toMatch(/kucing|Google|c2pa|106\.8/)
})

it('MP4: isi trek GPS dari kamera ikut dikosongkan, video tetap', () => {
  const box = (type: string, data: string) => u32(data.length + 8) + type + data
  const media = 'VIDEOGPS1VIDEOGPS22'
  const table = box('stbl', box('stsz', u32(0) + u32(0) + u32(2) + u32(4) + u32(5)) + box('stsc', u32(0) + u32(1) + u32(1) + u32(1) + u32(1)) + box('stco', u32(0) + u32(2) + u32(13) + u32(22)))
  const b = bytes(box('mdat', media) + box('moov', box('trak', box('mdia', box('hdlr', u32(0) + u32(0) + 'meta' + 'x'.repeat(12)) + box('minf', table)))))
  expect(stripMp4(b)).toBe(true)
  expect(text(b.subarray(8, 8 + media.length))).toBe('VIDEO\0\0\0\0VIDEO\0\0\0\0\0')
  expect(text(b)).not.toMatch(/trak/)
})

it('video terpotong ditolak', () => {
  const b = new Uint8Array(readFileSync(new URL('../sampel/asal.mp4', import.meta.url)))
  expect(stripMp4(b.slice(0, 5000))).toBe(false)
})
