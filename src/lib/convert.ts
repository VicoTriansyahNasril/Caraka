/* Pilihan format tujuan untuk tiap jenis file, dan konversi yang berjalan di worker. */
import type { Bytes, FileKind, ImageExt, Output } from './files'
import { MIME, baseName, isVideo } from './files'
import type { Block, Doc } from './layout'
import type { Cell, Sheet } from './sheet'

export type Target = 'pdf' | 'docx' | 'xlsx' | 'csv' | 'txt' | ImageExt | 'svg' | 'bmp' | 'mp4' | 'webm' | 'm4a'
export type Quality = 'high' | 'medium' | 'small'
/** `trace`: SVG dari garis vektor. Kosong berarti dipilih otomatis dari jenis gambarnya. */
export type ConvertOptions = { to: Target; quality: Quality; trace?: boolean }
type Progress = (f: number, stage?: string) => void

export const FORMATS: Record<Target, { label: string; hint: string }> = {
  pdf: { label: 'PDF', hint: 'Siap dibagikan' }, docx: { label: 'Word', hint: 'Bisa diedit' }, xlsx: { label: 'Excel', hint: 'Tabel dan angka' }, csv: { label: 'CSV', hint: 'Data saja' }, txt: { label: 'Teks', hint: 'Tanpa format' },
  jpg: { label: 'JPG', hint: 'Diterima di mana saja' }, png: { label: 'PNG', hint: 'Tajam, bisa transparan' }, webp: { label: 'WebP', hint: 'Kecil, untuk web' }, svg: { label: 'SVG', hint: 'Untuk logo dan ikon' }, bmp: { label: 'BMP', hint: 'Program lama' },
  mp4: { label: 'MP4', hint: 'Diterima di mana saja' }, webm: { label: 'WebM', hint: 'Untuk web' }, m4a: { label: 'Audio', hint: 'Suaranya saja' },
}
/** Yang pertama adalah saran. */
const FROM: Record<FileKind, Target[]> = {
  pdf: ['docx', 'xlsx', 'jpg', 'png', 'webp', 'txt'], docx: ['pdf', 'jpg', 'png', 'webp', 'txt'], xlsx: ['pdf', 'docx', 'csv', 'jpg', 'png', 'webp'], csv: ['xlsx', 'pdf', 'docx', 'jpg', 'png', 'webp'],
  jpg: ['png', 'pdf', 'webp', 'svg', 'bmp'], png: ['jpg', 'pdf', 'webp', 'svg', 'bmp'], webp: ['jpg', 'png', 'pdf', 'svg', 'bmp'],
  mp4: ['webm', 'm4a'], mov: ['mp4', 'webm', 'm4a'], webm: ['mp4', 'm4a'], mkv: ['mp4', 'webm', 'm4a'],
}
type Source = { kind: FileKind; from?: unknown }

/** Format yang bisa dituju semua file sekaligus. File HEIC atau SVG sudah dibaca sebagai gambar biasa, jadi JPG dan PNG tetap ditawarkan. */
export function targetsFor(items: Source[]): Target[] {
  const lists = items.map(({ kind, from }): Target[] => (from ? [...new Set<Target>([kind as ImageExt, ...FROM[kind]])] : FROM[kind]))
  return lists.length ? lists[0].filter((t) => lists.every((l) => l.includes(t))) : []
}
export const sourcesFor = (to: Target) => (Object.keys(FROM) as FileKind[]).filter((k) => FROM[k].includes(to))
export const hasQuality = (to: Target, items: Source[]) => /^(jpg|webp|mp4|webm)$/.test(to) || (to === 'png' && items.some((i) => !/^(jpg|png|webp)$/.test(i.kind)))

const IMAGE_QUALITY = { high: 92, medium: 78, small: 58 }
export const PAGE_DPI = { high: 220, medium: 150, small: 96 }
const PAGE_QUALITY = 88

const plain = (blocks: Block[]): string => blocks.map((b) => (b.kind === 'para' ? b.runs.map((r) => r.text).join('') : b.kind === 'table' ? b.rows.map((r) => r.map((c) => plain(c.blocks).replace(/\s*\r?\n\s*/g, ' ')).join('\t')).join('\r\n') : '')).filter(Boolean).join('\r\n')

