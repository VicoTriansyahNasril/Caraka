import { useEffect, useRef } from 'react'

export function Player({ file, label }: { file: Blob; label: string }) {
  const video = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    const el = video.current!
    const url = URL.createObjectURL(file)
    // Penanda waktu membuat Safari menampilkan gambar pertama, bukan kotak hitam.
    el.src = `${url}#t=0.001`
    return () => {
      el.removeAttribute('src')
      el.load()
      URL.revokeObjectURL(url)
    }
  }, [file])
  return <video ref={video} controls playsInline preload="metadata" aria-label={label} className="mx-auto block max-h-[34dvh] w-full rounded-xl bg-black lg:max-h-[62dvh]" />
}
