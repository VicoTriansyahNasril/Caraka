import { AppError } from './errors'

export type Bytes = Uint8Array<ArrayBuffer>
export type Output = { name: string; type: string; data: Bytes; note?: string }

export const MIME = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  zip: 'application/zip',
} as const

export type ImageExt = 'jpg' | 'png' | 'webp'
export type Kind = 'pdf' | ImageExt
export type FileKind = Kind | 'docx'

/** Jenis file dibaca dari isinya, karena ekstensi bisa salah. */
export async function sniff(file: Blob): Promise<FileKind | null> {
  const b = new Uint8Array(await file.slice(0, 1024).arrayBuffer())
  const ascii = String.fromCharCode(...b)
  if (b[0] === 0xff && b[1] === 0xd8) return 'jpg'
  if (ascii.startsWith('\x89PNG')) return 'png'
  if (ascii.startsWith('RIFF') && ascii.slice(8, 12) === 'WEBP') return 'webp'
  if (ascii.startsWith('PK\x03\x04') && (/\.docx$/i.test((file as File).name ?? '') || ascii.includes('word/'))) return 'docx'
  return ascii.includes('%PDF-') ? 'pdf' : null
}

/** Foto bawaan iPhone. */
export async function isHeic(file: Blob) {
  const s = String.fromCharCode(...new Uint8Array(await file.slice(4, 12).arrayBuffer()))
  return /^ftyp(hei|hev|mif1|msf1)/.test(s)
}

export const baseName = (name: string) => name.replace(/\.[^.]+$/, '') || 'file'

export function formatSize(bytes: number) {
  if (bytes < 1000) return `${bytes} B`
  const kb = bytes / 1000
  const [n, unit] = kb < 1000 ? [kb, 'KB'] : [kb / 1000, 'MB']
  return `${n.toLocaleString('id-ID', { maximumFractionDigits: n < 100 ? 1 : 0 })} ${unit}`
}

/** "1-3, 5, 8-" menjadi [[0,1,2],[4],[7,...]]. */
export function parseRanges(input: string, total: number): number[][] {
  const parts = input.split(/[,;]/).map((s) => s.trim()).filter(Boolean)
  if (!parts.length) throw new AppError('Halaman belum diisi.', 'Contoh penulisan: 1-3, 5, 8-')
  return parts.map((part) => {
    const m = /^(\d+)(?:\s*(-)\s*(\d*))?$/.exec(part)
    if (!m) throw new AppError(`"${part}" bukan penulisan halaman yang benar.`, 'Contoh penulisan: 1-3, 5, 8-')
    const from = +m[1]
    const to = m[2] ? (m[3] ? +m[3] : total) : from
    if (from < 1 || to > total || from > total)
      throw new AppError(`Halaman "${part}" di luar jangkauan.`, `PDF ini punya ${total} halaman.`)
    if (from > to) throw new AppError(`Urutan "${part}" terbalik.`, `Tulis ${to}-${from}.`)
    return Array.from({ length: to - from + 1 }, (_, i) => from - 1 + i)
  })
}

/** Nama yang sama di dalam satu ZIP akan saling menimpa, jadi diberi nomor. */
export function uniqueNames(names: string[]) {
  const seen = new Set<string>()
  return names.map((name) => {
    let out = name
    for (let i = 2; seen.has(out.toLowerCase()); i++) out = name.replace(/(\.[^.]+)?$/, ` (${i})$1`)
    seen.add(out.toLowerCase())
    return out
  })
}
