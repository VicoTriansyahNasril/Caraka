import { AppError, toAppError } from './errors'
import { MIME, type Output, uniqueNames } from './files'

type NativeGlobal = { Capacitor?: { isNativePlatform?: () => boolean } }
export const isNative: boolean = !!(globalThis as NativeGlobal).Capacitor?.isNativePlatform?.()
const android = isNative ? +(/Android (\d+)/.exec(navigator.userAgent)?.[1] ?? 0) : 0
/** Lembar berbagi iOS sudah punya "Simpan ke File"; Android tidak, jadi perlu tombol sendiri. */
export const canSaveToDevice: boolean = android >= 10

const FOLDER = 'bagikan'
/** Kelipatan 3, supaya potongan base64 bisa disambung tanpa padding di tengah. */
const CHUNK = 3 * 512 * 1024

const reason = (e: unknown) => (e as Error)?.message ?? String(e)
const cleanNames = (outputs: Output[]) => uniqueNames(outputs.map((o) => o.name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')))

function saveError(e: unknown, hint: string) {
  return /ENOSPC|space|ruang/i.test(reason(e))
    ? new AppError('Penyimpanan perangkat penuh.', 'Hapus beberapa file yang tidak dipakai, lalu simpan lagi.')
    : new AppError('Hasil gagal disimpan.', `${hint} Rincian teknis: ${reason(e).slice(0, 160)}`)
}

function download(data: Output['data'], type: string, name: string) {
  const url = URL.createObjectURL(new Blob([data], { type }))
  Object.assign(document.createElement('a'), { href: url, download: name }).click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

const toBase64 = (part: Output['data']) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve((reader.result as string).split(',')[1] ?? '')
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(new Blob([part]))
  })

/** Menulis hasil ke cache per potongan dan membuang hasil sebelumnya. Mengembalikan alamat file. */
async function writeCache(outputs: Output[]) {
  const { Filesystem, Directory } = await import('@capacitor/filesystem')
  const directory = Directory.Cache
  const clear = () => Filesystem.rmdir({ path: FOLDER, directory, recursive: true }).catch(() => {})
  await clear()
  try {
    const names = cleanNames(outputs)
    const uris: string[] = []
    for (const [i, { data }] of outputs.entries()) {
      const path = `${FOLDER}/${names[i]}`
      for (let at = 0; at === 0 || at < data.length; at += CHUNK) {
        const part = { path, directory, data: await toBase64(data.subarray(at, at + CHUNK)) }
        await (at ? Filesystem.appendFile(part) : Filesystem.writeFile({ ...part, recursive: true }))
      }
      uris.push((await Filesystem.getUri({ path, directory })).uri)
    }
    return uris
  } catch (e) {
    await clear()
    throw saveError(e, 'Coba simpan lagi.')
  }
}

// Folder cache dipakai bersama, jadi penyimpanan berjalan satu per satu.
let queue: Promise<unknown> = Promise.resolve()
const inTurn = (task: () => Promise<void>): Promise<void> => {
  const run = queue.then(task)
  queue = run.catch(() => {})
  return run
}

async function share(outputs: Output[]) {
  const files = await writeCache(outputs)
  const { Share } = await import('@capacitor/share')
  // iOS bisa meneruskan ketukan di luar lembar berbagi ke halaman di belakangnya, misalnya ke "Olah file lain".
  const page = android ? null : document.getElementById('root')
  try {
    if (page) page.inert = true
    await Share.share({ files, dialogTitle: 'Simpan atau bagikan' })
  } catch (e) {
    // Menutup lembar berbagi bukan kesalahan.
    if (!/cancel/i.test(reason(e))) throw new AppError('Menu berbagi gagal dibuka.', 'Coba lagi. Kalau tetap gagal, tutup lalu buka lagi aplikasinya.')
  } finally {
    if (page) page.inert = false
  }
}

/** Web: unduhan (beberapa file menjadi satu ZIP). Mobile: lembar berbagi sistem. */
export async function saveOutputs(outputs: Output[], zipName = 'caraka.zip'): Promise<void> {
  if (!outputs.length) return
  if (isNative) return inTurn(() => share(outputs))
  const names = cleanNames(outputs)
  if (outputs.length === 1) return download(outputs[0].data, outputs[0].type, names[0])
  try {
    const { zipSync } = await import('fflate')
    // Isinya sudah terkompresi, jadi cukup dibungkus.
    const zip = zipSync(Object.fromEntries(outputs.map((o, i) => [names[i], o.data])), { level: 0 })
    download(zip as Output['data'], MIME.zip, zipName)
  } catch (e) {
    throw toAppError(e)
  }
}

type Device = { save(): Promise<void>; setBackground(o: { color: string }): Promise<void> }
let device: Device | undefined
/** Plugin kecil milik sendiri, hanya di Android (PerangkatPlugin.java). Dibungkus objek karena proxy-nya dianggap Promise. */
async function androidDevice() {
  const { registerPlugin } = await import('@capacitor/core')
  return { device: (device ??= registerPlugin<Device>('Perangkat')) }
}

/** Android 10+: menyimpan langsung ke Download/Caraka. Tawarkan hanya bila `canSaveToDevice`. */
export async function saveToDevice(outputs: Output[]): Promise<void> {
  if (!outputs.length) return
  return inTurn(async () => {
    await writeCache(outputs)
    const { device } = await androidDevice()
    await device.save().catch((e) => {
      throw saveError(e, 'Pakai tombol Bagikan sebagai gantinya.')
    })
  })
}

/** Tombol kembali Android. `cb` mengembalikan true bila sudah ditangani; bila tidak, aplikasi diminimalkan. */
export function onNativeBack(cb: () => boolean): () => void {
  if (!isNative) return () => {}
  const listener = import('@capacitor/app').then(({ App }) =>
    App.addListener('backButton', () => {
      if (!cb()) void App.minimizeApp()
    }),
  )
  return () => void listener.then((l) => l.remove())
}

/** Status bar mengikuti tema aplikasi, yang bisa berbeda dari tema sistem. */
export async function setNativeTheme(dark: boolean): Promise<void> {
  if (!isNative) return
  const { SystemBars, SystemBarsStyle } = await import('@capacitor/core')
  await SystemBars.setStyle({ style: dark ? SystemBarsStyle.Dark : SystemBarsStyle.Light })
  if (android) await (await androidDevice()).device.setBackground({ color: dark ? '#0E1336' : '#FFF6E9' })
}
