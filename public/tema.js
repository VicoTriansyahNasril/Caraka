// Dijalankan sebelum halaman digambar, supaya tema gelap tidak didahului kilatan terang.
{
  let theme = null
  try { theme = localStorage.getItem('tema') } catch { /* penyimpanan diblokir: ikut tema sistem */ }
  theme ??= matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  document.documentElement.dataset.theme = theme
  if (theme === 'dark') document.querySelector('meta[name=theme-color]').content = '#0E1336'
}
