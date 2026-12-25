/**
 * Menyusun ulang struktur dokumen dari posisi huruf, gambar, dan garis di halaman PDF.
 * Murni tanpa DOM atau pdf.js. Titik (0,0) di kiri atas, satuan pt.
 */
export type Txt = { s: string; x: number; y: number; w: number; size: number; font: string; bold: boolean; italic: boolean; color?: string; bg?: string; band?: boolean }
export type Pic = { x: number; y: number; w: number; h: number; data: Uint8Array; type: 'jpg' | 'png' }
export type Rule = { x1: number; y1: number; x2: number; y2: number }
/** Kotak berwarna di belakang isi, urut dari yang pertama dicat. */
export type Fill = Rule & { color: string }
export type PageData = { width: number; height: number; texts: Txt[]; pics: Pic[]; rules: Rule[]; fills?: Fill[] }

export type Run = { text: string; size: number; font: string; bold: boolean; italic: boolean; underline: boolean; color?: string; bg?: string }
export type Align = 'left' | 'center' | 'right' | 'justify'
/** Letak di halaman PDF, dipakai menghitung jarak: garis dasar baris pertama/terakhir untuk paragraf, tepi untuk lainnya. */
type Spot = { top: number; bottom: number; before?: number; after?: number; pageBreak?: boolean }
export type List = { marker: string; format: 'bullet' | 'decimal' | 'lowerLetter'; suffix: string; start: number }
/** `line`: kelipatan spasi baris Word (1, 1,15, 1,5, ...); kosong berarti ikut dokumen. */
export type Para = Spot & { kind: 'para'; runs: Run[]; align: Align; indent: number; firstLine: number; tabs: number[]; line?: number; list?: List; heading?: 1 | 2 | 3; shade?: string }
export type Picture = Spot & { kind: 'pic'; pic: Pic; align: Align }
/** `edges`: warna garis tiap sisi. Kosong berarti mengikuti garis tabelnya. */
export type Cell = { col: number; colspan: number; rowspan: number; blocks: Block[]; shade?: string; edges?: Partial<Record<'top' | 'right' | 'bottom' | 'left', string>> }
export type Table = Spot & { kind: 'table'; indent: number; cols: number[]; rows: Cell[][]; repeatHeader?: boolean; borders?: 'none' | 'rows' }
export type Block = Para | Picture | Table

type Area = { left: number; right: number }
type Line = { items: Txt[]; x: number; right: number; y: number; size: number; newline?: boolean }
type Grid = { xs: number[]; ys: number[]; h: Rule[]; v: Rule[] }

const BULLET = /^[•◦▪▫●○■□‣∙·➢➤✓✔\uf0b7\uf0a7\uf0d8]\s*/
const NUMBERED = /^(\d{1,3}|[a-z])([.)])\s+/
/** Penanda nomor halaman di header/footer. */
export const PAGE = '\u0001'
/** Spasi tunggal Word kira-kira 1,15 kali ukuran huruf. */
const SINGLE = 1.15
const near = (a: number, b: number, tol: number) => Math.abs(a - b) <= tol
const lineText = (l: Line) => toRuns([l], []).map((r) => r.text).join('')
const isTab = (l: Line, i: number) => i > 0 && l.items[i].x - (l.items[i - 1].x + l.items[i - 1].w) > l.items[i].size * 1.4
const tabStops = (l: Line) => l.items.filter((_, i) => isTab(l, i)).map((t) => t.x)

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[sorted.length >> 1] ?? 0
}

function cluster(values: number[], tol = 3) {
  const out: number[] = []
  for (const v of [...values].sort((a, b) => a - b)) if (!out.length || v - out.at(-1)! > tol) out.push(v)
  return out
}

/* ---------- Tabel bergaris ---------- */

export function findGrids(rules: Rule[]): Grid[] {
  const horizontal = (r: Rule) => Math.abs(r.x2 - r.x1) >= Math.abs(r.y2 - r.y1)
  // Banyak pembuat PDF memecah satu garis per sel; potongan segaris disambung lagi.
  const join = (list: Rule[], along: 'x' | 'y') => {
    const [a1, a2, c] = along === 'x' ? (['x1', 'x2', 'y1'] as const) : (['y1', 'y2', 'x1'] as const)
    const out: Rule[] = []
    for (const r of [...list].sort((p, q) => p[a1] - q[a1])) {
      const hit = out.find((o) => near(o[c], r[c], 1.5) && r[a1] <= o[a2] + 2.5)
      if (hit) hit[a2] = Math.max(hit[a2], r[a2])
      else out.push({ ...r })
    }
    return out.filter((r) => r[a2] - r[a1] > 6)
  }
  const h = join(rules.filter(horizontal), 'x')
  const v = join(rules.filter((r) => !horizontal(r)), 'y')

  const all = [...h.map((r) => ({ r, h: true })), ...v.map((r) => ({ r, h: false }))]
  const parent = all.map((_, i) => i)
  const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i])))
  for (let i = 0; i < h.length; i++)
    for (let j = 0; j < v.length; j++) {
      const [a, b] = [h[i], v[j]]
      if (b.x1 >= a.x1 - 3 && b.x1 <= a.x2 + 3 && a.y1 >= b.y1 - 3 && a.y1 <= b.y2 + 3) parent[root(i)] = root(h.length + j)
    }
  const groups = new Map<number, Grid>()
  all.forEach(({ r, h: isH }, i) => {
    const g = groups.get(root(i)) ?? { xs: [], ys: [], h: [], v: [] }
    groups.set(root(i), g)
    ;(isH ? g.h : g.v).push(r)
  })
  return [...groups.values()]
    .map((g) => ({ ...g, xs: cluster(g.v.map((r) => r.x1)), ys: cluster(g.h.map((r) => r.y1)) }))
    .filter((g) => g.xs.length > 1 && g.ys.length > 1 && (g.xs.length - 1) * (g.ys.length - 1) > 1)
}

