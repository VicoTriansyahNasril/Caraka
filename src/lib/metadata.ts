import type { Bytes, ImageExt, VideoExt } from './files'

/* Menghapus metadata tanpa mengolah ulang isinya. `gone` menampung bagian yang dibuang, untuk dilaporkan ke pengguna. */

const join = (parts: Uint8Array[]): Bytes => {
  const all = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) all.set(p, at), at += p.length
  return all
}
const tag = (b: Uint8Array, at: number) => String.fromCharCode(...b.subarray(at, at + 4))
const viewOf = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.length)

export function stripJpeg(b: Uint8Array, gone: Uint8Array[] = []) {
  const keep = [b.subarray(0, 2)]
  let i = 2
  while (i + 4 <= b.length && b[i] === 0xff) {
    const marker = b[i + 1]
    if (marker === 0xda) break
    const size = 2 + ((b[i + 2] << 8) | b[i + 3])
    // APP0 (JFIF), APP14 (Adobe), dan profil warna di APP2 dibutuhkan agar warnanya tetap benar. C2PA ada di APP11.
    const app = marker >= 0xe1 && marker <= 0xef && marker !== 0xee && !(marker === 0xe2 && tag(b, i + 4) === 'ICC_')
    ;(app || marker === 0xfe ? gone : keep).push(b.subarray(i, i + size))
    i += size
  }
  // Data setelah akhir gambar (misalnya foto kedua atau video Live Photo) ikut dibuang.
  let end = b.length
  for (let j = i; j < b.length - 1; j++) if (b[j] === 0xff && b[j + 1] === 0xd9) { end = j + 2; break }
  if (end < b.length) gone.push(b.subarray(end))
  return join([...keep, b.subarray(i, end)])
}

// Hanya bagian yang memengaruhi tampilan yang disimpan, jadi jenis metadata baru (seperti caBX milik C2PA) ikut terbuang.
const PNG_KEEP = /^(IHDR|PLTE|IDAT|IEND|tRNS|gAMA|cHRM|sRGB|iCCP|cICP|mDCV|cLLI|sBIT|bKGD|pHYs|acTL|fcTL|fdAT)$/
export function stripPng(b: Uint8Array, gone: Uint8Array[] = []) {
  const keep = [b.subarray(0, 8)]
  const view = viewOf(b)
  let i = 8
  for (let type = ''; type !== 'IEND' && i + 12 <= b.length; ) {
    const size = 12 + view.getUint32(i)
    type = tag(b, i + 4)
    ;(PNG_KEEP.test(type) ? keep : gone).push(b.subarray(i, i + size))
    i += size
  }
  if (i < b.length) gone.push(b.subarray(i))
  return join(keep)
}

const WEBP_KEEP = /^(VP8 |VP8L|VP8X|ALPH|ANIM|ANMF|ICCP)$/
export function stripWebp(b: Uint8Array, gone: Uint8Array[] = []) {
  const keep = [b.slice(0, 12)]
  const view = viewOf(b)
  for (let i = 12; i + 8 <= b.length; ) {
    const size = 8 + view.getUint32(i + 4, true)
    const padded = size + (size & 1)
    const chunk = b.slice(i, i + padded)
    if (tag(b, i) === 'VP8X') chunk[8] &= ~0b1100
    ;(WEBP_KEEP.test(tag(b, i)) ? keep : gone).push(chunk)
    i += padded
  }
  const all = join(keep)
  viewOf(all).setUint32(4, all.length - 8, true)
  return all
}

export const stripImage = (b: Uint8Array, kind: ImageExt, gone: Uint8Array[]) => (kind === 'jpg' ? stripJpeg : kind === 'png' ? stripPng : stripWebp)(b, gone)

/* ---------- Video: metadata dikosongkan di tempat, sehingga posisi gambar dan suara di dalam file tidak bergeser ---------- */

type Atom = { type: string; at: number; body: number; end: number }

