import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import { strFromU8, unzipSync } from 'fflate'
import type { Job } from '../../src/lib/worker'

export const DIR = join(import.meta.dirname, '../../node_modules/.cache/caraka/sampel')
export const HASIL = join(import.meta.dirname, '../../node_modules/.cache/caraka/hasil')
export const sample = (name: string) => readFileSync(`${DIR}/${name}`)

export async function openHarness(page: Page) {
  await page.route('**/sampel/*', (r) => r.fulfill({ body: sample(r.request().url().split('/').at(-1)!) }))
  await page.goto('/tests/harness/index.html')
  await page.waitForFunction(() => 'caraka' in window)
}

/** Nama boleh ditulis "asli.png=samaran.jpg" untuk mengirim isi dengan nama lain. */
export function run(page: Page, job: Job, names: string[], logo?: string) {
  const samples = names.map((n) => ({ path: n.split('=')[0], name: n.split('=').at(-1)! }))
  return page.evaluate(([job, samples, logo]) => window.caraka.run(job as Job, samples, logo), [job as object, samples, logo] as const)
}

export const bytes = (o: { base64: string }) => Buffer.from(o.base64, 'base64')

export function unzip(o: { base64: string }) {
  const files = unzipSync(bytes(o))
  const xml = strFromU8(files['word/document.xml'])
  const paras = [...xml.matchAll(/<w:p>.*?<\/w:p>|<w:p\/>/gs)].map(([p]) => ({ xml: p, text: [...p.matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>|(<w:tab\/>|<w:br\/>)/g)].map((m) => m[1] ?? (m[2] === '<w:br/>' ? '\n' : '\t')).join('') }))
  return { files, xml, paras, find: (s: string) => paras.find((p) => p.text.includes(s)), media: Object.keys(files).filter((f) => /^word\/media\/./.test(f)) }
}

export function keep(name: string, data: Uint8Array) {
  mkdirSync(HASIL, { recursive: true })
  writeFileSync(`${HASIL}/${name}`, data)
}
