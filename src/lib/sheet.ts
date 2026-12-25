/* Lembar kerja: bentuk data bersama untuk Excel dan CSV, format angka, serta penulisan .xlsx dan .csv. */
import { strToU8, zipSync } from 'fflate'
import SSF from 'ssf'
import type { Bytes } from './files'

export type Side = 'top' | 'right' | 'bottom' | 'left'
export type Style = {
  bold?: boolean; italic?: boolean; underline?: boolean; size: number; font: string; color?: string; fill?: string
  align?: 'left' | 'center' | 'right' | 'justify'; valign: 'top' | 'middle' | 'bottom'; wrap?: boolean; indent?: number
  border?: Partial<Record<Side, { width: number; line: 'solid' | 'dashed' | 'dotted' | 'double'; color: string }>>
  format: string
}
export type Cell = { value: string | number | boolean | null; text: string; style: Style; span?: [cols: number, rows: number]; covered?: boolean }
export type Picture = { col: number; row: number; dx: number; dy: number; w: number; h: number; data: Uint8Array; mime: string }
/** Lebar dan tinggi dalam piksel layar (96 per inci). */
export type Sheet = { name: string; cols: number[]; rows: { height?: number; cells: (Cell | undefined)[] }[]; pics: Picture[]; landscape?: boolean }

export const PLAIN: Style = { size: 11, font: 'Calibri', valign: 'bottom', format: 'General' }

const INDONESIAN = /^(id|jv|su|ms)\b|-ID$/i.test(globalThis.navigator?.language ?? '')
const MONTHS: Record<string, string> = { January: 'Januari', February: 'Februari', March: 'Maret', April: 'April', May: 'Mei', June: 'Juni', July: 'Juli', August: 'Agustus', September: 'September', October: 'Oktober', November: 'November', December: 'Desember', Aug: 'Agu', Oct: 'Okt', Dec: 'Des', Monday: 'Senin', Tuesday: 'Selasa', Wednesday: 'Rabu', Thursday: 'Kamis', Friday: 'Jumat', Saturday: 'Sabtu', Sunday: 'Minggu' }

export const isDate = (format: string) => format !== 'General' && SSF.is_date(format)

/** Tampilan sebuah angka seperti di Excel. Format rupiah memakai titik sebagai pemisah ribuan. */
export function show(value: Cell['value'], format: string, date1904 = false, local = INDONESIAN): string {
  if (value === null) return ''
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE'
  if (typeof value === 'string' && (format === 'General' || format === '@')) return value
  const home = local || /Rp|\$-0*(421|3809)\b/i.test(format)
  let text: string
  try { text = SSF.format(home && format === 'm/d/yy' ? 'dd/mm/yyyy' : format, value, { date1904 }) } catch { return String(value) }
  if (typeof value === 'string' || !home) return text
  if (isDate(format)) return text.replace(/[A-Z][a-z]{2,}/g, (m) => MONTHS[m] ?? m)
  return text.replace(/\d[\d.,]*\d/g, (n) => n.replace(/[.,]/g, (c) => (c === '.' ? ',' : '.')))
}

/** Angka hanya dianggap angka bila tidak ada yang hilang: NIK, nomor telepon, dan kode berawalan 0 tetap teks. */
export function toNumber(text: string, decimal: ',' | '.' = '.'): number | null {
  const t = text.trim()
  const group = decimal === ',' ? /^-?\d{1,3}(\.\d{3})+(,\d+)?$/ : /^-?\d{1,3}(,\d{3})+(\.\d+)?$/
  const plain = decimal === ',' ? /^-?(0|[1-9]\d*)(,\d+)?$/ : /^-?(0|[1-9]\d*)(\.\d+)?$/
  if ((!group.test(t) && !plain.test(t)) || t.replace(/\D/g, '').length > 15) return null
  return Number(decimal === ',' ? t.replaceAll('.', '').replace(',', '.') : t.replaceAll(',', ''))
}

export function parseCsv(bytes: Uint8Array): string[][] {
  let text: string
  const wide = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : null
  try { text = new TextDecoder(wide ?? 'utf-8', { fatal: true }).decode(bytes) } catch { text = new TextDecoder('windows-1252').decode(bytes) }
  const named = /^sep=(.)\r?\n/i.exec(text)
  if (named) text = text.slice(named[0].length)
  // Pemisah yang jumlahnya paling konsisten di baris-baris awal; Excel berbahasa Indonesia memakai titik koma.
  const head = text.slice(0, 20_000).replace(/"[^"]*"/g, '').split(/\r?\n/).filter(Boolean).slice(0, 20)
  const score = (d: string) => { const n = head.map((l) => l.split(d).length - 1); return Math.min(...n) * 1000 + n.reduce((a, b) => a + b, 0) }
  const split = named?.[1] ?? [';', '\t', '|', ','].reduce((best, d) => (score(d) > score(best) ? d : best), ',')
  const rows: string[][] = []
  let [row, cell, quoted] = [[] as string[], '', false]
  const endRow = () => { row.push(cell); rows.push(row); [row, cell] = [[], ''] }
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c !== '"') cell += c
      else if (text[i + 1] === '"') { cell += '"'; i++ } else quoted = false
    } else if (c === '"' && !cell) quoted = true
    else if (c === split) { row.push(cell); cell = '' } else if (c === '\n') endRow()
    else if (c !== '\r' || (text[i + 1] !== '\n' && (endRow(), false))) cell += c === '\r' ? '' : c
  }
  if (cell || row.length) endRow()
  while (rows.length && rows.at(-1)!.every((c) => !c.trim())) rows.pop()
  return rows
}

