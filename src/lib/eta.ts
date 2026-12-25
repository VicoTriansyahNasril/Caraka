/** Perkiraan sisa waktu dari kecepatan yang benar-benar terjadi. Tidak menebak sebelum datanya cukup. */
export function createEta(start: number) {
  let seen = [{ at: start, value: 0 }]
  let end: number | null = null
  return {
    /** Tahap persiapan: kecepatannya tidak mewakili tahap berikutnya, jadi pengukuran dimulai lagi. */
    prepare(at: number, value: number) { if (end === null) seen = [{ at, value }] },
    add(at: number, value: number) {
      if (value <= seen.at(-1)!.value) return
      seen.push({ at, value })
      // Kecepatan terbaru lebih mewakili, karena tiap bagian berbeda beratnya.
      const span = Math.max(6000, (at - start) * 0.4)
      while (seen.length > 2 && at - seen[1].at > span) seen.shift()
      if (end === null && (at - seen[0].at < 2500 || value - seen[0].value < 0.04)) return
      const next = at + ((1 - value) * (at - seen[0].at)) / (value - seen[0].value)
      end = end === null ? next : end + (next - end) * 0.15
    },
    /** Milidetik tersisa, atau null bila belum bisa diperkirakan. */
    left: (now: number) => (end === null ? null : Math.max(0, end - now)),
    idle: (now: number) => now - seen.at(-1)!.at,
  }
}

export function sayLeft(ms: number) {
  const s = ms / 1000
  if (s < 8) return 'Sebentar lagi selesai'
  if (s < 55) return `Kira-kira ${Math.ceil(s / 5) * 5} detik lagi`
  return `Kira-kira ${Math.max(1, Math.round(s / 60))} menit lagi`
}
