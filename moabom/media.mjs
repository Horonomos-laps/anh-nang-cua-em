import { extname } from 'node:path'

export const FILE_LIMIT = 25_000_000
const types = {
  mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm',
  mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav',
  ogg: 'audio/ogg', oga: 'audio/ogg', opus: 'audio/ogg', flac: 'audio/flac'
}
const iso = new Set(['mp4', 'm4v', 'mov', 'm4a'])
const ogg = new Set(['ogg', 'oga', 'opus'])
const audioSync = (data, mask) => data[0] === 0xff && (data[1] & mask) === mask

function matches(ext, data) {
  if (data.length < 12) return false
  const at = (start, value) => data.subarray(start, start + value.length).equals(Buffer.from(value))
  if (iso.has(ext)) return at(4, 'ftyp')
  if (ogg.has(ext)) return at(0, 'OggS')
  switch (ext) {
    case 'webm': return at(0, [0x1a, 0x45, 0xdf, 0xa3]) && data.subarray(4, 256).includes('webm')
    case 'mp3': return at(0, 'ID3') || audioSync(data, 0xe0)
    case 'aac': return audioSync(data, 0xf0)
    case 'wav': return at(0, 'RIFF') && at(8, 'WAVE')
    case 'flac': return at(0, 'fLaC')
  }
  return false
}

export async function attachment(file) {
  if (!(file instanceof File) || !file.size) return null
  const name = [...file.name.normalize('NFC').replace(/[\\/\p{C}]/gu, ' ')].slice(-160).join('').trim()
  const ext = extname(name).toLowerCase().slice(1)
  if (!Object.hasOwn(types, ext)) return null
  const data = Buffer.from(await file.arrayBuffer())
  return matches(ext, data) ? { name, type: types[ext], data } : null
}

export function mediaRange(header, length) {
  if (!header) return [0, length - 1]
  const parts = /^bytes=(\d*)-(\d*)$/.exec(header)
  if (!parts || (!parts[1] && !parts[2])) return null
  const start = parts[1] ? Number(parts[1]) : Math.max(0, length - Number(parts[2]))
  const end = parts[1] && parts[2] ? Math.min(Number(parts[2]), length - 1) : length - 1
  return start >= length || end < start ? null : [start, end]
}
