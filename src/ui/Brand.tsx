import { useId, useRef, useState } from 'react'

const C = 'M675 -222C641 -98 534 0 348 0C155 0 0 -157 0 -350C0 -542 155 -700 348 -700C534 -700 641 -602 675 -478L534 -462C504 -537 445 -576 348 -576C232 -576 138 -474 138 -350C138 -226 232 -124 348 -124C445 -124 504 -163 534 -238Z'
const A = 'M517 -14L504 -123C458 -45 384 0 284 0C134 0 30 -110 30 -269C30 -429 134 -539 284 -539C384 -539 459 -495 505 -417L517 -525H690L659 -269L690 -14ZM199 -269C199 -184 250 -128 330 -128C408 -128 468 -176 516 -269C468 -363 408 -411 330 -411C250 -411 199 -354 199 -269Z'
const R = 'M30 -525H198L220 -388C248 -484 306 -539 400 -539H490C490 -448 446 -396 366 -396C278 -396 228 -336 228 -229V-14H62V-354Z'
const K = 'M54 -14V-704H219V-300C350 -318 442 -390 466 -525H642C628 -425 574 -350 494 -304C590 -254 648 -150 660 -14H486C474 -128 410 -196 312 -206L219 -196V-14Z'
const PETAL = 'M0 -16C60 -51 71 -115 0 -161C-71 -115 -60 -51 0 -16Z'

const petals = (className?: string, start = 0) => [45, 135, 225, 315].map((deg, i) => (
  <g key={deg} transform={`translate(364 -350) rotate(${deg})`}>
    <path className={className} style={{ animationDelay: `${start + i * 0.09}s` }} d={PETAL} fill="var(--petal)" />
  </g>
))

/** Garis yang menyapu bentuk C, dipakai sebagai mask supaya C tampak digambar. */
const Sweep = ({ id, className }: { id: string; className: string }) => (
  <mask id={id} maskUnits="userSpaceOnUse" x="-20" y="-720" width="820" height="740">
    <path className={className} pathLength={1} d="M608 -350V-232C590 -120 500 -61 348 -61C170 -61 68 -180 68 -350C68 -520 170 -639 348 -639C500 -639 590 -580 608 -468V-350" fill="none" stroke="#fff" strokeWidth={230} />
  </mask>
)

const introCss = `.ck-is{stroke-dasharray:1 2;animation:ck-is .5s cubic-bezier(.6,0,.3,1) both}
.ck-ip{animation:ck-ip .28s cubic-bezier(.3,1.5,.5,1) both}
@keyframes ck-is{from{stroke-dashoffset:1.01}to{stroke-dashoffset:0}}
@keyframes ck-ip{from{transform:scale(0)}to{transform:scale(1)}}`

/**
 * Kurva asli dari file logo; warnanya mengikuti tema terang/gelap sesuai panduan logo.
 * Saat aplikasi dibuka, C tergambar lalu kelopaknya mekar (0,85 detik), sesudah itu menjadi logo biasa.
 */
export function Logo({ className }: { className?: string }) {
  const [intro, setIntro] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches)
  const left = useRef(4)
  return (
    <svg viewBox="0 -704 3978 704" className={className} role="img" aria-label="Caraka" onAnimationEnd={(e) => { if (e.animationName === 'ck-ip' && !--left.current) setIntro(false) }}>
      {intro && <><style>{introCss}</style><Sweep id="ck-intro" className="ck-is" /></>}
      <g fill="var(--letter)" fillRule="evenodd">
        <path d={C} mask={intro ? 'url(#ck-intro)' : undefined} />
        {([[A, 684], [R, 1406], [A, 1896], [K, 2626], [A, 3288]] as const).map(([d, x]) => <path key={x} d={d} transform={`translate(${x} 0)`} />)}
      </g>
      {intro ? petals('ck-ip', 0.3) : petals()}
    </svg>
  )
}

/** Bunga dari logo dalam ukuran besar, mekar sekali saat halaman dibuka. */
export const Bloom = ({ className }: { className?: string }) => (
  <svg viewBox="-125 -125 250 250" className={className} aria-hidden="true">
    <g transform="translate(-364 350)">{petals('bloom', 0.15)}</g>
  </svg>
)

const css = `.ck-s{stroke-dasharray:1 2;animation:ck-s 2.6s infinite}
.ck-p{animation:ck-p 2.6s infinite both}
@keyframes ck-s{0%{stroke-dashoffset:1.01;animation-timing-function:cubic-bezier(.6,0,.3,1)}34%,76%{stroke-dashoffset:0;animation-timing-function:cubic-bezier(.6,0,.4,1)}100%{stroke-dashoffset:-1.01}}
@keyframes ck-p{0%,22%{transform:scale(0);animation-timing-function:cubic-bezier(.3,1.5,.5,1)}38%,68%{transform:scale(1);animation-timing-function:ease-in}80%,100%{transform:scale(0)}}
@keyframes ck-r{50%{opacity:.45}}
@media (prefers-reduced-motion:reduce){.ck-s,.ck-p{animation:none}.ck-r{animation:ck-r 2.6s ease-in-out infinite}}`

export function Loading({ size = 72 }: { size?: number }) {
  const id = 'ck' + useId().replace(/[^a-zA-Z0-9]/g, '')
  return (
    <svg viewBox="-112 -800 900 900" width={size} height={size} aria-hidden="true">
      <style>{css}</style>
      <Sweep id={id} className="ck-s" />
      <g className="ck-r">
        <path fill="var(--letter)" mask={`url(#${id})`} d={C} />
        {petals('ck-p')}
      </g>
    </svg>
  )
}
