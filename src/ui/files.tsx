import { type ReactNode, useRef, useState } from 'react'
import { type Kind, formatSize, sniff } from '../lib/files'
import { Alert, Button } from './controls'
import { Icon } from './Icon'

export type Accept = 'pdf' | 'image' | 'any'
export type Item = { id: number; file: File; kind: Kind }

const ACCEPT = { pdf: '.pdf,application/pdf', image: 'image/jpeg,image/png,image/webp', any: '.pdf,application/pdf,image/jpeg,image/png,image/webp' }
const LABEL = { pdf: 'PDF', image: 'JPG, PNG, atau WebP', any: 'PDF, JPG, PNG, atau WebP' }
let nextId = 1

export const allows = (accept: Accept, kind: Kind) => accept === 'any' || (accept === 'pdf') === (kind === 'pdf')

export function Dropzone({ accept, onAdd, compact, single, children }: { accept: Accept; single?: boolean; onAdd: (items: Item[]) => void; compact?: boolean; children?: ReactNode }) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const [rejected, setRejected] = useState<string[]>([])

  const add = async (list: FileList | null) => {
    const checked = await Promise.all([...(list ?? [])].map(async (file) => ({ file, kind: await sniff(file).catch(() => null) })))
    const good = checked.filter((c): c is { file: File; kind: Kind } => !!c.kind && allows(accept, c.kind))
    setRejected(checked.filter((c) => !good.includes(c as never)).map((c) => (c.file.size ? c.file.name : `${c.file.name} (kosong)`)))
    if (good.length) onAdd((single ? good.slice(0, 1) : good).map((c) => ({ ...c, id: nextId++ })))
  }

  return (
    <div className="space-y-3">
      <div
        onDragOver={(e) => (e.preventDefault(), setOver(true))}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => (e.preventDefault(), setOver(false), void add(e.dataTransfer.files))}
        className={`rounded-2xl border-2 border-dashed text-center transition ${over ? 'border-primary bg-sunken' : 'border-line bg-surface'} ${compact ? 'p-3' : 'px-5 py-10 sm:py-14'}`}
      >
        {children}
        <Button variant={compact ? 'quiet' : 'primary'} onClick={() => input.current?.click()}><Icon name="add" />{compact ? 'Tambah file' : 'Pilih file'}</Button>
        {!compact && <p className="mt-3 text-sm text-muted">{LABEL[accept]}<span className="hidden sm:inline">, atau tarik file ke sini</span></p>}
        <input ref={input} type="file" multiple={!single} hidden accept={ACCEPT[accept]} data-testid="file" onChange={(e) => (void add(e.target.files).then(() => { e.target.value = '' }))} />
      </div>
      {rejected.length > 0 && <Alert title={`Tidak bisa dipakai: ${rejected.join(', ')}`}>Alat ini menerima {LABEL[accept]} yang tidak kosong.</Alert>}
    </div>
  )
}

export function FileList({ items, onChange, ordered, active, onPick }: { items: Item[]; onChange: (items: Item[]) => void; ordered?: boolean; active?: number; onPick?: (id: number) => void }) {
  const move = (i: number, by: number) => {
    const next = [...items]
    next.splice(i + by, 0, ...next.splice(i, 1))
    onChange(next)
  }
  return (
    <ul className="divide-y divide-line rounded-xl border border-line bg-surface" aria-label="Daftar file">
      {items.map(({ id, file }, i) => (
        <li key={id} className={`flex items-center gap-1 py-1 pr-1 pl-3 ${active === id && items.length > 1 ? 'bg-sunken' : ''}`}>
          {ordered && <span className="w-6 text-sm tabular-nums text-muted">{i + 1}</span>}
          <button type="button" disabled={!onPick} onClick={() => onPick?.(id)} className="min-h-11 min-w-0 flex-1 text-left disabled:cursor-default">
            <span className="block truncate text-sm font-semibold">{file.name}</span>
            <span className="text-xs text-muted">{formatSize(file.size)}</span>
          </button>
          {ordered && <>
            <Button variant="bare" className="w-11 px-0!" disabled={!i} aria-label={`Naikkan ${file.name}`} onClick={() => move(i, -1)}><Icon name="up" size={18} /></Button>
            <Button variant="bare" className="w-11 px-0!" disabled={i === items.length - 1} aria-label={`Turunkan ${file.name}`} onClick={() => move(i, 1)}><Icon name="down" size={18} /></Button>
          </>}
          <Button variant="bare" className="w-11 px-0!" aria-label={`Keluarkan ${file.name}`} onClick={() => onChange(items.filter((x) => x.id !== id))}><Icon name="close" size={18} /></Button>
        </li>
      ))}
    </ul>
  )
}
