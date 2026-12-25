import { useEffect, useState } from 'react'
import { Home } from './pages/Home'
import { ToolPage } from './pages/Tool'
import { onNativeBack, setNativeTheme } from './lib/save'
import { TOOLS } from './tools'
import { Logo } from './ui/Brand'
import { Button } from './ui/controls'
import { Icon } from './ui/Icon'
import type { Target } from './lib/convert'
import type { Item } from './ui/files'

const route = () => location.hash.replace(/^#\/?/, '')

function useTheme() {
  // Nilai awal sudah dipasang public/tema.js.
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === 'dark')
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#0E1336' : '#FFF6E9')
    void setNativeTheme(dark)
  }, [dark])
  return () => {
    localStorage.setItem('tema', dark ? 'light' : 'dark')
    setDark(!dark)
  }
}

export function App() {
  const [path, setPath] = useState(route)
  // File dari halaman utama diteruskan ke alat yang dipilih.
  const [handoff, setHandoff] = useState<{ items: Item[]; to?: Target }>({ items: [] })
  const toggleTheme = useTheme()
  const tool = TOOLS.find((t) => t.id === path)

  useEffect(() => {
    const onChange = () => {
      setPath(route())
      scrollTo(0, 0)
    }
    addEventListener('hashchange', onChange)
    // Alamat bisa sudah berubah sebelum pendengar ini terpasang.
    setPath(route())
    return () => removeEventListener('hashchange', onChange)
  }, [])

  // Kolom yang diisi tidak boleh berada di balik tombol utama, juga saat pratinjau yang baru dimuat mendorongnya ke bawah.
  useEffect(() => {
    const show = () => { if (document.activeElement?.matches('.input')) document.activeElement.scrollIntoView({ block: 'nearest' }) }
    const later = () => setTimeout(show, 350)
    const layout = new ResizeObserver(show)
    layout.observe(document.body)
    document.addEventListener('focusin', later)
    return () => { layout.disconnect(); document.removeEventListener('focusin', later) }
  }, [])

  // Tombol kembali Android: dari alat ke halaman utama, dari halaman utama keluar.
  useEffect(() => onNativeBack(() => {
    if (!route()) return false
    location.hash = '/'
    return true
  }), [])

  useEffect(() => {
    document.title = tool ? `${tool.title} | Caraka` : 'Caraka: olah dokumen di perangkatmu'
    if (!tool) setHandoff({ items: [] })
  }, [tool])

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-env(safe-area-inset-top))] max-w-6xl flex-col px-4 sm:px-6">
      <header className="flex h-18 items-center justify-between">
        <a href="#/" aria-label="Caraka, halaman utama" className="py-3"><Logo className="h-6 sm:h-7" /></a>
        <Button variant="bare" className="w-11 px-0!" aria-label="Ganti tema terang atau gelap" onClick={toggleTheme}><Icon name="theme" /></Button>
      </header>
      <main className="flex-1 pb-10">
        {tool ? <ToolPage key={tool.id} tool={tool} initial={handoff.items} to={handoff.to} /> : <Home onOpen={(id, items, to) => { setHandoff({ items, to }); location.hash = `/${id}` }} />}
      </main>
      <footer className="flex flex-wrap items-center justify-center gap-x-1.5 border-t border-line pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] text-sm text-muted">
        <span>© 2026</span>
        <a href="https://www.linkedin.com/in/vico-triansyah-nasril/" target="_blank" rel="noopener noreferrer" aria-label="Vico Triansyah Nasril di LinkedIn, buka di browser" className="inline-flex min-h-11 items-center font-semibold text-ink underline decoration-line underline-offset-4 hover:decoration-primary">Vico Triansyah Nasril</a>
      </footer>
    </div>
  )
}
