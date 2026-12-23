// Đọc cấu trúc JPEG, bỏ mọi khối siêu dữ liệu (EXIF có thể chứa vị trí GPS) và lấy kích thước.
// Trả null nếu không phải JPEG hợp lệ.
export function cleanJpeg(data) {
  if (data.length < 4 || data[0] !== 0xff || data[1] !== 0xd8) return null
  const keep = [data.subarray(0, 2)]
  let at = 2, size = null
  while (at + 4 <= data.length) {
    if (data[at] !== 0xff) return null
    const marker = data[at + 1]
    if (marker === 0xff) { at++; continue }
    const length = data.readUInt16BE(at + 2)
    const end = at + 2 + length
    if (length < 2 || end > data.length) return null
    // SOF0–SOF15, trừ DHT (C4), JPG (C8) và DAC (CC).
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      if (length < 8) return null
      size = { height: data.readUInt16BE(at + 5), width: data.readUInt16BE(at + 7) }
    }
    if (marker === 0xda) {
      // Sau SOS là dữ liệu ảnh. Cắt ở EOI cuối để bỏ phần đính thêm phía sau.
      const eoi = data.lastIndexOf(Buffer.from([0xff, 0xd9]))
      if (!size?.width || !size.height || eoi < end) return null
      keep.push(data.subarray(at, eoi + 2))
      return { ...size, data: Buffer.concat(keep) }
    }
    // Bỏ APP1–APP13, APP15 và ghi chú. Giữ APP0 (JFIF), APP14 (cách mã hóa màu).
    const metadata = (marker >= 0xe1 && marker <= 0xef && marker !== 0xee) || marker === 0xfe
    if (!metadata) keep.push(data.subarray(at, end))
    at = end
  }
  return null
}
