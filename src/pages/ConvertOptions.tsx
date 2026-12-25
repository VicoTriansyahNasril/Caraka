import { useEffect, useState } from 'react'
import { FORMATS, type Sizes, type Target, hasQuality, sourcesFor, targetsFor } from '../lib/convert'
import { formatSize, isOffice, isVideo } from '../lib/files'
import { guessSizes, runJob } from '../lib/run'
import type { Job } from '../lib/worker'
import { Choices } from '../ui/controls'
import type { Item } from '../ui/files'

type Convert = Extract<Job, { op: 'convert' }>
/** Pilihan pengguna, atau format yang disarankan bila pilihannya tidak cocok dengan file ini. */
export const chosen = (job: Convert, items: Item[]) => { const list = targetsFor(items); return job.to && list.includes(job.to) ? job.to : list[0] }

const NAMES = { pdf: 'PDF', docx: 'Word', xlsx: 'Excel', csv: 'CSV', jpg: 'gambar', png: 'gambar', webp: 'gambar', mp4: 'video', mov: 'video', webm: 'video', mkv: 'video' }
/** Dokumen sebesar ini cukup ringan untuk dicoba dulu, supaya ukurannya pasti. */
const TRIAL = 3e6

const card = 'relative flex min-h-19 flex-col justify-center rounded-xl border-2 border-line bg-surface px-3 py-2.5 text-left transition hover:border-primary has-checked:border-primary has-checked:bg-primary has-checked:text-on-primary has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-primary'

/** Sebelum memilih file: tujuan boleh ditentukan lebih dulu. */
export function TargetPicker({ job, onChange }: { job: Convert; onChange: (job: Job) => void }) {
  return (
    <fieldset className="mb-5">
      <legend className="mb-2 font-semibold">Mau diubah menjadi apa?</legend>
      <div className="flex flex-wrap gap-2">
        {(['pdf', 'docx', 'xlsx', 'jpg', 'png', 'webp', 'svg', 'mp4'] as Target[]).map((t) => (
          <button key={t} type="button" aria-pressed={job.to === t} onClick={() => onChange({ ...job, to: job.to === t ? undefined : t })} className="min-h-11 rounded-full border border-line bg-surface px-4 font-semibold transition hover:border-primary aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-on-primary">{FORMATS[t].label}</button>
        ))}
      </div>
      <p className="mt-2 text-sm text-muted" role="status">{job.to ? `Bisa dari ${new Intl.ListFormat('id', { type: 'disjunction' }).format([...new Set(sourcesFor(job.to).map((k) => NAMES[k]))])}.` : 'Boleh dilewati. Pilihan yang cocok muncul setelah file dipilih.'}</p>
    </fieldset>
  )
}