/** Warna latar sebuah sel: kotak terakhir yang menutupi sebagian besar luasnya. */
function shadeOf(cell: Rule, fills: Fill[] = []) {
  const share = (f: Fill) => Math.max(0, Math.min(f.x2, cell.x2) - Math.max(f.x1, cell.x1)) * Math.max(0, Math.min(f.y2, cell.y2) - Math.max(f.y1, cell.y1))
  const color = fills.findLast((f) => share(f) > (cell.x2 - cell.x1) * (cell.y2 - cell.y1) * 0.7)?.color
  return color === '#ffffff' ? undefined : color
}

function buildTable(g: Grid, texts: Txt[], pics: Pic[], page: PageData): Table {
  const [nc, nr] = [g.xs.length - 1, g.ys.length - 1]
  const mid = (list: number[], i: number) => (list[i] + list[i + 1]) / 2
  const wallRight = (r: number, c: number) => g.v.some((l) => near(l.x1, g.xs[c + 1], 3) && l.y1 <= mid(g.ys, r) && l.y2 >= mid(g.ys, r))
  const wallBelow = (r: number, c: number) => g.h.some((l) => near(l.y1, g.ys[r + 1], 3) && l.x1 <= mid(g.xs, c) && l.x2 >= mid(g.xs, c))
  const used = Array.from({ length: nr }, () => Array<boolean>(nc).fill(false))
  const rows: Cell[][] = []
  for (let r = 0; r < nr; r++) {
    const row: Cell[] = []
    for (let c = 0; c < nc; c++) {
      if (used[r][c]) continue
      let [cs, rs] = [1, 1]
      while (c + cs < nc && !used[r][c + cs] && !wallRight(r, c + cs - 1)) cs++
      while (r + rs < nr && !wallBelow(r + rs - 1, c)) rs++
      for (let i = 0; i < rs; i++) for (let j = 0; j < cs; j++) used[r + i][c + j] = true
      const [left, right, top, bottom] = [g.xs[c], g.xs[c + cs], g.ys[r], g.ys[r + rs]]
      const inside = (x: number, y: number) => x >= left && x < right && y >= top && y < bottom
      row.push({
        col: c, colspan: cs, rowspan: rs, shade: shadeOf({ x1: left, y1: top, x2: right, y2: bottom }, page.fills),
        blocks: flow(texts.filter((t) => inside(t.x + t.w / 2, t.y - t.size * 0.3)), pics.filter((p) => inside(p.x + p.w / 2, p.y + p.h / 2)),
          page.rules, { left: left + 5, right: right - 5 }, page, true),
      })
    }
    rows.push(row)
  }
  return { kind: 'table', top: g.ys[0], bottom: g.ys[nr], indent: g.xs[0], cols: g.xs.slice(1).map((x, i) => x - g.xs[i]), rows }
}

/* ---------- Baris, kolom, paragraf ---------- */

/** Potongan teks sebaris disatukan; celah lebar memisahkannya menjadi segmen. */
export function toSegments(texts: Txt[]): Line[] {
  const rows: Txt[][] = []
  for (const t of [...texts].sort((a, b) => a.y - b.y || a.x - b.x)) {
    const row = rows.at(-1)
    if (row && near(row[0].y, t.y, Math.min(row[0].size, t.size) * 0.4)) row.push(t)
    else rows.push([t])
  }
  return rows.flatMap((row) => {
    const out: Line[] = []
    for (const t of row.sort((a, b) => a.x - b.x)) {
      const last = out.at(-1)
      if (last && t.x - last.right < Math.max(last.size, t.size) * 1.4) {
        last.items.push(t)
        last.right = Math.max(last.right, t.x + t.w)
        last.size = Math.max(last.size, t.size)
      } else out.push({ items: [t], x: t.x, right: t.x + t.w, y: t.y, size: t.size })
    }
    return out
  })
}

/** Mencari celah tegak yang memisahkan dua kolom prosa (bukan pasangan label dan nilai). */
function splitColumns(segs: Line[], area: Area): { above: Line[]; left: Line[]; right: Line[]; below: Line[]; gutter: number } | null {
  const width = area.right - area.left
  const starts = cluster(segs.map((s) => s.x).filter((x) => x > area.left + width * 0.25 && x < area.left + width * 0.75), 4)
  for (const x of starts) {
    const gutter = x - 4
    const crossing = (s: Line) => s.x < gutter && s.right > gutter
    // Ambil rentang tegak terpanjang yang tidak dilintasi baris mana pun.
    let best: Line[] = []
    let current: Line[] = []
    for (const s of segs) {
      if (crossing(s)) current = []
      else current = [...current, s]
      if (current.length > best.length) best = current
    }
    const left = best.filter((s) => s.right <= gutter)
    const right = best.filter((s) => s.x >= gutter)
    const full = (list: Line[], from: number, to: number) => list.length >= 4 && median(list.map((s) => s.right - s.x)) > (to - from) * 0.6
    if (full(left, area.left, gutter) && full(right, x, area.right)) {
      const [first, last] = [segs.indexOf(best[0]), segs.indexOf(best.at(-1)!)]
      return { above: segs.slice(0, first), left, right, below: segs.slice(last + 1), gutter }
    }
  }
  return null
}

const under = (r: Rule, t: Txt) => near(r.y1, r.y2, 1) && r.y1 > t.y && r.y1 < t.y + t.size * 0.3