/** Tabel PDF menjadi sel, paragraf di antaranya menjadi satu sel per baris. */
async function docSheet(doc: Doc): Promise<Sheet> {
  const { tableSheet } = await import('./sheet')
  const line = { width: 1, line: 'solid' as const, color: '808080' }
  const blocks = doc.sections.flatMap((s) => s.blocks)
  const cols: number[] = []
  const rows: Sheet['rows'] = []
  for (const [i, b] of blocks.entries()) {
    if (b.kind === 'pic') continue
    if (b.kind === 'para') {
      const text = plain([b]).trim()
      const look = { bold: b.runs.every((r) => r.bold || !r.text.trim()), size: Math.min(20, Math.round(b.runs[0]?.size ?? 11)) }
      // Baris dan tab di luar tabel tetap menjadi baris dan kolom sendiri.
      if (text) for (const row of tableSheet('', text.split('\n').map((l) => l.trim().split(/\t+/))).rows) rows.push({ cells: row.cells.map((c) => c?.text ? { ...c, style: { ...c.style, ...look, wrap: false } } : undefined) })
      continue
    }
    if (rows.length && blocks[i - 1]?.kind !== 'pic') rows.push({ cells: [] })
    b.cols.forEach((w, c) => { cols[c] = Math.max(cols[c] ?? 56, Math.min(420, w / 0.75)) })
    const texts = b.rows.map((r) => { const list = Array<string>(b.cols.length).fill(''); for (const c of r) list[c.col] = plain(c.blocks); return list })
    const values = tableSheet('', texts).rows
    const start = rows.length
    b.rows.forEach((r, y) => {
      const cells = (rows[start + y] ??= { cells: [] }).cells
      for (const c of r) {
        const first = c.blocks.find((x) => x.kind === 'para')
        const cell: Cell = { ...values[y].cells[c.col]!, style: { ...values[y].cells[c.col]!.style, bold: !!first && first.runs.every((x) => x.bold || !x.text.trim()), fill: c.shade, valign: 'middle', wrap: true, align: first && first.align !== 'left' ? first.align : undefined, border: b.borders ? undefined : { top: line, right: line, bottom: line, left: line } } }
        for (let dy = 0; dy < c.rowspan; dy++) for (let dx = 0; dx < c.colspan; dx++) (rows[start + y + dy] ??= { cells: [] }).cells[c.col + dx] = { value: null, text: '', style: cell.style, covered: true }
        cells[c.col] = c.colspan > 1 || c.rowspan > 1 ? { ...cell, span: [c.colspan, c.rowspan] } : cell
      }
    })
    rows.push({ cells: [] })
  }
  return { name: 'Dokumen', cols: cols.length ? cols : [600], pics: [], rows: rows.map((r) => ({ ...r, cells: Array.from(r.cells) })) }
}

function bmp({ data, width, height }: ImageData): Bytes {
  const row = Math.ceil((width * 3) / 4) * 4
  const out = new Uint8Array(54 + row * height)
  const v = new DataView(out.buffer)
  out.set([0x42, 0x4d])
  for (const [at, n] of [[2, out.length], [10, 54], [14, 40], [18, width], [22, height], [34, row * height], [38, 3780], [42, 3780]]) v.setUint32(at, n, true)
  v.setUint16(26, 1, true)
  v.setUint16(28, 24, true)
  for (let y = 0; y < height; y++) for (let x = 0, p = 54 + (height - 1 - y) * row, q = y * width * 4; x < width; x++, p += 3, q += 4) { out[p] = data[q + 2]; out[p + 1] = data[q + 1]; out[p + 2] = data[q] }
  return out
}