export function ConvertOptions({ job, items, onChange }: { job: Convert; items: Item[]; onChange: (job: Job) => void }) {
  const targets = targetsFor(items)
  const to = chosen(job, items)
  const { quality } = job
  const [guess, setGuess] = useState<Sizes | null>(null)
  const [trial, setTrial] = useState<{ key: string; size: number | null } | null>(null)
  const files = items.map((i) => i.id).join()
  const total = items.reduce((n, i) => n + (i.from?.size ?? i.file.size), 0)
  const key = `${files}|${to}|${quality}`

  useEffect(() => {
    const stop = new AbortController()
    setGuess(null)
    if (targets.length) guessSizes({ targets, quality }, items.map((i) => i.file), stop.signal).then(setGuess, () => {})
    return () => stop.abort()
  }, [files, quality])

  // Untuk dokumen, ukuran tidak bisa ditaksir dari contoh, jadi hasilnya benar-benar dibuat di belakang layar.
  const size = guess?.sizes[to]
  const canTry = !!guess && size === undefined && !items.some((i) => isVideo(i.kind)) && items.reduce((n, i) => n + i.file.size, 0) < TRIAL
  useEffect(() => {
    if (!canTry) return
    const stop = new AbortController()
    const timer = setTimeout(() => {
      runJob({ ...job, to }, items.map((i) => i.file), () => {}, stop.signal)
        .then((r) => setTrial({ key, size: r.some((x) => x.error) ? null : r.reduce((n, x) => n + x.outputs.reduce((m, o) => m + o.data.length, 0), 0) }), () => {})
    }, 400)
    return () => { clearTimeout(timer); stop.abort() }
  }, [canTry, key, job.trace])

  if (!targets.length) return <p role="alert" className="rounded-xl border border-line bg-surface p-4 text-sm"><b className="block">File ini tidak punya format tujuan yang sama.</b>Keluarkan salah satunya, atau ubah satu per satu.</p>

  const known = size ?? (trial?.key === key ? trial.size ?? undefined : undefined)
  const label = (t: Target) => { const n = t === to ? known : guess?.sizes[t]; return n === undefined ? null : `± ${formatSize(n)}` }
  const busy = !guess || (canTry && trial?.key !== key)
  // Membandingkan ukuran hanya berguna bila jenisnya sama, misalnya foto ke foto.
  const change = known === undefined || !items.every((i) => (isVideo(i.kind) ? to !== 'm4a' : /^(jpg|png|webp)$/.test(i.kind) && /^(jpg|png|webp)$/.test(to))) ? 0 : known / total - 1
  const lossy = hasQuality(to, items)
  return (
    <>
      {job.to && job.to !== to && <p role="status" className="rounded-xl border border-line bg-surface p-3 text-sm">File ini tidak bisa langsung menjadi {FORMATS[job.to].label}. Ini pilihan yang cocok.</p>}
      <fieldset>
        <legend className="mb-2 text-sm font-semibold">Ubah menjadi</legend>
        <div className="grid grid-cols-2 gap-2">
          {targets.map((t) => (
            <label key={t} className={card}>
              <input type="radio" name="tujuan" className="sr-only" checked={t === to} onChange={() => onChange({ ...job, to: t })} />
              <span className="flex items-baseline justify-between gap-2"><b className="text-lg font-semibold">{FORMATS[t].label}</b><span className="text-xs tabular-nums whitespace-nowrap opacity-80">{label(t)}</span></span>
              <span className="text-xs opacity-80">{FORMATS[t].hint}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {lossy && <Choices label={/^(mp4|webm)$/.test(to) ? 'Mutu video' : 'Mutu'} value={quality} onChange={(quality) => onChange({ ...job, quality })} options={[{ value: 'high', label: 'Tinggi' }, { value: 'medium', label: 'Sedang' }, { value: 'small', label: 'Hemat', hint: 'Paling kecil' }]} />}
      {to === 'svg' && <Choices label="Cara membuat SVG" columns={1} value={(job.trace ?? guess?.flat) ? 'trace' : 'exact'} onChange={(v) => onChange({ ...job, trace: v === 'trace' })} options={[{ value: 'exact', label: 'Sama persis', hint: 'Gambar asli di dalam SVG, cocok untuk foto' }, { value: 'trace', label: 'Garis vektor', hint: 'Digambar ulang, tajam saat dibesarkan, cocok untuk logo' }]} />}
      <p className="text-sm text-muted" role="status" data-testid="ukuran">
        {known !== undefined
          ? <>Perkiraan hasil <b className="font-semibold text-ink">{formatSize(known)}</b> dari {formatSize(total)}{Math.abs(change) >= 0.03 && Math.abs(change) < 9 ? `, ${change < 0 ? 'lebih kecil' : 'lebih besar'} ${Math.round(Math.abs(change) * 100)}%` : ''}.</>
          : busy ? 'Menghitung perkiraan ukuran...' : 'Ukuran hasil terlihat setelah selesai.'}
      </p>
      {items.some((i) => isOffice(i.kind)) && <p className="text-sm text-muted">Warna, garis, sel gabungan, dan gambar ikut dibawa ke PDF. Font diganti yang paling mirip.</p>}
    </>
  )
}
