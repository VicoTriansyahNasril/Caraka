const PATHS = {
  watermark: 'M4 20h16M7 16h10v-2.5c0-1-.8-1.5-1.8-1.8-1-.3-1.4-1-1-2.2A3.3 3.3 0 1 0 9.8 9.500c.4 1.200 0 1.900-1 2.200-1 .3-1.800.800-1.800 1.800z',
  compress: 'M4 14h6v6M20 10h-6V4M14 10l7-7M10 14l-7 7',
  word: 'M14 3H6v18h12V7zM14 3v4h4M9 12l1.200 5L12 13l1.800 4L15 12',
  merge: 'M8 3H3v18h5M16 3h5v18h-5M7 12h10M12 9l-2.500 3 2.500 3',
  split: 'M12 3v18M8 8l-4 4 4 4M16 8l4 4-4 4',
  topdf: 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 5M15.500 9h.01',
  format: 'M4 9h13l-3.500-4M20 15H7l3.500 4',
  pages: 'M4 4h7v9H4zM13 11h7v9h-7zM15 4h5v3M4 17v3h5',
  number: 'M5 3h14v18H5zM10 16.500l1.500-1v4M13.500 18h.01M8 7h8M8 10h8',
  sign: 'M3 18c3-1 5-9 7-9s-1 7 1 7 2-3 4-3 1 3 6 2M4 21h16',
  redact: 'M4 7h9M4 17h6M4 12h16M6 12h12',
  images: 'M7 3h14v14H7zM3 7v14h14M7 14l4-4 5 5',
  crop: 'M6 2v16h16M2 6h16v16',
  strip: 'M12 21s7-6.500 7-12A7 7 0 0 0 7 4.200M5 8.500C5 14.500 12 21 12 21M3 3l18 18',
  rotate: 'M20 11a8 8 0 1 0-2.300 6.300M20 5v6h-6',
  undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
  minus: 'M5 12h14',
  left: 'M15 5l-7 7 7 7',
  right: 'M9 5l7 7-7 7',
  ocr: 'M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M8 9h8M12 9v7',
  scan: 'M7 3h10l1 18H6zM3 12h18',
  camera: 'M4 8h4l1.500-3h5L16 8h4v11H4zM12 10a3.200 3.200 0 1 0 0 6.400 3.200 3.200 0 0 0 0-6.400',
  up: 'M12 19V5M6 11l6-6 6 6',
  down: 'M12 5v14M6 13l6 6 6-6',
  close: 'M6 6l12 12M18 6L6 18',
  back: 'M19 12H5M11 6l-6 6 6 6',
  add: 'M12 5v14M5 12h14',
  save: 'M12 4v11M7 11l5 5 5-5M4 20h16',
  theme: 'M12 3a9 9 0 1 0 0 18zM12 3a9 9 0 0 1 0 18',
  search: 'M10.500 4a6.500 6.500 0 1 0 0 13 6.500 6.500 0 0 0 0-13M15.500 15.500L20 20',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M18.700 5.300l-1.400 1.400M6.700 17.300l-1.400 1.400',
  video: 'M3 6h12v12H3zM15 10.500l6-3.500v10l-6-3.500',
  lock: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3',
} as const
export type IconName = keyof typeof PATHS

export const Icon = ({ name, size = 22 }: { name: IconName; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
    <path d={PATHS[name]} />
  </svg>
)
