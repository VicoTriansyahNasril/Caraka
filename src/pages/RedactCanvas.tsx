import { type PointerEvent, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { type AppError, toAppError } from '../lib/errors'
import type { Box } from '../lib/extra'
import type { Spot } from '../lib/find'
import type { Preview } from '../lib/preview'
import { readSpots } from '../lib/run'
import { Loading } from '../ui/Brand'
import { Alert, Button } from '../ui/controls'
import { Icon } from '../ui/Icon'
import { Pager } from './Stage'

type XY = { x: number; y: number }
const MAX_ZOOM = 6
/** Tulisan yang sudah dibaca disimpan selama filenya dipakai, supaya pindah file tidak membaca ulang. */
const known = new WeakMap<File, Spot[][]>()

/** Jarak titik ke kata dalam piksel layar. Beda baris dihitung lebih jauh, supaya geseran mengikuti barisnya. */
function nearest(spots: Spot[], at: XY, r: DOMRect, limit = Infinity) {
  let [best, far] = [-1, limit]
  spots.forEach((s, i) => {
    const dx = Math.max(s.x - at.x, 0, at.x - s.x - s.w) * r.width
    const dy = Math.max(s.y - at.y, 0, at.y - s.y - s.h) * r.height
    const d = Math.hypot(dx, dy * 2)
    if (d < far) [best, far] = [i, d]
  })
  return best
}

/** Satu kotak per baris untuk kata yang dipilih. */
function cover(spots: Spot[], page: number, r: DOMRect): Box[] {
  return [...new Set(spots.map((s) => s.line))].map((line) => {
    const row = spots.filter((s) => s.line === line)
    const pad = Math.max(...row.map((s) => s.h)) * 0.15
    const side = (pad * r.height) / r.width
    const [x, y] = [Math.max(0, Math.min(...row.map((s) => s.x)) - side), Math.max(0, Math.min(...row.map((s) => s.y)) - pad)]
    return { page, x, y, w: Math.min(1, Math.max(...row.map((s) => s.x + s.w)) + side) - x, h: Math.min(1, Math.max(...row.map((s) => s.y + s.h)) + pad) - y }
  })
}

/**
 * Menandai bagian yang disensor. Ketuk kata, tekan lama lalu geser untuk beberapa kata, tarik untuk kotak bebas,
 * ketuk kotak untuk membukanya lagi, dan cubit dengan dua jari untuk memperbesar dan menggeser.
 */
export function RedactCanvas({ doc, file, boxes, color = '#000000', onChange, onUndo }: { doc: Preview; file: File; boxes: Box[]; color?: string; onChange: (boxes: Box[]) => void; onUndo?: () => void }) {
  const [page, setPage] = useState(0)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<AppError | null>(null)
  const [spots, setSpots] = useState<Spot[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [note, setNote] = useState('')
  const [draft, setDraft] = useState<Box | null>(null)
  const [picks, setPicks] = useState<[number, number] | null>(null)
  /** Titik `fx, fy` pada gambar diletakkan di posisi layar `x, y`. */
  const [cam, setCam] = useState({ z: 1, fx: 0, fy: 0, x: 0, y: 0 })
  const canvas = useRef<HTMLCanvasElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const view = useRef<HTMLDivElement>(null)
  const base = useRef(0)
  const fingers = useRef(new Map<number, XY>())
  const pinch = useRef<{ far: number; z: number; fx: number; fy: number } | null>(null)
  const touch = useRef<{ mode: 'wait' | 'draw' | 'text'; at: XY; x: number; y: number; first: number; timer: number } | null>(null)
  /** Ketukan saat tulisan masih dibaca. Dijalankan begitu selesai. */
  const early = useRef<XY[]>([])
  const sharp = cam.z > 1.4

  useEffect(() => {
    let live = true
    // Saat diperbesar, halaman digambar ulang lebih tajam supaya tulisan kecil terbaca.
    doc.render(page, sharp ? 3000 : 1200).then((c) => {
      if (!live || !canvas.current) return
      Object.assign(canvas.current, { width: c.width, height: c.height })
      canvas.current.getContext('2d')!.drawImage(c, 0, 0)
      setReady(true)
    }, (e) => live && setError(toAppError(e)))
    return () => { live = false }
  }, [doc, page, sharp])

  useEffect(() => {
    const list = known.get(file) ?? []
    known.set(file, list)
    early.current = []
    setNote('')
    setFailed(false)
    setSpots(list[page] ?? null)
    if (list[page]) return
    const control = new AbortController()
    readSpots(file, page, control.signal).then((s) => setSpots((list[page] = s)), (e) => {
      if (control.signal.aborted) return
      console.warn(e)
      setFailed(true)
    })
    return () => control.abort()
  }, [file, page])

  useEffect(() => {
    if (!spots || !early.current.length) return
    const r = stage.current!.getBoundingClientRect()
    const hits = [...new Set(early.current.map((at) => nearest(spots, at, r, 14)))].filter((i) => i >= 0)
    early.current = []
    setNote('')
    if (hits.length) onChange([...boxes, ...hits.flatMap((i) => cover([spots[i]], page, r))])
  }, [spots])

  useLayoutEffect(() => {
    const [v, r] = [view.current, stage.current?.getBoundingClientRect()]
    if (!v || !r) return
    v.scrollLeft += r.left + cam.fx * r.width - cam.x
    v.scrollTop += r.top + cam.fy * r.height - cam.y
  }, [cam])

  const zoom = useCallback((z: number, x: number, y: number, fx?: number, fy?: number) => {
    const r = stage.current!.getBoundingClientRect()
    setCam((c) => {
      if (c.z === 1) base.current = r.width
      return { z: z < 1.03 ? 1 : Math.min(MAX_ZOOM, z), x, y, fx: fx ?? (x - r.left) / r.width, fy: fy ?? (y - r.top) / r.height }
    })
  }, [])
  const step = (by: number) => {
    const v = view.current!.getBoundingClientRect()
    zoom(cam.z * by, v.left + v.width / 2, v.top + v.height / 2)
  }
  const level = useRef(1)
  level.current = cam.z
  useEffect(() => {
    // Cubitan di trackpad datang sebagai roda dengan Ctrl. Pendengar React bersifat pasif, jadi dipasang langsung.
    const v = view.current
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return
      e.preventDefault()
      zoom(level.current * Math.exp(-e.deltaY / 100), e.clientX, e.clientY)
    }
    v?.addEventListener('wheel', wheel, { passive: false })
    return () => v?.removeEventListener('wheel', wheel)
  }, [zoom])

  const drop = () => {
    clearTimeout(touch.current?.timer)
    touch.current = null
    setDraft(null)
    setPicks(null)
  }
  useEffect(() => () => clearTimeout(touch.current?.timer), [])
  const middle = () => {
    const [a, b] = [...fingers.current.values()]
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, far: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) }
  }

  const tap = (at: XY, r: DOMRect) => {
    const hit = boxes.findLastIndex((b) => b.page === page && at.x >= b.x && at.x <= b.x + b.w && at.y >= b.y && at.y <= b.y + b.h)
    if (hit >= 0) return onChange(boxes.filter((_, i) => i !== hit))
    const i = nearest(spots ?? [], at, r, 14)
    if (i >= 0) onChange([...boxes, ...cover([spots![i]], page, r)])
    else if (spots || failed) setNote('Tidak ada tulisan di titik itu. Tarik untuk membuat kotak.')
    else {
      early.current.push(at)
      setNote('Tulisannya masih dibaca, sebentar lagi langsung ditutup.')
    }
  }

  const pointer = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const unit = (v: number) => Math.min(1, Math.max(0, v))
    const at = { x: unit((e.clientX - r.left) / r.width), y: unit((e.clientY - r.top) / r.height) }
    if (e.type === 'pointerdown') {
      if (e.button) return
      e.currentTarget.setPointerCapture(e.pointerId)
      fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
      setNote('')
      if (fingers.current.size === 2) {
        drop()
        const m = middle()
        pinch.current = { far: m.far, z: cam.z, fx: (m.x - r.left) / r.width, fy: (m.y - r.top) / r.height }
      }
      if (fingers.current.size > 1) return
      const timer = window.setTimeout(() => {
        const first = nearest(spots ?? [], at, r, 14)
        if (first < 0 || touch.current?.mode !== 'wait') return
        Object.assign(touch.current, { mode: 'text', first })
        setPicks([first, first])
      }, 350)
      touch.current = { mode: 'wait', at, x: e.clientX, y: e.clientY, first: -1, timer }
      return
    }
    if (!fingers.current.has(e.pointerId)) return
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const up = e.type === 'pointerup'
    if (pinch.current) {
      if (up) {
        fingers.current.delete(e.pointerId)
        // Jari yang tersisa tidak boleh ikut menggambar kotak.
        if (!fingers.current.size) pinch.current = null
      } else if (fingers.current.size === 2) {
        const [m, p] = [middle(), pinch.current]
        zoom((p.z * m.far) / p.far, m.x, m.y, p.fx, p.fy)
      }
      return
    }
    const t = touch.current
    if (up) fingers.current.delete(e.pointerId)
    if (!t) return
    if (t.mode === 'wait' && Math.hypot(e.clientX - t.x, e.clientY - t.y) > 8) {
      clearTimeout(t.timer)
      t.mode = 'draw'
    }
    const box = { page, x: Math.min(t.at.x, at.x), y: Math.min(t.at.y, at.y), w: Math.abs(t.at.x - at.x), h: Math.abs(t.at.y - at.y) }
    const range: [number, number] = [t.first, t.mode === 'text' ? nearest(spots!, at, r) : -1]
    if (!up) {
      if (t.mode === 'draw') setDraft(box)
      if (t.mode === 'text') setPicks(range)
      return
    }
    drop()
    if (t.mode === 'wait') tap(at, r)
    else if (t.mode === 'text') onChange([...boxes, ...cover(spots!.slice(Math.min(...range), Math.max(...range) + 1), page, r)])
    // Goresan yang terlalu tipis bukan kotak.
    else if (box.w * r.width > 3 && box.h * r.height > 3) onChange([...boxes, box])
  }

  const place = (b: { x: number; y: number; w: number; h: number }) => ({ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` })
  const help = note || (failed ? 'Tulisan gagal dibaca. Tarik untuk membuat kotak.' : !spots ? 'Membaca tulisan. Kotak sudah bisa ditarik.' : spots.length ? 'Ketuk tulisan untuk menutupnya, atau tekan lama lalu geser. Ketuk kotak untuk membukanya lagi.' : 'Tidak ada tulisan yang terbaca. Tarik untuk membuat kotak.')
  if (error) return <Alert title={error.message}>{error.hint}</Alert>
  return (
    <div className="rounded-xl border border-line bg-sunken p-2 lg:p-3">
      <div className="mb-2 flex justify-between gap-2">
        <Button className="px-3!" disabled={!onUndo} onClick={onUndo}><Icon name="undo" />Urungkan</Button>
        <Button className="px-3!" disabled={!boxes.length} onClick={() => onChange([])}>Hapus semua tanda</Button>
      </div>
      <div ref={view} className={`min-h-48 max-h-[55dvh] rounded-lg lg:max-h-[70dvh] ${cam.z > 1 ? 'overflow-auto overscroll-contain' : 'grid items-center overflow-hidden'}`}>
        {!ready && <Loading />}
        <div ref={stage} data-testid="stage" className={`relative mx-auto w-fit cursor-crosshair touch-none select-none [-webkit-touch-callout:none] ${ready ? '' : 'hidden'}`} style={cam.z > 1 ? { width: base.current * cam.z } : undefined}
          onPointerDown={pointer} onPointerMove={pointer} onPointerUp={pointer} onContextMenu={(e) => e.preventDefault()}
          onPointerCancel={(e) => { fingers.current.delete(e.pointerId); if (!fingers.current.size) pinch.current = null; drop() }}>
          <canvas ref={canvas} role="img" aria-label={`Halaman ${page + 1}`} className={`block bg-white ${cam.z > 1 ? 'w-full' : 'max-h-[55dvh] max-w-full lg:max-h-[70dvh]'}`} />
          {[...boxes, ...(draft ? [draft] : [])].filter((b) => b.page === page).map((b, i) => <span key={i} data-testid="mark" className="absolute outline outline-primary/60" style={{ ...place(b), background: color }} />)}
          {picks && spots?.slice(Math.min(...picks), Math.max(...picks) + 1).map((s, i) => <span key={i} data-testid="pick" className="absolute rounded-xs bg-[#1f2fb8]/40" style={place(s)} />)}
        </div>
      </div>
      <div className="mt-2 flex items-center gap-2">
        <p role="status" className="min-w-0 flex-1 text-sm text-muted">{help}</p>
        <Button className="w-11 px-0!" aria-label="Perkecil" disabled={cam.z === 1} onClick={() => step(1 / 1.6)}><Icon name="minus" /></Button>
        <Button className="w-11 px-0!" aria-label="Perbesar" disabled={cam.z === MAX_ZOOM} onClick={() => step(1.6)}><Icon name="add" /></Button>
      </div>
      {doc.count > 1 && <Pager page={page} count={doc.count} onPage={(p) => { setCam({ z: 1, fx: 0, fy: 0, x: 0, y: 0 }); setPage(p) }} />}
    </div>
  )
}
