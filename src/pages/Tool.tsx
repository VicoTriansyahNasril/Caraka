import { useEffect, useMemo, useRef, useState } from 'react'
import { AppError, toAppError } from '../lib/errors'
import { type Output, formatSize } from '../lib/files'
import { runJob } from '../lib/run'
import { canSaveToDevice, isNative, saveOutputs, saveToDevice } from '../lib/save'
import type { Target } from '../lib/convert'
import type { Job, Result } from '../lib/worker'
import { GUIDES } from '../guide'
import { type Tool, problem } from '../tools'
import { Alert, Button } from '../ui/controls'
import { Help } from '../ui/Help'
import { Icon } from '../ui/Icon'
import { Player } from '../ui/Player'
import { Thumb } from '../ui/Thumb'
import { type Progress, Working } from '../ui/Working'
import { Dropzone, FileList, type Item } from '../ui/files'
import { ConvertOptions, TargetPicker, chosen } from './ConvertOptions'
import { EnhancePreview } from './EnhancePreview'
import { Options } from './Options'
import { Peek } from './Peek'
import { type Redact as RedactJob, RedactOptions, RedactStrip, boxesOf, withBoxes } from './RedactFiles'
import { Stage } from './Stage'
import { WatermarkPreview } from './WatermarkPreview'

