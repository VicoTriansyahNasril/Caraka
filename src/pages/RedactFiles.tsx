import { useEffect, useState } from 'react'
import type { Box } from '../lib/extra'
import { type AppError, toAppError } from '../lib/errors'
import { findData } from '../lib/run'
import type { Job } from '../lib/worker'
import { Alert, Button, Choices, Field } from '../ui/controls'
import { Icon } from '../ui/Icon'
import { Working, type Progress } from '../ui/Working'
import type { Item } from '../ui/files'

export type Redact = Extract<Job, { op: 'redact' }>
export const boxesOf = (job: Redact, id: number) => (job.own ? job.own[id] ?? [] : job.boxes)
export const withBoxes = (job: Redact, id: number, boxes: Box[]): Redact => (job.own ? { ...job, own: { ...job.own, [id]: boxes } } : { ...job, boxes })

/** Pratinjau kecil semua file, supaya posisi kotak di tiap gambar bisa diperiksa sebelum disensor. */
export function RedactStrip({ job, items, active, onPick }: { job: Redact; items: Item[]; active: number; onPick: (id: number) => void }) {
  const [urls, setUrls] = useState<Record<number, string>>({})
  const [ratios, setRatios] = useState<Record<number, number>>({})
  useEffect(() => {
    const next = Object.fromEntries(items.filter((i) => i.kind !== 'pdf').map((i) => [i.id, URL.createObjectURL(i.file)]))
    setUrls(next)
    return () => Object.values(next).forEach((u) => URL.revokeObjectURL(u))
  }, [items])
  const main = ratios[items[0].id]
  const odd = items.filter((i) => ratios[i.id] && main && Math.abs(ratios[i.id] / main - 1) > 0.03)
  return (
    <>
      <ul aria-label="Periksa semua file" className="flex gap-2 overflow-x-auto pb-1">
        {items.map((i) => {
          const boxes = boxesOf(job, i.id)
          return (
            <li key={i.id} className="shrink-0">
              <button type="button" aria-pressed={i.id === active} aria-label={`Periksa ${i.file.name}, ${boxes.length} kotak`} onClick={() => onPick(i.id)} className="block w-24 rounded-lg border-2 border-line bg-surface p-1 text-xs aria-pressed:border-primary">
                <span className="grid h-20 place-items-center">
                  {urls[i.id] ? (
                    <span className="relative">
                      <img src={urls[i.id]} alt="" loading="lazy" decoding="async" className="block max-h-20 max-w-full" onLoad={(e) => { const { naturalWidth: w, naturalHeight: h } = e.currentTarget; setRatios((r) => ({ ...r, [i.id]: w / h })) }} />
                      {boxes.map((b, n) => <span key={n} className="absolute outline outline-primary/60" style={{ background: job.color ?? '#000', left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` }} />)}
                    </span>
                  ) : <Icon name="pages" />}
                </span>
                <span className={`mt-1 block truncate ${boxes.length ? 'text-muted' : 'font-semibold text-danger'}`}>{boxes.length ? `${boxes.length} kotak` : 'Belum ada'}</span>
              </button>
            </li>
          )
        })}
      </ul>
      {!job.own && odd.length > 0 && <p role="status" className="rounded-xl border border-line bg-surface p-3 text-sm"><b>Bentuk {odd.length} gambar berbeda.</b> Kotaknya bisa meleset di {odd.slice(0, 3).map((i) => i.file.name).join(', ')}{odd.length > 3 ? ', dan lainnya' : ''}. Periksa dulu, atau pilih Atur per file.</p>}
    </>
  )
}

const COLORS = { Hitam: '#000000', Putih: '#ffffff', 'Abu-abu': '#8a8d99', Biru: '#1f2fb8' }

export function RedactOptions({ job, items, active, onChange }: { job: Redact; items: Item[]; active: number; onChange: (job: Job) => void }) {
  const [words, setWords] = useState('')
  const [progress, setProgress] = useState<Progress | null>(null)
  const [stop, setStop] = useState<AbortController | null>(null)
  const [found, setFound] = useState<string | null>(null)
  const [error, setError] = useState<AppError | null>(null)
  const boxes = boxesOf(job, active)
  const color = job.color ?? COLORS.Hitam
  const own = () => Object.fromEntries(items.map((i) => [i.id, boxesOf(job, i.id)]))

  const search = async () => {
    const control = new AbortController()
    setStop(control)
    setProgress({ value: 0 })
    setFound(null)
    setError(null)
    try {
      const lists = await findData(items.map((i) => i.file), words.split(','), (value, stage) => setProgress({ value, stage }), control.signal)
      const total = lists.reduce((n, l) => n + l.length, 0)
      const missed = lists.filter((l) => !l.length).length
      if (items.length > 1) onChange({ ...job, own: Object.fromEntries(items.map((i, n) => [i.id, [...boxesOf(job, i.id), ...lists[n]]])) })
      else onChange({ ...job, boxes: [...job.boxes, ...lists[0]] })
      setFound(total ? `${total} bagian ditandai${missed ? `, tetapi ${missed} file tidak menemukan apa pun` : ''}. Periksa semuanya, karena pencarian bisa terlewat.` : 'Tidak ada yang ditemukan. Tandai sendiri di gambarnya.')
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setError(toAppError(e))
    } finally {
      setProgress(null)
    }
  }

  return (
    <>
      <p className="text-sm text-muted">Data di balik kotak benar-benar dihapus dari file hasil.{items.some((i) => i.kind === 'pdf') && ' Halaman PDF menjadi gambar, jadi teksnya tidak bisa disalin lagi.'}</p>
      {items.length > 1 && <Choices label="Posisi kotak" columns={2} value={job.own ? 'own' : 'same'} onChange={(v) => onChange(v === 'own' ? { ...job, own: own() } : { ...job, boxes, own: undefined })} options={[{ value: 'same', label: 'Sama di semua', hint: 'Tandai sekali saja' }, { value: 'own', label: 'Atur per file', hint: 'Geser yang berbeda' }]} />}
      <div className="space-y-3 rounded-xl border border-line bg-surface p-4">
        <Field label="Cari otomatis" hint="NIK, NPWP, telepon, email, dan nomor rekening ikut dicari. Wajah perlu ditandai sendiri."><input className="input" value={words} placeholder="Tambah kata, misalnya nama" onChange={(e) => setWords(e.target.value)} /></Field>
        <Button className="w-full" onClick={() => void search()}><Icon name="search" />Cari dan tandai</Button>
        {found && <p role="status" className="text-sm font-semibold">{found}</p>}
        {error && <Alert title={error.message}>{error.hint}</Alert>}
      </div>
      <div className="space-y-2">
        <fieldset>
          <legend className="mb-1.5 text-sm font-semibold">Warna penutup</legend>
          <div className="flex flex-wrap gap-2">
            {Object.entries(COLORS).map(([name, value]) => <button key={value} type="button" aria-label={name} aria-pressed={color === value} onClick={() => onChange({ ...job, color: value })} style={{ background: value }} className="size-11 rounded-lg border border-line aria-pressed:outline-3 aria-pressed:outline-offset-2 aria-pressed:outline-primary" />)}
            <label className="flex h-11 items-center gap-2 rounded-lg border border-line bg-surface pr-3 pl-1 text-sm font-semibold"><input type="color" value={color} onChange={(e) => onChange({ ...job, color: e.target.value })} className="h-9 w-10 cursor-pointer bg-transparent" />Warna lain</label>
          </div>
        </fieldset>
        <p className="text-sm text-muted">Semua warna menutup sama rapatnya. Buram dan mosaik sengaja tidak ada, karena isinya kadang masih bisa ditebak.</p>
      </div>
      {progress && <Working {...progress} onCancel={() => stop?.abort()} />}
    </>
  )
}
