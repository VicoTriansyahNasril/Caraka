import { type Pic, type Rule, type Txt, findGrids, toSegments } from './layout'

/** Bentuk yang dicat di halaman. `rule` = garis tipis, `rect` = kotak (boleh bersudut bulat), `free` = lengkung atau diagonal. */
export type Shape = Rule & { kind: 'rule' | 'rect' | 'free'; color?: string }

const width = (r: Rule) => r.x2 - r.x1
const height = (r: Rule) => r.y2 - r.y1
const area = (r: Rule) => width(r) * height(r)
const touch = (a: Rule, b: Rule, gap = 0) => a.x1 <= b.x2 + gap && b.x1 <= a.x2 + gap && a.y1 <= b.y2 + gap && b.y1 <= a.y2 + gap
const inside = (r: Rule, x: number, y: number) => x >= r.x1 && x <= r.x2 && y >= r.y1 && y <= r.y2
const union = (a: Rule, b: Rule): Rule => ({ x1: Math.min(a.x1, b.x1), y1: Math.min(a.y1, b.y1), x2: Math.max(a.x2, b.x2), y2: Math.max(a.y2, b.y2) })
const near = (a: number, b: number, tol = 1) => Math.abs(a - b) <= tol

/** Mengurai satu path menjadi bentuk, garis (calon tabel atau garis bawah), dan bulatan kecil (calon butir daftar). */
export function pathShapes(data: ArrayLike<number>, at: (x: number, y: number) => readonly [number, number], stroked: boolean, fill?: string) {
  const [rules, dots, shapes]: [Rule[], Rule[], Shape[]] = [[], [], []]
  const add = (a: readonly number[], b: readonly number[]) => {
    const r = { x1: Math.min(a[0], b[0]), y1: Math.min(a[1], b[1]), x2: Math.max(a[0], b[0]), y2: Math.max(a[1], b[1]) }
    if (width(r) < 1 || height(r) < 1) rules.push(r)
  }
  let points: (readonly [number, number])[] = []
  let straight = 0
  const go = (p: readonly [number, number], curve = false) => {
    const last = points.at(-1)
    if (last && !curve && (near(last[0], p[0], 0.3) || near(last[1], p[1], 0.3))) straight += Math.abs(last[0] - p[0]) + Math.abs(last[1] - p[1])
    points.push(p)
  }
  const flush = () => {
    if (points.length > 1) {
      if (fill) go(points[0])
      const box = points.reduce((b, [x, y]) => union(b, { x1: x, y1: y, x2: x, y2: y }), { x1: Infinity, y1: Infinity, x2: -Infinity, y2: -Infinity })
      const [w, h] = [width(box), height(box)]
      // Peramban menggambar bulatan daftar sebagai bentuk kecil, bukan huruf.
      if (w > 1.5 && w < 8 && near(w, h, 0.6)) dots.push(box)
      else if (w <= 3 && h > 3) add([(box.x1 + box.x2) / 2, box.y1], [(box.x1 + box.x2) / 2, box.y2])
      else if (h <= 3 && w > 3) add([box.x1, (box.y1 + box.y2) / 2], [box.x2, (box.y1 + box.y2) / 2])
      else if (stroked) points.slice(1).forEach((p, i) => add(points[i], p))
      if (Math.max(w, h) > 3) {
        const kind = Math.min(w, h) <= 3 ? 'rule' : straight > (w + h) * 1.1 ? 'rect' : 'free'
        shapes.push({ ...box, kind, color: kind === 'rect' ? fill : undefined })
      }
    }
    points = []
    straight = 0
  }
  for (let i = 0; i < data.length; ) {
    const op = data[i++]
    if (op === 0) flush()
    if (op <= 1) go(at(data[i++], data[i++]))
    else if (op === 2) go(at(data[(i += 6) - 2], data[i - 1]), true)
    else if (op === 3) go(at(data[(i += 4) - 2], data[i - 1]), true)
    else if (points.length) go(points[0])
  }
  flush()
  // Bingkai diisi sebagai dua kotak bersarang; warnanya milik garis tepi, bukan latar.
  for (const a of shapes) if (shapes.some((b) => b !== a && b.x1 >= a.x1 && b.x2 <= a.x2 && b.y1 >= a.y1 && b.y2 <= a.y2)) shapes.forEach((s) => delete s.color)
  return { rules, dots, shapes }
}

type Group = { box: Rule; shapes: Shape[]; seeds: number }

/** Batang diagram: tebal sama, berangkat dari garis yang sama, panjang berbeda, dan tidak saling menempel seperti sel. */
function findBars(rects: Shape[]) {
  const bars = new Set<Shape>()
  const look = (base: (s: Shape) => number, size: (s: Shape) => number, thick: (s: Shape) => number, start: (s: Shape) => number) => {
    for (const a of rects) for (const b of rects)
      if (a !== b && near(base(a), base(b)) && near(thick(a), thick(b)) && !near(size(a), size(b))) {
        const step = Math.abs(start(a) - start(b))
        if (step > thick(a) + 1 && step < thick(a) * 8) bars.add(a).add(b)
      }
  }
  look((s) => s.y2, height, width, (s) => s.x1)
  look((s) => s.x1, width, height, (s) => s.y1)
  return bars
}