export function ToolPage({ tool, initial, to }: { tool: Tool; initial: Item[]; to?: Target }) {
  const [items, setItems] = useState(tool.single ? initial.slice(0, 1) : initial)
  const [job, setJob] = useState<Job>(tool.job.op === 'convert' ? { ...tool.job, to } : tool.job)
  const [active, setActive] = useState<number>()
  const [progress, setProgress] = useState<Progress | null>(null)
  const [results, setResults] = useState<Result[] | null>(null)
  const [error, setError] = useState<AppError | null>(null)
  const [past, setPast] = useState<{ job: RedactJob; active?: number }[]>([])
  const abort = useRef<AbortController>(null)
  const top = useRef<HTMLHeadingElement>(null)
  const guide = GUIDES[tool.id]
  const shown = items.find((i) => i.id === active) ?? items[0]

  useEffect(() => () => abort.current?.abort(), [])
  useEffect(() => setError(null), [job, items])
  useEffect(() => { if (results) top.current?.focus() }, [results])

  // Setiap perubahan tanda sensor bisa diurungkan, termasuk hasil pencarian otomatis di semua file.
  const mark = (next: Job) => {
    if (job.op === 'redact' && next.op === 'redact' && (next.boxes !== job.boxes || next.own !== job.own)) setPast([...past, { job, active: shown?.id }])
    setJob(next)
  }
  const undo = () => {
    const last = past.at(-1)
    if (!last || job.op !== 'redact') return
    setPast(past.slice(0, -1))
    setJob({ ...last.job, color: job.color })
    setActive(last.active)
  }

  const start = async () => {
    const ready = job.op === 'convert' ? { ...job, to: chosen(job, items) } : job.op === 'redact' && job.own ? { ...job, lists: items.map((i) => job.own![i.id] ?? []) } : job
    const reason = problem(ready, items)
    if (reason) {
      setError(new AppError(reason))
      // Kolom yang masih kosong langsung dibuka untuk diisi.
      return document.querySelector<HTMLElement>('[data-needed]')?.focus()
    }
    setError(null)
    setProgress({ value: 0 })
    abort.current = new AbortController()
    try {
      setResults(await runJob(ready, items.map((i) => i.file), (value, stage) => setProgress({ value, stage }), abort.current.signal))
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setError(toAppError(e))
    } finally {
      setProgress(null)
    }
  }

  const heading = (text: string) => (
    <div className="mb-5 flex items-center gap-2.5">
      <a href="#/" aria-label="Kembali ke daftar alat" className="-ml-2 grid size-11 place-items-center rounded-lg hover:bg-sunken"><Icon name="back" /></a>
      <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-sunken text-primary"><Icon name={tool.icon} /></span>
      <h1 ref={top} tabIndex={-1} className="font-title text-2xl font-semibold outline-none">{text}</h1>
    </div>
  )

  const list = <FileList items={items} onChange={(next) => { setItems(next); if (tool.single || !next.length) { setJob(tool.job); setPast([]) } }} ordered={tool.ordered} active={shown?.id} onPick={tool.single ? undefined : setActive} />
  const more = !tool.single && <Dropzone compact accept={tool.accept} onAdd={(added) => setItems([...items, ...added])} />

  if (results) return (
    <div className="mx-auto max-w-2xl">
      {heading(results.some((r) => r.outputs.length) ? 'Selesai' : 'Belum berhasil')}
      <Results results={results} zipName={`caraka-${tool.id}.zip`} />
      <div className="mt-6 flex flex-wrap gap-2">
        <Button onClick={() => setResults(null)}>Ubah pengaturan</Button>
        <Button onClick={() => { setResults(null); setItems([]); if (tool.single || job.op === 'redact') { setJob(tool.job); setPast([]) } }}>Olah file lain</Button>
      </div>
    </div>
  )

  return (
    <>
      {heading(tool.title)}
      {!items.length ? (
        <div className="mx-auto max-w-2xl">
          <p className="mb-5 text-lg text-pretty">{guide.about}</p>
          {job.op === 'convert' && <TargetPicker job={job} onChange={setJob} />}
          <Dropzone accept={tool.accept} single={tool.single} camera={tool.camera} onAdd={setItems} />
          <p className="mt-4 flex items-center justify-center gap-2 text-sm text-muted"><Icon name="lock" size={18} />File tidak keluar dari perangkat ini, dan file aslinya tidak diubah.</p>
          <div className="mt-8 rounded-2xl border border-line bg-surface p-5 sm:p-6"><Help guide={guide} /></div>
        </div>
      ) : (
        <div className="grid grid-cols-1 items-start gap-4 lg:gap-6 lg:grid-cols-[minmax(0,1fr)_23rem]">
          <div className="contents lg:block lg:min-w-0 lg:space-y-3">
            {job.op === 'watermark' && <WatermarkPreview item={shown} mark={job.mark} logo={job.logo} onMove={(x, y) => setJob({ ...job, mark: { ...job.mark, x, y } })} />}
            {job.op === 'video' && <Player file={shown.file} label={`Video asli ${shown.file.name}`} />}
            {job.op === 'enhance' && <EnhancePreview item={shown} options={job.options} />}
            {job.op === 'redact' && <Stage key={shown.id} item={shown} job={{ ...job, boxes: boxesOf(job, shown.id) }} onChange={(next) => next.op === 'redact' && mark(withBoxes(job, shown.id, next.boxes))} onUndo={past.length ? undo : undefined} />}
            {job.op === 'redact' && items.length > 1 && <RedactStrip job={job} items={items} active={shown.id} onPick={setActive} />}
            {!tool.single && !/^(watermark|enhance|video|redact)$/.test(job.op) && <Peek key={shown.id} file={shown.file} kind={shown.kind} label={`Pratinjau ${shown.file.name}`} />}
            {tool.single && <Stage item={items[0]} job={job} onChange={setJob} />}
            {job.op === 'redact' && items.length > 1 ? (
              <details className="rounded-xl border border-line bg-surface">
                <summary className="flex min-h-11 items-center px-4 text-sm font-semibold [&::-webkit-details-marker]:hidden">{items.length} file, tambah atau keluarkan</summary>
                <div className="space-y-3 border-t border-line p-3">{list}{more}</div>
              </details>
            ) : <>{list}{more}</>}
          </div>
          <div className="flex min-w-0 flex-col gap-5 lg:sticky lg:top-4">
            {job.op === 'convert' ? <ConvertOptions job={job} items={items} onChange={setJob} /> : job.op === 'redact' ? <RedactOptions job={job} items={items} active={shown.id} onChange={mark} /> : <Options job={job} onChange={setJob} hasPdf={items.some((i) => i.kind === 'pdf')} />}
            <details className="group rounded-xl border border-line bg-surface lg:order-last">
              <summary className="flex min-h-11 list-none items-center justify-between px-4 font-semibold [&::-webkit-details-marker]:hidden">Cara pakai dan penjelasan<span className="transition group-open:rotate-90"><Icon name="right" size={18} /></span></summary>
              <div className="border-t border-line p-4 text-sm lg:[&>div]:grid-cols-1 lg:[&_p]:col-span-1">
                <p className="mb-5">{guide.about}</p>
                <Help guide={guide} />
              </div>
            </details>
            {/* Tombol utama selalu terjangkau jempol, di atas garis home iPhone. */}
            <div className="sticky bottom-0 -mx-4 space-y-2 border-t border-line bg-bg px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:mx-0 sm:px-0 lg:static lg:border-0 lg:p-0">
              {error && <Alert title={error.message}>{error.hint}</Alert>}
              <Button variant="primary" className="w-full" onClick={start}>{tool.action}{items.length > 1 && !tool.ordered ? ` (${items.length} file)` : ''}</Button>
            </div>
          </div>
        </div>
      )}
      {progress !== null && <Working {...progress} item={tool.ordered ? undefined : items[Math.min(items.length - 1, Math.floor(progress.value * items.length))]} onCancel={() => abort.current?.abort()} />}
    </>
  )
}

