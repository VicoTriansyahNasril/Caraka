import { useState } from 'react'
import { TOOLS } from '../tools'
import { Icon } from '../ui/Icon'
import { Dropzone, FileList, type Item, allows } from '../ui/files'

export function Home({ onOpen }: { onOpen: (id: string, items: Item[]) => void }) {
  const [items, setItems] = useState<Item[]>([])
  const fits = TOOLS.filter((t) => items.every((i) => allows(t.accept, i.kind)) && !(t.single && items.length > 1))

  return (
    <div className="grid grid-cols-1 items-start gap-8 pt-2 lg:grid-cols-[minmax(0,4fr)_minmax(0,6fr)] lg:gap-12 lg:pt-8">
      <section className="lg:sticky lg:top-8">
        <h1 className="font-title text-3xl leading-tight font-semibold text-balance sm:text-4xl">Dokumenmu diolah, tetap di perangkatmu.</h1>
        <p className="mt-3 mb-6 max-w-prose text-muted">Tidak ada file yang diunggah, dan file aslimu tidak pernah diubah.</p>
        <Dropzone accept="all" compact={items.length > 0} onAdd={(added) => setItems([...items, ...added])} />
        {items.length > 0 && <div className="mt-3"><FileList items={items} onChange={setItems} /></div>}
      </section>
      <section aria-labelledby="alat">
        <h2 id="alat" className="mb-3 font-title text-lg font-semibold">{items.length ? 'Mau diapakan file ini?' : 'Atau mulai dari alatnya'}</h2>
        <div className="gap-8 sm:columns-2">
          {[...new Set(fits.map((t) => t.group))].map((group) => (
            <div key={group} className="mb-6 break-inside-avoid">
              <h3 className="border-b border-line pb-2 text-sm font-semibold text-muted">{group}</h3>
              <ul>
                {fits.filter((t) => t.group === group).map((t) => (
                  <li key={t.id}>
                    <button type="button" onClick={() => onOpen(t.id, items)} className="group flex min-h-15 w-full items-center gap-3.5 border-b border-line py-2 text-left">
                      <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-sunken text-primary transition group-hover:bg-primary group-hover:text-on-primary"><Icon name={t.icon} /></span>
                      <span><b className="block font-semibold group-hover:underline">{t.title}</b><span className="block text-sm text-muted">{t.about}</span></span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
