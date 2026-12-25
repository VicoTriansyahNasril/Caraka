(() => {
const log = [], results = []; const zz = (ms) => new Promise((r) => setTimeout(r, ms))
for (const k of ['log', 'warn', 'error']) { const o = console[k]; console[k] = (...a) => { log.push([k, a.map((x) => (x && x.message) || (typeof x === 'object' ? JSON.stringify(x) : String(x))).join(' ').slice(0, 300)]); o(...a) } }
addEventListener('error', (e) => log.push(['pageerror', e.message])); addEventListener('unhandledrejection', (e) => log.push(['reject', String(e.reason)]))
Element.prototype.setPointerCapture = () => {}
const CAP = window.Capacitor, native = CAP.nativePromise.bind(CAP); let tool = '', saved = []
CAP.nativePromise = async (p, m, o) => {
  if (p !== 'Share') return native(p, m, o)
  for (const uri of o.files) { const n = decodeURIComponent(uri.split('/').pop()); await native('Filesystem', 'mkdir', { path: `hasil/${tool}`, directory: 'DOCUMENTS', recursive: true }).catch(() => {}); await native('Filesystem', 'copy', { from: 'bagikan/' + n, directory: 'CACHE', to: `hasil/${tool}/${n}`, toDirectory: 'DOCUMENTS' }); saved.push(n) }
  return { activityType: '' } }
const RealWorker = window.Worker; let hashes = {}
window.Worker = class extends RealWorker { constructor(u, o) { super(u, o); this.addEventListener('message', ({ data }) => { for (const r of data.results ?? []) for (const x of r.outputs) { const c = x.data.slice(); crypto.subtle.digest('SHA-256', c).then((h) => { hashes[tool + '/' + x.name] = [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('') }) } }) } }
const vis = (e) => e.getClientRects().length > 0
const wait = async (f, what, ms = 25000) => { const t = performance.now(); for (;;) { const r = f(); if (r) return r; if (performance.now() - t > ms) throw new Error('timeout: ' + what + ' | ' + document.body.innerText.replace(/\n+/g, ' | ').slice(0, 400)); await zz(60) } }
const btn = (re) => wait(() => [...document.querySelectorAll('button')].find((b) => re.test((b.getAttribute('aria-label') || b.textContent).trim()) && vis(b)), 'tombol ' + re)
const click = async (re) => (await btn(re)).click()
const text = async (t) => (await wait(() => [...document.querySelectorAll('label,button,span,b')].filter((e) => vis(e) && e.textContent.trim().startsWith(t)).pop(), 'teks ' + t)).click()
const fill = async (el, v) => { const p = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement : HTMLInputElement; Object.getOwnPropertyDescriptor(p.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); await zz(50) }
const label = (re) => wait(() => [...document.querySelectorAll('label')].filter((l) => re.test(l.textContent)).map((l) => l.control).find((c) => c && !['radio', 'checkbox'].includes(c.type)) || [...document.querySelectorAll('input,textarea')].find((c) => re.test(c.getAttribute('aria-label') || '')), 'kolom ' + re)
const FXF = (n, type = '') => new File([Uint8Array.from(atob(FX[n]), (c) => c.charCodeAt(0))], n, { type })
const files = async (list, id = 'file') => { const i = await wait(() => document.querySelector(`[data-testid=${id}]`), 'input ' + id); const d = new DataTransfer(); list.forEach((f) => d.items.add(f)); i.files = d.files; i.dispatchEvent(new Event('change', { bubbles: true })); await zz(700) }
const drag = async (el, a, b) => { el.scrollIntoView({ block: 'center' }); await zz(300); const r = el.getBoundingClientRect(); const ev = (t, x, y) => el.dispatchEvent(new PointerEvent(t, { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, pointerType: 'touch', buttons: 1, clientX: r.x + r.width * x, clientY: r.y + r.height * y })); ev('pointerdown', ...a); for (let i = 1; i <= 8; i++) { ev('pointermove', a[0] + (b[0] - a[0]) * i / 8, a[1] + (b[1] - a[1]) * i / 8); await zz(20) } ev('pointerup', ...b); await zz(400) }
const run = async (re, ms = 90000) => { await click(re); await wait(() => [...document.querySelectorAll('h1,h2')].some((h) => h.textContent.trim() === 'Selesai'), 'Selesai', ms) }
const save = async (n = 1) => { saved = []; await click(/^Simpan/); await wait(() => saved.length >= n, 'file tersimpan'); await zz(200); if (document.querySelector('[role=alert]')) throw new Error('alert: ' + document.querySelector('[role=alert]').innerText) }
const paper = async (name, tilt) => { const c = Object.assign(document.createElement('canvas'), { width: 1240, height: 1754 }), g = c.getContext('2d'); g.fillStyle = tilt ? '#3a3026' : '#fff'; g.fillRect(0, 0, 1240, 1754); if (tilt) { g.translate(620, 877); g.rotate(0.12); g.scale(0.72, 0.72); g.translate(-620, -877); g.fillStyle = '#e9e6df'; g.fillRect(0, 0, 1240, 1754) } g.fillStyle = '#111'; g.font = 'bold 52px Arial'; g.fillText('Surat Keterangan Usaha', 330, 200); g.font = '32px Arial'; (() => { let [line, y] = ['', 340]; for (const word of 'Yang bertanda tangan di bawah ini menerangkan bahwa usaha tersebut benar berada di wilayah kami dan masih berjalan dengan baik sampai sekarang, serta tidak pernah mendapat teguran dari pihak mana pun selama beroperasi.'.split(' ')) { if (g.measureText(`${line} ${word}`).width > 940) { g.fillText(line, 150, y); [line, y] = [word, y + 52] } else line = `${line} ${word}`.trim() } g.fillText(line, 150, y) })(); return new File([await new Promise((r) => c.toBlob(r, 'image/png'))], name, { type: 'image/png' }) }
// Judul berganti setelah halaman terpasang. Halaman utama juga punya kolom file, jadi jeda tetap saja tidak cukup.
const open = async (id) => { location.hash = '/'; await wait(() => document.title.startsWith('Caraka:'), 'halaman utama'); location.hash = '/' + id; await wait(() => document.title.endsWith('| Caraka') && document.querySelector('[data-testid=file]'), 'halaman ' + id); await zz(300) }
const stage = () => wait(() => document.querySelector('[data-testid=stage]') && vis(document.querySelector('[data-testid=stage]')) && document.querySelector('[data-testid=stage]'), 'stage')
const T = {
  watermark: async () => { await files([FXF('surat.pdf')]); await wait(() => document.querySelector('canvas[aria-label^=Pratinjau],[role=img][aria-label^=Pratinjau]'), 'pratinjau'); await fill(await label(/^Teks watermark/), 'Contoh'); await run(/^Beri watermark/); await save() },
  kompres: async () => { const c = Object.assign(document.createElement('canvas'), { width: 1200, height: 900 }), g = c.getContext('2d'); for (let i = 0; i < 6000; i++) { g.fillStyle = `hsl(${(i * 47) % 360} 60% ${30 + (i % 50)}%)`; g.fillRect((i * 97) % 1200, (i * 61) % 900, 40, 40) } await files([new File([await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.95))], 'besar.jpg')]); await text('Target ukuran'); await text('100 KB'); await run(/^Kompres/); await save() },
  'pdf-ke-word': async () => { await files([FXF('surat.pdf')]); await run(/^Ubah ke Word/); await save() },
  'gabung-pdf': async () => { await files([FXF('a.pdf'), FXF('b.pdf')]); await run(/^Gabungkan/); await save() },
  'word-ke-pdf': async () => { await files([FXF('laporan.docx')]); await run(/^Ubah ke PDF/); await save() },
  'baca-teks': async () => { await files([await paper('surat.png')]); await run(/^Baca teks/); await save() },
  'baca-teks-pdf': async () => { await open('baca-teks'); await files([FXF('surat.pdf')]); await text('Bisa dicari'); await run(/^Baca teks/); await save() },
  scan: async () => { await files([await paper('meja.png', true)]); await wait(() => document.querySelectorAll('[data-testid=corner]').length === 4, 'sudut'); await run(/^Buat hasil scan/); await save() },
  'tanda-tangan': async () => { await files([FXF('b.pdf')]); await drag(await wait(() => document.querySelector('[aria-label="Papan tanda tangan"]'), 'papan'), [0.2, 0.3], [0.8, 0.7]); await wait(() => document.querySelector('img[alt="Tanda tangan"]'), 'hasil coretan'); await run(/^Tempelkan/); await save() },
  'pisah-pdf': async () => { await files([FXF('surat.pdf')]); await text('Pecah semua halaman'); await run(/^Pisahkan/); await save(3) },
  'atur-halaman': async () => { await files([FXF('buku.pdf')]); await click(/^Hapus halaman 2/); await click(/^Putar halaman 3/); await run(/^Simpan susunan/); await save() },
  'nomor-halaman': async () => { await files([FXF('surat.pdf')]); await run(/^Beri nomor/); await save() },
  'pdf-ke-gambar': async () => { await files([FXF('surat.pdf')]); await run(/^Ubah ke gambar/); await save(3) },
  'gambar-ke-pdf': async () => { await files([FXF('ikon.png'), await paper('2.png')]); await run(/^Buat PDF/); await save() },
  'edit-gambar': async () => { await files([FXF('ikon.png')]); await drag(await stage(), [0.25, 0.25], [0.75, 0.75]); await btn(/^Batalkan potongan/); await click(/^Putar/); await run(/^Terapkan/); await save() },
  'ubah-format': async () => { await files([FXF('iphone.heic', 'image/heic')]); await wait(() => /iphone/i.test(document.body.innerText), 'heic terbaca'); await text('WebP'); await run(/^Ubah format/); await save() },
  sensor: async () => { await files([FXF('surat.pdf')]); await drag(await stage(), [0.05, 0.08], [0.6, 0.16]); await run(/^Sensor permanen/); await save() },
  'password-pdf': async () => { await files([FXF('b.pdf')]); await fill(await label(/Password baru/), 'Rahasia#1'); await run(/^Terapkan password/); await save() },
  'perbaiki-foto': async () => { await files([await paper('gelap.png', true)]); await wait(() => document.querySelector('canvas[aria-label="Sesudah diperbaiki"]'), 'pratinjau'); await run(/^Perbaiki$/); await save() },
  'excel-ke-pdf': async () => { await open('ubah-format'); await files([FXF('invoice.xlsx')]); await wait(() => /Perkiraan hasil \d/.test(document.body.innerText), 'taksiran'); await run(/^Ubah format/); await save() },
  'sensor-banyak': async () => { await open('sensor'); await files([FXF('kartu1.jpg'), FXF('kartu2.jpg')]); await stage(); await click(/^Cari dan tandai/); await wait(() => /8 bagian ditandai|7 bagian ditandai|6 bagian ditandai/.test(document.body.innerText), 'pencarian', 90000); await run(/^Sensor permanen/); await save(2) },
  'perbaiki-video': async () => { await files([FXF('klip.mp4', 'video/mp4')]); await run(/^Perbaiki video/); await save() },
  'metadata-video': async () => { await open('hapus-metadata'); await files([FXF('asal.mov', 'video/quicktime')]); await run(/^Hapus metadata/); await save() },
  'hapus-metadata': async () => { await files([FXF('meta.pdf')]); await run(/^Hapus metadata/); await save() },
}
const write = (done) => native('Filesystem', 'writeFile', { path: 'hasil/hasil.json', directory: 'DOCUMENTS', recursive: true, encoding: 'utf8', data: JSON.stringify({ done, ua: navigator.userAgent, results, hashes, log }) })
;(async () => { await zz(2500); const only = window.ONLY
  for (const [id, f] of Object.entries(T)) { if (only && !only.includes(id)) continue; tool = id; const t = performance.now(), from = log.length; try { if (!['baca-teks-pdf', 'metadata-video', 'excel-ke-pdf', 'sensor-banyak'].includes(id)) await open(id); await f(); results.push({ id, ok: true, saved, ms: Math.round(performance.now() - t) }) } catch (e) { results.push({ id, ok: false, error: String(e.message || e), ms: Math.round(performance.now() - t) }) } results.at(-1).log = log.slice(from).filter(([k, m]) => k !== 'log' && !/OS-PLUG-FILE/.test(m)); await write(false) }
  await write(true); document.title = 'SELESAI' })()
})()