/** Baris teks menjadi lembar dengan judul tebal dan lebar kolom yang pas. */
export function tableSheet(name: string, rows: string[][]): Sheet {
  const count = rows.reduce((n, r) => Math.max(n, r.length), 0)
  // "1.500,25" hanya mungkin angka Indonesia, "1,500.25" hanya mungkin angka Inggris.
  const all = rows.flat().map((t) => split(t).digits)
  const comma = all.filter((t) => /^-?\d{1,3}(\.\d{3})*,\d{1,2}$|^-?\d{1,3}(\.\d{3}){2,}$/.test(t)).length
  const point = all.filter((t) => /^-?\d+\.\d{1,2}$|^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)).length
  const money = rows.some((r) => r.some((t) => /^-?Rp/i.test(t.trim())))
  const decimal = comma > point || (money && !point) ? ',' : '.'
  const header = rows.length > 1 && rows[0].every((t) => t.trim() && toNumber(t, decimal) === null)
  const cols = Array.from({ length: count }, (_, c) => Math.min(420, Math.max(56, rows.slice(0, 500).reduce((n, r) => Math.max(n, (r[c] ?? '').length), 0) * 7.5 + 14)))
  return {
    name, cols, pics: [],
    rows: rows.map((r, i) => ({ cells: Array.from({ length: count }, (_, c) => {
      const text = r[c] ?? ''
      const { digits, prefix, suffix } = split(text)
      const read = toNumber(digits, decimal)
      const value = read !== null && suffix ? Number((read / 100).toPrecision(15)) : read
      const places = new RegExp(`\\${decimal}(\\d+)$`).exec(digits)?.[1].length ?? 0
      const grouped = !!prefix || /\d[.,]\d{3}(?!\d)/.test(digits.slice(0, digits.length - (places ? places + 1 : 0)))
      const format = value === null || (!grouped && !suffix) ? 'General' : `${prefix && `"${prefix}"`}${grouped ? '#,##0' : '0'}${places ? `.${'0'.repeat(places)}` : ''}${suffix}`
      return { value: value ?? (text || null), text, style: { ...PLAIN, format, bold: header && !i, wrap: text.includes('\n') || text.length > 56 } }
    }) })),
  }
}

/** Memisahkan "Rp" dan "%" dari angkanya, supaya nilainya tetap bisa dihitung. */
function split(text: string) {
  const [, minus, prefix, digits, suffix] = /^(-?)(Rp\.? ?)?(-?[\d.,]*\d)(%?)$/i.exec(text.trim()) ?? []
  return digits ? { digits: minus + digits, prefix: prefix ?? '', suffix } : { digits: text.trim(), prefix: '', suffix: '' }
}

const csvDate = (v: number, format: string) => SSF.format(/h/i.test(format) ? (/[dy]/i.test(format) ? 'yyyy-mm-dd hh:mm:ss' : 'hh:mm:ss') : 'yyyy-mm-dd', v)

