import { type ReactNode, useEffect, useRef, useState } from 'react'
import { type Preview, openDoc } from '../lib/preview'
import { Loading } from '../ui/Brand'
import { Button } from '../ui/controls'
import { Player } from '../ui/Player'
import { Pager } from './Stage'

type Props = { file: Blob; kind: string; label: string }
const TALL = 'max-h-[34dvh] lg:max-h-[62dvh]'
/** Menata dokumen besar membuat halaman sibuk, jadi menunggu diminta. */
const HEAVY = 3e6
const TEXT_LIMIT = 20_000

const Frame = ({ children }: { children: ReactNode }) => <div data-testid="pratinjau" className="rounded-xl border border-line bg-sunken p-2 lg:p-3">{children}</div>
const Note = ({ children }: { children: ReactNode }) => <p className="mt-2 text-center text-sm text-muted">{children}</p>
const Waiting = () => <div className="grid min-h-40 place-items-center"><Loading /></div>
const Missing = ({ locked }: { locked?: boolean }) => <p className="grid min-h-24 place-items-center px-4 text-center text-sm text-muted">{locked ? 'Terkunci password, jadi isinya tidak ditampilkan di sini.' : 'Pratinjau tidak tersedia untuk file ini.'}</p>

/** Isi satu file apa adanya, sebelum diolah atau sebelum disimpan. Beri `key` baru bila filenya berganti. */
export function Peek(props: Props) {
  const { kind, file, label } = props
  const [failed, setFailed] = useState(false)
  const [asked, setAsked] = useState(file.size <= HEAVY)
  const fail = () => setFailed(true)
  if (failed) return <Frame><Missing /></Frame>
  if (kind === 'pdf') return <Frame><Pages {...props} /></Frame>
  if (/^(mp4|mov|webm|mkv)$/.test(kind)) return <Player file={file} label={label} onError={fail} />
  if (/^(m4a|wav)$/.test(kind)) return <Frame><Sound {...props} onError={fail} /></Frame>
  if (kind === 'txt') return <Frame><Text {...props} /></Frame>
  if (/^(docx|xlsx|csv)$/.test(kind)) return <Frame>{asked ? <Paper {...props} onError={fail} /> : <div className="grid min-h-24 place-items-center"><Button onClick={() => setAsked(true)}>Tampilkan pratinjau</Button></div>}</Frame>
  return <Frame><Picture {...props} onError={fail} /></Frame>
}

type Failing = Props & { onError: () => void }

function useUrl(file: Blob) {
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    const next = URL.createObjectURL(file)
    setUrl(next)
    return () => void setTimeout(() => URL.revokeObjectURL(next), 2000)
  }, [file])
  return url
}

function Picture({ file, label, onError }: Failing) {
  const url = useUrl(file)
  return url ? <img src={url} alt={label} onError={onError} className={`checker mx-auto block max-w-full rounded-lg object-contain ${TALL}`} /> : <Waiting />
}

function Sound({ file, label, onError }: Failing) {
  const url = useUrl(file)
  return url ? <audio src={url} controls aria-label={label} onError={onError} className="w-full" /> : <Waiting />
}

function Text({ file, label }: Props) {
  const [text, setText] = useState<string>()
  useEffect(() => {
    let live = true
    void file.text().then((t) => live && setText(t))
    return () => { live = false }
  }, [file])
  if (text === undefined) return <Waiting />
  return (
    <>
      <pre tabIndex={0} role="region" aria-label={label} className={`overflow-auto rounded-lg bg-surface p-3 font-sans text-sm break-words whitespace-pre-wrap ${TALL}`}>{text.slice(0, TEXT_LIMIT) || 'Tidak ada teks.'}</pre>
      {text.length > TEXT_LIMIT && <Note>Hanya bagian awal yang ditampilkan. Isi filenya lengkap.</Note>}
    </>
  )
}

function Pages({ file, label }: Props) {
  const [doc, setDoc] = useState<Preview | null>(null)
  const [page, setPage] = useState(0)
  const [drawn, setDrawn] = useState(false)
  const [error, setError] = useState<{ locked: boolean } | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    let live = true
    const opened = openDoc({ file, kind: 'pdf' })
    opened.then((d) => live && setDoc(d), (e) => live && setError({ locked: (e as Error)?.name === 'PasswordException' }))
    return () => {
      live = false
      opened.then((d) => d.close(), () => {})
    }
  }, [file])
  useEffect(() => {
    if (!doc) return
    let live = true
    doc.render(page).then((c) => {
      if (!live || !canvas.current) return
      Object.assign(canvas.current, { width: c.width, height: c.height })
      canvas.current.getContext('2d')!.drawImage(c, 0, 0)
      setDrawn(true)
    }, () => live && setError({ locked: false }))
    return () => { live = false }
  }, [doc, page])

  if (error) return <Missing locked={error.locked} />
  return (
    <>
      {!drawn && <Waiting />}
      <canvas ref={canvas} role="img" aria-label={`${label}, halaman ${page + 1}`} className={`mx-auto max-w-full bg-white ${drawn ? 'block' : 'hidden'} ${TALL}`} />
      {doc && doc.count > 1 && <Pager page={page} count={doc.count} onPage={setPage} />}
    </>
  )
}

/** Word, Excel, dan CSV. Shadow DOM memisahkan gaya dokumen dari gaya aplikasi, dan `inert` mematikan tautan di dalamnya. */
function Paper({ file, kind, label, onError }: Failing) {
  const box = useRef<HTMLDivElement>(null)
  const [state, setState] = useState<{ cut: boolean } | null>(null)
  useEffect(() => {
    let live = true
    const el = box.current!
    const root = el.shadowRoot ?? el.attachShadow({ mode: 'open' })
    const host = document.createElement('div')
    host.inert = true
    host.style.cssText = 'width:max-content;visibility:hidden;background:#fff;color:#000;color-scheme:light;font:16px/normal Arial,Helvetica,sans-serif;text-align:left'
    root.append(host)
    let width = 0
    const fit = () => { if (width && el.clientWidth) host.style.zoom = `${Math.min(1, el.clientWidth / width)}` }
    const resized = new ResizeObserver(fit)
    import('../lib/office').then(({ drawOffice }) => drawOffice(host, file, kind as 'docx' | 'xlsx' | 'csv')).then((cut) => {
      if (!live) return
      width = host.offsetWidth
      fit()
      resized.observe(el)
      host.style.visibility = 'visible'
      setState({ cut })
    }).catch(() => live && onError())
    return () => {
      live = false
      resized.disconnect()
      for (const img of host.querySelectorAll('img')) if (img.src.startsWith('blob:')) URL.revokeObjectURL(img.src)
      host.remove()
    }
  }, [file, kind])
  return (
    <>
      {!state && <Waiting />}
      <div className={`overflow-auto rounded-lg ${TALL} ${state ? '' : 'h-0'}`} tabIndex={0} role="region" aria-label={label}><div ref={box} /></div>
      {state && <Note>{state.cut ? 'Hanya bagian awal tabel yang ditampilkan. Isi filenya lengkap.' : 'Tampilan di Word atau Excel bisa sedikit berbeda.'}</Note>}
    </>
  )
}
