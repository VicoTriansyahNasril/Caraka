import { useState } from 'react'
import { type Watermark, defaultWatermark } from '../lib/watermark'
import type { Job } from '../lib/worker'
import { Button, Choices, Field, Slider, Toggle } from '../ui/controls'
import { Icon } from '../ui/Icon'

type WatermarkJob = Extract<Job, { op: 'watermark' }>
type Props = { job: WatermarkJob; onChange: (job: WatermarkJob) => void; hasPdf: boolean }
type Saved = { name: string; mark: Watermark }

/** Gaya hanya mengubah susunan; teks, font, dan warna pilihan pengguna dipertahankan. */
const STYLES: Record<string, Partial<Watermark>> = {
  Satuan: { tile: false, size: 10, opacity: 0.35, rotate: -30, x: 0.5, y: 0.5, frame: false },
  'Penuh kecil': { tile: true, size: 2.5, opacity: 0.3, rotate: -30, gap: 1.6, stagger: true, frame: false },
  'Penuh besar': { tile: true, size: 6, opacity: 0.2, rotate: -30, gap: 1.8, stagger: true, frame: false },
  Pojok: { tile: false, size: 4, opacity: 0.8, rotate: 0, x: 1, y: 1, frame: false },
  Stempel: { tile: false, size: 8, opacity: 0.7, rotate: -12, x: 0.5, y: 0.5, frame: true },
}
const COLORS = { Biru: '#1F2FB8', Hitam: '#000000', Putih: '#FFFFFF', Abu: '#808080', Merah: '#C62828' }
const FONTS = { 'Plus Jakarta Sans Variable': 'Jakarta', 'Unbounded Variable': 'Unbounded', Georgia: 'Serif', 'Courier New': 'Mesin tik' }
const SPOTS = [0, 0.5, 1].flatMap((y) => [0, 0.5, 1].map((x) => ({ x, y })))
const spotName = ({ x, y }: { x: number; y: number }) => `${['atas', 'tengah', 'bawah'][y * 2]} ${['kiri', 'tengah', 'kanan'][x * 2]}`

function readSaved(): Saved[] {
  try {
    const list = JSON.parse(localStorage.getItem('template') ?? '[]')
    return Array.isArray(list) ? list.map((s) => ({ name: String(s.name), mark: { ...defaultWatermark, ...s.mark } })) : []
  } catch {
    return []
  }
}

