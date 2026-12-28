import { useEffect, useRef, useState } from 'react'
import { createEta, sayLeft } from '../lib/eta'
import { Loading } from './Brand'
import { Button } from './controls'
import { Icon } from './Icon'
import { Thumb } from './Thumb'
import type { Item } from './files'

export type Progress = { value: number; stage?: string }

/** Layar tunggu: tahap yang sedang berjalan, kemajuan yang sebenarnya, dan perkiraan sisa waktu. */
export function Working({ value, stage, item, onCancel }: Progress & { item?: Item; onCancel: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [start] = useState(() => performance.now())
  const [eta] = useState(() => createEta(start))
  const [now, setNow] = useState(start)
  const percent = Math.min(99, Math.round(value * 100))

  useEffect(() => {
    dialog.current?.showModal()
    const title = document.title
    const timer = setInterval(() => setNow(performance.now()), 1000)
    // Layar HP yang mati akan menghentikan pekerjaan.
    const awake = navigator.wakeLock?.request('screen').catch(() => null)
    return () => {
      clearInterval(timer)
      document.title = title
      void awake?.then((lock) => lock?.release())
    }
  }, [])
  useEffect(() => { eta[/Membaca/.test(stage ?? '') ? 'prepare' : 'add'](performance.now(), value) }, [eta, value, stage])
  // Terlihat di tab, supaya bisa ditinggal ke halaman lain.
  useEffect(() => { if (now - start > 3000) document.title = `${percent}% | Caraka` }, [percent, now, start])

  const long = now - start > 4000
  const left = eta.left(now)
  const line = eta.idle(now) > 10_000 ? 'Masih berjalan. Bagian ini memang butuh waktu lebih lama.' : left !== null ? sayLeft(left) : long ? 'Menghitung sisa waktu...' : 'Sebentar ya'
  return (
    <dialog ref={dialog} onCancel={onCancel} aria-label="Sedang memproses" className="appear m-auto w-[min(23rem,calc(100vw-2rem))] rounded-3xl border border-line bg-bg p-6 text-center text-ink backdrop:bg-black/50">
      <span className="inline-block"><Loading size={88} /></span>
      <p className="mt-3 font-title text-lg font-semibold">{stage ?? 'Memproses file'}</p>
      {/* Pekerjaan singkat tidak perlu membaca filenya sekali lagi. */}
      {item && now - start > 900 && <p className="mt-3 flex items-center gap-3 rounded-xl border border-line bg-surface p-2 text-left text-sm"><Thumb of={item.file} kind={item.kind} size={item.file.size} read={() => item.file} /><span className="truncate">{item.file.name}</span></p>}
      <div role="progressbar" aria-label="Kemajuan" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} className="mt-4 h-3 overflow-hidden rounded-full bg-sunken">
        <div className="flow h-full rounded-full bg-primary transition-[width] duration-700 ease-out" style={{ width: `${Math.max(3, value * 100)}%` }} />
      </div>
      <p className="mt-2 flex justify-between gap-3 text-sm"><span className="text-left text-muted">{line}</span><b className="font-semibold tabular-nums">{percent}%</b></p>
      <p className="mt-5 flex items-center justify-center gap-2 text-sm text-muted"><Icon name="lock" size={16} />{long ? 'Biarkan halaman ini terbuka. File aslimu aman.' : 'File tetap di perangkatmu.'}</p>
      <Button className="mt-4 w-full" onClick={onCancel}>Batal</Button>
    </dialog>
  )
}