/** Logo dan ikon memakai sedikit warna rata; foto hampir selalu punya ribuan. */
function isFlat({ data }: ImageData) {
  const seen = new Map<number, number>()
  let count = 0
  for (let i = 0; i < data.length; i += 4) { const k = data[i + 3] < 32 ? -1 : ((data[i] >> 3) << 10) | ((data[i + 1] >> 3) << 5) | (data[i + 2] >> 3); seen.set(k, (seen.get(k) ?? 0) + 1); count++ }
  const top = [...seen.values()].sort((a, b) => b - a).slice(0, 12).reduce((a, b) => a + b, 0)
  return top / count > 0.9
}

async function svg(file: File, kind: ImageExt, trace: boolean | undefined): Promise<{ data: Bytes; note: string }> {
  const { decode, toCanvas } = await import('./image')
  const img = await decode(file)
  const [w, h] = [img.width, img.height]
  const small = toCanvas(img, Math.min(1, 1200 / Math.max(w, h)))
  const pixels = small.getContext('2d')!.getImageData(0, 0, small.width, small.height)
  const open = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${small.width} ${small.height}">`
  if (trace ?? isFlat(pixels)) {
    const { default: tracer } = await import('imagetracerjs')
    // Warna yang benar-benar dominan dipakai sebagai palet, supaya warna logo tidak bergeser.
    const drawn = tracer.imagedataToSVG(pixels, { numberofcolors: 24, colorsampling: 2, colorquantcycles: 5, mincolorratio: 0.002, ltres: 0.5, qtres: 0.5, pathomit: 12, rightangleenhance: true, linefilter: true, strokewidth: 0.5, roundcoords: 1, viewbox: true, desc: false })
    return { data: new TextEncoder().encode(drawn.replace(/^<svg[^>]*>/, open)) as Bytes, note: 'Digambar ulang sebagai garis vektor, jadi tetap tajam saat dibesarkan.' }
  }
  const bytes = new Uint8Array(await file.arrayBuffer())
  let text = ''
  for (let i = 0; i < bytes.length; i += 32_766) text += btoa(String.fromCharCode(...bytes.subarray(i, i + 32_766)))
  return { data: new TextEncoder().encode(`${open}<image width="100%" height="100%" href="data:${MIME[kind]};base64,${text}"/></svg>`) as Bytes, note: 'Gambar asli dibungkus dalam SVG, jadi tampilannya sama persis.' }
}

export async function convertFile(file: File, kind: FileKind, o: ConvertOptions, assets: string, progress: Progress): Promise<Output | Output[]> {
  const { to, quality } = o
  const out = (ext: Target | 'wav', data: Bytes, note?: string): Output => ({ name: `${baseName(file.name)}.${ext}`, type: MIME[ext], data, note })
  if (isVideo(kind)) return (await import('./video')).convertVideo(file, to as 'mp4' | 'webm' | 'm4a', quality, progress)
  if (kind === 'pdf') {
    if (to === 'jpg' || to === 'png' || to === 'webp') return (await import('./extra')).pdfToImages(file, assets, to, PAGE_DPI[quality], '', progress)
    const { pdfContent, writeDocx } = await import('./docx')
    const { doc, note } = await pdfContent(file, assets, progress)
    if (to === 'docx') return out('docx', await writeDocx(doc), note)
    if (to === 'txt') return out('txt', new TextEncoder().encode(plain(doc.sections.flatMap((s) => s.blocks))) as Bytes, note)
    const sheet = await docSheet(doc)
    const tables = doc.sections.flatMap((s) => s.blocks).filter((b) => b.kind === 'table').length
    return out('xlsx', (await import('./sheet')).writeXlsx([sheet]), [tables ? `${tables} tabel ditemukan.` : 'Tidak ada tabel yang ditemukan, jadi teksnya ditulis per baris.', note].filter(Boolean).join(' '))
  }
  const image = kind as ImageExt
  // Sudah dalam format tujuan (misalnya HEIC yang baru dibaca sebagai JPG): disalin tanpa menurunkan mutu.
  if (to === kind && quality === 'high') return out(to, new Uint8Array(await file.arrayBuffer()))
  if (to === 'svg') { const { data, note } = await svg(file, image, o.trace); return out('svg', data, note) }
  if (to === 'pdf') return (await import('./pdf')).imagesToPdf([{ file, kind: image }], 'fit', progress)
  const { decode, encode, toCanvas } = await import('./image')
  const img = await decode(file)
  const canvas = toCanvas(img, 1, to === 'jpg' || to === 'bmp' ? '#fff' : undefined)
  progress(0.4)
  const note = canvas.width === img.width ? undefined : `Resolusi menjadi ${canvas.width} x ${canvas.height} karena batas perangkat.`
  if (to === 'bmp') return out('bmp', bmp(canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height)), note)
  return out(to, await encode(canvas, to as ImageExt, IMAGE_QUALITY[quality]), note)
}