export function WatermarkOptions({ job, onChange, hasPdf }: Props) {
  const { mark } = job
  const set = (patch: Partial<Watermark>) => onChange({ ...job, mark: { ...mark, ...patch } })
  const [saved, setSaved] = useState(readSaved)
  const [purpose, setPurpose] = useState('')
  const store = (list: Saved[]) => {
    localStorage.setItem('template', JSON.stringify(list))
    setSaved(list)
  }
  const idCard = () => {
    const date = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })
    set({ ...STYLES['Penuh kecil'], kind: 'text', size: 4, opacity: 0.4, gap: 1, text: `Hanya untuk ${purpose.trim() || 'verifikasi'}\n${date}` })
  }
  const style = Object.keys(STYLES).find((k) => Object.entries(STYLES[k]).every(([key, v]) => mark[key as keyof Watermark] === v)) ?? null

  return (
    <div className="space-y-5">
      <Choices label="Isi" value={mark.kind} onChange={(kind) => set({ kind })} options={[{ value: 'text', label: 'Teks' }, { value: 'logo', label: 'Logo' }]} />
      {mark.kind === 'text' ? (
        <Field label="Teks watermark" hint="Wajib diisi. Boleh beberapa baris."><textarea className="input" data-needed={!mark.text.trim() || undefined} placeholder="Tulis nama atau keperluanmu" rows={2} maxLength={300} value={mark.text} onChange={(e) => set({ text: e.target.value })} /></Field>
      ) : (
        <Field label="Gambar logo" hint={job.logo ? (job.logo as File).name : 'PNG transparan memberi hasil terbaik.'}>
          <input type="file" accept="image/png,image/jpeg,image/webp" data-testid="logo" data-needed={!job.logo || undefined} className="input file:mr-3 file:rounded-md file:border-0 file:bg-sunken file:px-3 file:py-1 file:font-semibold file:text-ink" onChange={(e) => e.target.files?.[0] && onChange({ ...job, logo: e.target.files[0] })} />
        </Field>
      )}

      <Choices label="Susunan" columns={3} value={style} onChange={(k) => set(STYLES[k])} options={Object.keys(STYLES).map((k) => ({ value: k, label: k }))} />

      <details className="rounded-lg border border-line bg-surface px-3">
        <summary className="flex min-h-11 items-center gap-2 text-sm font-semibold"><Icon name="lock" size={18} />Lindungi KTP atau dokumen pribadi</summary>
        <div className="space-y-3 pb-3">
          <Field label="Dokumen ini untuk apa?" hint="Tanggal hari ini ditambahkan otomatis."><input className="input" value={purpose} placeholder="pendaftaran di Bank X" onChange={(e) => setPurpose(e.target.value)} /></Field>
          <Button className="w-full" onClick={idCard}>Pasang di seluruh dokumen</Button>
        </div>
      </details>

      <Slider label="Ukuran" value={mark.size} min={1} max={30} step={0.5} onChange={(size) => set({ size })} />
      <Slider label="Kepekatan" value={Math.round(mark.opacity * 100)} min={5} max={100} unit="%" onChange={(v) => set({ opacity: v / 100 })} />
      <Slider label="Kemiringan" value={mark.rotate} min={-90} max={90} unit="°" onChange={(rotate) => set({ rotate })} />

      {mark.tile ? (
        <>
          <Slider label="Jarak" value={mark.gap} min={0.2} max={8} step={0.2} unit="x" onChange={(gap) => set({ gap })} />
          <Toggle label="Susunan selang-seling" checked={mark.stagger} onChange={(stagger) => set({ stagger })} />
        </>
      ) : (
        <fieldset>
          <legend className="mb-1.5 text-sm font-semibold">Posisi <span className="font-normal text-muted">(atau geser di pratinjau)</span></legend>
          <div className="grid w-40 grid-cols-3 gap-1.5">
            {SPOTS.map((s) => {
              const on = mark.x === s.x && mark.y === s.y
              return <button key={spotName(s)} type="button" aria-label={spotName(s)} aria-pressed={on} onClick={() => set(s)} className={`h-11 rounded-md border transition ${on ? 'border-primary bg-primary' : 'border-line bg-surface hover:border-primary'}`} />
            })}
          </div>
        </fieldset>
      )}

      {mark.kind === 'text' && (
        <>
          <fieldset>
            <legend className="mb-1.5 text-sm font-semibold">Warna</legend>
            <div className="flex flex-wrap gap-2">
              {Object.entries(COLORS).map(([name, color]) => <button key={color} type="button" aria-label={name} aria-pressed={mark.color === color} onClick={() => set({ color })} style={{ background: color }} className="size-11 rounded-lg border border-line aria-pressed:outline-3 aria-pressed:outline-offset-2 aria-pressed:outline-primary" />)}
              <input type="color" aria-label="Warna lain" value={mark.color} onChange={(e) => set({ color: e.target.value })} className="h-11 w-14 rounded-lg border border-line bg-surface p-1" />
            </div>
          </fieldset>
          <Choices label="Huruf" columns={2} value={mark.font} onChange={(font) => set({ font })} options={Object.entries(FONTS).map(([value, label]) => ({ value, label }))} />
          <Toggle label="Garis tepi huruf saja" checked={mark.outline} onChange={(outline) => set({ outline })} />
        </>
      )}
      <Toggle label="Beri bingkai" checked={mark.frame} onChange={(frame) => set({ frame })} />
      {hasPdf && <Field label="Halaman PDF" hint="Kosongkan untuk semua halaman. Contoh: 1-3, 5"><input className="input" value={job.pages} placeholder="Semua halaman" onChange={(e) => onChange({ ...job, pages: e.target.value })} /></Field>}

      <fieldset>
        <legend className="mb-1.5 text-sm font-semibold">Template</legend>
        <div className="flex flex-wrap gap-2">
          {saved.map((s, i) => (
            <span key={i} className="inline-flex max-w-full items-center rounded-lg border border-line bg-surface">
              <button type="button" className="min-h-11 max-w-44 truncate pl-3 text-sm font-semibold" onClick={() => onChange({ ...job, mark: { ...s.mark, text: s.mark.text.trim() ? s.mark.text : mark.text } })}>{s.name}</button>
              <Button variant="bare" className="w-10 px-0!" aria-label={`Hapus template ${s.name}`} onClick={() => store(saved.filter((_, n) => n !== i))}><Icon name="close" size={16} /></Button>
            </span>
          ))}
          <Button onClick={() => store([...saved, { name: mark.kind === 'logo' ? `Logo ${style ?? ''}`.trim() : mark.text.split('\n')[0].slice(0, 40) || 'Tanpa teks', mark }])}><Icon name="add" size={18} />Simpan susunan ini</Button>
        </div>
      </fieldset>
    </div>
  )
}
