import { type ReactNode, useRef, useState } from 'react'
import { type FileKind, formatSize, isHeic, isOffice, isVideo, sniff } from '../lib/files'
import { Alert, Button } from './controls'
import { Icon } from './Icon'
import { Thumb } from './Thumb'

/** 'any' = PDF dan gambar; 'media' = ditambah video; 'all' = ditambah Word, untuk halaman utama. */
export type Accept = 'pdf' | 'image' | 'word' | 'any' | 'video' | 'media' | 'all'
/** `from`: format aslinya, bila file dibaca dulu menjadi JPG atau PNG. */
export type Item = { id: number; file: File; kind: FileKind; from?: { label: string; size: number } }

const IMAGES = 'image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif,image/svg+xml,.svg,image/gif,image/bmp,image/avif'
const VIDEOS = 'video/mp4,video/quicktime,video/webm,.mp4,.m4v,.mov,.webm,.mkv'
const ACCEPT = { pdf: '.pdf,application/pdf', image: IMAGES, word: '.docx', any: `.pdf,application/pdf,${IMAGES}`, video: VIDEOS, media: `.pdf,application/pdf,${IMAGES},${VIDEOS}`, all: `.pdf,application/pdf,.docx,.xlsx,.xlsm,.csv,.tsv,${IMAGES},${VIDEOS}` }
const LABEL = { pdf: 'PDF', image: 'JPG, PNG, WebP, HEIC, atau SVG', word: 'Word (.docx)', any: 'PDF, JPG, PNG, WebP, HEIC, atau SVG', video: 'Video MP4, MOV, WebM, atau MKV', media: 'PDF, gambar, atau video (MP4, MOV, WebM, MKV)', all: 'PDF, Word, Excel, gambar, atau video' }
let nextId = 1

export function allows(accept: Accept, kind: FileKind) {
  if (accept === 'all') return true
  if (isOffice(kind)) return accept === 'word' && kind === 'docx'
  if (isVideo(kind)) return accept === 'media' || accept === 'video'
  return accept === 'any' || accept === 'media' || accept === (kind === 'pdf' ? 'pdf' : 'image')
}

type Checked = Pick<Item, 'file' | 'from'> & { kind: FileKind | null }

/** SVG, GIF, BMP, dan AVIF digambar oleh browser menjadi PNG. SVG diperbesar supaya tetap tajam. */
async function toPng(original: File): Promise<Checked> {
  let source: Blob = original
  const vector = /<svg[\s>]/i.test(await original.slice(0, 4096).text())
  if (vector) {
    const svg = new DOMParser().parseFromString(await original.text(), 'image/svg+xml').documentElement
    const [, , bw, bh] = (svg.getAttribute('viewBox') ?? '').split(/[\s,]+/).map(Number)
    const [w, h] = [bw || parseFloat(svg.getAttribute('width') ?? '') || 300, bh || parseFloat(svg.getAttribute('height') ?? '') || 150]
    if (!svg.hasAttribute('viewBox')) svg.setAttribute('viewBox', `0 0 ${w} ${h}`)
    const scale = 2048 / Math.max(w, h)
    svg.setAttribute('width', `${Math.round(w * scale)}`)
    svg.setAttribute('height', `${Math.round(h * scale)}`)
    source = new Blob([new XMLSerializer().serializeToString(svg)], { type: 'image/svg+xml' })
  }
  const img = new Image()
  img.src = URL.createObjectURL(source)
  try {
    await img.decode()
    const canvas = Object.assign(document.createElement('canvas'), { width: img.naturalWidth, height: img.naturalHeight })
    canvas.getContext('2d')!.drawImage(img, 0, 0)
    const png = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'))
    if (!png) return { file: original, kind: null }
    const label = vector ? 'SVG' : (/\.(\w+)$/.exec(original.name)?.[1] ?? 'gambar').toUpperCase()
    return { file: new File([png], `${original.name.replace(/\.[^.]+$/, '')}.png`, { type: 'image/png' }), kind: 'png', from: { label, size: original.size } }
  } finally {
    URL.revokeObjectURL(img.src)
  }
}

