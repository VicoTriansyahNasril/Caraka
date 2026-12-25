import { describe, expect, it } from 'vitest'
import { type Block, PAGE, type PageData, type Para, type Rule, type Table, type Txt, buildDoc, findGrids, splitUnderlined, stripRepeated } from '../../src/lib/layout'

/** Lebar huruf ditaksir setengah ukurannya, cukup untuk menyusun halaman tiruan. */
const t = (s: string, x: number, y: number, more: Partial<Txt> = {}): Txt => ({ s, x, y, w: s.length * 5, size: 10, font: 'Arial', bold: false, italic: false, ...more })
const page = (texts: Txt[], rules: Rule[] = []): PageData => ({ width: 595, height: 842, texts, pics: [], rules })
const paras = (blocks: Block[]) => blocks.filter((b): b is Para => b.kind === 'para')
const text = (p: Para) => p.runs.map((r) => r.text).join('')
const grid = (xs: number[], ys: number[]): Rule[] => [
  ...ys.map((y) => ({ x1: xs[0], y1: y, x2: xs.at(-1)!, y2: y })), ...xs.map((x) => ({ x1: x, y1: ys[0], x2: x, y2: ys.at(-1)! }))]
/** Dokumen dengan satu ukuran kertas hanya punya satu bagian. */
const build = (pages: PageData[]) => {
  const doc = buildDoc(pages)
  expect(doc.sections).toHaveLength(1)
  return doc.sections[0]
}
const full = 'kata demi kata yang memenuhi satu baris penuh sampai ke tepi kanan halaman ini ya'

describe('paragraf', () => {
  it('menyatukan baris berurutan dan memisahkan paragraf baru', () => {
    const doc = build([page([t(full, 72, 100), t(full, 72, 114), t(full, 72, 128), t('selesai.', 72, 142), t('Paragraf kedua.', 72, 174)])])
    expect(paras(doc.blocks).map(text)).toEqual([`${full} ${full} ${full} selesai.`, 'Paragraf kedua.'])
    expect(paras(doc.blocks)[1].before).toBeGreaterThan(10)
  })

  it('mengenali daftar bernomor, berhuruf, dan berbutir dengan indentasi menggantung', () => {
    const doc = build([page([t('Isi:', 72, 100), t('3. Tiga', 90, 114), t('4. Empat', 90, 128), t('a) Huruf', 108, 142), t('•', 90, 156), t('Butir', 104, 156)])])
    expect(paras(doc.blocks).slice(1).map((p) => [text(p), p.list?.format, p.list?.start, p.list?.suffix])).toEqual([
      ['Tiga', 'decimal', 3, '.'], ['Empat', 'decimal', 4, '.'], ['Huruf', 'lowerLetter', 1, ')'], ['Butir', 'bullet', 1, '']])
    expect(paras(doc.blocks)[4]).toMatchObject({ indent: 32, firstLine: -14 })
  })

  it('melanjutkan nilai yang membungkus ke bawah label', () => {
    const doc = build([page([t('Perihal', 72, 100), t(': Undangan rapat', 150, 100), t('koordinasi', 156, 114), t('Lampiran', 72, 128), t(': Satu', 150, 128)])])
    expect(paras(doc.blocks).map(text)).toEqual(['Perihal\t: Undangan rapat koordinasi', 'Lampiran\t: Satu'])
    expect(paras(doc.blocks)[0]).toMatchObject({ tabs: [78], indent: 84, firstLine: -84 })
  })

  it('membedakan judul dari isi, dan judul bernomor bukan daftar', () => {
    const doc = build([page([t('1. Pendahuluan', 72, 100, { size: 14 }), t(full, 72, 130), t(full, 72, 144), t(full, 72, 158)])])
    expect(paras(doc.blocks)[0]).toMatchObject({ heading: 1 })
    expect(paras(doc.blocks)[0].list).toBeUndefined()
    expect(text(paras(doc.blocks)[0])).toBe('1. Pendahuluan')
  })

  it('margin skripsi 4-3 cm menjadi margin halaman, bukan indentasi', () => {
    const wide = (y: number) => t(full.slice(0, 79), 113, y, { w: 397 })
    const doc = build([page([wide(120), wide(143), wide(166), t('akhir.', 113, 189)])])
    expect(doc.margin).toMatchObject({ left: 113, right: 85 })
    expect(paras(doc.blocks)).toMatchObject([{ indent: 0, align: 'justify', line: 2 }])
  })

  it('menggarisbawahi hanya kata yang bergaris', () => {
    const cut = splitUnderlined([t('awal tengah akhir', 100, 100)], [{ x1: 125, y1: 101.5, x2: 155, y2: 101.5 }])
    expect(cut.map((c) => c.s)).toEqual(['awal ', 'tengah', ' akhir'])
  })
})