function atoms(b: Uint8Array, from: number, to: number) {
  const view = viewOf(b)
  const list: Atom[] = []
  for (let at = from; at + 8 <= to; ) {
    let [size, body] = [view.getUint32(at), at + 8]
    if (size === 1 && at + 16 <= to) [size, body] = [Number(view.getBigUint64(at + 8)), at + 16]
    if (size === 0) size = to - at
    if (size < body - at || at + size > to) break
    list.push({ type: tag(b, at + 4), at, body, end: at + size })
    at += size
  }
  return list
}

/** MP4 dan MOV. Mengembalikan false bila susunannya tidak dikenali. */
export function stripMp4(b: Uint8Array, gone: Uint8Array[] = []): boolean {
  const view = viewOf(b)
  const top = atoms(b, 0, b.length)
  const movie = top.find((a) => a.type === 'moov')
  if (!movie || top.at(-1)!.end !== b.length) return false
  const blank = (a: Atom) => {
    gone.push(b.slice(a.at, a.end))
    b.set([0x66, 0x72, 0x65, 0x65], a.at + 4) // "free": wajib dilewati pemutar video
    b.fill(0, a.body, a.end)
  }
  const child = (a: Atom | undefined, type: string) => a && atoms(b, a.body, a.end).find((x) => x.type === type)
  const clean = (list: Atom[]) => list.filter((a) => /^(udta|meta|uuid|free|skip)$/.test(a.type)).forEach(blank)
  /** Waktu dibuat dan diubah. */
  const timeless = (a?: Atom) => a && b.fill(0, a.body + 4, a.body + (b[a.body] ? 20 : 12))

  /** Trek metadata, misalnya posisi GPS per detik dari kamera aksi: isinya di luar moov ikut dikosongkan. */
  const wipeSamples = (table: Atom) => {
    const [sizes, map, near, far] = ['stsz', 'stsc', 'stco', 'co64'].map((t) => child(table, t))
    const offsets = near ?? far
    if (!sizes || !map || !offsets) return
    const [fixed, total, runs] = [view.getUint32(sizes.body + 4), view.getUint32(sizes.body + 8), view.getUint32(map.body + 4)]
    let [sample, run] = [0, 0]
    for (let c = 0, n = view.getUint32(offsets.body + 4); c < n; c++) {
      while (run + 1 < runs && view.getUint32(map.body + 8 + (run + 1) * 12) <= c + 1) run++
      const from = near ? view.getUint32(near.body + 8 + c * 4) : Number(view.getBigUint64(far!.body + 8 + c * 8))
      let to = from
      for (let k = view.getUint32(map.body + 12 + run * 12); k > 0 && sample < total; k--, sample++) to += fixed || view.getUint32(sizes.body + 12 + sample * 4)
      gone.push(b.slice(from, to))
      b.fill(0, from, to)
    }
  }

  clean(top)
  const parts = atoms(b, movie.body, movie.end)
  timeless(parts.find((a) => a.type === 'mvhd'))
  for (const track of parts.filter((a) => a.type === 'trak')) {
    const media = child(track, 'mdia')
    const handler = child(media, 'hdlr')
    if (handler && tag(b, handler.body + 8) === 'meta' && !top.some((a) => a.type === 'moof')) {
      const table = child(child(media, 'minf'), 'stbl')
      if (table) wipeSamples(table)
      blank(track)
      continue
    }
    timeless(child(track, 'tkhd'))
    timeless(child(media, 'mdhd'))
    clean(atoms(b, track.body, track.end))
  }
  clean(parts)
  return true
}

const EBML = { segment: 0x18538067, info: 0x1549a966, tags: 0x1254c367, files: 0x1941a469, crc: 0xbf, title: 0x7ba9, date: 0x4461, muxer: 0x4d80, writer: 0x5741 }

