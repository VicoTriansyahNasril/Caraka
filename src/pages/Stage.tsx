import { type PointerEvent, type ReactNode, useEffect, useRef, useState } from 'react'
import { type AppError, toAppError } from '../lib/errors'
import type { Box } from '../lib/extra'
import { type Preview, openDoc } from '../lib/preview'
import { findCorners } from '../lib/scan'
import type { Job } from '../lib/worker'
import { Loading } from '../ui/Brand'
import { Alert, Button } from '../ui/controls'
import { Icon } from '../ui/Icon'
import type { Item } from '../ui/files'
import { Organizer } from './Organizer'
import { RedactCanvas } from './RedactCanvas'

type Props = { item: Item; job: Job; onChange: (job: Job) => void; onUndo?: () => void }

/** Area kerja untuk alat yang mengolah satu file secara visual. */
export function Stage({ item, job, onChange, onUndo }: Props) {
  const [doc, setDoc] = useState<Preview | null>(null)
  const [error, setError] = useState<AppError | null>(null)
  useEffect(() => {
    let live = true
    const opened = openDoc(item)
    opened.then((d) => live && setDoc(d), (e) => live && setError(toAppError(e)))
    return () => {
      live = false
      opened.then((d) => d.close(), () => {})
    }
  }, [item])

  if (error) return <Alert title={error.message}>{error.hint}</Alert>
  if (!doc) return <div className="grid min-h-60 place-items-center rounded-xl border border-line bg-sunken"><Loading /></div>
  if (job.op === 'redact') return <RedactCanvas doc={doc} file={item.file} boxes={job.boxes} color={job.color} onChange={(boxes) => onChange({ ...job, boxes })} onUndo={onUndo} />
  return job.op === 'organize' ? <Organizer doc={doc} plan={job.plan ?? []} onChange={(plan) => onChange({ ...job, plan })} /> : <PageEditor doc={doc} job={job} onChange={onChange} />
}

export const Pager = ({ page, count, onPage, children }: { page: number; count: number; onPage: (page: number) => void; children?: ReactNode }) => (
  <div className="mt-2 flex items-center justify-center gap-2">
    <Button className="w-11 px-0!" aria-label="Halaman sebelumnya" disabled={!page} onClick={() => onPage(page - 1)}><Icon name="left" /></Button>
    <span className="min-w-20 text-center text-sm font-semibold tabular-nums">{page + 1} / {count}</span>
    <Button className="w-11 px-0!" aria-label="Halaman berikutnya" disabled={page === count - 1} onClick={() => onPage(page + 1)}><Icon name="right" /></Button>
    {children}
  </div>
)

