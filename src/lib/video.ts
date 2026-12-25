import { ALL_FORMATS, BlobSource, BufferTarget, CanvasSink, Conversion, Input, Mp4OutputFormat, Output as Container, QUALITY_HIGH, WavOutputFormat, WebMOutputFormat, canEncodeVideo, getFirstEncodableAudioCodec } from 'mediabunny'
import { type Levels, measure } from './enhance'
import { AppError } from './errors'
import { MAX_VIDEO, MIME, type Output, baseName, formatSize } from './files'
import { type Move, type Plan, estimate, plan } from './motion'

export type VideoFix = { steady: 0 | 1 | 2 | 3; denoise: 0 | 1 | 2 | 3; light: boolean; sharpen: boolean }
type Progress = (f: number, stage?: string) => void

export const MAX_SECONDS = 180
const MAX_SIDE = 1920
const STEADY = [{ seconds: 0, margin: 0 }, { seconds: 0.35, margin: 0.04 }, { seconds: 0.8, margin: 0.07 }, { seconds: 1.5, margin: 0.1 }]
const NOISE = [0, 0.03, 0.055, 0.09]

const VERTEX = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID == 1 ? 3 : -1, gl_VertexID == 2 ? 3 : -1), 0, 1); }`

const COLOR = `#version 300 es
precision highp float;
uniform vec2 size;
out vec4 result;
const mat3 toYcc = mat3(0.299, -0.299, 0.701, 0.587, -0.587, -0.587, 0.114, 0.886, -0.114);
vec3 ycc(vec3 c) { return toYcc * c; }
vec3 rgb(vec3 c) { float r = c.x + c.z, b = c.x + c.y; return vec3(r, (c.x - 0.299 * r - 0.114 * b) / 0.587, b); }
`

/** Tahap 1: luruskan goyangan, ratakan noise di dalam bingkai, lalu gabungkan dengan bingkai sebelumnya. */
const CLEAN = `${COLOR}
uniform sampler2D image, past;
uniform vec4 fix; // x, y, putaran, perbesaran
uniform float noise, blend;
void main() {
  vec2 uv = gl_FragCoord.xy / size;
  vec2 p = (gl_FragCoord.xy - size * 0.5) / fix.w - fix.xy * size.x;
  float c = cos(fix.z), s = sin(fix.z);
  p = mat2(c, -s, s, c) * p / size + 0.5;
  vec3 here = ycc(texture(image, p).rgb);
  if (noise > 0.0) {
    float light = 0.0, lightSum = 0.0, tintSum = 0.0; vec2 tint = vec2(0);
    for (int j = -2; j <= 2; j++) for (int i = -2; i <= 2; i++) {
      vec2 d = vec2(i, j);
      float near = exp(-dot(d, d) / 5.0);
      float v = ycc(texture(image, p + d / size).rgb).x - here.x;
      float k = near * exp(-v * v / (4.0 * noise * noise));
      light += k * (v + here.x); lightSum += k;
      vec3 far = ycc(texture(image, p + d * 2.5 / size).rgb);
      v = far.x - here.x;
      k = near * exp(-v * v / (16.0 * noise * noise));
      tint += k * far.yz; tintSum += k;
    }
    here = vec3(light / lightSum, tint / tintSum);
    vec3 before = ycc(texture(past, uv).rgb), gap = here - before;
    // Hanya bagian yang diam yang digabung, supaya benda bergerak tidak berbayang.
    here = mix(here, before, blend * exp(-(gap.x * gap.x + 0.5 * dot(gap.yz, gap.yz)) / (2.0 * noise * noise)));
  }
  result = vec4(rgb(here), 1);
}`

/** Tahap 2: pertajam dan perbaiki cahaya. */
const FINISH = `${COLOR}
uniform sampler2D image;
uniform vec3 levels; // gelap, penguatan, gamma
uniform bool light, sharpen;
void main() {
  vec2 uv = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y) / size;
  vec3 c = ycc(texture(image, uv).rgb);
  float y = c.x;
  if (sharpen) {
    float soft = 0.0;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) soft += ycc(texture(image, uv + vec2(i, j) / size).rgb).x / 9.0;
    float d = y - soft;
    y += clamp(sign(d) * max(0.0, abs(d) - 0.005), -0.1, 0.1) * 0.9;
  }
  float to = light ? pow(clamp((y - levels.x) * levels.y, 0.0, 1.0), levels.z) : y;
  result = vec4(rgb(vec3(to, c.yz * (light ? min(1.5, to / max(0.03, y)) : 1.0))), 1);
}`

function painter(width: number, height: number, o: VideoFix, levels: Levels) {
  const canvas = new OffscreenCanvas(width, height)
  const gl = canvas.getContext('webgl2', { preserveDrawingBuffer: true, alpha: false, antialias: false }) as WebGL2RenderingContext | null
  if (!gl) return null
  const program = (fragment: string) => {
    const p = gl.createProgram()!
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type)!
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      gl.attachShader(p, shader)
    }
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`Shader: ${gl.getProgramInfoLog(p)}`)
    return { p, at: (name: string) => gl.getUniformLocation(p, name) }
  }
  const texture = () => {
    const t = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, t)
    for (const [key, value] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.MIRRORED_REPEAT], [gl.TEXTURE_WRAP_T, gl.MIRRORED_REPEAT]]) gl.texParameteri(gl.TEXTURE_2D, key, value)
    return t
  }
  const [clean, finish, image] = [program(CLEAN), program(FINISH), texture()]
  let [next, past] = [0, 1].map(() => {
    const t = texture()
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
    const frame = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0)
    return { t, frame }
  })
  gl.viewport(0, 0, width, height)
  let first = true
  return (source: OffscreenCanvas, fix: Move, zoom: number) => {
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, past.t)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, image)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)
    gl.useProgram(clean.p)
    gl.uniform1i(clean.at('past'), 1)
    gl.uniform2f(clean.at('size'), width, height)
    gl.uniform4f(clean.at('fix'), fix.x, fix.y, fix.turn, zoom)
    gl.uniform1f(clean.at('noise'), NOISE[o.denoise])
    gl.uniform1f(clean.at('blend'), first ? 0 : 0.35 + o.denoise * 0.15)
    gl.bindFramebuffer(gl.FRAMEBUFFER, next.frame)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    gl.bindTexture(gl.TEXTURE_2D, next.t)
    gl.useProgram(finish.p)
    gl.uniform2f(finish.at('size'), width, height)
    gl.uniform3f(finish.at('levels'), levels.low / 255, levels.gain, levels.gamma)
    gl.uniform1i(finish.at('light'), +o.light)
    gl.uniform1i(finish.at('sharpen'), +o.sharpen)
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
    ;[next, past, first] = [past, next, false]
    return canvas
  }
}

const unsupported = () => new AppError('Perangkat atau browser ini belum bisa mengolah video.', 'Perbarui browsernya, atau coba lewat Chrome, Edge, atau Safari 17 ke atas.')

type Codec = 'avc' | 'hevc' | 'vp9' | 'vp8'

/** Encoder perangkat kadang mengaku sanggup lalu gagal di tengah jalan, jadi pilihan berikutnya dicoba sebelum menyerah. */
async function withEncoder<T>(codecs: Codec[], size: { width: number; height: number; bitrate?: number }, use: (codec: Codec, hardwareAcceleration: 'no-preference' | 'prefer-software') => Promise<T>): Promise<T> {
  let failure: unknown
  for (const codec of codecs) for (const mode of ['no-preference', 'prefer-software'] as const) {
    if (!(await canEncodeVideo(codec, { ...size, hardwareAcceleration: mode }))) continue
    try {
      return await use(codec, mode)
    } catch (e) {
      if (!/EncodingError|OperationError|NotSupportedError|encod/i.test(`${(e as Error)?.name} ${(e as Error)?.message}`) || e instanceof AppError) throw e
      console.warn(e)
      failure = e
    }
  }
  throw failure ? new AppError('Pembuat video di perangkat ini gagal bekerja.', 'Tutup aplikasi lain yang memakai video atau kamera, lalu coba lagi. Bisa juga lewat perangkat lain.') : unsupported()
}

export async function fixVideo(file: File, o: VideoFix, progress: Progress): Promise<Output> {
  if (typeof VideoDecoder === 'undefined' || typeof VideoEncoder === 'undefined') throw unsupported()
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS })
  const track = await input.getPrimaryVideoTrack().catch(() => null)
  if (!track) throw new AppError('Video tidak bisa dibaca, kemungkinan rusak.', 'Coba putar file aslinya, lalu unduh atau salin ulang.')
  if (!(await track.canDecode())) throw new AppError('Jenis video ini tidak didukung di perangkat ini.', 'Coba buka lewat perangkat atau browser lain, atau ubah dulu ke MP4 (H.264).')
  const seconds = await track.computeDuration()
  if (seconds > MAX_SECONDS + 1) throw new AppError(`Video ini terlalu panjang (${Math.ceil(seconds / 60)} menit).`, `Batasnya ${MAX_SECONDS / 60} menit. Potong videonya dulu, lalu coba lagi.`)

  const [w, h] = [await track.getDisplayWidth(), await track.getDisplayHeight()]
  const scale = Math.min(1, MAX_SIDE / Math.max(w, h))
  const even = (n: number) => Math.max(2, Math.round((n * scale) / 2) * 2)
  const [width, height] = [even(w), even(h)]

  // Tahap 1: baca gerakan dan cahaya dari bingkai kecil.
  const small = { w: w >= h ? 320 : Math.round((320 * w) / h), h: w >= h ? Math.round((320 * h) / w) : 320 }
  const [times, steps, light] = [[] as number[], [] as (Move | null)[], [] as Uint8ClampedArray[]]
  const readShare = o.steady ? 0.35 : 0.1
  let before: Uint8Array | null = null
  const sink = new CanvasSink(track, { width: small.w, height: small.h, fit: 'fill', poolSize: 2 })
  const every = seconds / 24
  if (o.steady || o.light) for await (const { canvas, timestamp } of sink.canvases()) {
    const sample = light.length <= (timestamp - (times[0] ?? timestamp)) / every
    if (o.steady || sample) {
      const px = (canvas as OffscreenCanvas).getContext('2d')!.getImageData(0, 0, small.w, small.h).data
      if (sample) light.push(px)
      if (o.steady) {
        const gray = new Uint8Array(small.w * small.h)
        for (let i = 0; i < gray.length; i++) gray[i] = (px[i * 4] * 77 + px[i * 4 + 1] * 150 + px[i * 4 + 2] * 29) >> 8
        steps.push(before && estimate(before, gray, small.w, small.h))
        before = gray
      }
    }
    times.push(timestamp)
    progress(Math.min(1, (timestamp - times[0]) / seconds) * readShare, o.steady ? 'Membaca gerakan kamera' : 'Membaca cahaya')
  }
  const levels = measure(Uint8ClampedArray.from(light.flatMap((l) => Array.from(l.filter((_, i) => i % 32 < 4)))))
  const { seconds: calm, margin } = STEADY[o.steady]
  const path: Plan = o.steady ? plan(steps, Math.max(1, (calm * times.length) / seconds), margin, height / width) : { zoom: 1, fixes: [] }

  // Tahap 2: perbaiki tiap bingkai dan simpan. Suara disalin apa adanya bila memungkinkan.
  return withEncoder(['avc', 'hevc', 'vp9', 'vp8'], { width, height }, async (codec, hardwareAcceleration) => {
    const mp4 = codec === 'avc' || codec === 'hevc'
    const paint = painter(width, height, o, levels)
    if (!paint) throw unsupported()
    const target = new BufferTarget()
    const frame = new OffscreenCanvas(width, height)
    const ctx = frame.getContext('2d')!
    let [index, start] = [0, NaN]
    const conversion = await Conversion.init({
      input, tracks: 'primary', tags: {}, showWarnings: false,
      output: new Container({ format: mp4 ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat(), target }),
      video: {
        width, height, fit: 'fill', codec, hardwareAcceleration, quality: QUALITY_HIGH, forceTranscode: true, allowTransformationMetadata: false,
        process(sample) {
          if (Number.isNaN(start)) start = sample.timestamp - Math.max(0, times[0] ?? 0)
          // Dicocokkan lewat waktu, karena bingkai sebelum titik awal bisa dilewati.
          while (index + 1 < times.length && Math.abs(times[index + 1] - (sample.timestamp - start)) <= Math.abs(times[index] - (sample.timestamp - start))) index++
          sample.draw(ctx, 0, 0, width, height)
          return paint(frame, path.fixes[index] ?? { x: 0, y: 0, turn: 0 }, path.zoom)
        },
      },
    })
    if (!conversion.isValid) throw unsupported()
    conversion.onProgress = (f) => progress(readShare + f * (1 - readShare), 'Memperbaiki gambar')
    await conversion.execute()
    const silent = conversion.discardedTracks.some((d) => d.track.type === 'audio')
    const notes = [
      `${width} x ${height} piksel.`,
      path.zoom > 1.002 && `Tepi terpotong ${Math.round((1 - 1 / path.zoom) * 100)}% untuk meredam goyangan.`,
      o.steady && path.zoom <= 1.002 && 'Hampir tidak ada goyangan yang perlu diredam.',
      silent && 'Suaranya tidak bisa disertakan karena formatnya tidak didukung.',
    ]
    return { name: `${baseName(file.name)}-diperbaiki.${mp4 ? 'mp4' : 'webm'}`, type: MIME[mp4 ? 'mp4' : 'webm'], data: new Uint8Array(target.buffer!), note: notes.filter(Boolean).join(' ') }
  })
}

/* ---------- Ubah format ---------- */

type VideoTarget = 'mp4' | 'webm' | 'm4a'
const MAX_CONVERT = 600
/** Bit per piksel tiap bingkai. */
const DENSITY = { high: 0.11, medium: 0.06, small: 0.03 }
const VIDEO_CODECS = { mp4: ['avc', 'hevc'], webm: ['vp9', 'vp8', 'av1'] } as const
const AUDIO_CODECS = { mp4: ['aac', 'mp3'], webm: ['opus', 'vorbis'], m4a: ['aac'] } as const
const AUDIO_RATE = 128_000
const fits = (list: readonly string[], codec: string | null) => !!codec && list.includes(codec)

/** Rencana konversi: disalin bila isinya sudah cocok (cepat, mutu tetap), selain itu dikodekan ulang. */
async function survey(file: File, to: VideoTarget, quality: 'high' | 'medium' | 'small') {
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS })
  const [video, audio] = await Promise.all([input.getPrimaryVideoTrack(), input.getPrimaryAudioTrack()]).catch(() => [null, null])
  if (!video && !audio) throw new AppError('Video tidak bisa dibaca, kemungkinan rusak.', 'Coba putar file aslinya, lalu unduh atau salin ulang.')
  const seconds = await (video ?? audio)!.computeDuration()
  const sound = audio && { track: audio, copy: fits(AUDIO_CODECS[to], await audio.getCodec()), rate: (await audio.computePacketStats(200)).averageBitrate }
  const soundSize = sound ? ((sound.copy ? sound.rate : AUDIO_RATE) * seconds) / 8 : 0
  if (to === 'm4a' || !video) return { input, seconds, sound, picture: null, size: soundSize }
  const [w, h, stats] = [await video.getDisplayWidth(), await video.getDisplayHeight(), await video.computePacketStats(200)]
  const copy = quality === 'high' && fits(VIDEO_CODECS[to], await video.getCodec())
  const scale = Math.min(1, (quality === 'small' ? 1280 : MAX_SIDE) / Math.max(w, h))
  const even = (n: number) => Math.max(2, Math.round((n * scale) / 2) * 2)
  const [width, height] = [even(w), even(h)]
  const bitrate = Math.round(Math.min(stats.averageBitrate * (quality === 'high' ? 1.1 : quality === 'medium' ? 0.75 : 0.45), width * height * Math.min(60, stats.averagePacketRate || 30) * DENSITY[quality]))
  return { input, seconds, sound, picture: { track: video, copy, width, height, bitrate }, size: soundSize + ((copy ? stats.averageBitrate : bitrate) * seconds) / 8 }
}

export async function videoSize(file: File, to: VideoTarget, quality: 'high' | 'medium' | 'small') {
  const { size, input } = await survey(file, to, quality)
  input.dispose()
  return size || undefined
}

export async function convertVideo(file: File, to: VideoTarget, quality: 'high' | 'medium' | 'small', progress: Progress): Promise<Output> {
  if (file.size > MAX_VIDEO) throw new AppError(`Video ini terlalu besar (${formatSize(file.size)}).`, `Batas di perangkat ini ${formatSize(MAX_VIDEO)}. Potong videonya dulu, atau pakai komputer.`)
  const { input, seconds, sound, picture } = await survey(file, to, quality)
  if (to === 'm4a' && !sound) throw new AppError('Video ini tidak punya suara.', 'Pilih format lain untuk mengubah videonya.')
  if (picture && !picture.copy) {
    if (typeof VideoDecoder === 'undefined' || typeof VideoEncoder === 'undefined') throw unsupported()
    if (seconds > MAX_CONVERT) throw new AppError(`Video ini terlalu panjang (${Math.ceil(seconds / 60)} menit).`, `Batasnya ${MAX_CONVERT / 60} menit bila perlu dikodekan ulang. Potong videonya dulu, lalu coba lagi.`)
    if (!(await picture.track.canDecode())) throw new AppError('Jenis video ini tidak didukung di perangkat ini.', 'Coba lewat perangkat atau browser lain.')
  }
  const size = picture && { width: picture.width, height: picture.height, bitrate: picture.bitrate }
  const codecs: Codec[] = to === 'mp4' ? ['avc', 'hevc'] : ['vp9', 'vp8']
  if (size && !picture.copy && !(await Promise.all(codecs.map((c) => canEncodeVideo(c, size)))).some(Boolean)) throw new AppError(`Perangkat ini belum bisa membuat video ${to === 'mp4' ? 'MP4' : 'WebM'}.`, to === 'mp4' ? 'Coba lewat Chrome, Edge, atau Safari versi terbaru.' : 'Pilih MP4, atau coba lewat Chrome atau Edge.')
  const audioCodec = sound && !sound.copy ? await getFirstEncodableAudioCodec(to === 'webm' ? ['opus'] : ['aac'], { bitrate: AUDIO_RATE }) : null
  // Tidak semua browser bisa membuat AAC; WAV selalu bisa, hanya lebih besar.
  const wav = to === 'm4a' && !sound!.copy && !audioCodec
  const make = async (codec?: Codec, hardwareAcceleration?: 'no-preference' | 'prefer-software'): Promise<Output> => {
    const target = new BufferTarget()
    const conversion = await Conversion.init({
      input, tracks: 'primary', tags: {}, showWarnings: false,
      output: new Container({ format: wav ? new WavOutputFormat() : to === 'webm' ? new WebMOutputFormat() : new Mp4OutputFormat({ fastStart: 'in-memory' }), target }),
      video: !picture ? { discard: true } : picture.copy ? {} : { width: picture.width, height: picture.height, fit: 'fill', codec, hardwareAcceleration, bitrate: picture.bitrate, forceTranscode: true },
      audio: wav ? { codec: 'pcm-s16' } : audioCodec ? { codec: audioCodec, bitrate: AUDIO_RATE } : {},
    })
    if (!conversion.isValid) throw unsupported()
    const stage = !picture ? 'Mengambil suara' : picture.copy ? 'Menyalin video' : 'Mengubah video'
    conversion.onProgress = (f) => progress(f, stage)
    await conversion.execute()
    const ext = wav ? 'wav' : to
    const notes = [
      picture?.copy && 'Isinya disalin, jadi mutunya tidak berubah.',
      picture && !picture.copy && `${picture.width} x ${picture.height} piksel.`,
      wav && 'Disimpan sebagai WAV, karena browser ini belum bisa membuat M4A.',
      sound && conversion.discardedTracks.some((d) => d.track.type === 'audio') && 'Suaranya tidak bisa disertakan karena formatnya tidak didukung.',
    ]
    return { name: `${baseName(file.name)}.${ext}`, type: MIME[ext], data: new Uint8Array(target.buffer!), note: notes.filter(Boolean).join(' ') || undefined }
  }
  return size && !picture.copy ? withEncoder(codecs, size, make) : make()
}
