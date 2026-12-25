import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'id.caraka.app',
  appName: 'Caraka',
  webDir: 'dist',
  // Latar tembus pandang, supaya warna asli (terang/gelap) terlihat selama halaman dimuat. Di iOS diatur di CapacitorView.swift.
  android: { minWebViewVersion: 111, backgroundColor: '#00000000' },
  plugins: {
    // Halaman memakai viewport-fit=cover, jadi tata letak tidak bergeser saat aplikasi dibuka.
    SystemBars: { initialViewportFitValueHint: 'cover' },
  },
}

export default config
