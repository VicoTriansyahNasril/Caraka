/* Konversi Word, Excel, dan CSV. Berjalan di halaman, karena butuh DOM untuk membaca dan menata isinya. */
import { strFromU8, unzipSync } from 'fflate'
import type { Target } from './convert'
import { AppError } from './errors'
import { MIME, type OfficeExt, type Output, baseName } from './files'
import type { Doc, Table } from './layout'
import { type Sheet, type Side, type Style, parseCsv, tableSheet, toCsv, writeXlsx } from './sheet'

type Progress = (f: number, stage?: string) => void

async function readBook(file: File, kind: OfficeExt) {
  if (kind === 'xlsx') return (await import('./xlsxRead')).readXlsx(file)
  const rows = parseCsv(new Uint8Array(await file.arrayBuffer()))
  if (!rows.length) throw new AppError('File CSV ini kosong.', 'Tidak ada baris yang bisa diubah.')
  return { sheets: [tableSheet(baseName(file.name), rows)], notes: [] }
}

/** Ukuran kertas dan skala, supaya semua kolom muat di satu halaman tanpa menjadi terlalu kecil. */
function paper(sheet: Sheet) {
  const [short, long, edge] = [794, 1123, 38]
  const width = sheet.cols.reduce((a, b) => a + b, 0)
  const wide = sheet.landscape || width > (short - 2 * edge) / 0.8
  const room = (wide ? long : short) - 2 * edge
  const scale = Math.max(0.5, Math.min(1, room / width))
  // Tabel yang sangat lebar mendapat kertas lebih besar dengan bentuk A4, bukan huruf yang tidak terbaca.
  const grow = Math.max(1, (width * scale) / room)
  return { width: (wide ? long : short) * grow, height: (wide ? short : long) * grow, edge: edge * grow, scale }
}

/** Font pengganti lebih lebar dari Calibri, jadi ukurannya disesuaikan supaya isi sel tetap muat. */
const fit = (font: string) => (/calibri|carlito|aptos|candara|corbel/i.test(font) ? 0.92 : 1)

let ruler: CanvasRenderingContext2D | undefined
/** Lebar teks satu baris dalam piksel, dengan font yang akan dipakai di hasilnya. */
function textWidth(text: string, s: Style) {
  ruler ??= document.createElement('canvas').getContext('2d')!
  ruler.font = `${s.bold ? '700' : '400'} ${(s.size / 0.75) * fit(s.font)}px Arial, Helvetica, sans-serif`
  return Math.max(...text.split('\n').map((l) => ruler!.measureText(l).width))
}

function drawSheet(host: HTMLElement, sheet: Sheet) {
  const { width, height, edge, scale } = paper(sheet)
  const px = (n: number) => `${n * scale}px`
  const section = Object.assign(document.createElement('section'), { style: `position:relative;box-sizing:border-box;width:${width}px;min-height:${height}px;padding:${edge}px` })
  section.dataset.sheet = '1'
  const table = Object.assign(document.createElement('table'), { style: `table-layout:fixed;border-collapse:collapse;border-spacing:0;width:${px(sheet.cols.reduce((a, b) => a + b, 0))}` })
  const group = table.appendChild(document.createElement('colgroup'))
  for (const w of sheet.cols) group.append(Object.assign(document.createElement('col'), { style: `width:${px(w)}` }))
  const places = new Map<string, HTMLElement>()
  for (const [r, row] of sheet.rows.entries()) {
    const tr = table.insertRow()
    tr.style.height = px(row.height ?? 20)
    for (let c = 0; c < sheet.cols.length; c++) {
      const cell = row.cells[c]
      if (cell?.covered) continue
      const td = tr.insertCell()
      places.set(`${r},${c}`, td)
      td.style.cssText = `padding:0 ${px(2.5)};line-height:1.2;vertical-align:bottom;font-size:${px(14)}`
      if (!cell) continue
      const { style: s, text, value, span } = cell
      if (span) [td.colSpan, td.rowSpan] = span
      const align = s.align ?? (typeof value === 'number' ? 'right' : 'left')
      Object.assign(td.style, {
        fontFamily: s.font, fontSize: px((s.size / 0.75) * fit(s.font)), fontWeight: s.bold ? '700' : '400', fontStyle: s.italic ? 'italic' : 'normal', textDecoration: s.underline ? 'underline' : 'none',
        textAlign: align, verticalAlign: s.valign, color: s.color ? `#${s.color}` : '#000', backgroundColor: s.fill ? `#${s.fill}` : '',
      })
      if (s.indent) td.style[align === 'right' ? 'paddingRight' : 'paddingLeft'] = px(2.5 + s.indent * 9)
      for (const side of ['Top', 'Right', 'Bottom', 'Left'] as const) { const b = s.border?.[side.toLowerCase() as Side]; if (b) td.style[`border${side}`] = `${Math.max(0.5, b.width * scale)}px solid #${b.color}` }
      if (!text) continue
      // Seperti di Excel, teks boleh melewati sel kosong di sebelahnya. Bila sebelahnya berisi, teksnya turun baris, bukan terpotong.
      const beside = row.cells[c + (align === 'right' ? -1 : span?.[0] ?? 1)]
      const spills = typeof value === 'number' || (!s.wrap && !span && !beside?.text && !beside?.covered)
      // Font pengganti sedikit lebih lebar; teks yang hampir muat dikecilkan sedikit, bukan diturunkan.
      const room = sheet.cols.slice(c, c + (span?.[0] ?? 1)).reduce((a, b) => a + b, 0) - 6
      const tight = !s.wrap && !text.includes('\n') ? room / textWidth(text, s) : 0
      if (tight < 1 && tight >= 0.8 && (!spills || typeof value === 'number')) td.style.fontSize = px((s.size / 0.75) * fit(s.font) * tight * 0.98)
      td.style.whiteSpace = spills || tight >= 0.8 ? 'pre' : 'pre-wrap'
      td.style.overflowWrap = 'anywhere'
      td.textContent = text
    }
  }
  section.append(table)
  host.append(section)
  const from = section.getBoundingClientRect()
  for (const p of sheet.pics) {
    const at = places.get(`${p.row},${p.col}`)?.getBoundingClientRect()
    const img = Object.assign(document.createElement('img'), { src: URL.createObjectURL(new Blob([p.data as BlobPart], { type: p.mime })) })
    img.style.cssText = `position:absolute;max-width:none;left:${(at?.left ?? from.left + edge) - from.left + p.dx * scale}px;top:${(at?.top ?? from.top + edge) - from.top + p.dy * scale}px;width:${px(p.w)};height:${px(p.h)}`
    section.append(img)
  }
}