/** Angka ditulis apa adanya tanpa pemisah ribuan, supaya bisa dibaca program lain. */
export function toCsv(sheet: Sheet): Bytes {
  const quote = (s: string) => (/[",\n\r]|^\s|\s$/.test(s) ? `"${s.replaceAll('"', '""')}"` : s)
  const lines = sheet.rows.map((r) => Array.from({ length: sheet.cols.length }, (_, c) => {
    const cell = r.cells[c]
    if (!cell || cell.covered || cell.value === null) return ''
    return quote(typeof cell.value === 'number' ? (isDate(cell.style.format) ? csvDate(cell.value, cell.style.format) : String(cell.value)) : cell.text)
  }).join(','))
  return new TextEncoder().encode(`\ufeff${lines.join('\r\n')}\r\n`) as Bytes
}

/* ---------- Penulisan .xlsx ---------- */

// eslint-disable-next-line no-control-regex
const esc = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
export const colName = (n: number): string => (n >= 26 ? colName(Math.floor(n / 26) - 1) : '') + String.fromCharCode(65 + (n % 26))
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'

export function sheetNames(names: string[]) {
  const seen = new Set<string>()
  return names.map((raw) => {
    const base = raw.replace(/[[\]*?:/\\]/g, ' ').trim().replace(/^'|'$/g, '').slice(0, 31) || 'Lembar'
    let name = base
    for (let i = 2; seen.has(name.toLowerCase()); i++) name = `${base.slice(0, 27)} (${i})`
    seen.add(name.toLowerCase())
    return name
  })
}

/** Excel menolak seluruh file bila satu kode warna saja tidak sah. */
const argb = (color: string) => { const hex = color.replace('#', ''); return `FF${/^[\da-f]{6}$/i.test(hex) ? hex.toUpperCase() : '000000'}` }

export function writeXlsx(sheets: Sheet[]): Bytes {
  const pool = (first: string[]) => { const list = [...first]; return { list, id: (xml: string) => { const at = list.indexOf(xml); return at < 0 ? list.push(xml) - 1 : at } } }
  const fonts = pool(['<font><sz val="11"/><name val="Calibri"/></font>'])
  const fills = pool(['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'])
  const borders = pool(['<border><left/><right/><top/><bottom/><diagonal/></border>'])
  const formats = pool([])
  const xfs = pool(['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'])
  const known = new Map<string, number>()
  const styleId = (s: Style) => {
    const key = JSON.stringify(s)
    if (!known.has(key)) {
      const font = fonts.id(`<font>${s.bold ? '<b/>' : ''}${s.italic ? '<i/>' : ''}${s.underline ? '<u/>' : ''}<sz val="${s.size}"/>${s.color ? `<color rgb="${argb(s.color)}"/>` : ''}<name val="${esc(s.font)}"/></font>`)
      const fill = s.fill ? fills.id(`<fill><patternFill patternType="solid"><fgColor rgb="${argb(s.fill)}"/></patternFill></fill>`) : 0
      const edge = (side: Side) => { const b = s.border?.[side]; return b ? `<${side} style="${b.line === 'solid' ? (b.width > 1 ? 'medium' : 'thin') : b.line}"><color rgb="${argb(b.color)}"/></${side}>` : `<${side}/>` }
      const border = s.border ? borders.id(`<border>${edge('left')}${edge('right')}${edge('top')}${edge('bottom')}<diagonal/></border>`) : 0
      const format = s.format === 'General' ? 0 : 164 + formats.id(s.format)
      const align = `${s.align ? ` horizontal="${s.align}"` : ''} vertical="${s.valign === 'middle' ? 'center' : s.valign}"${s.wrap ? ' wrapText="1"' : ''}${s.indent ? ` indent="${s.indent}"` : ''}`
      known.set(key, xfs.id(`<xf numFmtId="${format}" fontId="${font}" fillId="${fill}" borderId="${border}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment${align}/></xf>`))
    }
    return known.get(key)!
  }
  const names = sheetNames(sheets.map((s) => s.name))
  const bodies = sheets.map((s) => {
    const merges: string[] = []
    const rows = s.rows.map(({ cells, height }, r) => {
      const xml = cells.map((c, i) => {
        if (!c) return ''
        const at = `${colName(i)}${r + 1}`
        if (c.span) merges.push(`<mergeCell ref="${at}:${colName(i + c.span[0] - 1)}${r + c.span[1]}"/>`)
        const id = styleId(c.style)
        if (c.value === null || c.covered) return `<c r="${at}" s="${id}"/>`
        if (typeof c.value === 'number') return `<c r="${at}" s="${id}"><v>${c.value}</v></c>`
        if (typeof c.value === 'boolean') return `<c r="${at}" s="${id}" t="b"><v>${+c.value}</v></c>`
        return `<c r="${at}" s="${id}" t="inlineStr"><is><t xml:space="preserve">${esc(c.value.slice(0, 32_767))}</t></is></c>`
      }).join('')
      return `<row r="${r + 1}"${height ? ` ht="${(height * 0.75).toFixed(2)}" customHeight="1"` : ''}>${xml}</row>`
    }).join('')
    const cols = s.cols.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${(w / 7).toFixed(2)}" customWidth="1"/>`).join('')
    return `${HEAD}<worksheet xmlns="${MAIN}">${cols && `<cols>${cols}</cols>`}<sheetData>${rows}</sheetData>${merges.length ? `<mergeCells count="${merges.length}">${merges.join('')}</mergeCells>` : ''}</worksheet>`
  })
  const list = (tag: string, { list }: { list: string[] }) => `<${tag} count="${list.length}">${list.join('')}</${tag}>`
  const files: Record<string, string> = {
    '[Content_Types].xml': `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${bodies.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`,
    '_rels/.rels': `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${HEAD}<workbook xmlns="${MAIN}" xmlns:r="${REL}"><sheets>${names.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${bodies.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${bodies.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': `${HEAD}<styleSheet xmlns="${MAIN}">${formats.list.length ? `<numFmts count="${formats.list.length}">${formats.list.map((f, i) => `<numFmt numFmtId="${164 + i}" formatCode="${esc(f)}"/>`).join('')}</numFmts>` : ''}${list('fonts', fonts)}${list('fills', fills)}${list('borders', borders)}<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>${list('cellXfs', xfs)}<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
  }
  bodies.forEach((xml, i) => { files[`xl/worksheets/sheet${i + 1}.xml`] = xml })
  return zipSync(Object.fromEntries(Object.entries(files).map(([name, xml]) => [name, strToU8(xml)])), { level: 6 }) as Bytes
}