/** Memotong teks di batas kata yang terdekat dengan posisi yang diminta. */
export function cutAt(t: Txt, marks: number[]): Txt[] {
  // Lebar tiap huruf tidak diketahui, jadi ditaksir dari bentuknya lalu disesuaikan dengan lebar potongan.
  const chars = [...t.s]
  const steps = [0]
  for (const c of chars) steps.push(steps.at(-1)! + (/[iljtfrI.,:;'|()\s]/.test(c) ? 0.5 : /[mwMW]/.test(c) ? 1.5 : /[A-Z]/.test(c) ? 1.25 : 1))
  const x = steps.map((v) => t.x + (v / steps.at(-1)!) * t.w)
  const word = (c: string) => /[\p{L}\p{N}]/u.test(c)
  const edges = x.map((_, i) => i).filter((i) => !i || i === chars.length || word(chars[i - 1]) !== word(chars[i]))
  const nearest = (at: number) => edges.reduce((a, b) => (Math.abs(x[b] - at) < Math.abs(x[a] - at) ? b : a))
  const cuts = [...new Set([0, ...marks.map(nearest), chars.length])].sort((a, b) => a - b)
  return cuts.slice(1).map((to, i) => ({ ...t, s: chars.slice(cuts[i], to).join(''), x: x[cuts[i]], w: x[to] - x[cuts[i]] }))
}

/** Menandai teks yang berada di atas kotak berwarna. Latar seukuran halaman diabaikan. */
function tintTexts(page: PageData): Txt[] {
  const fills = (page.fills ?? []).filter((f) => (f.x2 - f.x1) * (f.y2 - f.y1) < page.width * page.height * 0.6)
  if (!fills.length) return page.texts
  return page.texts.flatMap((t) => {
    const y = t.y - t.size * 0.3
    const behind = fills.filter((f) => f.y1 <= y && f.y2 >= y && f.x2 > t.x && f.x1 < t.x + t.w)
    const edges = behind.filter((f) => f.y2 - f.y1 < t.size * 2.5).flatMap((f) => [f.x1, f.x2]).filter((x) => x > t.x + 2 && x < t.x + t.w - 2)
    return (edges.length ? cutAt(t, edges) : [t]).map((p) => {
      const under = behind.findLast((f) => f.x1 <= p.x + p.w / 2 && f.x2 >= p.x + p.w / 2)
      return under && under.color !== '#ffffff' ? { ...p, bg: under.color, band: under.x2 - under.x1 > p.w + p.size * 2 } : p
    })
  })
}

/** pdf.js menyatukan teks sehuruf menjadi satu potongan; potongan yang hanya sebagian bergaris bawah dipecah di batas kata. */
export function splitUnderlined(texts: Txt[], rules: Rule[]): Txt[] {
  return texts.flatMap((t) => {
    const lines: Rule[] = []
    for (const r of rules.filter((r) => under(r, t) && r.x2 > t.x + 1 && r.x1 < t.x + t.w - 1).sort((a, b) => a.x1 - b.x1)) {
      const last = lines.at(-1)
      if (last && r.x1 - last.x2 < t.size * 0.6) last.x2 = Math.max(last.x2, r.x2)
      else lines.push({ ...r })
    }
    if (!lines.length || (lines[0].x1 < t.x + 2 && lines[0].x2 > t.x + t.w - 2)) return [t]
    return cutAt(t, lines.flatMap((r) => [r.x1, r.x2]))
  })
}

function toRuns(lines: Line[], rules: Rule[]): Run[] {
  const runs: Run[] = []
  const push = (text: string, t: Txt, underline: boolean) => {
    const last = runs.at(-1)
    if (last && (!t.s.trim() || (last.size === t.size && last.font === t.font && last.bold === t.bold && last.italic === t.italic && last.underline === underline && last.color === t.color && last.bg === t.bg))) last.text += text
    else {
      // Spasi pemisah ikut potongan yang tidak bergaris bawah.
      if (last && !last.underline && text.startsWith(' ')) [last.text, text] = [last.text + ' ', text.slice(1)]
      runs.push({ text, size: t.size, font: t.font, bold: t.bold, italic: t.italic, underline, color: t.color, bg: t.bg })
    }
  }
  lines.forEach((line, i) => {
    line.items.forEach((t, j) => {
      const prev = line.items[j - 1]
      // Garis bawah sering terputus di ekor huruf (g, j, p), jadi yang dihitung panjang totalnya.
      const covered = rules.reduce((sum, r) => under(r, t) && r.x1 >= line.x - 3 && r.x2 <= line.right + 3
        ? sum + Math.max(0, Math.min(r.x2, t.x + t.w) - Math.max(r.x1, t.x)) : sum, 0)
      const underline = t.w > 0 && covered > t.w * 0.6
      let text = t.s
      if (prev) {
        const gap = t.x - (prev.x + prev.w)
        if (isTab(line, j)) text = '\t' + text
        else if (gap > t.size * 0.18 && !/\s$/.test(prev.s) && !/^\s/.test(t.s)) text = ' ' + text
      } else if (i) {
        const last = runs.at(-1)
        if (line.newline) text = '\n' + text
        else if (last?.text.endsWith('\u00ad')) last.text = last.text.slice(0, -1)
        else if (last && !/[\s-]$/.test(last.text)) text = ' ' + text
      }
      push(text, t, underline)
    })
  })
  if (runs.length) {
    runs[0].text = runs[0].text.trimStart()
    runs.at(-1)!.text = runs.at(-1)!.text.trimEnd()
  }
  runs.forEach((r, i) => {
    const next = runs[i + 1]
    if (next && (r.underline || r.bg) && !next.underline && !next.bg && r.text.endsWith(' ')) [r.text, next.text] = [r.text.trimEnd(), ' ' + next.text]
  })
  return runs.map((r) => ({ ...r, text: r.text.replace(/ {2,}/g, ' ') })).filter((r) => r.text)
}

function alignOf(lines: Line[], area: Area, justified: boolean): Align {
  if (lines.some((l) => tabStops(l).length)) return 'left'
  const width = area.right - area.left
  const tol = Math.max(3, width * 0.015)
  const centered = lines.every((l) => near((l.x + l.right) / 2, (area.left + area.right) / 2, tol * 1.5))
  if (centered && lines.some((l) => l.x > area.left + tol * 2)) return 'center'
  if (lines.every((l) => near(l.right, area.right, tol) && l.x > area.left + width * 0.2)) return 'right'
  const body = lines.slice(0, -1)
  return body.length > (justified ? 0 : 1) && body.every((l) => near(l.right, area.right, 2.5)) ? 'justify' : 'left'
}

function toParas(lines: Line[], area: Area, rules: Rule[]): Para[] {
  const gaps = lines.slice(1).map((l, i) => l.y - lines[i].y).filter((g) => g > 0)
  const leading = median(gaps.filter((g) => g < 40)) || 14
  const justified = lines.filter((l) => near(l.right, area.right, 1)).length > lines.length * 0.4
  const groups: Line[][] = []
  for (const line of lines) {
    const group = groups.at(-1)
    const prev = group?.at(-1)
    const marker = BULLET.test(lineText(line)) || NUMBERED.test(lineText(line))
    // Kata pertama baris ini mestinya muat di akhir baris sebelumnya: berarti paragraf memang sudah selesai.
    const firstWord = line.items[0].s.trim().split(/\s/)[0].length * line.size * 0.5
    const centeredPair = prev && near((prev.x + prev.right) / 2, (line.x + line.right) / 2, 3) && prev.x > area.left + 12
    const endedEarly = prev && !centeredPair && area.right - prev.right > firstWord + prev.size * 1.5
    // Lanjutan nilai pada baris "label : nilai" menjorok ke posisi tab.
    const value = group && !tabStops(line).length ? tabStops(group[0]).at(-1) : undefined
    const continues = value !== undefined && line.x > value - 3 && line.x < value + 15 && line.y - prev!.y < prev!.size * 2.2
    const joins = prev && !marker && (continues || !tabStops(line).length && !tabStops(prev).length && !endedEarly
      && near(prev.size, line.size, 0.6) && line.y - prev.y <= Math.max(leading, prev.size * 1.2) * 1.35
      && (centeredPair || near(line.x, group!.length > 1 ? prev.x : Math.min(prev.x, line.x), 3) || (group!.length === 1 && near(line.x, prev.x, 40)))
      && !(group!.length > 1 && line.x > prev.x + 6 && !centeredPair))
    // Baris rata tengah yang sengaja dipotong (judul, kop surat) tetap satu paragraf dengan ganti baris.
    if (joins && centeredPair && area.right - area.left - (prev.right - prev.x) > firstWord + prev.size * 1.5) line.newline = true
    if (joins) group!.push(line)
    else groups.push([line])
  }
  return groups.map((group) => {
    const natural = alignOf(group, area, justified)
    if (natural !== 'center') for (const l of group) delete l.newline
    const runs = toRuns(group, rules)
    const text = runs.map((r) => r.text).join('')
    const [first, last] = [group[0], group.at(-1)!]
    const numbered = NUMBERED.exec(text)
    const marker = (BULLET.exec(text) ?? numbered)?.[0]
    let left = group.length > 1 ? Math.min(...group.slice(1).map((l) => l.x)) : first.x
    let list: List | undefined
    if (marker && text.length > marker.length) {
      const id = numbered?.[1] ?? ''
      list = numbered ? { marker, format: /\d/.test(id) ? 'decimal' : 'lowerLetter', suffix: numbered[2], start: /\d/.test(id) ? +id : id.charCodeAt(0) - 96 }
        : { marker, format: 'bullet', suffix: '', start: 1 }
      if (group.length < 2 || left <= first.x + 2) {
        // Penanda bisa berupa potongan teks sendiri, atau menyatu dengan kata pertamanya.
        const [head, next] = first.items.filter((t) => t.s.trim())
        const own = head.s.trim().length <= marker.trim().length
        left = own && next ? next.x : head.x + (head.w * marker.length) / head.s.length
      }
      let cut = marker.length
      while (cut) {
        const take = Math.min(cut, runs[0].text.length)
        runs[0].text = runs[0].text.slice(take)
        cut -= take
        if (!runs[0].text) runs.shift()
      }
      runs[0].text = runs[0].text.trimStart()
    }
    const align = list ? 'left' : natural
    const flat = align === 'center' || align === 'right'
    const spacing = group.length > 1 ? (last.y - first.y) / (group.length - 1) / first.size / SINGLE : 0
    return {
      kind: 'para', runs, align, list, shade: first.items[0].band && runs.every((r) => r.bg === runs[0].bg) ? runs[0].bg : undefined, top: first.y, bottom: last.y,
      line: spacing ? [1, 1.15, 1.5, 2].find((v) => near(v, spacing, 0.07)) ?? Math.max(0.9, Math.round(spacing * 20) / 20) : undefined,
      tabs: list ? [] : tabStops(first).map((x) => Math.round(x - area.left)),
      indent: flat ? 0 : Math.max(0, Math.round(left - area.left)),
      firstLine: flat ? 0 : Math.round(first.x - left),
    }
  })
}

/** Gambar di samping teks (misalnya logo kop surat) menjadi tabel sebaris tanpa garis, supaya tetap berdampingan. */
function besideTable(lines: Line[], pics: Pic[], rules: Rule[], area: Area, page?: PageData) {
  const level = (p: Pic) => lines.filter((l) => l.y > p.y && l.y - l.size * 0.7 < p.y + p.h)
  const beside = pics.filter((p) => {
    const list = level(p)
    return list.length > 0 && p.w < (area.right - area.left) * 0.4 && list.every((l) => l.x >= p.x + p.w - 2 || l.right <= p.x + 2)
  }).sort((a, b) => a.y - b.y)
  if (!beside.length) return null
  const mates = beside.filter((p) => p.y < beside[0].y + beside[0].h && p.y + p.h > beside[0].y)
  const text = lines.filter((l) => mates.some((p) => level(p).includes(l)))
  const [x1, x2] = [Math.min(...text.map((l) => l.x)), Math.max(...text.map((l) => l.right))]
  // Gambar di tengah-tengah baris teks tidak bisa dipisah menjadi sel.
  if (mates.some((p) => p.x + p.w > x1 + 2 && p.x < x2 - 2)) return null
  const lefts = mates.filter((p) => p.x < x1).sort((a, b) => a.x - b.x)
  const rights = mates.filter((p) => p.x >= x1).sort((a, b) => a.x - b.x)
  const middle = (x1 + x2) / 2
  const centered = text.length > 1 && text.every((l) => near((l.x + l.right) / 2, middle, 4)) && text.some((l) => l.x > x1 + 6)
  const from = lefts.length ? Math.max(...lefts.map((p) => p.x + p.w)) : area.left - 5
  const to = rights.length ? rights[0].x - 5 : area.right + 5
  const half = Math.min(middle - from, to - middle)
  const [left, right] = centered && half >= (x2 - x1) / 2 ? [middle - half, middle + half] : [lefts.length ? Math.max(from, x1 - 5) : from, to]
  const cells = [
    ...lefts.map((p, i) => ({ start: p.x - 5, end: lefts[i + 1] ? lefts[i + 1].x - 5 : left, pic: p })), { start: left, end: right, pic: undefined },
    ...rights.map((p, i) => ({ start: i ? p.x - 5 : right, end: rights[i + 1] ? rights[i + 1].x - 5 : p.x + p.w + 5, pic: p })),
  ]
  const [top, bottom] = [Math.min(mates[0].y, text[0].y - text[0].size), Math.max(...mates.map((p) => p.y + p.h), text.at(-1)!.y)]
  const table: Table = {
    kind: 'table', top, bottom, indent: cells[0].start - area.left, cols: cells.map((c) => c.end - c.start), borders: 'none',
    rows: [cells.map((c, col) => ({
      col, colspan: 1, rowspan: 1,
      blocks: c.pic ? [{ kind: 'pic' as const, pic: c.pic, top: c.pic.y, bottom: c.pic.y + c.pic.h, align: 'left' as const }]
        : flow(text.flatMap((l) => l.items), [], rules, { left: left + 5, right: right - 5 }, page, true),
    }))],
  }
  return { table, pics: mates, from: text[0].y, to: text.at(-1)!.y }
}

type Row = { cells: Line[]; y: number; size: number; lines: Line[] }

/** Rentang mendatar yang ditempati isi baris-baris ini; yang bertumpuk dianggap satu kolom. */
const columnsOf = (rows: Row[]) => rows.flatMap((r) => r.cells).sort((a, b) => a.x - b.x).reduce<Area[]>((out, c) => {
  const last = out.at(-1)
  if (last && c.x < last.right + 2) last.right = Math.max(last.right, c.right)
  else out.push({ left: c.x, right: c.right })
  return out
}, [])

/** Tabel tanpa garis tegak: minimal 3 kolom sejajar di 3 baris. Pasangan "label : nilai" dan prosa berkolom tidak termasuk. */
function findAligned(segs: Line[], rules: Rule[], page?: PageData): { table: Table; lines: Line[] } | null {
  const rows: Row[] = []
  for (const s of segs) {
    let row = rows.at(-1)
    if (!row || !near(row.y, s.y, Math.min(row.size, s.size) * 0.4)) rows.push((row = { cells: [], y: s.y, size: s.size, lines: [] }))
    row.lines.push(s)
    const last = row.cells.at(-1)
    // Titik dua yang berdiri sendiri adalah bagian dari nilainya.
    if (last && /^:?$/.test(lineText(last).trim())) row.cells[row.cells.length - 1] = { ...last, items: [...last.items, ...s.items], right: s.right }
    else row.cells.push(s)
  }
  for (let from = 0; from < rows.length; from++) {
    if (rows[from].cells.length < 3) continue
    let cols: Area[] = []
    const taken: Row[] = []
    for (const row of rows.slice(from)) {
      const prev = taken.at(-1)
      if (prev && row.y - prev.y > prev.size * 3.6) break
      const next = columnsOf([...taken, row])
      if (cols.length && next.length < cols.length || row.cells.length > 1 && next.length > Math.max(cols.length, row.cells.length)) break
      cols = next
      taken.push(row)
    }
    const full = taken.filter((r) => r.cells.length >= 3)
    // Baris ekor yang tidak lengkap hanya ikut kalau lanjutan sel, atau (seperti baris jumlah) sejajar dengan baris lengkap.
    const fits = (r: Row) => r.cells.length > 1 && r.cells.every((c) => full.some((f) => f.cells.some((o) => near(o.x, c.x, 3) || near(o.right, c.right, 3))))
    while (taken.length && taken.at(-1)!.cells.length < 3 && taken.at(-1)!.cells[0].x < (cols[0]?.right ?? 0) && !fits(taken.at(-1)!)) taken.pop()
    cols = columnsOf(taken)
    if (cols.length < 3 || full.length < 3 || full.length < taken.length * 0.5) continue

    const cellsOf = (c: Area) => taken.flatMap((r) => r.cells.filter((s) => s.x >= c.left - 1 && s.right <= c.right + 1))
    const steady = (list: number[]) => { const m = median(list); return list.filter((v) => near(v, m, 3)).length / list.length }
    const sides = cols.map((c) => {
      const cells = cellsOf(c)
      const [l, r, m] = [steady(cells.map((s) => s.x)), steady(cells.map((s) => s.right)), steady(cells.map((s) => (s.x + s.right) / 2))]
      return { align: (l >= r && l >= m ? 'left' : r >= m ? 'right' : 'center') as Align, score: Math.max(l, r, m) }
    })
    const wordy = cols.filter((c) => { const cells = cellsOf(c); return median(cells.map((s) => lineText(s).length)) >= 18 && median(cells.map((s) => s.right - s.x)) > (c.right - c.left) * 0.8 })
    if (sides.some((s) => s.score < 0.6) || (wordy.length > 1 && taken.length > 4)) continue

    // Batas kolom menempel ke sisi yang rata, supaya posisi isinya tidak bergeser.
    const xs = [cols[0].left - 5, ...cols.slice(1).map((c, i) => (sides[i + 1].align === 'left' ? c.left - 5 : sides[i].align === 'left' ? (cols[i].right + c.left) / 2 : Math.min(cols[i].right + 5, c.left))), cols.at(-1)!.right + 5]
    // Baris tanpa isi di kolom pertama yang rapat ke atasnya adalah lanjutan sel di atasnya.
    const merged = taken.reduce<Row[][]>((out, r) => {
      const above = out.at(-1)?.at(-1)
      if (above && r.cells[0].x > cols[0].right && r.y - above.y < above.size * 1.6) out.at(-1)!.push(r)
      else out.push([r])
      return out
    }, [])
    const ys = [...merged.map((g) => g[0].y - g[0].size * 1.1), taken.at(-1)!.y + taken.at(-1)!.size * 0.5]
    // Garis antar baris bisa dipecah per sel, jadi panjang yang segaris dijumlahkan.
    const flat = rules.filter((r) => near(r.y1, r.y2, 1) && r.y1 > ys[0] - 8 && r.y1 < ys.at(-1)! + 8)
    const wide = cluster(flat.map((r) => r.y1)).filter((y) => flat.reduce((sum, r) => sum + (near(r.y1, y, 3) ? r.x2 - r.x1 : 0), 0) > (xs.at(-1)! - xs[0]) * 0.8)
    return {
      lines: taken.flatMap((r) => r.lines),
      table: {
        kind: 'table', top: ys[0], bottom: ys.at(-1)!, indent: xs[0], cols: xs.slice(1).map((x, i) => x - xs[i]), borders: wide.length >= 3 ? 'rows' : 'none',
        rows: merged.map((group, r) => cols.map((c, i) => ({
          col: i, colspan: 1, rowspan: 1, shade: shadeOf({ x1: xs[i], y1: ys[r] + 2, x2: xs[i + 1], y2: ys[r + 1] - 2 }, page?.fills),
          blocks: flow(group.flatMap((g) => g.cells.filter((s) => s.x >= c.left - 1 && s.right <= c.right + 1).flatMap((s) => s.items)), [], rules, { left: xs[i] + 5, right: xs[i + 1] - 5 }, page, true)
            .map((b) => (b.kind === 'para' ? { ...b, align: sides[i].align, indent: 0, firstLine: 0, tabs: [] } : b)),
        }))),
      },
    }
  }
  return null
}

function flow(texts: Txt[], pics: Pic[], rules: Rule[], area: Area, page?: PageData, inCell = false): Block[] {
  const segs = toSegments(texts)
  const cols = inCell ? null : splitColumns(segs, area)
  if (cols) {
    const [top, bottom] = [Math.min(cols.left[0].y, cols.right[0].y) - 20, Math.max(cols.left.at(-1)!.y, cols.right.at(-1)!.y)]
    const part = (lines: Line[]) => lines.flatMap((l) => l.items)
    const inZone = (p: Pic) => p.y >= top && p.y <= bottom && (p.x + p.w < cols.gutter + 10 || p.x > cols.gutter - 10)
    return [
      ...flow(part(cols.above), pics.filter((p) => !inZone(p) && p.y < bottom), rules, area, page),
      ...flow(part(cols.left), pics.filter((p) => inZone(p) && p.x < cols.gutter - 10), rules, { left: area.left, right: Math.max(...cols.left.map((l) => l.right)) }, page),
      ...flow(part(cols.right), pics.filter((p) => inZone(p) && p.x >= cols.gutter - 10), rules, { left: Math.min(...cols.right.map((l) => l.x)), right: area.right }, page),
      ...flow(part(cols.below), pics.filter((p) => !inZone(p) && p.y >= bottom), rules, area, page),
    ]
  }
  const aligned = inCell ? null : findAligned(segs, rules, page)
  if (aligned) {
    const [first, last] = [aligned.lines[0], aligned.lines.at(-1)!]
    const part = (keep: (y: number) => boolean) => flow(texts.filter((t) => keep(t.y)), pics.filter((p) => keep(p.y + p.h / 2)), rules, area, page)
    return [...part((y) => y < first.y - first.size * 0.4), { ...aligned.table, indent: aligned.table.indent - area.left }, ...part((y) => y > last.y + last.size * 0.4)]
  }
  const lines: Line[] = []
  for (const s of segs) {
    const last = lines.at(-1)
    if (last && near(last.y, s.y, Math.min(last.size, s.size) * 0.4) && s.x >= last.right) {
      last.items.push(...s.items)
      last.right = s.right
    } else lines.push({ ...s, items: [...s.items] })
  }
  const side = inCell ? null : besideTable(lines, pics, rules, area, page)
  if (side) {
    const [above, below] = [lines.filter((l) => l.y < side.from), lines.filter((l) => l.y > side.to)]
    const others = pics.filter((p) => !side.pics.includes(p))
    const part = (list: Line[], keep: (p: Pic) => boolean) => flow(list.flatMap((l) => l.items), others.filter(keep), rules, area, page)
    return [...part(above, (p) => p.y < side.table.top), side.table, ...part(below, (p) => p.y >= side.table.top)]
  }
  // Gambar memutus paragraf, supaya tetap berada di antara teks yang sama.
  const cuts = [...pics].sort((a, b) => a.y - b.y)
  const out: Block[] = []
  let rest = lines
  for (const pic of cuts) {
    const before = rest.filter((l) => l.y <= pic.y + pic.h / 2)
    rest = rest.slice(before.length)
    out.push(...toParas(before, area, rules))
    const center = pic.x + pic.w / 2
    out.push({ kind: 'pic', pic, top: pic.y, bottom: pic.y + pic.h, align: near(center, (area.left + area.right) / 2, 12) ? 'center' : center > (area.left + area.right) / 2 + 40 ? 'right' : 'left' })
  }
  return [...out, ...toParas(rest, area, rules)]
}

/* ---------- Dokumen ---------- */

type Paper = { margin: { left: number; right: number; top: number; bottom: number }; width: number; height: number }
/** Satu bagian per ukuran atau arah kertas. */
export type Section = Paper & { blocks: Block[] }
export type Doc = { sections: Section[]; header: Block[]; footer: Block[]; firstPage: number; font: string; size: number; line: number }

/** Teks dan gambar yang berulang di tepi atas/bawah halaman dicabut dari isi, lalu dikembalikan sekali sebagai header dan footer. */
export function stripRepeated(pages: PageData[]) {
  const found = { header: { texts: [] as Txt[], pics: [] as Pic[] }, footer: { texts: [] as Txt[], pics: [] as Pic[] }, firstPage: 1 }
  if (pages.length < 2) return found
  const textKey = (p: PageData, t: Txt) => t.s.trim() && (t.y < p.height * 0.08 || t.y > p.height * 0.92) ? `${Math.round((t.y < p.height / 2 ? t.y : t.y - p.height) / 4)}|${t.s.replace(/\d+/g, '#').trim()}` : ''
  const picKey = (p: PageData, q: Pic) => q.y + q.h < p.height * 0.15 || q.y > p.height * 0.88 ? [q.x, q.y, q.w, q.h, q.data.length].map(Math.round).join('|') : ''
  const keys = (p: PageData) => [...p.texts.map((t) => textKey(p, t)), ...p.pics.map((q) => picKey(p, q))].filter(Boolean)
  const count = new Map<string, number>()
  for (const p of pages) for (const k of new Set(keys(p))) count.set(k, (count.get(k) ?? 0) + 1)
  const repeated = (k: string) => (count.get(k) ?? 0) >= Math.max(2, pages.length * 0.6)

  const seen = new Map<string, { t?: Txt; page: number }>()
  pages.forEach((p, page) => {
    for (const t of p.texts) {
      const k = textKey(p, t)
      if (!repeated(k)) continue
      const first = seen.get(k)
      if (!first) {
        const copy = { ...t }
        seen.set(k, { t: copy, page })
        found[t.y < p.height / 2 ? 'header' : 'footer'].texts.push(copy)
      } else {
        // Angka yang bertambah seiring halaman adalah nomor halaman.
        const now = t.s.match(/\d+/g) ?? []
        let i = 0
        first.t!.s = first.t!.s.replace(/\d+/g, (d) => {
          if (+now[i++] - +d !== page - first.page) return d
          found.firstPage = +d - first.page
          return PAGE
        })
      }
    }
    for (const q of p.pics) {
      const k = picKey(p, q)
      if (!repeated(k) || seen.has(k)) continue
      seen.set(k, { page })
      found[q.y < p.height / 2 ? 'header' : 'footer'].pics.push(q)
    }
    p.texts = p.texts.filter((t) => !repeated(textKey(p, t)))
    p.pics = p.pics.filter((q) => !repeated(picKey(p, q)))
  })
  return found
}

/** Jarak antar blok dihitung dari letaknya di PDF; lompatan ke kolom sebelah memakai jarak yang lazim. */
function space(blocks: Block[], line: number) {
  const lead = (p: Para) => (p.line ?? line) * SINGLE * p.runs[0].size
  let usual = 0
  blocks.forEach((b, i) => {
    if (b.kind === 'table') for (const c of b.rows.flat()) space(c.blocks, 1)
    const prev = blocks[i - 1]
    if (!prev) return
    const gap = (b.kind === 'para' ? b.top - lead(b) * 0.8 : b.top) - (prev.kind === 'para' ? prev.bottom + lead(prev) * 0.2 : prev.bottom)
    const before = b.top < prev.top ? usual : Math.min(60, Math.max(0, Math.round(gap)))
    if (b.kind === 'para' && prev.kind === 'para') usual = before
    if (b.kind === 'table') prev.after = before
    else b.before = prev.kind === 'table' ? Math.max(0, before - 7) : before // docx.ts sudah memberi jeda setelah tabel.
  })
}

const textOf = (blocks: Block[]) => blocks.map((b) => (b.kind === 'para' ? b.runs.map((r) => r.text).join('') : b.kind)).join('|')

/** Menyambung paragraf atau tabel yang terpotong pergantian kolom atau halaman. */
function mergeInto(a: Block | undefined, b: Block): boolean {
  if (a?.kind === 'para' && b.kind === 'para') {
    const [end, start] = [a.runs.at(-1)!.text, b.runs[0].text]
    if (b.list || !/[^.!?:;"”)\]]$/.test(end) || !/^[a-z]/.test(start) || a.runs[0].size !== b.runs[0].size) return false
    a.runs.push({ ...b.runs[0], text: (end.endsWith('-') ? '' : ' ') + start }, ...b.runs.slice(1))
    return true
  }
  if (a?.kind !== 'table' || b.kind !== 'table' || a.borders !== b.borders || a.cols.length !== b.cols.length || !a.cols.every((c, i) => near(c, b.cols[i], 3))) return false
  const head = (t: Table) => t.rows[0].map((c) => textOf(c.blocks)).join('||')
  if (head(a) === head(b)) a.repeatHeader = !!b.rows.shift()
  a.rows.push(...b.rows)
  return true
}

const light = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0)
const contrast = (a: string, b: string) => { const [x, y] = [light(a), light(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }

/** Latar yang sama dengan selnya tidak diulang, dan warna yang tidak terbaca di latarnya diganti. */
function settleColors(blocks: Block[], under?: string) {
  for (const b of blocks) {
    if (b.kind === 'table') for (const c of b.rows.flat()) settleColors(c.blocks, c.shade)
    if (b.kind !== 'para') continue
    if (b.shade === under) delete b.shade
    const base = b.shade ?? under
    for (const r of b.runs) {
      // Latar paragraf diulang di hurufnya, karena sebagian penampil DOCX mengabaikan latar paragraf.
      if (r.bg === under) delete r.bg
      const bg = r.bg ?? base ?? '#ffffff'
      if (contrast(r.color ?? '#000000', bg) < 2) r.color = light(bg) < 0.18 ? '#ffffff' : undefined
    }
  }
}

function paperOf(pages: PageData[]): Paper {
  const lefts = pages.flatMap((p) => [...p.texts.filter((t) => t.s.trim()).map((t) => t.x), ...p.pics.map((q) => q.x)])
  const rights = pages.flatMap((p) => toSegments(p.texts.filter((t) => t.s.trim())).map((l) => p.width - l.right))
  // Tepi kanan teks rata kanan-kiri lebih bisa dipercaya daripada satu baris yang kebetulan melebar.
  const edges = new Map<number, number>()
  for (const v of rights) edges.set(Math.round(v), (edges.get(Math.round(v)) ?? 0) + 1)
  const [edge, hits] = [...edges].sort((a, b) => b[1] - a[1])[0] ?? [0, 0]
  const tops = pages.flatMap((p) => p.texts.map((t) => t.y - t.size))
  const clamp = (v: number, max: number) => Math.round(Math.min(max, Math.max(18, v)))
  const least = (list: number[]) => (list.length ? list.reduce((a, b) => Math.min(a, b)) : 72)
  const left = clamp(least(lefts), 144)
  const margin = { left, right: clamp(hits >= Math.max(3, rights.length * 0.25) ? edge : Math.min(least(rights), Math.max(72, left)), 144), top: clamp(least(tops), 100), bottom: 50 }

  return { margin, width: pages[0].width, height: pages[0].height }
}

export function buildDoc(pages: PageData[]): Doc {
  for (const p of pages) p.texts = splitUnderlined(tintTexts(p), p.rules)
  const { header, footer, firstPage } = stripRepeated(pages)
  const texts = pages.flatMap((p) => p.texts.filter((t) => t.s.trim()))
  const weight = new Map<string, number>()
  for (const t of texts) for (const k of [`s${t.size}`, `f${t.font}`]) weight.set(k, (weight.get(k) ?? 0) + t.s.length)
  const top = (prefix: string) => [...weight].filter(([k]) => k[0] === prefix).sort((a, b) => b[1] - a[1])[0]?.[0].slice(1)
  const size = +(top('s') ?? 11)

  const parts: PageData[][] = []
  for (const p of pages) {
    const last = parts.at(-1)?.[0]
    if (last && near(last.width, p.width, 3) && near(last.height, p.height, 3)) parts.at(-1)!.push(p)
    else parts.push([p])
  }
  const papers = parts.map(paperOf)
  const perPage = pages.map((page) => {
    const { margin } = papers[parts.findIndex((p) => p.includes(page))]
    const area = { left: margin.left, right: page.width - margin.right }
    const grids = findGrids(page.rules).sort((a, b) => a.ys[0] - b.ys[0])
    const inGrid = (g: Grid, x: number, y: number) => x > g.xs[0] - 1 && x < g.xs.at(-1)! + 1 && y > g.ys[0] - 1 && y < g.ys.at(-1)! + 1
    let texts = page.texts
    let pics = page.pics
    const own: Block[] = []
    for (const g of grids) {
      const at = (t: Txt) => inGrid(g, t.x + t.w / 2, t.y - t.size * 0.3)
      const atPic = (p: Pic) => inGrid(g, p.x + p.w / 2, p.y + p.h / 2)
      const above = (y: number) => y < g.ys[0]
      const tableTexts = texts.filter(at)
      if (!tableTexts.some((t) => t.s.trim()) && !pics.some(atPic)) continue
      own.push(...flow(texts.filter((t) => !at(t) && above(t.y - t.size * 0.3)), pics.filter((p) => !atPic(p) && above(p.y + p.h / 2)), page.rules, area, page))
      own.push({ ...buildTable(g, tableTexts, pics.filter(atPic), page), indent: g.xs[0] - margin.left })
      texts = texts.filter((t) => !at(t) && !above(t.y - t.size * 0.3))
      pics = pics.filter((p) => !atPic(p) && !above(p.y + p.h / 2))
    }
    own.push(...flow(texts, pics, page.rules, area, page))

    return own.filter((b) => b.kind !== 'para' || b.runs.length)
  })
  const line = median(perPage.flat().flatMap((b) => (b.kind === 'para' && b.line ? [b.line] : []))) || 1

  const sections = papers.map((paper): Section => ({ ...paper, blocks: [] }))
  perPage.forEach((own, index) => {
    space(own, line)
    settleColors(own)
    const part = parts.findIndex((p) => p.includes(pages[index]))
    const { blocks } = sections[part]
    // Bagian baru selalu mulai di halaman baru, jadi tidak perlu pemisah tambahan.
    if (index && own.length && pages[index] !== parts[part][0]) {
      const prev = pages[index - 1]
      const low = Math.max(0, ...prev.texts.map((t) => t.y), ...prev.pics.map((p) => p.y + p.h))
      // Halaman yang penuh dibiarkan mengalir; yang sengaja dipotong tetap dimulai di halaman baru.
      if (low < prev.height * 0.8) own[0].pageBreak = true
    }
    own.forEach((b, i) => {
      const jump = i ? b.top < own[i - 1].top : !b.pageBreak
      if (!jump || !mergeInto(blocks.at(-1), b)) blocks.push(b)
    })
  })

  const plain = sections.flatMap((s) => s.blocks).filter((b): b is Para => b.kind === 'para')
  const isTitle = (p: Para) => {
    const chars = p.runs.reduce((n, r) => n + r.text.length, 0)
    return p.list?.format !== 'bullet' && chars < 160 && Math.min(...p.runs.map((r) => r.size)) >= size * 1.15
  }
  const levels = [...new Set(plain.filter(isTitle).map((p) => p.runs[0].size))].sort((a, b) => b - a)
  for (const p of plain.filter(isTitle)) {
    p.heading = Math.min(3, levels.indexOf(p.runs[0].size) + 1) as 1 | 2 | 3
    if (!p.list) continue
    // "1. Pendahuluan" tetap judul dengan nomornya, bukan butir daftar.
    p.runs[0].text = p.list.marker + p.runs[0].text
    delete p.list
    Object.assign(p, { indent: Math.max(0, p.indent + p.firstLine), firstLine: 0 })
  }
  const [{ margin, width }] = papers
  const strip = (s: typeof header) => {
    const out = flow(s.texts, s.pics, [], { left: margin.left, right: width - margin.right })
    settleColors(out)
    return out
  }
  return { sections, header: strip(header), footer: strip(footer), firstPage, font: top('f') ?? 'Calibri', size, line }
}