/** WebM dan MKV. */
export function stripWebm(b: Uint8Array, gone: Uint8Array[] = []): boolean {
  let found = false
  const walk = (at: number, to: number) => {
    while (at + 2 <= to) {
      const idLength = Math.clz32(b[at]) - 23
      const sizeAt = at + idLength
      const sizeLength = Math.clz32(b[sizeAt]) - 23
      if (idLength > 4 || sizeLength > 8 || sizeAt + sizeLength > to) return
      let id = 0
      for (let i = at; i < sizeAt; i++) id = id * 256 + b[i]
      let size = b[sizeAt] & (0xff >> sizeLength)
      let open = size === 0xff >> sizeLength
      for (let i = 1; i < sizeLength; i++) { size = size * 256 + b[sizeAt + i]; open &&= b[sizeAt + i] === 0xff }
      const body = sizeAt + sizeLength
      const end = open ? to : body + size
      if (end > to) return
      if (id === EBML.segment || id === EBML.info) {
        found ||= id === EBML.segment
        walk(body, end)
      } else if (id === EBML.muxer || id === EBML.writer) {
        gone.push(b.slice(body, end))
        b.fill(0, body, end)
      } else if (id === EBML.tags || id === EBML.files || id === EBML.title || id === EBML.date || id === EBML.crc) {
        gone.push(b.slice(at, end))
        const total = end - at
        // Elemen Void dengan panjang total yang sama. Ukurannya ditulis 1 byte, atau 8 byte bila besar.
        const wide = total > 128
        b.fill(0, at, end)
        b[at] = 0xec
        if (wide) { b[at + 1] = 1; viewOf(b).setUint32(at + 5, total - 9) } else b[at + 1] = 0x80 | (total - 2)
      } else if (open) {
        // Rekaman langsung menulis Cluster tanpa ukuran: isinya dibaca berurutan.
        at = body
        continue
      }
      at = end
    }
  }
  walk(0, b.length)
  return found
}

export const stripVideo = (b: Uint8Array, kind: VideoExt, gone: Uint8Array[]) => (kind === 'webm' || kind === 'mkv' ? stripWebm : stripMp4)(b, gone)

/* ---------- Laporan ---------- */

const SIGNS: [string, RegExp][] = [
  ['tanda asal konten (C2PA)', /c2pa|jumbf|jumdc2/],
  ['data pembuatan AI', /[tT]rainedAlgorithmicMedia|AIGC|Steps: \d+|CFG scale|[Nn]egative.?prompt|"prompt"|"workflow"|(tEX|zTX|iTX)t(prompt|workflow|parameters|Dream|invokeai|sd-metadata)|NovelAI|Stable Diffusion|Midjourney|DALL.E|Adobe Firefly|ComfyUI|OpenAI|Made with Google AI/],
  // Dua yang pertama: penunjuk bagian GPS di EXIF (tag 0x8825), dalam dua urutan byte.
  ['lokasi GPS', /\x88\x25\0\x04\0\0\0\x01|\x25\x88\x04\0\x01\0\0\0|\xa9xyz|location\.ISO6709|loci\0|[+-]\d{1,3}\.\d{3,}[+-]\d{1,3}\.\d{3,}|GPSLatitude|GPS5|GPS9/],
]

const LIMIT = 2_000_000
const latin = (b: Uint8Array) => {
  let s = ''
  for (let i = 0; i < Math.min(b.length, LIMIT); i += 8192) s += String.fromCharCode(...b.subarray(i, Math.min(i + 8192, LIMIT)))
  return s
}

/** Apa saja yang ditemukan di bagian yang dibuang, dalam kata-kata untuk pengguna. */
export function describe(gone: Uint8Array[]) {
  const raw = gone.map(latin).join('\n')
  // Tanpa byte nol, teks UTF-16 di EXIF ikut terbaca.
  const plain = raw.replace(/\0/g, '')
  return SIGNS.filter(([, sign]) => sign.test(raw) || sign.test(plain)).map(([name]) => name)
}
