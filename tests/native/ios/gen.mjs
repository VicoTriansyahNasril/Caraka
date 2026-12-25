import { mkdirSync, writeFileSync, readFileSync, readdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { PDFDocument, StandardFonts } from '@cantoo/pdf-lib'
import { Document, ImageRun, Packer, Paragraph, Table, TableCell, TableRow, TextRun } from 'docx'
// Membuat file contoh di folder kerja (argumen pertama).
process.chdir(process.argv[2]); mkdirSync('fx', { recursive: true })
const pdf = async (n, author) => { const d = await PDFDocument.create(), f = await d.embedFont(StandardFonts.Helvetica); for (let i = 1; i <= n; i++) d.addPage([595, 842]).drawText(`Isi halaman ${i}`, { x: 72, y: 740, size: 14, font: f }); if (author) d.setAuthor(author); return Buffer.from(await d.save()) }
const w = (n, d) => writeFileSync('fx/' + n, d)
w('a.pdf', await pdf(1)); w('b.pdf', await pdf(2)); w('surat.pdf', await pdf(3)); w('buku.pdf', await pdf(4)); w('meta.pdf', await pdf(1, 'Penulis Rahasia'))
const icon = readFileSync(new URL('../../../public/icons/caraka-ikon-512.png', import.meta.url)); w('ikon.png', icon)
execFileSync('sips', ['-s', 'format', 'heic', 'fx/ikon.png', '--out', 'fx/iphone.heic'])
const cell = (t) => new TableCell({ children: [new Paragraph(t)] })
w('laporan.docx', await Packer.toBuffer(new Document({ sections: [{ children: [new Paragraph({ heading: 'Heading1', children: [new TextRun('Laporan Panjang')] }), new Table({ rows: [new TableRow({ children: [cell('Sari'), cell('Solo')] })] }), new Paragraph({ children: [new ImageRun({ type: 'png', data: icon, transformation: { width: 200, height: 200 } })] }), ...Array.from({ length: 70 }, (_, i) => new Paragraph(`Baris nomor ${i + 1}`))] }] })))
for (const f of ['asal.mov', 'klip.mp4', 'invoice.xlsx', 'kartu1.jpg', 'kartu2.jpg']) writeFileSync('fx/' + f, readFileSync(new URL('../../sampel/' + f, import.meta.url)))
const out = {}; for (const f of readdirSync('fx')) out[f] = readFileSync('fx/' + f).toString('base64'); writeFileSync('fixtures.js', 'window.FX=' + JSON.stringify(out))