describe('antar halaman', () => {
  const body = (y: number) => [t(full, 72, y), t(full, 72, y + 14), t(full, 72, y + 28)]
  it('nomor halaman pindah ke footer, dengan nomor awal yang benar', () => {
    const pages = [5, 6, 7].map((n) => page([t('Laporan 2026', 72, 40), ...body(100), t(`Halaman ${n} dari 9`, 270, 800)]))
    const found = stripRepeated(pages)
    expect(found.header.texts.map((x) => x.s)).toEqual(['Laporan 2026'])
    expect(found.footer.texts.map((x) => x.s)).toEqual([`Halaman ${PAGE} dari 9`])
    expect(found.firstPage).toBe(5)
    expect(pages[1].texts).toHaveLength(3)
  })

  it('menyambung paragraf terpotong dan mempertahankan pergantian halaman yang disengaja', () => {
    const joined = build([page(body(730)), page([t('lanjutan kalimat.', 72, 100)])])
    expect(paras(joined.blocks).map(text)).toEqual([`${full} ${full} ${full} lanjutan kalimat.`])
    const hyphen = build([page([t(full, 72, 730), t(full, 72, 744), t(`${full.slice(0, 74)} masing-`, 72, 758, { w: full.length * 5 })]), page([t('masing warga.', 72, 100)])])
    expect(text(paras(hyphen.blocks)[0])).toContain('masing-masing warga.')
    const broken = build([page([t('Sampul', 72, 100)]), page([t('Bab baru', 72, 100)])])
    expect(broken.blocks[1].pageBreak).toBe(true)
  })

  it('menyambung tabel dan membuang judul kolom yang berulang', () => {
    const table = (y: number, no: string) => page([t('No', 80, y + 14), t('Nama', 210, y + 14), t(no, 80, y + 34), t(`Warga ${no}`, 210, y + 34)], grid([72, 200, 500], [y, y + 20, y + 40]))
    const { blocks } = build([table(700, '1'), table(100, '2')])
    expect(blocks).toHaveLength(1)
    expect((blocks[0] as Table).repeatHeader).toBe(true)
    expect((blocks[0] as Table).rows.map((r) => r.map((c) => text(c.blocks[0] as Para)))).toEqual([['No', 'Nama'], ['1', 'Warga 1'], ['2', 'Warga 2']])
  })
})

describe('tabel', () => {
  it('garis yang terpecah per sel tetap satu tabel; satu kotak bukan tabel', () => {
    const pieces = grid([0, 100, 200], [0, 20, 40]).flatMap((r) => (r.y1 === r.y2 ? [{ ...r, x2: 100 }, { ...r, x1: 100 }] : [{ ...r, y2: 20 }, { ...r, y1: 20 }]))
    expect(findGrids(pieces)).toMatchObject([{ xs: [0, 100, 200], ys: [0, 20, 40] }])
    expect(findGrids(grid([0, 100], [0, 50]))).toEqual([])
  })
})

describe('kolom sejajar tanpa garis', () => {
  const cols = [72, 200, 330]
  const rows = (cells: string[][], y = 100, step = 18) => cells.flatMap((r, i) => r.map((c, j) => t(c, cols[j], y + i * step)))
  it('tiga kolom di tiga baris menjadi tabel tanpa garis', () => {
    const [table] = build([page(rows([['Nama', 'Peran', 'Kota'], ['Siti', 'Ketua', 'Solo'], ['Budi', 'Anggota', 'Tegal']]))]).blocks
    expect(table).toMatchObject({ kind: 'table', borders: 'none' })
    expect((table as Table).rows).toHaveLength(3)
  })
  it.each([
    ['hanya dua baris', rows([['Nama', 'Peran', 'Kota'], ['Siti', 'Ketua', 'Solo']])],
    ['titik dua berdiri sendiri', rows([['Nama', ':', 'Siti'], ['Kota', ':', 'Solo'], ['Umur', ':', '30'], ['Kerja', ':', 'Guru']])],
    ['kolom tidak sejajar', [[72, 180, 330], [72, 215, 300], [72, 150, 370], [72, 240, 400]].flatMap((xs, i) => xs.map((x) => t('kata', x, 100 + i * 18)))],
    ['prosa tiga kolom', rows(Array.from({ length: 8 }, () => ['prosa kolom pertama ini', 'prosa kolom kedua nya', 'prosa kolom ketiga nya']), 100, 14)],
  ])('bukan tabel: %s', (_, texts) => {
    expect(build([page(texts)]).blocks.filter((b) => b.kind === 'table')).toEqual([])
  })
})

it('warna yang tidak terbaca diganti, warna di latar gelap dipertahankan', () => {
  const bar = { x1: 60, y1: 185, x2: 500, y2: 205, color: '#102040' }
  const doc = build([{ ...page([t('pucat di kertas', 72, 100, { color: '#ffffe0' }), t('abu sedang', 72, 140, { color: '#777777' }), t('putih di pita', 72, 198, { color: '#ffffff' }), t('hitam di pita', 200, 198)]), fills: [bar] }])
  const runs = paras(doc.blocks).flatMap((p) => p.runs)
  expect(runs.map((r) => [r.text.trim(), r.color])).toEqual([['pucat di kertas', undefined], ['abu sedang', '#777777'], ['putih di pita', '#ffffff'], ['hitam di pita', '#ffffff']])
})
