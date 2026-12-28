import { PDFDocument, type PDFFont, StandardFonts, rgb } from '@cantoo/pdf-lib'
import { renderAsync } from 'docx-preview'
import { AppError } from './errors'
import { type Output, MIME, baseName } from './files'
import { save } from './pdf'

const FAMILY = { sans: 'Arial, Helvetica, sans-serif', serif: '"Times New Roman", Times, serif', mono: '"Courier New", Courier, monospace' }
const VARIANTS = {
  sans: [StandardFonts.Helvetica, StandardFonts.HelveticaBold, StandardFonts.HelveticaOblique, StandardFonts.HelveticaBoldOblique],
  serif: [StandardFonts.TimesRoman, StandardFonts.TimesRomanBold, StandardFonts.TimesRomanItalic, StandardFonts.TimesRomanBoldItalic],
  mono: [StandardFonts.Courier, StandardFonts.CourierBold, StandardFonts.CourierOblique, StandardFonts.CourierBoldOblique],
}
type Family = keyof typeof FAMILY
type Draw = { top: number; bottom: number; paint: (doc: PDFDocument, page: ReturnType<PDFDocument['addPage']>, y: (top: number) => number) => Promise<void> | void }

const familyOf = (css: string): Family =>
  /courier|mono|consol/i.test(css) ? 'mono' : /times|serif(?<!sans-serif)|georgia|cambria|garamond|book|roman/i.test(css) ? 'serif' : 'sans'
const PT = 0.75

function color(css: string) {
  const [r, g, b, a = 1] = (css.match(/[\d.]+/g) ?? ['0', '0', '0']).map(Number)
  return a ? rgb(r / 255, g / 255, b / 255) : null
}

const roman = (n: number) => [[10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']].reduce((out, [v, r]) => {
  while (n >= +v) [out, n] = [out + r, n - +v]
  return out
}, '')
const letters = (n: number): string => (n > 26 ? letters(Math.floor((n - 1) / 26)) : '') + String.fromCharCode(97 + ((n - 1) % 26))

function numeral(n: number, format: string) {
  const text = /roman/.test(format) ? roman(n) : /alpha|latin/.test(format) ? letters(n) : `${n}`
  return format.startsWith('upper') ? text.toUpperCase() : text
}

