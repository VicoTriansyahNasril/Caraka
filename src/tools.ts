import type { Accept, Item } from './ui/files'
import type { IconName } from './ui/Icon'
import type { Job } from './lib/worker'
import { WHOLE } from './lib/scan'
import { defaultWatermark } from './lib/watermark'

export type Group = 'Paling sering' | 'Dokumen' | 'Susun PDF' | 'Gambar' | 'Privasi'
export type Tool = { id: string; group: Group; title: string; about: string; words: string; icon: IconName; accept: Accept; action: string; ordered?: boolean; single?: boolean; camera?: boolean; job: Job }

export const TOOLS: Tool[] = [
  { id: 'watermark', group: 'Paling sering', title: 'Watermark', about: 'Teks atau logo di gambar dan PDF', words: 'cap air tanda ktp logo stempel copyright', icon: 'watermark', accept: 'any', action: 'Beri watermark', job: { op: 'watermark', mark: defaultWatermark, pages: '' } },
  { id: 'kompres', group: 'Paling sering', title: 'Kompres', about: 'Kecilkan ukuran, bisa pakai target KB', words: 'kecilkan perkecil compress ukuran mb kb resize ringan foto gambar pdf', icon: 'compress', accept: 'any', action: 'Kompres', job: { op: 'compress', options: { level: 'medium' } } },
  { id: 'pdf-ke-word', group: 'Paling sering', title: 'PDF ke Word', about: 'Teks, tabel, dan gambar bisa diedit', words: 'docx convert ubah konversi edit', icon: 'word', accept: 'pdf', action: 'Ubah ke Word', job: { op: 'word' } },
  { id: 'gabung-pdf', group: 'Paling sering', title: 'Gabung PDF', about: 'Beberapa PDF menjadi satu', words: 'merge satukan join combine', icon: 'merge', accept: 'pdf', action: 'Gabungkan', ordered: true, job: { op: 'merge' } },
  { id: 'word-ke-pdf', group: 'Dokumen', title: 'Word ke PDF', about: 'File .docx siap dibagikan', words: 'docx convert ubah konversi', icon: 'word', accept: 'word', action: 'Ubah ke PDF', job: { op: 'fromWord' } },
  { id: 'baca-teks', group: 'Dokumen', title: 'Baca teks (OCR)', about: 'Foto atau hasil scan menjadi teks', words: 'ocr salin teks scan tulisan', icon: 'ocr', accept: 'any', action: 'Baca teks', job: { op: 'ocr', options: { lang: 'ind+eng', to: 'word' } } },
  { id: 'scan', group: 'Dokumen', title: 'Scan dokumen', about: 'Foto kertas menjadi lurus dan bersih', words: 'kamera foto kertas pindai', icon: 'scan', accept: 'image', action: 'Buat hasil scan', single: true, camera: true, job: { op: 'scan', corners: WHOLE, look: 'clean', to: 'pdf' } },
  { id: 'tanda-tangan', group: 'Dokumen', title: 'Tanda tangan', about: 'Coret, lalu tempel di dokumen', words: 'ttd paraf sign signature', icon: 'sign', accept: 'any', action: 'Tempelkan', single: true, job: { op: 'sign', box: { page: 0, x: 0.6, y: 0.75, w: 0.25, h: 0.1 } } },
  { id: 'pisah-pdf', group: 'Susun PDF', title: 'Pisah PDF', about: 'Ambil atau pecah halaman', words: 'split potong ambil pecah extract', icon: 'split', accept: 'pdf', action: 'Pisahkan', job: { op: 'split', mode: 'extract', ranges: '' } },
  { id: 'atur-halaman', group: 'Susun PDF', title: 'Atur halaman PDF', about: 'Urutkan, putar, dan hapus halaman', words: 'urut putar rotate hapus halaman reorder', icon: 'pages', accept: 'pdf', action: 'Simpan susunan', single: true, job: { op: 'organize' } },
  { id: 'nomor-halaman', group: 'Susun PDF', title: 'Nomor halaman', about: 'Beri nomor di atas atau bawah PDF', words: 'page number angka', icon: 'number', accept: 'pdf', action: 'Beri nomor', job: { op: 'number', style: { spot: 'center', top: false, start: 1, skipFirst: false, total: false } } },
  { id: 'pdf-ke-gambar', group: 'Susun PDF', title: 'PDF ke gambar', about: 'Tiap halaman menjadi JPG atau PNG', words: 'jpg png convert ubah foto', icon: 'images', accept: 'pdf', action: 'Ubah ke gambar', job: { op: 'toImages', format: 'jpg', dpi: 150, pages: '' } },
  { id: 'gambar-ke-pdf', group: 'Gambar', title: 'Gambar ke PDF', about: 'Satukan foto menjadi satu PDF', words: 'jpg png foto convert ubah', icon: 'topdf', accept: 'image', action: 'Buat PDF', ordered: true, job: { op: 'toPdf', page: 'a4' } },
  { id: 'edit-gambar', group: 'Gambar', title: 'Edit gambar', about: 'Potong, putar, dan ubah ukuran', words: 'crop potong putar rotate resize ukuran foto', icon: 'crop', accept: 'image', action: 'Terapkan', single: true, job: { op: 'edit', edit: { turn: 0, flip: false } } },
  { id: 'ubah-format', group: 'Gambar', title: 'Ubah format', about: 'JPG, PNG, dan WebP', words: 'convert konversi heic jpg png webp foto', icon: 'format', accept: 'image', action: 'Ubah format', job: { op: 'compress', options: { level: 'light', format: 'jpg' } } },
  { id: 'perbaiki-foto', group: 'Gambar', title: 'Perbaiki foto', about: 'Kurangi noise, cerahkan, pertajam', words: 'bersihkan bersih bintik denoise jernih hd gelap buram enhance tingkatkan kualitas gambar', icon: 'sun', accept: 'image', action: 'Perbaiki', job: { op: 'enhance', options: { denoise: 2, light: true, sharpen: true } } },
  { id: 'sensor', group: 'Privasi', title: 'Sensor data', about: 'Tutup NIK atau wajah permanen', words: 'blur tutup hitamkan redact nik wajah ktp', icon: 'redact', accept: 'any', action: 'Sensor permanen', single: true, job: { op: 'redact', boxes: [] } },
  { id: 'password-pdf', group: 'Privasi', title: 'Password PDF', about: 'Kunci, atau buka yang kamu tahu', words: 'kunci buka lock unlock enkripsi sandi', icon: 'lock', accept: 'pdf', action: 'Terapkan password', job: { op: 'password', mode: 'lock', password: '' } },
  { id: 'hapus-metadata', group: 'Privasi', title: 'Hapus metadata', about: 'Buang jejak AI, prompt, dan lokasi GPS', words: 'ai c2pa exif gps prompt video lokasi jejak privasi mp4', icon: 'strip', accept: 'media', action: 'Hapus metadata', job: { op: 'strip' } },
]

