/* Membaca .xlsx: isi, gaya sel, sel gabungan, dan gambar. Berjalan di halaman karena butuh DOMParser. */
import { strFromU8, unzip } from 'fflate'
import SSF from 'ssf'
import { AppError } from './errors'
import { type Cell, PLAIN, type Sheet, type Side, type Style, show } from './sheet'

export type Book = { sheets: Sheet[]; notes: string[] }
const MAX_CELLS = 200_000
const MAX_UNZIPPED = 400e6

const all = (el: Element | Document, name: string) => [...el.getElementsByTagNameNS('*', name)]
const one = (el: Element | Document | undefined, name: string): Element | undefined => el?.getElementsByTagNameNS('*', name)[0]
const kids = (el: Element | undefined, name?: string) => [...(el?.children ?? [])].filter((k) => !name || k.localName === name)
const on = (el: Element | undefined) => !!el && !/^(0|false|none)$/.test(el.getAttribute('val') ?? '')
const numberOf = (el: Element | undefined, key: string) => { const v = el?.getAttribute(key); return v ? +v : undefined }

const LEGACY = '000000FFFFFFFF000000FF000000FFFFFF00FF00FF00FFFF'.repeat(2) + '800000008000000080808000800080008080C0C0C08080809999FF993366FFFFCCCCFFFF660066FF80800066CCCCCCFF000080FF00FFFFFF0000FFFF8000808000000080800000FF00CCFFCCFFFFCCFFCCFFFF9999CCFFFF99CCCC99FFFFCC993366FF33CCCC99CC00FFCC00FF9900FF6600666699969696003366339966003300333300993300993366333399333333'
const THEME = ['FFFFFF', '000000', 'E7E6E6', '44546A', '4472C4', 'ED7D31', 'A5A5A5', 'FFC000', '5B9BD5', '70AD47', '0563C1', '954F72']

function shade(hex: string, tint: number) {
  if (!tint) return hex
  const part = (i: number) => { const v = parseInt(hex.slice(i, i + 2), 16); return Math.round(tint < 0 ? v * (1 + tint) : v + (255 - v) * tint).toString(16).padStart(2, '0') }
  return (part(0) + part(2) + part(4)).toUpperCase()
}

