import { useState } from 'react'
import { FORMATS, type Target, targetsFor } from '../lib/convert'
import { TOOLS, type Tool, search } from '../tools'
import { Bloom } from '../ui/Brand'
import { Button } from '../ui/controls'
import { Icon } from '../ui/Icon'
import { Dropzone, FileList, type Item, allows } from '../ui/files'

export function Home({ onOpen }: { onOpen: (id: string, items: Item[], to?: Target) => void }) {
  const [items, setItems] = useState<Item[]>([])
  const [query, setQuery] = useState('')
  const fits = TOOLS.filter((t) => items.every((i) => allows(t.accept, i.kind)) && !(t.single && items.length > 1))
  const typed = query.trim()
  const found = typed ? search(fits, typed) : fits
  const targets = targetsFor(items)
  const open = (t: Tool) => onOpen(t.id, items)

  return (
    <>
      <section className="relative isolate grid grid-cols-1 items-center gap-6 overflow-hidden rounded-3xl bg-hero p-5 text-[#fff6e9] sm:p-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:gap-10 lg:p-12">
        <Bloom className="absolute -top-14 -right-14 -z-10 size-40 [--petal:#ffb931] sm:-top-20 sm:-right-20 sm:size-64 lg:top-auto lg:right-80 lg:-bottom-24 lg:size-72 xl:right-[17rem] xl:-bottom-28 xl:size-88" />
        <div>
          <h1 className="max-w-lg pr-20 font-title text-2xl leading-tight font-semibold text-balance sm:text-4xl lg:max-w-96 lg:pr-0 lg:text-3xl xl:text-4xl">Dokumenmu diolah, tetap di perangkatmu.</h1>
          <p className="mt-3 max-w-84 pr-8 sm:mt-4 lg:pr-0 lg:text-lg">Tidak ada file yang diunggah. Gratis dan tanpa iklan.</p>
        </div>
        <div className="space-y-3 text-ink">
          <Dropzone accept="all" compact={items.length > 0} onAdd={(added) => setItems([...items, ...added])} />
          {items.length > 0 && <FileList items={items} onChange={setItems} />}
        </div>
      </section>

      <section aria-labelledby="alat" className="mt-8 lg:mt-12">
        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 id="alat" className="font-title text-xl font-semibold">{items.length ? 'Mau diapakan file ini?' : 'Atau mulai dari alatnya'}</h2>
          <form role="search" className="relative sm:w-80" onSubmit={(e) => { e.preventDefault(); if (typed && found[0]) open(found[0]) }}>
            <span className="pointer-events-none absolute inset-y-0 left-3.5 grid place-items-center text-muted"><Icon name="search" size={20} /></span>
            <input type="search" enterKeyHint="go" autoComplete="off" aria-label="Cari alat" placeholder="Cari alat, misalnya kecilkan foto" className="input min-h-12 pl-11!" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setQuery('') }} />
          </form>
        </div>
        {!typed && targets.length > 0 && (
          <div className="mb-8">
            <h3 className="mb-3 font-semibold text-muted">Ubah format menjadi</h3>
            <div className="flex flex-wrap gap-2">{targets.map((t) => <Button key={t} className="rounded-full!" onClick={() => onOpen('ubah-format', items, t)}>{FORMATS[t].label}</Button>)}</div>
          </div>
        )}
        {typed ? (
          <div role="status">
            {found.length ? <Tiles tools={found} onOpen={open} /> : (
              <div className="rounded-2xl border border-line bg-surface px-5 py-10 text-center">
                <p className="font-semibold">Tidak ada alat untuk "{typed}".</p>
                <p className="mt-1 mb-4 text-sm text-muted">{items.length ? 'Pencarian hanya mencakup alat yang cocok dengan file pilihanmu.' : 'Coba kata lain, misalnya gabung, kompres, atau KTP.'}</p>
                <Button onClick={() => setQuery('')}>Tampilkan semua alat</Button>
              </div>
            )}
          </div>
        ) : [...new Set(fits.map((t) => t.group))].map((group, i) => (
          <div key={group} className="mb-8">
            <h3 className="mb-3 font-semibold text-muted">{group}</h3>
            <Tiles tools={fits.filter((t) => t.group === group)} onOpen={open} big={i === 0 && group === 'Paling sering'} />
          </div>
        ))}
      </section>
    </>
  )
}

/** Alat utama tampil sebagai ubin besar; sisanya baris ringkas di HP dan ubin di layar lebar. */
const Tiles = ({ tools, onOpen, big }: { tools: Tool[]; onOpen: (t: Tool) => void; big?: boolean }) => (
  <ul className={`grid gap-3 lg:grid-cols-4 ${big ? 'grid-cols-2' : 'grid-cols-1 sm:grid-cols-2'}`}>
    {tools.map((t) => (
      <li key={t.id} className="grid">
        <button type="button" onClick={() => onOpen(t)} className={`group flex rounded-2xl border border-line bg-surface p-4 text-left transition hover:-translate-y-0.5 hover:border-primary ${big ? 'flex-col gap-4 sm:p-5' : 'items-center gap-3.5 lg:items-start'}`}>
          <span className={`grid shrink-0 place-items-center rounded-xl transition ${big ? 'size-12 bg-primary text-on-primary' : 'size-11 bg-sunken text-primary group-hover:bg-primary group-hover:text-on-primary'}`}><Icon name={t.icon} size={big ? 26 : 22} /></span>
          <span><b className={`block font-semibold ${big ? 'text-lg leading-snug' : ''}`}>{t.title}</b><span className="mt-0.5 block text-sm text-muted">{t.about}</span></span>
        </button>
      </li>
    ))}
  </ul>
)
