import { useState } from 'react'
import { TOOLS } from '../tools'
import { Icon } from '../ui/Icon'
import { Dropzone, FileList, type Item, allows } from '../ui/files'

export function Home({ onOpen }: { onOpen: (id: string, items: Item[]) => void }) {
  const [items, setItems] = useState<Item[]>([])
  const fits = TOOLS.filter((t) => items.every((i) => allows(t.accept, i.kind)) && !(t.single && items.length > 1))

  return (
    <div className="grid items-start gap-8 pt-2 lg:grid-cols-[4fr_6fr] lg:gap-12 lg:pt-8">
      <section>
        <h1 className="font-title text-3xl leading-tight font-semibold text-balance sm:text-4xl">Dokumenmu diolah, tetap di perangkatmu.</h1>
        <p className="mt-3 mb-6 max-w-prose text-muted">Tidak ada file yang diunggah, dan file aslimu tidak pernah diubah.</p>
        <Dropzone accept="any" compact={items.length > 0} onAdd={(added) => setItems([...items, ...added])} />
        {items.length > 0 && <div className="mt-3"><FileList items={items} onChange={setItems} /></div>}
      </section>
      <section aria-labelledby="alat">
        <h2 id="alat" className="mb-3 font-semibold">{items.length ? 'Mau diapakan file ini?' : 'Atau mulai dari alatnya'}</h2>
        <ul className="border-t border-line sm:columns-2 sm:gap-6">
          {fits.map((t) => (
            <li key={t.id} className="break-inside-avoid border-b border-line">
              <button type="button" onClick={() => onOpen(t.id, items)} className="group flex w-full items-center gap-4 py-3.5 text-left">
                <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-sunken text-primary transition group-hover:bg-primary group-hover:text-on-primary"><Icon name={t.icon} /></span>
                <span><b className="block font-semibold group-hover:underline">{t.title}</b><span className="text-sm text-muted">{t.about}</span></span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
