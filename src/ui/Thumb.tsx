import { useEffect, useRef, useState } from 'react'
import { openDoc } from '../lib/preview'
import { Icon, type IconName } from './Icon'

/** Membaca file sebesar ini hanya untuk gambar kecil terlalu boros. */
const MAX = 20e6
const drawn = new WeakMap<object, Promise<string | null>>()
// Satu per satu, supaya puluhan foto tidak dibuka bersamaan di HP.
let turn: Promise<unknown> = Promise.resolve()

const icon = (kind: string): IconName => /^(mp4|mov|webm|mkv|m4a|wav)$/.test(kind) ? 'video' : /^(docx|txt)$/.test(kind) ? 'word' : /^(pdf|xlsx|csv)$/.test(kind) ? 'pages' : 'images'

async function draw(file: Blob, kind: string) {
  const doc = await openDoc({ file, kind: kind === 'pdf' ? 'pdf' : 'png' })
  try {
    return (await doc.render(0, 128)).toDataURL()
  } finally {
    doc.close()
  }
}

/** Gambar kecil dari halaman pertama, dibuat saat terlihat. `of` menjadi kunci supaya tidak digambar dua kali. */
export function Thumb({ of, kind, size, read }: { of: object; kind: string; size: number; read: () => Blob }) {
  const box = useRef<HTMLSpanElement>(null)
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    setUrl(null)
    if (!/^(pdf|jpg|png|webp|bmp)$/.test(kind) || size > MAX) return
    let live = true
    const seen = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return
      seen.disconnect()
      let job = drawn.get(of)
      if (!job) {
        job = turn.then(() => draw(read(), kind)).catch(() => null)
        turn = job
        drawn.set(of, job)
      }
      void job.then((u) => live && setUrl(u))
    })
    seen.observe(box.current!)
    return () => {
      live = false
      seen.disconnect()
    }
  }, [of, kind])
  return (
    <span ref={box} aria-hidden="true" data-testid="gambar-kecil" className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-md border border-line bg-sunken text-muted">
      {url ? <img src={url} alt="" className="size-full bg-white object-cover object-top" /> : <Icon name={icon(kind)} size={20} />}
    </span>
  )
}