/** Wilayah halaman yang berisi gambar vektor (diagram, bagan, logo), termasuk labelnya. Tabel, garis, dan kotak teks tidak termasuk. */
export function findDrawings(page: { width: number; height: number; texts: Txt[]; pics: Pic[]; rules: Rule[]; shapes: Shape[] }): Rule[] {
  const whole = page.width * page.height
  const segs = toSegments(page.texts.filter((t) => t.s.trim())).map((l) => {
    const s = l.items.map((t) => t.s).join('').trim()
    return { s, size: l.size, box: { x1: l.x, y1: l.y - l.size * 0.8, x2: l.right, y2: l.y + l.size * 0.2 }, x: (l.x + l.right) / 2, y: l.y - l.size * 0.3 }
  })
  const prose = segs.filter((a) => a.s.length >= 45 || (a.s.length >= 28 && segs.some((b) => b !== a && b.s.length >= 28 && near(a.box.x1, b.box.x1, 3) && Math.abs(a.y - b.y) < a.size * 2)))
  const hasProse = (r: Rule) => prose.some((t) => inside(r, t.x, t.y))
  const hasText = (r: Rule) => segs.some((t) => inside(r, t.x, t.y))

  let shapes = page.shapes.filter((s) => s.color !== '#ffffff' && area(s) < whole * 0.6 && height(s) < page.height * 0.6 && !hasProse(s)
    && !(s.kind === 'rule' && segs.some((t) => near(s.y1, t.y + t.size * 0.45, t.size * 0.2) && s.x1 >= t.box.x1 - 3 && s.x2 <= t.box.x2 + 3)))
  const bars = findBars(shapes.filter((s) => s.kind === 'rect' && s.color))
  const isSeed = (s: Shape) => s.kind === 'free' || bars.has(s)
  /** Tiga kotak berlabel atau lebih yang terpisah: bagan organisasi atau alur. */
  const isChart = (list: Shape[]) => {
    const boxes = list.filter((s) => s.kind === 'rect' && hasText(s)).filter((s, i, all) => all.findIndex((o) => near(o.x1, s.x1, 3) && near(o.y1, s.y1, 3)) === i)
    return boxes.length >= 3 && list.filter((s) => s.kind === 'rule').length >= 2 && boxes.every((a) => boxes.every((b) => a === b || !touch(a, b, 3)))
  }

  for (const g of findGrids(page.rules)) {
    const box = { x1: g.xs[0], y1: g.ys[0], x2: g.xs.at(-1)!, y2: g.ys.at(-1)! }
    const within = shapes.filter((s) => touch(s, box) && s.x1 >= box.x1 - 2 && s.x2 <= box.x2 + 2 && s.y1 >= box.y1 - 2 && s.y2 <= box.y2 + 2)
    const cells = g.ys.slice(1).flatMap((y2, r) => g.xs.slice(1).map((x2, c) => ({ x1: g.xs[c], y1: g.ys[r], x2, y2 })))
    const seeds = within.filter(isSeed)
    const drawn = seeds.length > 0 && area(seeds.reduce<Rule>(union, seeds[0])) > area(box) * 0.3
    const table = cells.filter(hasText).length >= cells.length * 0.5 || !(drawn || isChart(within))
    // Isi satu sel masih boleh berupa gambar; garis dan latar tabelnya tidak.
    if (table) shapes = shapes.filter((s) => !within.includes(s) || (s.kind === 'free' && cells.some((c) => touch(s, c) && s.x1 >= c.x1 - 1 && s.x2 <= c.x2 + 1)))
  }

  // Garis panjang tanpa sumbu, batang, atau kurva lebar adalah pemisah baris; pita lebar berteks adalah kepala tabel.
  const long = (s: Shape) => s.kind === 'rule' && width(s) > 100
  const crossed = shapes.filter((s) => long(s) && shapes.some((o) => touch(o, s, 1)
    && (bars.has(o) || (o.kind === 'rule' && height(o) > 3) || (o.kind === 'free' && width(o) > width(s) * 0.3))))
  const span = Math.max(...segs.map((t) => t.box.x2)) - Math.min(...segs.map((t) => t.box.x1))
  const isBand = (s: Shape) => {
    const row = shapes.filter((o) => o.kind === 'rect' && !bars.has(o) && near(o.y1, s.y1) && near(o.y2, s.y2))
    const all = row.reduce<Rule>(union, s)
    return row.includes(s) && height(s) < 40 && width(all) > span * 0.5 && hasText(all) && row.reduce((sum, o) => sum + width(o), 0) > width(all) * 0.9
  }
  const isSplit = (s: Shape) => long(s) ? !crossed.some((c) => near(c.x1, s.x1, 2) && near(c.x2, s.x2, 2))
    : isBand(s)
  const splits = shapes.filter(isSplit)
  shapes = shapes.filter((s) => !splits.includes(s))
  const apart = (a: Rule, b: Rule) => splits.some((s) => {
    const y = (s.y1 + s.y2) / 2
    return Math.min(a.y2, b.y2) <= y + 1 && Math.max(a.y1, b.y1) >= y - 1 && s.x1 < Math.min(a.x2, b.x2) && s.x2 > Math.max(a.x1, b.x1)
  })

  let groups: Group[] = []
  const place = (g: Group) => {
    // Garis dan kotak berlabel hanya tersambung kalau benar-benar bersentuhan.
    const strict = (x: Group) => x.seeds === 0 && (x.shapes.every((s) => s.kind === 'rule') || hasText(x.box))
    for (let hit = true; hit; ) {
      hit = false
      groups = groups.filter((o) => {
        if (!touch(o.box, g.box, strict(o) || strict(g) ? 3 : 12) || apart(o.box, g.box)) return true
        g = { box: union(o.box, g.box), shapes: o.shapes.concat(g.shapes), seeds: o.seeds + g.seeds }
        return !(hit = true)
      })
    }
    groups.push(g)
  }
  for (const s of shapes) place({ box: s, shapes: [s], seeds: +isSeed(s) })

  const sizes = segs.map((t) => t.size).sort((a, b) => a - b)
  const body = sizes[sizes.length >> 1] ?? 10
  const drawn = (g: Group) => (g.seeds > 0 && !(hasText(g.box) && g.shapes.every((s) => near(s.x1, g.box.x1, 3) && near(s.x2, g.box.x2, 3)))) || isChart(g.shapes)
  let found = groups.filter(drawn)
  const extras = groups.filter((g) => !found.includes(g) && g.shapes.every((s) => s.kind === 'rect' && Math.max(width(s), height(s)) < 16))
  // Potongan yang berdekatan (diagram dan keterangannya) disatukan selama tidak ada paragraf di antaranya.
  for (let i = 0; i < found.length; i++) {
    const mate = [...found.slice(i + 1), ...extras].find((o) => {
      const all = union(o.box, found[i].box)
      return touch(o.box, found[i].box, 25) && !apart(o.box, found[i].box) && segs.every((t) => !touch(t.box, all) || inside(found[i].box, t.x, t.y) || inside(o.box, t.x, t.y) || (extras.includes(o) && t.size < body))
    })
    if (!mate) continue
    found[i] = { box: union(mate.box, found[i].box), shapes: found[i].shapes.concat(mate.shapes), seeds: found[i].seeds + mate.seeds }
    if (extras.includes(mate)) extras.splice(extras.indexOf(mate), 1)
    found = found.filter((g) => g !== mate)
    i--
  }

  const cuts = (r: Rule, t: (typeof segs)[number]) => !inside(r, t.x, t.y) && touch(r, t.box, -2)
  const boxes = found.flatMap(({ box }) => {
    if (area(box) < 250 || Math.min(width(box), height(box)) < 12 || (height(box) > page.height * 0.6 && width(box) < page.width * 0.1)) return []
    for (const p of page.pics) {
      const pic = { x1: p.x, y1: p.y, x2: p.x + p.w, y2: p.y + p.h }
      if (area(pic) < whole * 0.6 && touch(pic, box)) box = union(box, pic)
    }
    const core = box
    // Label sumbu berada di luar bentuknya. Logo tidak punya label, supaya teks kop surat di sebelahnya tetap teks.
    for (let round = 0; round < 3; round++) for (const t of segs) {
      const row = segs.filter((o) => near(o.y, t.y, 2)).length
      const label = /^[\d.,%\s-]+$/.test(t.s) || t.size < body - 0.4
      const outside = Math.max(width(core), height(core)) > 90 && t.s.length <= 30 && !prose.includes(t) && !/^(gambar|grafik|tabel|bagan|diagram|figure)\b/i.test(t.s)
      const beside = outside && (label || row === 1) && t.size <= body && t.y > box.y1 - 4 && t.y < box.y2 + 4 && touch(t.box, box, 12)
      const under = outside && (label || row > 1) && t.size <= body && t.x > box.x1 - 4 && t.x < box.x2 + 4 && touch(t.box, box, 9)
      if (inside(box, t.x, t.y) || beside || under || cuts(box, t)) box = union(box, t.box)
    }
    for (const s of shapes) if (touch(s, box, -1)) box = union(box, s)
    // Lebih baik kehilangan gambar daripada menelan paragraf atau memotong barisnya.
    return [box, core].filter((b) => !hasProse(b) && !segs.some((t) => cuts(b, t))).slice(0, 1)
  })
  return boxes.filter((b, i) => !boxes.some((o, j) => j < i && touch(o, b)))
    .map((b) => ({ x1: Math.max(0, b.x1 - 1.5), y1: Math.max(0, b.y1 - 1.5), x2: Math.min(page.width, b.x2 + 1.5), y2: Math.min(page.height, b.y2 + 1.5) }))
}