/** HEIC dan format gambar lain diubah saat dipilih, sehingga semua alat bisa memakainya. */
async function identify(original: File): Promise<Checked> {
  if (!(await isHeic(original))) {
    const kind = await sniff(original)
    return kind || !original.size || !/^image\//.test(original.type) && !/\.(svg|gif|bmp|avif)$/i.test(original.name) ? { file: original, kind } : toPng(original)
  }
  const { heicTo } = await import('heic-to/csp')
  const jpg = await heicTo({ blob: original, type: 'image/jpeg', quality: 0.92 })
  return { file: new File([jpg], original.name.replace(/\.hei[cf]$/i, '') + '.jpg', { type: 'image/jpeg' }), kind: 'jpg', from: { label: 'HEIC', size: original.size } }
}

export function Dropzone({ accept, onAdd, compact, single, camera, children }: { accept: Accept; camera?: boolean; single?: boolean; onAdd: (items: Item[]) => void; compact?: boolean; children?: ReactNode }) {
  const input = useRef<HTMLInputElement>(null)
  const [over, setOver] = useState(false)
  const [busy, setBusy] = useState(false)
  const [rejected, setRejected] = useState<string[]>([])

  const add = async (list: FileList | null) => {
    setBusy(true)
    const checked: Checked[] = []
    for (const file of [...(list ?? [])]) checked.push(await identify(file).catch(() => ({ file, kind: null })))
    setBusy(false)
    const good = checked.filter((c): c is Checked & { kind: FileKind } => !!c.kind && allows(accept, c.kind))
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
        <Button variant={compact ? 'quiet' : 'primary'} disabled={busy} onClick={() => input.current?.click()}><Icon name="add" />{busy ? 'Membaca file...' : compact ? 'Tambah file' : 'Pilih file'}</Button>
        {camera && !compact && <label className="mt-3 ml-2 inline-flex min-h-11 items-center gap-2 rounded-lg border border-line bg-surface px-4 font-semibold"><Icon name="camera" />Ambil foto<input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => void add(e.target.files)} /></label>}
        {!compact && <p className="mt-3 text-sm text-muted">{LABEL[accept]}<span className="hidden sm:inline">, atau tarik file ke sini</span></p>}
        <input ref={input} type="file" multiple={!single} hidden accept={ACCEPT[accept]} data-testid="file" onChange={(e) => (void add(e.target.files).then(() => { e.target.value = '' }))} />
      </div>
      {rejected.length > 0 && <Alert title={`Tidak bisa dipakai: ${rejected.join(', ')}`}>Alat ini menerima {LABEL[accept]} yang tidak kosong.{rejected.some((n) => /\.(doc|xls|ppt)( |$)/i.test(n)) && ' Format lama seperti .doc dan .xls perlu disimpan ulang dulu sebagai .docx atau .xlsx.'}</Alert>}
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
      {items.map(({ id, file, kind, from }, i) => (
        <li key={id} className={`flex items-center gap-1 py-1 pr-1 pl-2 first:rounded-t-xl last:rounded-b-xl ${active === id && items.length > 1 ? 'bg-sunken' : ''}`}>
          {ordered && <span className="w-6 text-sm tabular-nums text-muted">{i + 1}</span>}
          {items.length > 1 && <Thumb of={file} kind={kind} size={file.size} read={() => file} />}
          <button type="button" disabled={!onPick} onClick={() => onPick?.(id)} className="ml-1 min-h-11 min-w-0 flex-1 text-left disabled:cursor-default">
            <span className="block truncate text-sm font-semibold">{file.name}</span>
            <span className="text-xs text-muted">{from ? `${from.label}, ${formatSize(from.size)}` : formatSize(file.size)}</span>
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