/** Nomor dan butir daftar berasal dari penghitung CSS dan tidak ada di teks, jadi dihitung ulang di sini. */
function listMarkers(host: HTMLElement) {
  const count = new Map<string, number>()
  const assign = (css: string) => { for (const [, id, n] of css.matchAll(/([\w-]+) (-?\d+)/g)) count.set(id, +n) }
  const out = new Map<Element, string>()
  for (const el of host.querySelectorAll('section, article, div, p')) {
    const css = getComputedStyle(el)
    assign(css.counterReset)
    assign(css.counterSet)
    if (el.tagName !== 'P') continue
    const before = getComputedStyle(el, '::before')
    for (const [, id, n] of before.counterIncrement.matchAll(/([\w-]+) (-?\d+)/g)) count.set(id, (count.get(id) ?? 0) + +n)
    if (!/^["c]/.test(before.content)) continue
    const text = [...before.content.matchAll(/"((?:[^"\\]|\\.)*)"|counter\(([\w-]+)(?:, ([\w-]+))?\)/g)]
      .map(([, plain, id, format = 'decimal']) => (id ? numeral(count.get(id) ?? 1, format) : plain)).join('')
    // Butir dari font Symbol dan Wingdings memakai kode khusus yang tidak dikenal font biasa.
    out.set(el, text.replace(/\\9 ?|\t/g, '').replace(/[\uf000-\uf0ff●▪■o§]$/, '•').trim())
  }
  return out
}

/**
 * Dokumen dirender browser di area tersembunyi, lalu posisi tiap kata, gambar, dan garisnya digambar ulang ke PDF.
 * Karena itu berjalan di halaman, bukan di worker. `fill` mengisi area itu dengan satu <section> per bagian.
 */
export async function htmlToPdf(fill: (host: HTMLElement) => Promise<void> | void, signal: AbortSignal, progress: (f: number) => void = () => {}) {
  const host = document.createElement('div')
  host.style.cssText = 'position:absolute;left:0;top:0;width:3000px;visibility:hidden;pointer-events:none;color-scheme:light;background:#fff;color:#000'
  host.inert = true
  const clip = document.createElement('div')
  clip.style.cssText = 'position:fixed;inset:0;overflow:hidden;z-index:-1;visibility:hidden'
  clip.append(host)
  document.body.append(clip)
  try {
    await fill(host)
    const doc = await PDFDocument.create()
    const fonts = new Map<string, PDFFont>()
    const fontFor = async (family: Family, bold: boolean, italic: boolean) => {
      const id = VARIANTS[family][+bold + (italic ? 2 : 0)]
      if (!fonts.has(id)) fonts.set(id, await doc.embedFont(id))
      return fonts.get(id)!
    }
    const known = new Set((await fontFor('sans', false, false)).getCharacterSet())
    let missing = 0
    const markers = listMarkers(host)

    const sections = [...host.querySelectorAll<HTMLElement>('section')]
    for (const [n, section] of sections.entries()) {
      // Font disamakan dulu dengan yang dipakai di PDF, supaya ukuran kata yang diukur sama.
      for (const el of [section, ...section.querySelectorAll<HTMLElement>('*')]) el.style.fontFamily = FAMILY[familyOf(getComputedStyle(el).fontFamily)]
      await Promise.all([...section.querySelectorAll('img')].map((i) => i.decode().catch(() => {})))
      const box = section.getBoundingClientRect()
      const style = getComputedStyle(section)
      const [width, height] = [box.width * PT, (parseFloat(style.minHeight) || 1122) * PT]
      const [padTop, padBottom] = [parseFloat(style.paddingTop) * PT, parseFloat(style.paddingBottom) * PT]
      const draws: Draw[] = []
      const rel = (r: DOMRect) => ({ x: (r.left - box.left) * PT, top: (r.top - box.top) * PT, bottom: (r.bottom - box.top) * PT, w: r.width * PT, h: r.height * PT })

      for (const el of section.querySelectorAll<HTMLElement>('td, th, p, img, hr')) {
        const css = getComputedStyle(el)
        const r = rel(el.getBoundingClientRect())
        // Di lembar kerja, satu baris tidak boleh terbelah dua halaman.
        if (section.dataset.sheet && el instanceof HTMLTableCellElement && el.rowSpan === 1) draws.push({ top: r.top, bottom: r.bottom, paint: () => {} })
        if (el instanceof HTMLImageElement) {
          const canvas = Object.assign(document.createElement('canvas'), { width: el.naturalWidth, height: el.naturalHeight })
          if (!canvas.width || !r.w) continue
          canvas.getContext('2d')!.drawImage(el, 0, 0)
          const png = await new Promise<Blob | null>((done) => canvas.toBlob(done, MIME.png))
          if (png) draws.push({ top: r.top, bottom: r.bottom, paint: async (d, page, y) => page.drawImage(await d.embedPng(await png.arrayBuffer()), { x: r.x, y: y(r.bottom), width: r.w, height: r.h }) })
          continue
        }
        const fill = color(css.backgroundColor)
        if (fill && css.backgroundColor !== 'rgba(0, 0, 0, 0)') draws.push({ top: r.top, bottom: r.bottom, paint: (_, page, y) => page.drawRectangle({ x: r.x, y: y(r.bottom), width: r.w, height: r.h, color: fill }) })
        for (const [side, x1, t1, x2, t2] of [['Top', r.x, r.top, r.x + r.w, r.top], ['Bottom', r.x, r.bottom, r.x + r.w, r.bottom], ['Left', r.x, r.top, r.x, r.bottom], ['Right', r.x + r.w, r.top, r.x + r.w, r.bottom]] as const) {
          const thick = parseFloat(css[`border${side}Width`]) * PT
          const line = color(css[`border${side}Color`])
          if (thick && line && css[`border${side}Style`] !== 'none') draws.push({ top: t1, bottom: t2, paint: (_, page, y) => page.drawLine({ start: { x: x1, y: y(t1) }, end: { x: x2, y: y(t2) }, thickness: thick, color: line }) })
        }
        const marker = markers.get(el)
        if (marker) await drawMarker(marker, r, css, el.querySelector('span'))
      }

      async function drawMarker(text: string, r: ReturnType<typeof rel>, css: CSSStyleDeclaration, first: Element | null) {
        // Ukuran dan garis dasar mengikuti teks pertama di butir itu.
        const run = first ? getComputedStyle(first) : css
        const line = first ? rel(first.getClientRects()[0] ?? first.getBoundingClientRect()) : r
        const font = await fontFor(familyOf(run.fontFamily), +css.fontWeight >= 600, false)
        const size = parseFloat(run.fontSize) * PT
        const indent = parseFloat(css.textIndent) * PT + parseFloat(css.paddingLeft) * PT
        draws.push({ top: line.top, bottom: line.bottom, paint: (_, page, y) => page.drawText(text, { x: r.x + indent, y: y(line.top + line.h / 2 + size * 0.34), size, font }) })
      }

      const walker = document.createTreeWalker(section, NodeFilter.SHOW_TEXT)
      const range = document.createRange()
      while (walker.nextNode()) {
        const node = walker.currentNode as Text
        const css = getComputedStyle(node.parentElement!)
        if (css.display === 'none' || node.parentElement!.closest('style')) continue
        const font = await fontFor(familyOf(css.fontFamily), +css.fontWeight >= 600, css.fontStyle === 'italic')
        const ink = color(css.color) ?? rgb(0, 0, 0)
        const underline = (css.textDecorationLine + (node.parentElement!.closest('u') ? 'underline' : '')).includes('underline')
        if (underline && node.data.trim()) {
          range.selectNodeContents(node)
          for (const rect of range.getClientRects()) {
            const r = rel(rect)
            const at = r.top + r.h / 2 + parseFloat(css.fontSize) * PT * 0.46
            if (r.w) draws.push({ top: r.top, bottom: r.bottom, paint: (_, page, y) => page.drawLine({ start: { x: r.x, y: y(at) }, end: { x: r.x + r.w, y: y(at) }, thickness: 0.6, color: ink }) })
          }
        }
        for (const m of node.data.matchAll(/\S+/g)) {
          range.setStart(node, m.index)
          range.setEnd(node, m.index + m[0].length)
          const r = rel(range.getBoundingClientRect())
          if (!r.w) continue
          const raw = css.textTransform === 'uppercase' ? m[0].toUpperCase() : m[0]
          const text = [...raw].map((c) => (known.has(c.codePointAt(0)!) ? c : (missing++, '?'))).join('')
          const css_size = parseFloat(css.fontSize) * PT
          const size = css_size * Math.min(1.05, r.w / font.widthOfTextAtSize(text, css_size))
          const base = r.top + r.h / 2 + css_size * 0.34
          draws.push({ top: r.top, bottom: r.bottom, paint: (_, page, y) => page.drawText(text, { x: r.x, y: y(base), size, font, color: ink }) })
        }
      }

      // Browser tidak memotong halaman, jadi dipotong di sini: halaman baru dimulai dari baris pertama yang tidak muat.
      const room = height - padTop - padBottom
      let start = 0
      const breaks = [0]
      for (const d of [...draws].sort((a, b) => a.top - b.top))
        if (d.bottom - d.top < room && d.bottom > start + padTop + room + 1) breaks.push((start = d.top - padTop))
      for (const [i, from] of breaks.entries()) {
        signal.throwIfAborted()
        const page = doc.addPage([width, height])
        const until = breaks[i + 1] === undefined ? Infinity : breaks[i + 1] + padTop
        const top = i ? from + padTop : -Infinity
        // Garis tepat di batas halaman digambar di keduanya, sebagai penutup dan pembuka tabel.
        for (const d of draws) if ((d.top >= top - 0.5 && d.top < until - 0.5) || (d.top === d.bottom && d.top > top && Math.abs(d.top - until) <= 0.5)) await d.paint(doc, page, (at) => height - (at - from))
        // Memberi giliran ke layar, supaya bar kemajuan dan tombol Batal tetap hidup.
        await new Promise((done) => setTimeout(done))
        progress((n + (i + 1) / breaks.length) / sections.length)
      }
    }
    return { data: doc.getPageCount() ? await save(doc) : null, pages: doc.getPageCount(), lost: missing ? `${missing} karakter khusus diganti dengan tanda tanya.` : '' }
  } finally {
    clip.remove()
  }
}

const WORD = { renderAltChunks: false, useBase64URL: true, renderChanges: false, renderComments: false }

/** Pratinjau Word. Gaya di `:root` tidak berlaku di shadow DOM, jadi memakai pembungkus. */
export async function drawWord(host: HTMLElement, file: Blob) {
  await renderAsync(file, host, undefined, { ...WORD, inWrapper: true })
  host.append(Object.assign(document.createElement('style'), { textContent: '.docx-wrapper{background:none!important;padding:0!important}.docx-wrapper>section.docx{box-shadow:none!important;margin-bottom:12px!important}' }))
}

export async function wordToPdf(file: File, signal: AbortSignal, progress?: (f: number) => void): Promise<Output> {
  const { data, lost } = await htmlToPdf((host) => renderAsync(file, host, undefined, { ...WORD, inWrapper: false }).then(() => {}, () => {
    throw new AppError('File Word ini tidak bisa dibaca.', 'Pastikan formatnya .docx (bukan .doc lama) dan bisa dibuka di Word.')
  }), signal, progress)
  if (!data) throw new AppError('Dokumen Word ini kosong.', 'Tidak ada halaman yang bisa diubah menjadi PDF.')
  return { name: `${baseName(file.name)}.pdf`, type: MIME.pdf, data, note: ['Tata letak bisa sedikit berbeda dari Microsoft Word.', lost].filter(Boolean).join(' ') }
}
