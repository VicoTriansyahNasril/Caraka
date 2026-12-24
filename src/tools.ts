import type { Accept, Item } from './ui/files'
import type { IconName } from './ui/Icon'
import type { Job } from './lib/worker'
import { defaultWatermark } from './lib/watermark'

export type Tool = { id: string; title: string; about: string; icon: IconName; accept: Accept; action: string; ordered?: boolean; single?: boolean; job: Job }

export const TOOLS: Tool[] = [
  { id: 'watermark', title: 'Watermark', about: 'Teks atau logo di gambar dan PDF', icon: 'watermark', accept: 'any', action: 'Beri watermark', job: { op: 'watermark', mark: defaultWatermark, pages: '' } },
  { id: 'kompres', title: 'Kompres', about: 'Kecilkan ukuran, bisa pakai target KB', icon: 'compress', accept: 'any', action: 'Kompres', job: { op: 'compress', options: { level: 'medium' } } },
  { id: 'pdf-ke-word', title: 'PDF ke Word', about: 'Teks, tabel, dan gambar bisa diedit', icon: 'word', accept: 'pdf', action: 'Ubah ke Word', job: { op: 'word' } },
  { id: 'gabung-pdf', title: 'Gabung PDF', about: 'Beberapa PDF menjadi satu', icon: 'merge', accept: 'pdf', action: 'Gabungkan', ordered: true, job: { op: 'merge' } },
  { id: 'pisah-pdf', title: 'Pisah PDF', about: 'Ambil atau pecah halaman', icon: 'split', accept: 'pdf', action: 'Pisahkan', job: { op: 'split', mode: 'extract', ranges: '' } },
  { id: 'gambar-ke-pdf', title: 'Gambar ke PDF', about: 'Satukan foto menjadi satu PDF', icon: 'topdf', accept: 'image', action: 'Buat PDF', ordered: true, job: { op: 'toPdf', page: 'a4' } },
  { id: 'atur-halaman', title: 'Atur halaman PDF', about: 'Urutkan, putar, dan hapus halaman', icon: 'pages', accept: 'pdf', action: 'Simpan susunan', single: true, job: { op: 'organize', plan: [] } },
  { id: 'nomor-halaman', title: 'Nomor halaman', about: 'Beri nomor di atas atau bawah PDF', icon: 'number', accept: 'pdf', action: 'Beri nomor', job: { op: 'number', style: { spot: 'center', top: false, start: 1, skipFirst: false, total: false } } },
  { id: 'tanda-tangan', title: 'Tanda tangan', about: 'Coret, lalu tempel di dokumen', icon: 'sign', accept: 'any', action: 'Tempelkan', single: true, job: { op: 'sign', box: { page: 0, x: 0.6, y: 0.75, w: 0.25, h: 0.1 } } },
  { id: 'sensor', title: 'Sensor data', about: 'Tutup NIK atau wajah permanen', icon: 'redact', accept: 'any', action: 'Sensor permanen', single: true, job: { op: 'redact', boxes: [] } },
  { id: 'hapus-metadata', title: 'Hapus metadata', about: 'Buang lokasi GPS dan data pembuat', icon: 'strip', accept: 'any', action: 'Hapus metadata', job: { op: 'strip' } },
  { id: 'pdf-ke-gambar', title: 'PDF ke gambar', about: 'Tiap halaman menjadi JPG atau PNG', icon: 'images', accept: 'pdf', action: 'Ubah ke gambar', job: { op: 'toImages', format: 'jpg', dpi: 150, pages: '' } },
  { id: 'edit-gambar', title: 'Edit gambar', about: 'Potong, putar, dan ubah ukuran', icon: 'crop', accept: 'image', action: 'Terapkan', single: true, job: { op: 'edit', edit: { turn: 0, flip: false } } },
  { id: 'ubah-format', title: 'Ubah format', about: 'JPG, PNG, dan WebP', icon: 'format', accept: 'image', action: 'Ubah format', job: { op: 'compress', options: { level: 'light', format: 'jpg' } } },
]

/** Alasan pekerjaan belum bisa dijalankan, atau null bila sudah siap. */
export function problem(job: Job, items: Item[]): string | null {
  if (!items.length) return 'Pilih file dulu.'
  if (job.op === 'watermark' && job.mark.kind === 'text' && !job.mark.text.trim()) return 'Tulis teks watermark dulu.'
  if (job.op === 'watermark' && job.mark.kind === 'logo' && !job.logo) return 'Pilih gambar logo dulu.'
  if (job.op === 'merge' && items.length < 2) return 'Tambahkan minimal dua PDF untuk digabung.'
  if (job.op === 'split' && job.mode !== 'each' && !job.ranges.trim()) return 'Tulis nomor halaman dulu, misalnya 1-3, 5.'
  if (job.op === 'compress' && job.options.targetKB !== undefined && !(job.options.targetKB >= 10)) return 'Target ukuran minimal 10 KB.'
  if (job.op === 'organize' && !job.plan.length) return 'Sisakan minimal satu halaman.'
  if (job.op === 'sign' && !job.ink) return 'Buat tanda tangan dulu.'
  if (job.op === 'redact' && !job.boxes.length) return 'Tandai dulu bagian yang mau ditutup.'
  return null
}
