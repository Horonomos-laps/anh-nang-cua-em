import { crc32 } from 'node:zlib'

const MAX32 = 0xffffffff
const UTF8 = 0x0800

function dosTime(date) {
  const time = date.getHours() << 11 | date.getMinutes() << 5 | date.getSeconds() >> 1
  return { time, day: Math.max(0, date.getFullYear() - 1980) << 9 | date.getMonth() + 1 << 5 | date.getDate() }
}

function localHeader(entry) {
  const head = Buffer.alloc(30)
  head.writeUInt32LE(0x04034b50, 0)
  head.writeUInt16LE(20, 4)
  head.writeUInt16LE(UTF8, 6)
  head.writeUInt16LE(entry.time, 10)
  head.writeUInt16LE(entry.day, 12)
  head.writeUInt32LE(entry.crc, 14)
  head.writeUInt32LE(entry.size, 18)
  head.writeUInt32LE(entry.size, 22)
  head.writeUInt16LE(entry.name.length, 26)
  return Buffer.concat([head, entry.name])
}

function centralHeader(entry) {
  const far = entry.offset >= MAX32
  const head = Buffer.alloc(46), extra = Buffer.alloc(far ? 12 : 0)
  head.writeUInt32LE(0x02014b50, 0)
  head.writeUInt16LE(45, 4)
  head.writeUInt16LE(far ? 45 : 20, 6)
  head.writeUInt16LE(UTF8, 8)
  head.writeUInt16LE(entry.time, 12)
  head.writeUInt16LE(entry.day, 14)
  head.writeUInt32LE(entry.crc, 16)
  head.writeUInt32LE(entry.size, 20)
  head.writeUInt32LE(entry.size, 24)
  head.writeUInt16LE(entry.name.length, 28)
  head.writeUInt16LE(extra.length, 30)
  head.writeUInt32LE(far ? MAX32 : entry.offset, 42)
  if (far) {
    extra.writeUInt16LE(1, 0)
    extra.writeUInt16LE(8, 2)
    extra.writeBigUInt64LE(BigInt(entry.offset), 4)
  }
  return Buffer.concat([head, entry.name, extra])
}

function ending(count, size, offset) {
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(Math.min(count, 0xffff), 8)
  end.writeUInt16LE(Math.min(count, 0xffff), 10)
  end.writeUInt32LE(Math.min(size, MAX32), 12)
  end.writeUInt32LE(Math.min(offset, MAX32), 16)
  if (count < 0xffff && size < MAX32 && offset < MAX32) return end
  // Gói trên 4 GB hoặc trên 65.534 tệp cần thêm phần cuối kiểu ZIP64.
  const wide = Buffer.alloc(76)
  wide.writeUInt32LE(0x06064b50, 0)
  wide.writeBigUInt64LE(44n, 4)
  wide.writeUInt16LE(45, 12)
  wide.writeUInt16LE(45, 14)
  wide.writeBigUInt64LE(BigInt(count), 24)
  wide.writeBigUInt64LE(BigInt(count), 32)
  wide.writeBigUInt64LE(BigInt(size), 40)
  wide.writeBigUInt64LE(BigInt(offset), 48)
  wide.writeUInt32LE(0x07064b50, 56)
  wide.writeBigUInt64LE(BigInt(offset + size), 64)
  wide.writeUInt32LE(1, 72)
  return Buffer.concat([wide, end])
}

// Nhận từng cặp [đường dẫn, Buffer] và trả ra từng đoạn ZIP. Không nén, vì ảnh và video đã nén sẵn.
// Mỗi lúc chỉ giữ một tệp trong bộ nhớ.
export function* zipChunks(files, date = new Date()) {
  const { time, day } = dosTime(date), entries = []
  let offset = 0
  for (const [path, data] of files) {
    const entry = { name: Buffer.from(path), crc: crc32(data), size: data.length, offset, time, day }
    const head = localHeader(entry)
    entries.push(entry)
    offset += head.length + data.length
    yield head
    if (data.length) yield data
  }
  const central = Buffer.concat(entries.map(centralHeader))
  yield central
  yield ending(entries.length, central.length, offset)
}