function PageEditor({ doc, job, onChange }: { doc: Preview; job: Job; onChange: (job: Job) => void }) {
  const [page, setPage] = useState(0)
  const [size, setSize] = useState<{ w: number; h: number } | null>(null)
  const [error, setError] = useState<AppError | null>(null)
  const [ink, setInk] = useState<{ url: string; ratio: number } | null>(null)
  const [draft, setDraft] = useState<Box | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const from = useRef({ x: 0, y: 0 })
  const corner = useRef(0)
  const latest = useRef(job)
  latest.current = job

  useEffect(() => {
    let live = true
    doc.render(page).then((c) => {
      if (!live || !canvas.current) return
      Object.assign(canvas.current, { width: c.width, height: c.height })
      canvas.current.getContext('2d')!.drawImage(c, 0, 0)
      setSize({ w: c.width, h: c.height })
      const now = latest.current
      if (now.op !== 'scan') return
      const s = 320 / Math.max(c.width, c.height)
      const small = Object.assign(document.createElement('canvas'), { width: Math.round(c.width * s), height: Math.round(c.height * s) })
      const ctx = small.getContext('2d')!
      ctx.drawImage(c, 0, 0, small.width, small.height)
      onChange({ ...now, corners: findCorners(ctx.getImageData(0, 0, small.width, small.height)) })
    }, (e) => live && setError(toAppError(e)))
    return () => { live = false }
  }, [doc, page])

  const inkBlob = job.op === 'sign' ? job.ink : undefined
  useEffect(() => {
    if (!inkBlob) return setInk(null)
    const url = URL.createObjectURL(inkBlob)
    const img = new Image()
    img.onload = () => setInk({ url, ratio: img.height / img.width })
    img.src = url
    return () => URL.revokeObjectURL(url)
  }, [inkBlob])

  // Tinggi kotak mengikuti proporsi tanda tangan, supaya tidak gepeng.
  const fitted = job.op === 'sign' && size && ink ? (job.box.w * size.w * ink.ratio) / size.h : 0
  useEffect(() => {
    if (job.op === 'sign' && fitted && Math.abs(job.box.h - fitted) > 0.0005) onChange({ ...job, box: { ...job.box, h: fitted } })
  })

  const pointer = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const unit = (v: number) => Math.min(1, Math.max(0, v))
    const at = { x: unit((e.clientX - r.left) / r.width), y: unit((e.clientY - r.top) / r.height) }
    if (e.type === 'pointerdown') {
      e.currentTarget.setPointerCapture(e.pointerId)
      from.current = at
    }
    if (job.op === 'scan') {
      if (!e.buttons) return
      const far = (p: { x: number; y: number }) => Math.hypot((p.x - at.x) * r.width, (p.y - at.y) * r.height)
      if (e.type === 'pointerdown') corner.current = job.corners.reduce((best, p, i) => (far(p) < far(job.corners[best]) ? i : best), 0)
      return onChange({ ...job, corners: job.corners.map((p, i) => (i === corner.current ? at : p)) })
    }
    if (job.op === 'sign') {
      if (!e.buttons || !job.ink) return
      const { w, h } = job.box
      return onChange({ ...job, box: { page, w, h, x: Math.min(1 - w, Math.max(0, at.x - w / 2)), y: Math.min(1 - h, Math.max(0, at.y - h / 2)) } })
    }
    const s = from.current
    const box = { page, x: Math.min(s.x, at.x), y: Math.min(s.y, at.y), w: Math.abs(s.x - at.x), h: Math.abs(s.y - at.y) }
    if (e.type !== 'pointerup') return void (e.buttons && setDraft(box))
    setDraft(null)
    // Sentuhan tanpa tarikan diabaikan.
    if (box.w < 0.008 || box.h < 0.004) return
    if (job.op === 'edit') onChange({ ...job, edit: { ...job.edit, crop: { x: box.x, y: box.y, w: box.w, h: box.h } } })
  }

  const place = (b: Omit<Box, 'page'>) => ({ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` })
  const crop = job.op === 'edit' ? (draft ?? job.edit.crop) : null
  if (error) return <Alert title={error.message}>{error.hint}</Alert>
  return (
    <div className="rounded-xl border border-line bg-sunken p-2 lg:p-3">
      <div className="grid min-h-48 place-items-center overflow-hidden">
        {!size && <Loading />}
        <div className={`relative cursor-crosshair touch-none select-none ${size ? '' : 'hidden'}`} data-testid="stage" onPointerDown={pointer} onPointerMove={pointer} onPointerUp={pointer} onPointerCancel={() => setDraft(null)}
          style={job.op === 'edit' ? { transform: `scaleX(${job.edit.flip ? -1 : 1}) rotate(${job.edit.turn}deg) scale(${job.edit.turn % 180 && size ? Math.min(size.w / size.h, size.h / size.w) : 1})` } : undefined}>
          <canvas ref={canvas} role="img" aria-label={`Halaman ${page + 1}`} className="block max-h-[55dvh] max-w-full bg-white lg:max-h-[70dvh]" />
          {crop && <span className="absolute border-2 border-white shadow-[0_0_0_9999px_rgb(0_0_0/0.55)]" style={place(crop)} />}
          {job.op === 'scan' && (
            <>
              <svg viewBox="0 0 1 1" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 size-full"><polygon points={job.corners.map((p) => `${p.x},${p.y}`).join(' ')} fill="#1f2fb82e" stroke="#1f2fb8" strokeWidth="3" vectorEffect="non-scaling-stroke" /></svg>
              {job.corners.map((p, i) => <span key={i} data-testid="corner" className="pointer-events-none absolute size-7 -translate-1/2 rounded-full border-4 border-white bg-[#1f2fb8]" style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%` }} />)}
            </>
          )}
          {job.op === 'sign' && ink && job.box.page === page && <img src={ink.url} alt="Tanda tangan" draggable={false} className="absolute cursor-move outline-2 outline-primary outline-dashed" style={place({ ...job.box, h: fitted })} />}
        </div>
      </div>
      {doc.count > 1 && (
        <Pager page={page} count={doc.count} onPage={setPage}>
          {job.op === 'sign' && job.ink && job.box.page !== page && <Button onClick={() => onChange({ ...job, box: { ...job.box, page } })}>Taruh di sini</Button>}
        </Pager>
      )}
    </div>
  )
}