/** Calibri dan sejenisnya sering tidak terpasang, dan tanpa pengganti browser memakai Times. */
function spareFont(host: HTMLElement) {
  const list = [...host.querySelectorAll<HTMLElement>('p, span, td')].map((el) => [el, getComputedStyle(el).fontFamily] as const)
  for (const [el, font] of list) if (!/serif|monospace/.test(font)) el.style.fontFamily = `${font}, ${/times|cambria|georgia|garamond|roman/i.test(font) ? 'serif' : 'Arial, sans-serif'}`
}

const PEEK = { sheets: 5, rows: 100, cols: 30 }
/** Menggambar isi Word, Excel, atau CSV ke `host` untuk pratinjau. Mengembalikan true bila hanya sebagian yang digambar. */
export async function drawOffice(host: HTMLElement, file: Blob, kind: OfficeExt): Promise<boolean> {
  if (kind === 'docx') {
    await (await import('./wordToPdf')).drawWord(host, file)
    spareFont(host)
    return false
  }
  const { sheets } = await readBook(new File([file], `Tabel.${kind}`), kind)
  for (const s of sheets.slice(0, PEEK.sheets)) drawSheet(host, { ...s, cols: s.cols.slice(0, PEEK.cols), rows: s.rows.slice(0, PEEK.rows), pics: s.pics.filter((p) => p.row < PEEK.rows && p.col < PEEK.cols) })
  spareFont(host)
  return sheets.length > PEEK.sheets || sheets.some((s) => s.rows.length > PEEK.rows || s.cols.length > PEEK.cols)
}

function sheetDoc(sheets: Sheet[]): Doc {
  return {
    header: [], footer: [], firstPage: 1, font: 'Calibri', size: 11, line: 1,
    sections: sheets.map((sheet) => {
      const { width, height, edge, scale } = paper(sheet)
      const pt = (n: number) => n * 0.75 * scale
      const table: Table = {
        kind: 'table', top: 0, bottom: 0, indent: 0, cols: sheet.cols.map(pt), borders: 'none',
        rows: sheet.rows.map((r) => {
          let skip = 0
          return sheet.cols.flatMap((_, col) => {
          const c = r.cells[col]
          if (c?.covered || col < skip) return []
          const s = c?.style
          let wide = c?.span?.[0] ?? 1
          // Teks yang di Excel melewati sel kosong mendapat sel yang lebih lebar, supaya tidak terjepit.
          if (c?.text && typeof c.value === 'string' && !s!.wrap && !c.span && (s!.align ?? 'left') === 'left') {
            const need = textWidth(c.text, s!) + 16
            const free = (n: number) => { const next = r.cells[n]; return n < sheet.cols.length && (!next || (!next.text && !next.covered && !next.style.border && !next.style.fill)) }
            for (let have = sheet.cols[col]; have < need && free(col + wide); wide++) have += sheet.cols[col + wide]
          }
          skip = col + wide
          const edges = Object.fromEntries(Object.entries(s?.border ?? {}).map(([side, b]) => [side, b.color]))
          return [{ col, edges, colspan: wide, rowspan: c?.span?.[1] ?? 1, shade: s?.fill, blocks: c?.text ? [{
            kind: 'para' as const, top: 0, bottom: 0, align: s!.align ?? (typeof c.value === 'number' ? 'right' as const : 'left' as const), indent: 0, firstLine: 0, tabs: [],
            runs: [{ text: c.text, size: Math.max(5, Math.round(s!.size * scale * 2) / 2), font: s!.font, bold: !!s!.bold, italic: !!s!.italic, underline: !!s!.underline, color: s!.color }],
          }] : [] }]
          })
        }),
      }
      return { width: width * 0.75, height: height * 0.75, margin: { left: edge * 0.75, right: edge * 0.75, top: edge * 0.75, bottom: edge * 0.75 }, blocks: [table] }
    }),
  }
}

