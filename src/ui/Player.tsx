import { useEffect, useRef } from 'react'

export function Player({ file, label, onError }: { file: Blob; label: string; onError?: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const el = video.current!
    const url = URL.createObjectURL(file)
    // Penanda waktu membuat Safari menampilkan gambar pertama, bukan kotak hitam.
    el.src = `${url}#t=0.001`
    el.onerror = () => onError?.()
    return () => {
      el.onerror = null
      el.removeAttribute('src')
      el.load()
      // WebKit masih bisa membaca alamatnya sesaat setelah pemutar ditutup.
      setTimeout(() => URL.revokeObjectURL(url), 2000)
    }
  }, [file])
  return <video ref={video} controls playsInline preload="metadata" aria-label={label} className="mx-auto block max-h-[34dvh] w-full rounded-xl bg-black lg:max-h-[62dvh]" />
}
