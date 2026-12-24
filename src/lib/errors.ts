/** Kesalahan yang aman ditampilkan: `message` = apa yang terjadi, `hint` = apa yang bisa dilakukan. */
export class AppError extends Error {
  constructor(message: string, public hint = '') {
    super(message)
    this.name = 'AppError'
  }
}

export function toAppError(e: unknown): AppError {
  if (e instanceof AppError) return e
  const name = (e as Error)?.name ?? ''
  const text = `${name} ${(e as Error)?.message ?? e}`
  if (/password|encrypt/i.test(text))
    return new AppError('PDF ini dikunci dengan password.', 'Buka kuncinya dulu lewat aplikasi pembuatnya, lalu coba lagi.')
  if (/memory|allocation|array buffer|invalid canvas size/i.test(text))
    return new AppError('Memori perangkat tidak cukup untuk file ini.', 'Tutup aplikasi lain, atau proses file yang lebih kecil.')
  if (/InvalidPDF|parse|No PDF header|PDFHeader|Missing PDF|traverse|catalog/i.test(text))
    return new AppError('PDF tidak bisa dibaca, kemungkinan rusak.', 'Coba buka file aslinya. Kalau bisa terbuka, simpan ulang sebagai PDF lalu coba lagi.')
  if (/fetch|import|network|load/i.test(text))
    return new AppError('Komponen pemroses gagal dimuat.', 'Muat ulang aplikasi. Saat pertama kali dibuka, koneksi internet diperlukan.')
  return new AppError('File ini gagal diproses.', `Rincian teknis: ${text.trim().slice(0, 160)}`)
}
