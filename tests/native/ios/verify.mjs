import { readFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { inflateSync } from 'node:zlib'
import { execFileSync } from 'node:child_process'
import { PDFDocument, PDFRawStream } from '@cantoo/pdf-lib'
import { unzipSync, strFromU8 } from 'fflate'
// Memeriksa isi file yang disimpan aplikasi iOS (folder kerja di argumen pertama).
process.chdir(process.argv[2])
const d = JSON.parse(readFileSync('hasil/hasil.json')), R = (p) => readFileSync('hasil/' + p)
let same = 0, bad = []
for (const [k, h] of Object.entries(d.hashes)) { const [t, ...n] = k.split('/'); createHash('sha256').update(R(`${t}/${n.join('/')}`)).digest('hex') === h ? same++ : bad.push(k) }
console.log('byte sama dengan keluaran worker:', same, 'beda:', bad)
const pdf = (p) => PDFDocument.load(R(p), { updateMetadata: false }), n = async (p) => (await pdf(p)).getPageCount()
const plain = async (p) => (await pdf(p)).context.enumerateIndirectObjects().map(([, o]) => { if (!(o instanceof PDFRawStream)) return o.toString(); const r = Buffer.from(o.getContents()); if (r[0] === 0xff && r[1] === 0xd8) return '[jpg]'; try { return inflateSync(r).toString('latin1') } catch { return '' } }).join('\n')
const doc = (p) => strFromU8(unzipSync(R(p))['word/document.xml']).replace(/<\/w:p>/g, '\n').replace(/<[^>]+>/g, '')
const dim = (p) => execFileSync('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', '-g', 'format', 'hasil/' + p]).toString().split('\n').slice(1).map((s) => s.trim().split(': ')[1]).join(' ')
const hex = (s) => Buffer.from(s).toString('hex').toUpperCase()
const C = {
  watermark: async () => (await n('watermark/surat-watermark.pdf')) === 3 && R('watermark/surat-watermark.pdf').length > 1809,
  kompres: () => R('kompres/besar-kompres.jpg').length <= 100000 && dim('kompres/besar-kompres.jpg'),
  'pdf-ke-word': () => [1, 2, 3].every((i) => doc('pdf-ke-word/surat.docx').includes(`Isi halaman ${i}`)),
  'gabung-pdf': async () => (await n('gabung-pdf/a-gabungan.pdf')) === 3,
  'word-ke-pdf': async () => { const p = await n('word-ke-pdf/laporan.pdf'); return p >= 2 && p <= 3 && `${p} hal` },
  'baca-teks': () => /Surat Keterangan Usaha/.test(doc('baca-teks/surat.docx')) && /Yang bertanda tangan di bawah ini menerangkan bahwa usaha/.test(doc('baca-teks/surat.docx')),
  'baca-teks-pdf': async () => (await n('baca-teks-pdf/surat-ocr.pdf')) === 3,
  scan: async () => (await n('scan/meja-scan.pdf')) === 1 && /\[jpg\]|Image/.test(await plain('scan/meja-scan.pdf')),
  'tanda-tangan': async () => (await pdf('tanda-tangan/b-ttd.pdf')).getPages().map((p) => /\/XObject <<\s*\/\w/.test(p.node.Resources().toString())).join() === 'true,false',
  'pisah-pdf': async () => (await Promise.all([1, 2, 3].map((i) => n(`pisah-pdf/surat-hal-${i}.pdf`)))).join() === '1,1,1',
  'atur-halaman': async () => (await pdf('atur-halaman/buku-diatur.pdf')).getPages().map((p) => p.getRotation().angle).join() === '0,90,0',
  'nomor-halaman': async () => { const t = await plain('nomor-halaman/surat-bernomor.pdf'); return ['1', '2', '3'].every((x) => t.includes(`<${hex(x)}>`)) },
  'pdf-ke-gambar': () => [1, 2, 3].map((i) => dim(`pdf-ke-gambar/surat-hal-${i}.jpg`)).join(' | '),
  'gambar-ke-pdf': async () => (await n('gambar-ke-pdf/ikon.pdf')) === 2,
  'edit-gambar': () => dim('edit-gambar/ikon-edit.png'),
  'ubah-format': () => R('ubah-format/iphone.webp').subarray(8, 12).toString() === 'WEBP' && dim('ubah-format/iphone.webp'),
  sensor: async () => { const t = await plain('sensor/surat-sensor.pdf'); return !t.includes(hex('Isi halaman 1')) && !/\bT[jJ]\b/.test(t) && (await n('sensor/surat-sensor.pdf')) === 3 },
  'password-pdf': async () => { try { await pdf('password-pdf/b-terkunci.pdf'); return false } catch (e) { return /encrypt/i.test(e.message) && (await PDFDocument.load(R('password-pdf/b-terkunci.pdf'), { password: 'Rahasia#1' })).getPageCount() === 2 } },
  'perbaiki-foto': () => dim('perbaiki-foto/gelap-diperbaiki.png'),
  'excel-ke-pdf': async () => (await n('excel-ke-pdf/invoice.pdf')) === 3,
  'sensor-banyak': () => [1, 2].map((i) => { execFileSync('sips', ['-s', 'format', 'bmp', `hasil/sensor-banyak/kartu${i}-sensor.jpg`, '--out', `kartu${i}.bmp`]); const b = readFileSync(`kartu${i}.bmp`), w = b.readInt32LE(18), h = b.readInt32LE(22), px = b.readUInt16LE(28) / 8, row = Math.ceil((w * px) / 4) * 4, y = Math.round(Math.abs(h) * 0.215); return b[b.readUInt32LE(10) + (h > 0 ? h - 1 - y : y) * row + Math.round(w * 0.35) * px] < 12 }).every(Boolean),
  'perbaiki-video': () => R('perbaiki-video/asal-diperbaiki.mp4').toString('latin1', 4, 8) === 'ftyp',
  'metadata-video': () => { const b = R('metadata-video/asal-tanpa-metadata.mov'); return b.length === 14299 && !/kucing|Google|106\.8/.test(b.toString('latin1')) },
  'hapus-metadata': async () => (await pdf('hapus-metadata/meta-tanpa-metadata.pdf')).getAuthor() === undefined,
}
let failed = bad.length || !same || d.results.some((r) => !r.ok)
for (const r of d.results) for (const [, m] of r.log) if (/is not (a function|defined)/.test(m)) { failed = true; console.log('GALAT', r.id, m) }
for (const r of d.results) if (!r.ok) console.log('GAGAL', r.id, r.error)
for (const [k, f] of Object.entries(C)) { let r; try { r = await f() } catch (e) { r = 'ERR ' + e.message } const ok = r && !String(r).startsWith('ERR'); if (!ok) failed = true; console.log(ok ? 'OK ' : 'GAGAL', k, r) }
process.exit(failed ? 1 : 0)