const extOf = (name: string) => name.split('.').pop()!.toLowerCase()
const blobOf = (o: Output) => new Blob([o.data], { type: o.type })

function Results({ results, zipName }: { results: Result[]; zipName: string }) {
  const [error, setError] = useState<AppError | null>(null)
  const [saved, setSaved] = useState(false)
  // Menu berbagi dan file besar butuh waktu; ketukan berulang tidak boleh menyimpan dua kali.
  const [busy, setBusy] = useState(false)
  const outputs = results.flatMap((r) => r.outputs)
  const [active, setActive] = useState(0)
  const panel = useRef<HTMLDivElement>(null)
  // Hanya hasil yang sedang dilihat yang disalin, supaya memori HP tidak penuh.
  const shown = useMemo(() => outputs[active] && { name: outputs[active].name, file: blobOf(outputs[active]) }, [results, active])
  const pick = (o: Output) => {
    setActive(outputs.indexOf(o))
    panel.current?.scrollIntoView({ block: 'nearest' })
  }
  const count = outputs.length > 1 ? ` semua (${outputs.length} file${isNative ? '' : ', ZIP'})` : ' hasil'
  const attempt = async (task: Promise<void>, done = false) => {
    setError(null)
    setSaved(false)
    setBusy(true)
    try {
      await task
      setSaved(done)
    } catch (e) {
      setError(toAppError(e))
    } finally {
      setBusy(false)
    }
  }
  // Android menyimpan langsung ke folder Download; iPhone dan web memakai cara simpan bawaannya.
  const save = (list = outputs) => void (canSaveToDevice ? attempt(saveToDevice(list), true) : attempt(saveOutputs(list, zipName)))
  return (
    <div className="space-y-4">
      {outputs.length > 0 && (
        <div className="flex gap-2">
          <Button variant="primary" className="flex-1" disabled={busy} onClick={() => save()}><Icon name="save" />{`Simpan${count}`}</Button>
          {canSaveToDevice && <Button disabled={busy} onClick={() => void attempt(saveOutputs(outputs))}>Bagikan</Button>}
        </div>
      )}
      {outputs.length > 0 && <p className="text-sm text-muted">Disimpan sebagai file baru. File aslimu tidak diubah.</p>}
      {shown && <div ref={panel} className="scroll-mt-[calc(env(safe-area-inset-top)+0.5rem)]"><Peek key={active} file={shown.file} kind={extOf(shown.name)} label={shown.file.type.startsWith('video/') ? 'Hasil video' : `Hasil ${shown.name}`} /></div>}
      {saved && <p role="status" className="font-semibold text-good">Tersimpan di Download/Caraka.</p>}
      {error && <Alert title={error.message}>{error.hint}</Alert>}
      <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
        {results.flatMap((r, i) => r.error
          ? [<li key={i} className="p-3 text-sm"><b className="block truncate">{r.source}</b><span className="font-semibold text-danger">{r.error.message}</span> {r.error.hint}</li>]
          : r.outputs.map((o, j) => {
            const smaller = r.outputs.length === 1 && extOf(r.source) === extOf(o.name) ? 1 - o.data.length / r.size : 0
            return (
              <li key={`${i}-${j}`} className={`flex items-center gap-3 py-2 pr-1 pl-2 first:rounded-t-xl last:rounded-b-xl ${outputs.length > 1 && outputs[active] === o ? 'bg-sunken' : ''}`}>
                {outputs.length > 1 && <Thumb of={o} kind={extOf(o.name)} size={o.data.length} read={() => blobOf(o)} />}
                <button type="button" disabled={outputs.length < 2} aria-pressed={outputs.length > 1 ? outputs[active] === o : undefined} onClick={() => pick(o)} className="min-h-11 min-w-0 flex-1 text-left text-sm disabled:cursor-default">
                  <b className="block truncate font-semibold">{o.name}</b>
                  <span className="text-muted">{formatSize(o.data.length)}</span>
                  {smaller >= 0.01 && <span className="font-semibold text-good"> lebih kecil {Math.round(smaller * 100)}% dari {formatSize(r.size)}</span>}
                  {o.note && <span className="block text-muted">{o.note}</span>}
                </button>
                {outputs.length > 1 && <Button variant="bare" className="w-11 px-0!" aria-label={`Simpan ${o.name}`} disabled={busy} onClick={() => save([o])}><Icon name="save" /></Button>}
              </li>
            )
          }))}
      </ul>
    </div>
  )
}
