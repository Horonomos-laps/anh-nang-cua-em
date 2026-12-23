// Nén video và ghi âm ngay trên máy người dùng. Thư viện chỉ tải về khi thật sự cần.
export const FILE_LIMIT = 25_000_000
const TARGET = FILE_LIMIT * .94
const LEAST = 100_000, LEAST_AUDIO = 32_000, BLURRY = 300_000 // bit mỗi giây, cả hình lẫn tiếng
const ISO = /\.(mp4|m4v|mov|m4a)$/i
const SIZES = [[1_400_000, 1280, 30], [650_000, 854, 30], [260_000, 640, 24], [0, 426, 15]]

export function planBitrate(seconds, hasVideo, scale = 1) {
  const total = TARGET * 8 / seconds * scale
  if (!hasVideo) return { total, audio: Math.round(Math.max(LEAST_AUDIO, Math.min(128_000, total))) }
  const audio = total > 1_000_000 ? 96_000 : total > 250_000 ? 48_000 : LEAST_AUDIO // Chrome không mã hóa được AAC thấp hơn mức này
  const video = Math.round(Math.min(4_000_000, total - audio))
  const [, side, fps] = SIZES.find(([least]) => video >= least) ?? SIZES.at(-1)
  return { total, audio, video, side, fps }
}

async function outputSize(track, side) {
  const width = await track.getDisplayWidth(), height = await track.getDisplayHeight()
  const scale = Math.min(1, side / Math.max(width, height)), even = value => Math.max(2, Math.round(value * scale / 2) * 2)
  return { width: even(width), height: even(height), fit: 'fill' }
}

async function convert(lib, input, options, { onProgress, signal }) {
  const target = new lib.BufferTarget()
  const output = new lib.Output({ format: new lib.Mp4OutputFormat({ fastStart: 'in-memory' }), target })
  // Không chép thông tin kèm tệp gốc, vì trong đó có thể có vị trí GPS.
  const conversion = await lib.Conversion.init({ input, output, tracks: 'primary', tags: {}, showWarnings: false, ...options })
  if (!conversion.isValid || conversion.discardedTracks.some(({ track }) => track.type === 'video' || track.type === 'audio')) throw Error('e_compress')
  conversion.onProgress = onProgress
  const stop = () => conversion.cancel()
  signal?.throwIfAborted()
  signal?.addEventListener('abort', stop, { once: true })
  try { await conversion.execute() } finally { signal?.removeEventListener('abort', stop) }
  signal?.throwIfAborted()
  return target.buffer
}

async function shrinkMedia(lib, input, control, onPlan) {
  const video = await input.getPrimaryVideoTrack(), audio = await input.getPrimaryAudioTrack()
  const seconds = await input.computeDuration()
  if ((!video && !audio) || !(seconds > 0)) throw Error('e_compress')
  const first = planBitrate(seconds, !!video)
  if (first.total < (video ? LEAST : LEAST_AUDIO)) throw Error('e_tooLong')
  onPlan?.({ blurry: !!video && first.total < BLURRY })
  const codec = audio && await lib.getFirstEncodableAudioCodec(['aac', 'opus'])
  if (audio && !codec) throw Error('e_compress')
  // Bitrate chỉ là mục tiêu, nên nén xong phải đo lại.
  for (const scale of [1, .75, .5]) {
    const plan = planBitrate(seconds, !!video, scale)
    const buffer = await convert(lib, input, {
      copy: false,
      video: video ? { ...await outputSize(video, plan.side), codec: 'avc', frameRate: plan.fps, quality: new lib.Quality({ bitrate: plan.video }) } : undefined,
      audio: audio ? { codec, numberOfChannels: plan.audio < 64_000 ? 1 : undefined, quality: new lib.Quality({ bitrate: plan.audio }) } : undefined
    }, control)
    if (buffer.byteLength <= FILE_LIMIT) return { buffer, video: !!video }
  }
  throw Error('e_compress')
}

// Trả về tệp gửi được. Tệp nhỏ giữ nguyên chất lượng, chỉ bỏ thông tin kèm theo.
export async function prepareMedia(file, { onPlan, ...control } = {}) {
  const big = file.size > FILE_LIMIT
  if (!big && !ISO.test(file.name)) return { file, big }
  let input
  try {
    const lib = await import('./mediabunny.js')
    input = new lib.Input({ source: new lib.BlobSource(file), formats: lib.ALL_FORMATS })
    const video = await input.getPrimaryVideoTrack()
    const made = big ? await shrinkMedia(lib, input, control, onPlan) : { buffer: await convert(lib, input, {}, control), video: !!video }
    if (made.buffer.byteLength > FILE_LIMIT) throw Error('e_compress')
    const name = file.name.replace(/\.[^.]*$/, '') + (made.video ? '.mp4' : '.m4a')
    return { file: new File([made.buffer], name, { type: made.video ? 'video/mp4' : 'audio/mp4' }), big }
  } catch (error) {
    control.signal?.throwIfAborted()
    if (!big) return { file, big, kept: true }
    console.warn(error)
    throw error.message === 'e_tooLong' ? error : Error('e_compress')
  } finally { input?.dispose() }
}
