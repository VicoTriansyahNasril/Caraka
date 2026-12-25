import type { Job } from '../lib/worker'
import { Button, Choices, Field, Slider, Toggle } from '../ui/controls'
import { Icon } from '../ui/Icon'
import { SignaturePad } from './SignaturePad'
import { WatermarkOptions } from './WatermarkOptions'

type Props = { job: Job; onChange: (job: Job) => void; hasPdf: boolean }

const TARGETS = [100, 200, 500, 1000]

export function Options({ job, onChange, hasPdf }: Props) {
  switch (job.op) {
    case 'watermark':
      return <WatermarkOptions job={job} onChange={onChange} hasPdf={hasPdf} />
    case 'compress': {
      const { options } = job
      const set = (patch: Partial<typeof options>) => onChange({ ...job, options: { ...options, ...patch } })
      if (options.format) return (
        <Choices label="Ubah menjadi" value={options.format} onChange={(format) => set({ format })} options={[{ value: 'jpg', label: 'JPG', hint: 'Foto' }, { value: 'png', label: 'PNG', hint: 'Transparan' }, { value: 'webp', label: 'WebP', hint: 'Untuk web' }]} />
      )
      const custom = options.targetKB !== undefined
      return (
        <>
          <Choices label="Cara kompres" value={custom ? 'target' : 'level'} onChange={(v) => set({ targetKB: v === 'target' ? 500 : undefined })} options={[{ value: 'level', label: 'Pilih tingkat' }, { value: 'target', label: 'Target ukuran' }]} />
          {custom ? (
            <>
              <Choices label="Maksimal" value={options.targetKB!} columns={4} onChange={(targetKB) => set({ targetKB })} options={TARGETS.map((t) => ({ value: t, label: t < 1000 ? `${t} KB` : '1 MB' }))} />
              <Field label="Atau tulis sendiri (KB)"><input className="input" type="number" inputMode="numeric" min={10} value={options.targetKB || ''} onChange={(e) => set({ targetKB: +e.target.value })} /></Field>
            </>
          ) : (
            <Choices label="Tingkat" value={options.level} onChange={(level) => set({ level })} options={[{ value: 'light', label: 'Ringan', hint: 'Paling tajam' }, { value: 'medium', label: 'Sedang', hint: 'Seimbang' }, { value: 'strong', label: 'Kuat', hint: 'Paling kecil' }]} />
          )}
          {hasPdf && <p className="text-sm text-muted">Di PDF, yang dikecilkan adalah gambarnya. Teks tetap tajam dan bisa disalin.</p>}
        </>
      )
    }
    case 'enhance': {
      const set = (o: Partial<typeof job.options>) => onChange({ ...job, options: { ...job.options, ...o } })
      return (
        <>
          <Choices label="Kurangi noise" columns={2} value={job.options.denoise} onChange={(denoise) => set({ denoise })} options={[{ value: 0, label: 'Tidak' }, { value: 1, label: 'Ringan' }, { value: 2, label: 'Sedang' }, { value: 3, label: 'Kuat', hint: 'Detail halus berkurang' }]} />
          <div>
            <Toggle label="Perbaiki cahaya dan kontras" checked={job.options.light} onChange={(light) => set({ light })} />
            <Toggle label="Pertajam" checked={job.options.sharpen} onChange={(sharpen) => set({ sharpen })} />
          </div>
          <p className="text-sm text-muted">Foto yang sangat buram tidak bisa dikembalikan sepenuhnya, karena alat ini tidak mengarang detail baru.</p>
        </>
      )
    }
    case 'video': {
      const set = (o: Partial<typeof job.options>) => onChange({ ...job, options: { ...job.options, ...o } })
      return (
        <>
          <Choices label="Redam goyangan" columns={2} value={job.options.steady} onChange={(steady) => set({ steady })} options={[{ value: 0, label: 'Tidak' }, { value: 1, label: 'Ringan', hint: 'Tepi terpotong sedikit' }, { value: 2, label: 'Sedang', hint: 'Untuk rekaman tangan' }, { value: 3, label: 'Kuat', hint: 'Untuk sambil berjalan' }]} />
          <Choices label="Kurangi noise" columns={4} value={job.options.denoise} onChange={(denoise) => set({ denoise })} options={[{ value: 0, label: 'Tidak' }, { value: 1, label: 'Ringan' }, { value: 2, label: 'Sedang' }, { value: 3, label: 'Kuat' }]} />
          <div>
            <Toggle label="Perbaiki cahaya dan kontras" checked={job.options.light} onChange={(light) => set({ light })} />
            <Toggle label="Pertajam" checked={job.options.sharpen} onChange={(sharpen) => set({ sharpen })} />
          </div>
          <p className="text-sm text-muted">Maksimal 3 menit per video, dengan hasil sampai 1080p. Waktunya tergantung panjang video dan kecepatan perangkatmu.</p>
        </>
      )
    }
    case 'word':
      return <p className="text-sm text-muted">Paragraf, daftar, tabel bergaris, dan gambar menjadi isi Word biasa yang bisa diedit. Tata letak yang rumit bisa sedikit bergeser.</p>
    case 'merge':
      return <p className="text-sm text-muted">PDF digabung sesuai urutan di daftar. Pakai tombol panah untuk mengubahnya.</p>
    case 'split':
      return (
        <>
          <Choices label="Cara pisah" columns={1} value={job.mode} onChange={(mode) => onChange({ ...job, mode })} options={[
            { value: 'extract', label: 'Ambil halaman tertentu', hint: 'Menjadi satu PDF' },
            { value: 'ranges', label: 'Pecah per bagian', hint: 'Tiap bagian menjadi satu PDF' },
            { value: 'each', label: 'Pecah semua halaman', hint: 'Satu PDF per halaman' },
          ]} />
          {job.mode !== 'each' && <Field label="Halaman" hint="Contoh: 1-3, 5, 8- (8 sampai akhir)"><input className="input" value={job.ranges} placeholder="1-3, 5" onChange={(e) => onChange({ ...job, ranges: e.target.value })} /></Field>}
        </>
      )
    case 'toPdf':
      return (
        <>
          <Choices label="Ukuran halaman" value={job.page} onChange={(page) => onChange({ ...job, page })} options={[{ value: 'a4', label: 'A4', hint: 'Siap cetak' }, { value: 'fit', label: 'Ikut gambar', hint: 'Tanpa tepi' }]} />
          <p className="text-sm text-muted">Satu gambar menjadi satu halaman, sesuai urutan di daftar.</p>
        </>
      )
    case 'organize':
      return <p className="text-sm text-muted">Geser halaman dengan panah atau tarik dengan mouse. Halaman yang dihapus hanya hilang di file hasil.</p>
    case 'number': {
      const { style } = job
      const set = (patch: Partial<typeof style>) => onChange({ ...job, style: { ...style, ...patch } })
      return (
        <>
          <Choices label="Letak" value={style.top ? 'top' : 'bottom'} onChange={(v) => set({ top: v === 'top' })} options={[{ value: 'top', label: 'Atas' }, { value: 'bottom', label: 'Bawah' }]} />
          <Choices label="Sisi" value={style.spot} onChange={(spot) => set({ spot })} options={[{ value: 'left', label: 'Kiri' }, { value: 'center', label: 'Tengah' }, { value: 'right', label: 'Kanan' }]} />
          <Field label="Mulai dari angka"><input className="input" type="number" inputMode="numeric" min={0} value={style.start} onChange={(e) => set({ start: Math.max(0, Math.floor(+e.target.value)) })} /></Field>
          <Toggle label="Lewati halaman pertama (sampul)" checked={style.skipFirst} onChange={(skipFirst) => set({ skipFirst })} />
          <Toggle label="Tampilkan jumlah halaman, misalnya 1 / 10" checked={style.total} onChange={(total) => set({ total })} />
        </>
      )
    }
    case 'sign':
      return (
        <>
          <SignaturePad onChange={(ink) => onChange({ ...job, ink })} />
          {job.ink && <Slider label="Ukuran" value={Math.round(job.box.w * 100)} min={5} max={80} unit="%" onChange={(v) => onChange({ ...job, box: { ...job.box, w: v / 100, h: (job.box.h / job.box.w) * (v / 100) } })} />}
          <p className="text-sm text-muted">Sentuh atau geser di pratinjau untuk memindahkannya. Ini gambar tanda tangan, bukan tanda tangan elektronik tersertifikasi.</p>
        </>
      )
    case 'strip':
      return (
        <div className="space-y-2 text-sm text-muted">
          <p>Lokasi GPS, jenis kamera, waktu, judul, dan nama pembuat dihapus. Pada gambar dan video buatan AI, prompt, nama model, dan tanda C2PA juga dihapus. Isi yang terlihat tidak berubah.</p>
          <p>Watermark tak terlihat seperti SynthID menyatu dengan gambarnya, jadi tidak ikut hilang.</p>
        </div>
      )
    case 'toImages':
      return (
        <>
          <Choices label="Format" value={job.format} onChange={(format) => onChange({ ...job, format })} options={[{ value: 'jpg', label: 'JPG', hint: 'Lebih kecil' }, { value: 'png', label: 'PNG', hint: 'Paling tajam' }]} />
          <Choices label="Ketajaman" value={job.dpi} onChange={(dpi) => onChange({ ...job, dpi })} options={[{ value: 96, label: 'Layar' }, { value: 150, label: 'Dokumen' }, { value: 300, label: 'Cetak' }]} />
          <Field label="Halaman" hint="Kosongkan untuk semua halaman. Contoh: 1-3, 5"><input className="input" value={job.pages} placeholder="Semua halaman" onChange={(e) => onChange({ ...job, pages: e.target.value })} /></Field>
        </>
      )
    case 'edit': {
      const { edit } = job
      const set = (patch: Partial<typeof edit>) => onChange({ ...job, edit: { ...edit, ...patch } })
      return (
        <>
          <div className="grid grid-cols-2 gap-2">
            <Button onClick={() => set({ turn: (edit.turn + 90) % 360 })}><Icon name="rotate" />Putar</Button>
            <Button aria-pressed={edit.flip} onClick={() => set({ flip: !edit.flip })}><Icon name="format" />Cermin</Button>
          </div>
          <Choices label="Sisi terpanjang" columns={4} value={edit.maxSide ?? 0} onChange={(v) => set({ maxSide: v || undefined })} options={[{ value: 0, label: 'Asli' }, { value: 1920, label: '1920' }, { value: 1280, label: '1280' }, { value: 800, label: '800' }]} />
          <Field label="Atau tulis sendiri (piksel)"><input className="input" type="number" inputMode="numeric" min={16} value={edit.maxSide ?? ''} placeholder="Ukuran asli" onChange={(e) => set({ maxSide: Math.max(1, Math.floor(+e.target.value)) || undefined })} /></Field>
          <p className="text-sm text-muted">Tarik di pratinjau untuk memotong gambar.</p>
          {edit.crop && <Button className="w-full" onClick={() => set({ crop: undefined })}>Batalkan potongan</Button>}
        </>
      )
    }
    case 'convert':
    case 'redact':
      return null
    case 'fromWord':
      return <p className="text-sm text-muted">Teks, tabel, daftar, dan gambar dipertahankan. Font diganti yang paling mirip, jadi pemotongan halaman bisa sedikit berbeda dari Microsoft Word.</p>
    case 'ocr': {
      const { options } = job
      const set = (patch: Partial<typeof options>) => onChange({ ...job, options: { ...options, ...patch } })
      return (
        <>
          <Choices label="Hasil" value={options.to} onChange={(to) => set({ to })} options={[{ value: 'word', label: 'Word', hint: 'Bisa diedit' }, { value: 'pdf', label: 'PDF', hint: 'Bisa dicari' }, { value: 'text', label: 'Teks', hint: 'Tanpa format' }]} />
          <Choices label="Bahasa dokumen" value={options.lang} onChange={(lang) => set({ lang })} options={[{ value: 'ind', label: 'Indonesia' }, { value: 'eng', label: 'Inggris' }, { value: 'ind+eng', label: 'Keduanya' }]} />
          <p className="text-sm text-muted">Dibaca langsung di perangkat ini. Foto yang terang dan tegak memberi hasil terbaik.</p>
        </>
      )
    }
    case 'scan':
      return (
        <>
          <Choices label="Tampilan" value={job.look} onChange={(look) => onChange({ ...job, look })} options={[{ value: 'clean', label: 'Bersih', hint: 'Bayangan hilang' }, { value: 'bw', label: 'Hitam putih', hint: 'Siap fotokopi' }, { value: 'original', label: 'Asli', hint: 'Warna foto' }]} />
          <Choices label="Simpan sebagai" value={job.to} onChange={(to) => onChange({ ...job, to })} options={[{ value: 'pdf', label: 'PDF A4' }, { value: 'jpg', label: 'JPG' }]} />
          <p className="text-sm text-muted">Tepi kertas dicari otomatis. Geser keempat titik kalau belum pas.</p>
        </>
      )
    case 'password':
      return (
        <>
          <Choices label="Yang dilakukan" value={job.mode} onChange={(mode) => onChange({ ...job, mode })} options={[{ value: 'lock', label: 'Kunci PDF' }, { value: 'unlock', label: 'Buka kunci' }]} />
          <Field label={job.mode === 'lock' ? 'Password baru' : 'Password PDF ini'} hint={job.mode === 'lock' ? 'Dikunci dengan enkripsi AES-256. Password tidak disimpan di mana pun.' : 'Hanya bisa dibuka dengan password yang benar.'}>
            <input className="input" type="text" autoComplete="off" autoCapitalize="none" spellCheck={false} value={job.password} onChange={(e) => onChange({ ...job, password: e.target.value })} />
          </Field>
        </>
      )
  }
}