function wordText(file: Uint8Array) {
  const part = unzipSync(file, { filter: (f) => f.name === 'word/document.xml' })['word/document.xml']
  if (!part) throw new AppError('File Word ini tidak bisa dibaca.', 'Pastikan formatnya .docx (bukan .doc lama) dan bisa dibuka di Word.')
  const doc = new DOMParser().parseFromString(strFromU8(part), 'application/xml')
  const line = (p: Element) => [...p.getElementsByTagNameNS('*', '*')].map((e) => (e.localName === 't' ? e.textContent : e.localName === 'tab' && e.parentElement?.localName === 'r' ? '\t' : e.localName === 'br' ? '\n' : '')).join('')
  const walk = (el: Element): string[] => [...el.children].flatMap((k) =>
    k.localName === 'p' ? [line(k)] : k.localName === 'tr' ? [[...k.children].filter((c) => c.localName === 'tc').map((c) => walk(c).join(' ')).join('\t')] : /^(tbl|sdt|sdtContent|body)$/.test(k.localName) ? walk(k) : [])
  return walk(doc.documentElement).join('\r\n')
}

export async function convertOffice(file: File, kind: OfficeExt, to: Target, signal: AbortSignal, progress: Progress): Promise<Output[]> {
  const name = baseName(file.name)
  const output = (ext: 'pdf' | 'docx' | 'xlsx' | 'csv' | 'txt', data: Output['data'], notes: (string | false)[] = [], suffix = ''): Output => ({ name: `${name}${suffix}.${ext}`, type: MIME[ext], data, note: notes.filter(Boolean).join(' ') || undefined })
  progress(0.02, 'Membaca isi dokumen')
  // Beri kesempatan layar tunggu tampil sebelum halaman sibuk.
  await new Promise((done) => setTimeout(done, 30))
  if (kind === 'docx') {
    if (to === 'txt') return [output('txt', new TextEncoder().encode(wordText(new Uint8Array(await file.arrayBuffer()))))]
    return [await (await import('./wordToPdf')).wordToPdf(file, signal, (f) => progress(f, 'Menyusun halaman'))]
  }
  const { sheets, notes } = await readBook(file, kind)
  if (to === 'csv') return sheets.map((s, i) => output('csv', toCsv(s), i ? [] : notes, sheets.length > 1 ? `-${s.name.replace(/[/\\?%*:|"<>]/g, ' ')}` : ''))
  if (to === 'xlsx') return [output('xlsx', writeXlsx(sheets), notes)]
  const cells = sheets.reduce((n, s) => n + s.rows.length * s.cols.length, 0)
  if (cells > 60_000) throw new AppError(`Tabel ini terlalu besar untuk menjadi ${to === 'docx' ? 'Word' : 'halaman'} (${cells.toLocaleString('id-ID')} sel).`, 'Pilih CSV, atau bagi tabelnya menjadi beberapa file.')
  if (to === 'docx') {
    progress(0.3, 'Menyusun tabel')
    return [output('docx', await (await import('./docx')).writeDocx(sheetDoc(sheets)), [...notes, sheets.some((s) => s.pics.length) && 'Gambar di dalam Excel tidak ikut.'])]
  }
  const { htmlToPdf } = await import('./wordToPdf')
  const { data, pages, lost } = await htmlToPdf((host) => sheets.forEach((s) => drawSheet(host, s)), signal, (f) => progress(f, 'Menyusun halaman'))
  if (!data) throw new AppError('File ini kosong.', 'Tidak ada isi yang bisa diubah.')
  return [output('pdf', data, [`${pages} halaman.`, ...notes, lost])]
}
