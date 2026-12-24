import { AlignmentType, Document, Footer, Header, HeadingLevel, ImageRun, LevelFormat, Packer, PageNumber, Paragraph, TabStopType, Table, TableCell, TableLayoutType, TableRow, TextRun, WidthType } from 'docx'
import { AppError } from './errors'
import { type Bytes, type Output, MIME, baseName } from './files'
import { type Align, type Block, type Doc, type List, PAGE, type Para, buildDoc } from './layout'
import { readPdf } from './pdfRead'

const twip = (pt: number) => Math.round(pt * 20)
const ALIGN: Record<Align, (typeof AlignmentType)[keyof typeof AlignmentType]> = {
  left: AlignmentType.LEFT, center: AlignmentType.CENTER, right: AlignmentType.RIGHT, justify: AlignmentType.JUSTIFIED,
}
const HEADING = [HeadingLevel.HEADING_1, HeadingLevel.HEADING_2, HeadingLevel.HEADING_3]

export async function writeDocx(doc: Doc): Promise<Bytes> {
  const lists: List[] = []
  const open = new Map<string, { id: number; next: number }>()

  const paragraph = (p: Para) => {
    let numbering
    if (p.list) {
      // Nomor yang tidak menyambung memulai daftar baru, supaya angkanya sama dengan PDF.
      const key = `${p.list.format}${p.list.suffix}${Math.round(p.indent / 12)}`
      const list = open.get(key)
      const id = list && (p.list.format === 'bullet' || list.next === p.list.start) ? list.id : lists.push(p.list) - 1
      open.set(key, { id, next: p.list.start + 1 })
      numbering = { reference: `daftar-${id}`, level: 0 }
    }
    const indent = { left: twip(p.indent), ...(p.firstLine < 0 ? { hanging: twip(-p.firstLine) } : { firstLine: twip(p.firstLine) }) }
    return new Paragraph({
      alignment: ALIGN[p.align], pageBreakBefore: p.pageBreak, indent, numbering,
      spacing: { before: twip(p.before ?? 0), after: twip(p.after ?? 0), line: p.line && Math.round(p.line * 240) },
      tabStops: p.tabs.map((x) => ({ type: TabStopType.LEFT, position: twip(x) })),
      heading: p.heading && HEADING[p.heading - 1],
      children: p.runs.map((r) => new TextRun({
        children: r.text.split(PAGE).flatMap((t, i) => (i ? [PageNumber.CURRENT, t] : [t])), bold: r.bold, italics: r.italic, underline: r.underline ? {} : undefined, size: Math.round(r.size * 2), font: r.font, color: r.color ?? '000000',
      })),
    })
  }

  const render = (blocks: Block[], maxWidth: number, line?: number): (Paragraph | Table)[] => blocks.flatMap((b): (Paragraph | Table)[] => {
    if (b.kind === 'para') return [paragraph({ ...b, line: b.line ?? line })]
    if (b.kind === 'pic') {
      const s = Math.min(1, maxWidth / b.pic.w)
      // docx memakai piksel 96 dpi.
      const size = { width: Math.round((b.pic.w * s * 96) / 72), height: Math.round((b.pic.h * s * 96) / 72) }
      return [new Paragraph({ alignment: ALIGN[b.align], pageBreakBefore: b.pageBreak, spacing: { before: twip(b.before ?? 0), after: twip(b.after ?? 0), line: 240 }, children: [new ImageRun({ type: b.pic.type, data: b.pic.data, transformation: size })] })]
    }
    const table = new Table({
      layout: TableLayoutType.FIXED, columnWidths: b.cols.map(twip), indent: { size: twip(b.indent), type: WidthType.DXA },
      width: { size: twip(b.cols.reduce((x, y) => x + y, 0)), type: WidthType.DXA },
      rows: b.rows.filter((r) => r.length).map((row, i) => new TableRow({
        cantSplit: true, tableHeader: b.repeatHeader && !i,
        children: row.map((c) => {
          const width = b.cols.slice(c.col, c.col + c.colspan).reduce((x, y) => x + y, 0)
          const children = render(c.blocks, width - 10, 1)
          return new TableCell({ columnSpan: c.colspan, rowSpan: c.rowspan, width: { size: twip(width), type: WidthType.DXA }, margins: { left: 90, right: 90, top: 40, bottom: 40 }, children: children.length ? children : [new Paragraph('')] })
        }),
      })),
    })
    // Word menggabungkan dua tabel yang berurutan bila tidak ada paragraf di antaranya.
    const gap = new Paragraph({ spacing: { before: 0, after: 0, line: 120 }, children: [] })
    return b.pageBreak ? [new Paragraph({ pageBreakBefore: true, spacing: { line: 20 }, children: [] }), table, gap] : [table, gap]
  })

  const bodyWidth = doc.width - doc.margin.left - doc.margin.right
  const children = render(doc.blocks, bodyWidth)
  const [header, footer] = [render(doc.header, bodyWidth), render(doc.footer, bodyWidth)]
  const file = new Document({
    creator: 'Caraka',
    styles: { default: { document: { run: { font: doc.font, size: Math.round(doc.size * 2) }, paragraph: { spacing: { line: Math.round(doc.line * 240) } } } } },
    numbering: { config: lists.map((l, i) => ({
      reference: `daftar-${i}`,
      levels: [{ level: 0, format: LevelFormat[l.format === 'bullet' ? 'BULLET' : l.format === 'decimal' ? 'DECIMAL' : 'LOWER_LETTER'], text: l.format === 'bullet' ? '•' : `%1${l.suffix}`, start: l.start, alignment: AlignmentType.LEFT, style: { run: { font: doc.font, size: Math.round(doc.size * 2) } } }],
    })) },
    sections: [{
      properties: { page: {
        size: { width: twip(doc.width), height: twip(doc.height) },
        margin: { left: twip(doc.margin.left), right: twip(doc.margin.right), top: twip(doc.margin.top), bottom: twip(doc.margin.bottom) },
        pageNumbers: { start: doc.firstPage },
      } },
      headers: header.length ? { default: new Header({ children: header }) } : undefined,
      footers: footer.length ? { default: new Footer({ children: footer }) } : undefined,
      children,
    }],
  })
  return new Uint8Array(await (await Packer.toBlob(file)).arrayBuffer())
}

export async function pdfToDocx(file: File, assets: string, progress: (f: number) => void): Promise<Output> {
  const { pages, slanted, scanned, lost } = await readPdf(file, assets, (f) => progress(f * 0.9))
  if (scanned === pages.length)
    throw new AppError('PDF ini hasil scan, jadi tidak ada teks yang bisa diambil.', 'Isinya berupa foto halaman. Pakai alat Baca teks (OCR) dan pilih hasil Word.')
  if (pages.every((p) => !p.texts.some((t) => t.s.trim()) && !p.pics.length))
    throw new AppError('Tidak ada teks atau gambar yang ditemukan di PDF ini.', 'Isinya mungkin kosong atau seluruhnya berupa bentuk vektor.')
  const notes = [
    scanned && `${scanned} halaman hasil scan dimasukkan sebagai gambar.`,
    lost && `${lost} gambar tidak bisa dibaca dan dilewati.`,
    slanted && `${slanted} teks miring (biasanya watermark) dilewati.`,
  ].filter(Boolean)
  return { name: `${baseName(file.name)}.docx`, type: MIME.docx, data: await writeDocx(buildDoc(pages)), note: notes.join(' ') || undefined }
}
