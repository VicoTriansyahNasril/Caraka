import { useEffect, useRef, useState } from 'react'
import type { PagePlan } from '../lib/extra'
import type { Preview } from '../lib/preview'
import { Button } from '../ui/controls'
import { Icon } from '../ui/Icon'

export function Organizer({ doc, plan, onChange }: { doc: Preview; plan: PagePlan[]; onChange: (plan: PagePlan[]) => void }) {
  const [dragged, setDragged] = useState<number | null>(null)
  const all = () => Array.from({ length: doc.count }, (_, index) => ({ index, turn: 0 }))
  useEffect(() => onChange(all()), [doc])

  const move = (from: number, to: number) => {
    const next = [...plan]
    next.splice(to, 0, ...next.splice(from, 1))
    onChange(next)
  }
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted tabular-nums">{plan.length} dari {doc.count} halaman</p>
        <Button variant="bare" onClick={() => onChange(all())}>Kembalikan semula</Button>
      </div>
      <ol className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
        {plan.map((p, i) => (
          <li key={p.index} draggable onDragStart={() => setDragged(i)} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (dragged !== null) move(dragged, i); setDragged(null) }}
            className={`rounded-xl border border-line bg-surface p-2 ${dragged === i ? 'opacity-50' : ''}`}>
            <Thumb doc={doc} page={p} />
            <p className="py-1 text-center text-sm font-semibold">Halaman {p.index + 1}</p>
            <div className="grid grid-cols-4">
              <Button variant="bare" className="px-0!" aria-label={`Majukan halaman ${p.index + 1}`} disabled={!i} onClick={() => move(i, i - 1)}><Icon name="left" size={18} /></Button>
              <Button variant="bare" className="px-0!" aria-label={`Mundurkan halaman ${p.index + 1}`} disabled={i === plan.length - 1} onClick={() => move(i, i + 1)}><Icon name="right" size={18} /></Button>
              <Button variant="bare" className="px-0!" aria-label={`Putar halaman ${p.index + 1}`} onClick={() => onChange(plan.map((q, n) => (n === i ? { ...q, turn: (q.turn + 90) % 360 } : q)))}><Icon name="rotate" size={18} /></Button>
              <Button variant="bare" className="px-0!" aria-label={`Hapus halaman ${p.index + 1}`} onClick={() => onChange(plan.filter((_, n) => n !== i))}><Icon name="close" size={18} /></Button>
            </div>
          </li>
        ))}
      </ol>
    </div>
  )
}

/** Digambar hanya saat terlihat, supaya PDF ratusan halaman tetap ringan. */
function Thumb({ doc, page }: { doc: Preview; page: PagePlan }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let live = true
    const seen = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return
      seen.disconnect()
      doc.render(page.index, 320).then((c) => {
        if (!live) return
        c.className = 'max-h-full max-w-full bg-white'
        box.current?.replaceChildren(c)
      }, () => {})
    }, { rootMargin: '300px' })
    seen.observe(box.current!)
    return () => {
      live = false
      seen.disconnect()
    }
  }, [doc, page.index])
  return <div className="aspect-square overflow-hidden rounded-md bg-sunken p-2"><div ref={box} className="grid size-full place-items-center transition-transform" style={{ transform: `rotate(${page.turn}deg)` }} /></div>
}