export type Sizes = { sizes: Partial<Record<Target, number>>; flat?: boolean }

/** Taksiran ukuran hasil: sebagian kecil gambar benar-benar dikodekan, lalu dikalikan luasnya. */
export async function estimate(file: File, kind: FileKind, targets: Target[], quality: Quality, assets: string): Promise<Sizes> {
  const sizes: Sizes['sizes'] = {}
  if (isVideo(kind)) {
    const { videoSize } = await import('./video')
    for (const to of targets) sizes[to] = await videoSize(file, to as 'mp4' | 'webm' | 'm4a', quality)
    return { sizes }
  }
  const { decode, encode, toCanvas } = await import('./image')
  if (kind === 'pdf') {
    const wanted = targets.filter((t): t is ImageExt => /^(jpg|png|webp)$/.test(t))
    if (!wanted.length || file.size > 60e6) return { sizes }
    const { openPdf } = await import('./pdfOpen')
    const task = await openPdf(file, assets)
    const count = (await task.promise).numPages
    await task.destroy()
    const pages = [...new Set([1, Math.ceil(count / 2), count])]
    await (await import('./extra')).eachPage(file, assets, PAGE_DPI[quality], pages.join(','), async (canvas) => { for (const t of wanted) sizes[t] = (sizes[t] ?? 0) + (await sample(canvas, t, PAGE_QUALITY)) }, () => {})
    for (const t of wanted) sizes[t] = (sizes[t]! / pages.length) * count
    return { sizes }
  }
  const img = await decode(file)
  const canvas = toCanvas(img)
  const area = canvas.width * canvas.height
  const small = toCanvas(img, Math.min(1, 300 / Math.max(img.width, img.height)))
  const flat = isFlat(small.getContext('2d')!.getImageData(0, 0, small.width, small.height))
  for (const to of targets) {
    if (to === kind && quality === 'high') sizes[to] = file.size
    else if (to === 'bmp') sizes[to] = 54 + area * 3
    else if (to === 'pdf') sizes[to] = kind === 'webp' ? (await sample(canvas, 'jpg', 92)) + 900 : file.size + 900
    else if (to === 'svg') { if (!flat) sizes[to] = file.size * 1.334 } else sizes[to] = await sample(canvas, to as ImageExt, IMAGE_QUALITY[quality])
  }
  return { sizes, flat }

  /** 16 petak dari seluruh bagian gambar dijadikan satu contoh kecil. */
  async function sample(canvas: OffscreenCanvas, format: ImageExt, q: number) {
    const [w, h] = [canvas.width, canvas.height]
    const tile = 128
    const solid = format === 'jpg' ? '#fff' : undefined
    if (w * h <= (format === 'jpg' ? 4_500_000 : 700 * 700) || Math.min(w, h) < tile * 4) {
      const s = format === 'jpg' ? 1 : Math.min(1, Math.sqrt(1_000_000 / (w * h)))
      return (await encode(toCanvas(canvas, s, solid), format, q)).length / (s * s)
    }
    const part = new OffscreenCanvas(tile * 4, tile * 4)
    const ctx = part.getContext('2d', { willReadFrequently: true })!
    if (solid) { ctx.fillStyle = solid; ctx.fillRect(0, 0, part.width, part.height) }
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) ctx.drawImage(canvas, Math.round(((w - tile) * (x + 0.5)) / 4), Math.round(((h - tile) * (y + 0.5)) / 4), tile, tile, x * tile, y * tile, tile, tile)
    return ((await encode(part, format, q)).length * w * h) / (part.width * part.height)
  }
}