/** Semua kata yang diketik harus cocok, di judul, keterangan, atau kata lain yang biasa dipakai orang. */
export function search(tools: Tool[], query: string) {
  const parts = query.toLowerCase().split(/\s+/).filter(Boolean)
  // "jpg ke pdf" berarti hasilnya PDF, jadi judul yang berakhir dengan kata terakhir didahulukan.
  const score = (t: Tool) => {
    const title = t.title.toLowerCase()
    return parts.every((p) => title.includes(p)) ? 0 : title.endsWith(parts.at(-1)!) ? 1 : 2
  }
  return tools.filter((t) => parts.every((p) => `${t.title} ${t.about} ${t.words}`.toLowerCase().includes(p))).sort((a, b) => score(a) - score(b))
}

/** Alasan pekerjaan belum bisa dijalankan, atau null bila sudah siap. */
export function problem(job: Job, items: Item[]): string | null {
  if (!items.length) return 'Pilih file dulu.'
  if (job.op === 'watermark' && job.mark.kind === 'text' && !job.mark.text.trim()) return 'Tulis teks watermark dulu.'
  if (job.op === 'watermark' && job.mark.kind === 'logo' && !job.logo) return 'Pilih gambar logo dulu.'
  if (job.op === 'enhance' && !job.options.denoise && !job.options.light && !job.options.sharpen) return 'Pilih minimal satu perbaikan.'
  if (job.op === 'merge' && items.length < 2) return 'Tambahkan minimal dua PDF untuk digabung.'
  if (job.op === 'split' && job.mode !== 'each' && !job.ranges.trim()) return 'Tulis nomor halaman dulu, misalnya 1-3, 5.'
  if (job.op === 'compress' && job.options.targetKB !== undefined && !(job.options.targetKB >= 10)) return 'Target ukuran minimal 10 KB.'
  if (job.op === 'organize' && !job.plan) return 'Halaman masih dimuat, tunggu sebentar.'
  if (job.op === 'organize' && !job.plan!.length) return 'Sisakan minimal satu halaman.'
  if (job.op === 'sign' && !job.ink) return 'Buat tanda tangan dulu.'
  if (job.op === 'password' && !job.password) return 'Tulis password dulu.'
  if (job.op === 'redact' && !job.boxes.length) return 'Tandai dulu bagian yang mau ditutup.'
  return null
}