const position = (ref: string) => {
  const [, letters, digits] = /^\$?([A-Z]+)\$?(\d+)/.exec(ref) ?? []
  return letters ? { col: [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1, row: +digits - 1 } : null
}

function readStyles(doc: Document | undefined, theme: string[]) {
  const color = (el: Element | undefined): string | undefined => {
    if (!el) return
    const [rgb, index, slot] = [el.getAttribute('rgb'), numberOf(el, 'indexed'), numberOf(el, 'theme')]
    const base = rgb ? rgb.slice(-6).toUpperCase() : slot !== undefined ? theme[slot] : index !== undefined && index < 64 ? LEGACY.slice(index * 6, index * 6 + 6) : undefined
    return base && shade(base, numberOf(el, 'tint') ?? 0)
  }
  const custom = new Map(doc ? all(doc, 'numFmt').map((f) => [numberOf(f, 'numFmtId')!, f.getAttribute('formatCode') ?? 'General']) : [])
  const list = (name: string) => kids(doc && one(doc, name))
  const fonts = list('fonts').map((f) => ({ bold: on(one(f, 'b')), italic: on(one(f, 'i')), underline: on(one(f, 'u')), size: numberOf(one(f, 'sz'), 'val') ?? 11, font: one(f, 'name')?.getAttribute('val') ?? 'Calibri', color: color(one(f, 'color')) }))
  const fills = list('fills').map((f) => {
    const p = one(f, 'patternFill')
    const type = p?.getAttribute('patternType')
    if (type === 'solid') return color(one(p, 'fgColor')) ?? '000000'
    return type && type !== 'none' && type !== 'gray125' ? color(one(p, 'bgColor')) : color(one(one(f, 'gradientFill'), 'color'))
  })
  const borders = list('borders').map((b) => {
    const out: Style['border'] = {}
    for (const side of ['top', 'right', 'bottom', 'left'] as Side[]) {
      const el = one(b, side)
      const kind = el?.getAttribute('style')
      if (!kind || kind === 'none') continue
      out[side] = { width: /thick|double/.test(kind) ? 3 : /medium/.test(kind) ? 2 : 1, line: /double/.test(kind) ? 'double' : /dash/i.test(kind) ? 'dashed' : /dotted|hair/.test(kind) ? 'dotted' : 'solid', color: color(one(el, 'color')) ?? '000000' }
    }
    return Object.keys(out).length ? out : undefined
  })
  return list('cellXfs').map((xf): Style => {
    const a = one(xf, 'alignment')
    const id = numberOf(xf, 'numFmtId') ?? 0
    const h = a?.getAttribute('horizontal')
    const v = a?.getAttribute('vertical')
    return {
      ...PLAIN, ...fonts[numberOf(xf, 'fontId') ?? 0], fill: fills[numberOf(xf, 'fillId') ?? 0], border: borders[numberOf(xf, 'borderId') ?? 0],
      format: custom.get(id) ?? SSF.get_table()[id] ?? 'General',
      align: h === 'centerContinuous' ? 'center' : h === 'left' || h === 'center' || h === 'right' || h === 'justify' ? h : undefined,
      valign: v === 'top' ? 'top' : v === 'center' ? 'middle' : 'bottom', wrap: /^(1|true)$/.test(a?.getAttribute('wrapText') ?? ''), indent: numberOf(a, 'indent'),
    }
  })
}

export async function readXlsx(file: File): Promise<Book> {
  let total = 0
  const parts = await new Promise<Record<string, Uint8Array>>((done, fail) => {
    void file.arrayBuffer().then((data) => unzip(new Uint8Array(data), { filter: (f) => { total += f.originalSize; return total < MAX_UNZIPPED && /\.(xml|rels|png|jpe?g|gif|webp)$/i.test(f.name) } }, (e, out) => (e ? fail(e) : done(out))), fail)
  }).catch(() => { throw new AppError('File Excel ini tidak bisa dibaca.', 'Pastikan formatnya .xlsx (bukan .xls lama), tidak dikunci password, dan bisa dibuka di Excel.') })
  if (total >= MAX_UNZIPPED) throw new AppError('File Excel ini terlalu besar.', 'Bagi menjadi beberapa file yang lebih kecil, lalu coba lagi.')

  const xml = (path: string) => (parts[path] ? new DOMParser().parseFromString(strFromU8(parts[path]), 'application/xml') : undefined)
  /** Tujuan tiap relasi sebuah bagian, dengan alamat lengkap. */
  const links = (path: string) => {
    const [, dir, name] = /^(.*\/)?([^/]+)$/.exec(path)!
    const doc = xml(`${dir ?? ''}_rels/${name}.rels`)
    return new Map((doc ? all(doc, 'Relationship') : []).map((r) => {
      const target = r.getAttribute('Target') ?? ''
      return [r.getAttribute('Id')!, { type: r.getAttribute('Type') ?? '', path: target.startsWith('/') ? target.slice(1) : new URL(target, `http://x/${dir ?? ''}`).pathname.slice(1) }]
    }))
  }
  const root = xml('_rels/.rels')
  const home = (root ? all(root, 'Relationship') : []).find((r) => r.getAttribute('Type')?.endsWith('/officeDocument'))?.getAttribute('Target')?.replace(/^\//, '') ?? 'xl/workbook.xml'
  const book = xml(home)
  if (!book) throw new AppError('File Excel ini tidak bisa dibaca.', 'Pastikan formatnya .xlsx dan bisa dibuka di Excel.')
  const parted = links(home)
  const partOf = (type: string) => [...parted.values()].find((r) => r.type.endsWith(`/${type}`))?.path ?? ''
  const themeDoc = xml(partOf('theme'))
  const theme = [...THEME]
  kids(themeDoc && one(themeDoc, 'clrScheme')).forEach((c, i) => {
    const hex = c.children[0]?.getAttribute('lastClr') ?? c.children[0]?.getAttribute('val')
    // Di Excel, pasangan terang dan gelap bertukar tempat dibanding urutan di berkas tema.
    if (hex && hex.length === 6) theme[i < 4 ? i ^ 1 : i] = hex.toUpperCase()
  })
  const styles = readStyles(xml(partOf('styles')), theme)
  const plainText = (el: Element) => all(el, 't').filter((t) => t.parentElement?.localName !== 'rPh').map((t) => t.textContent).join('')
  const sharedDoc = xml(partOf('sharedStrings'))
  const shared = sharedDoc ? kids(sharedDoc.documentElement, 'si').map(plainText) : []
  const date1904 = /^(1|true)$/.test(one(book, 'workbookPr')?.getAttribute('date1904') ?? '')

  let [cells, uncounted, hidden, charts] = [0, 0, 0, 0]
  const sheets: Sheet[] = []
  for (const entry of all(book, 'sheet')) {
    const target = parted.get(entry.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') ?? entry.getAttribute('r:id') ?? '')
    if (!target?.type.endsWith('/worksheet')) continue
    if (/hidden/i.test(entry.getAttribute('state') ?? '')) { hidden++; continue }
    const doc = xml(target.path)
    if (!doc) continue
    const base = one(doc, 'sheetFormatPr')
    const usual = Math.round((numberOf(base, 'defaultColWidth') ?? 9.14) * 7)
    const widths = new Map<number, number>()
    for (const c of kids(one(doc, 'cols'), 'col')) {
      const wide = /^(1|true)$/.test(c.getAttribute('hidden') ?? '') ? 0 : Math.round((numberOf(c, 'width') ?? usual / 7) * 7)
      for (let i = numberOf(c, 'min')! - 1; i < Math.min(numberOf(c, 'max')!, 2000); i++) widths.set(i, wide)
    }
    const grid = new Map<number, { height?: number; hidden: boolean; cells: Map<number, Cell> }>()
    let [lastRow, lastCol, next] = [-1, -1, 0]
    for (const r of kids(one(doc, 'sheetData'), 'row')) {
      const row = (numberOf(r, 'r') ?? next + 1) - 1
      next = row + 1
      const line = { height: numberOf(r, 'ht') && numberOf(r, 'ht')! / 0.75, hidden: /^(1|true)$/.test(r.getAttribute('hidden') ?? ''), cells: new Map<number, Cell>() }
      let at = 0
      for (const c of kids(r, 'c')) {
        const col = position(c.getAttribute('r') ?? '')?.col ?? at
        at = col + 1
        const style = styles[numberOf(c, 's') ?? 0] ?? PLAIN
        const [type, raw] = [c.getAttribute('t') ?? 'n', kids(c, 'v')[0]?.textContent ?? null]
        const value: Cell['value'] = type === 'inlineStr' ? plainText(c) : raw === null || (raw === '' && type !== 'str') ? null : type === 's' ? (shared[+raw] ?? '') : type === 'b' ? raw === '1' : type === 'str' || type === 'e' ? raw : type === 'd' ? raw : +raw
        if (value === null && kids(c, 'f').length) uncounted++
        if (value === null && !style.fill && !style.border) continue
        if (++cells > MAX_CELLS) throw new AppError('Isi Excel ini terlalu banyak untuk diubah sekaligus.', `Batasnya ${MAX_CELLS.toLocaleString('id-ID')} sel. Bagi menjadi beberapa file, lalu coba lagi.`)
        line.cells.set(col, { value, text: show(value, style.format, date1904), style: type === 'e' || type === 'b' ? { ...style, align: style.align ?? 'center' } : style })
        // Kolom yang diwarnai sampai ujung lembar tidak ikut memperlebar halaman.
        if (value !== null || (col < 100 && style.border)) [lastRow, lastCol] = [Math.max(lastRow, row), Math.max(lastCol, col)]
      }
      grid.set(row, line)
    }

    const merges = all(doc, 'mergeCell').map((m) => { const [a, b = a] = (m.getAttribute('ref') ?? '').split(':').map(position); return a && b && { a, b } }).filter((m) => !!m)
    for (const { a, b } of merges) if (grid.get(a.row)?.cells.get(a.col)?.value != null) [lastRow, lastCol] = [Math.max(lastRow, Math.min(b.row, a.row + 500)), Math.max(lastCol, Math.min(b.col, a.col + 100))]

    const pics: Sheet['pics'] = []
    for (const drawing of [...links(target.path).values()].filter((l) => l.type.endsWith('/drawing'))) {
      const media = links(drawing.path)
      const drawn = xml(drawing.path)
      for (const anchor of drawn ? kids(drawn.documentElement) : []) {
        if (one(anchor, 'chart')) charts++
        const image = media.get([...(one(anchor, 'blip')?.attributes ?? [])].find((x) => x.localName === 'embed')?.value ?? '')
        const [from, to, ext] = [one(anchor, 'from'), one(anchor, 'to'), kids(anchor, 'ext')[0]]
        if (!image || !from || !parts[image.path]) continue
        const read = (el: Element, k: string) => +(one(el, k)?.textContent ?? 0)
        const spot = (el: Element) => ({ col: read(el, 'col'), row: read(el, 'row'), dx: read(el, 'colOff') / 9525, dy: read(el, 'rowOff') / 9525 })
        const [p, q] = [spot(from), to && spot(to)]
        let [w, h] = [(numberOf(ext, 'cx') ?? 0) / 9525, (numberOf(ext, 'cy') ?? 0) / 9525]
        if (q) {
          for (let c = p.col; c < q.col; c++) w += widths.get(c) ?? usual
          for (let r = p.row; r < q.row; r++) h += grid.get(r)?.height ?? 20
          ;[w, h] = [w + q.dx - p.dx, h + q.dy - p.dy]
        }
        const type = /\.(\w+)$/.exec(image.path)![1].toLowerCase()
        pics.push({ ...p, w, h, data: parts[image.path], mime: `image/${type === 'jpg' ? 'jpeg' : type}` })
        ;[lastRow, lastCol] = [Math.max(lastRow, q?.row ?? p.row), Math.max(lastCol, q ? q.col : p.col)]
      }
    }
    if (lastRow < 0) continue

    // Baris dan kolom tersembunyi dilewati, sama seperti saat dicetak dari Excel.
    const cols = Array.from({ length: lastCol + 1 }, (_, i) => i).filter((i) => (widths.get(i) ?? usual) > 0)
    const rows = Array.from({ length: lastRow + 1 }, (_, i) => i).filter((i) => !grid.get(i)?.hidden)
    const lines: Sheet['rows'] = rows.map((r) => ({ height: grid.get(r)?.height, cells: cols.map((c) => grid.get(r)?.cells.get(c)) }))
    for (const { a, b } of merges) {
      const cs = cols.map((c, i) => (c >= a.col && c <= b.col ? i : -1)).filter((i) => i >= 0)
      const rs = rows.map((r, i) => (r >= a.row && r <= b.row ? i : -1)).filter((i) => i >= 0)
      if (!cs.length || !rs.length) continue
      const main = grid.get(a.row)?.cells.get(a.col) ?? { value: null, text: '', style: PLAIN }
      // Garis tepi sel gabungan tersimpan di sel-sel pinggirnya.
      const [right, below] = [grid.get(a.row)?.cells.get(b.col)?.style.border?.right, grid.get(b.row)?.cells.get(a.col)?.style.border?.bottom]
      for (const r of rs) for (const c of cs) lines[r].cells[c] = { value: null, text: '', style: main.style, covered: true }
      lines[rs[0]].cells[cs[0]] = { ...main, style: right || below ? { ...main.style, border: { ...main.style.border, ...(right && { right }), ...(below && { bottom: below }) } } : main.style, span: [cs.length, rs.length] }
    }
    const place = (list: number[], at: number) => Math.max(0, list.findLastIndex((i) => i <= at))
    sheets.push({
      name: entry.getAttribute('name') ?? 'Lembar', cols: cols.map((c) => widths.get(c) ?? usual), rows: lines,
      pics: pics.map((p) => ({ ...p, col: place(cols, p.col), row: place(rows, p.row) })),
      landscape: one(doc, 'pageSetup')?.getAttribute('orientation') === 'landscape',
    })
  }
  if (!sheets.length) throw new AppError('File Excel ini kosong.', 'Tidak ada lembar yang berisi data.')
  return { sheets, notes: [
    uncounted ? `${uncounted} rumus belum punya hasil hitungan. Buka dan simpan sekali di Excel supaya angkanya ikut.` : '',
    charts ? `${charts} grafik tidak ikut, karena belum didukung.` : '',
    hidden ? `${hidden} lembar tersembunyi dilewati.` : '',
  ].filter(Boolean) }
}
