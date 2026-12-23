// Lưu gói ZIP thành thư mục "moabom" trên máy giáo viên, rồi đọc lại để đối chiếu.
export const canPickFolder = 'showDirectoryPicker' in globalThis
const ROOT = 'moabom'
const hex = bytes => Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('')

// Đọc lần lượt từng tệp trong ZIP không nén do máy chủ của mình tạo.
export async function* readZip(stream) {
  const reader = stream.getReader(), decoder = new TextDecoder()
  let parts = [], held = 0
  async function take(size) {
    while (held < size) {
      const { value, done } = await reader.read()
      if (done) throw Error('e_folder')
      parts.push(value)
      held += value.length
    }
    const all = new Uint8Array(held)
    let at = 0
    for (const part of parts) { all.set(part, at); at += part.length }
    parts = held > size ? [all.subarray(size)] : []
    held -= size
    return all.subarray(0, size)
  }
  try {
    while (true) {
      const mark = new DataView((await take(4)).slice().buffer).getUint32(0, true)
      if (mark !== 0x04034b50) return
      const head = new DataView((await take(26)).slice().buffer)
      const name = decoder.decode(await take(head.getUint16(22, true)))
      await take(head.getUint16(24, true))
      yield [name, await take(head.getUint32(14, true))]
    }
  } finally { await reader.cancel().catch(() => {}) }
}

async function place(root, path, create) {
  const names = path.split('/'), file = names.pop()
  let folder = root
  for (const name of names) folder = await folder.getDirectoryHandle(name, { create })
  return folder.getFileHandle(file, { create })
}

async function writeFile(root, path, data) {
  const writer = await (await place(root, path, true)).createWritable()
  try {
    await writer.write(data)
    await writer.close()
  } catch (error) {
    await writer.abort().catch(() => {})
    throw error
  }
}

async function check(root, sums) {
  const home = sums.path.split('/').slice(0, -2).join('/')
  const lines = new TextDecoder().decode(sums.data).trim().split('\n')
  for (const line of lines) {
    const file = await (await place(root, home + '/' + line.slice(66), false)).getFile()
    if (hex(await crypto.subtle.digest('SHA-256', await file.arrayBuffer())) !== line.slice(0, 64)) throw Error('e_folder')
  }
  return lines.length
}

export async function pickFolder() {
  const picked = await showDirectoryPicker({ id: ROOT, mode: 'readwrite', startIn: 'documents' })
  return picked.name === ROOT ? picked : picked.getDirectoryHandle(ROOT, { create: true })
}

// Trả về số tệp đã ghi và đọc lại khớp mã SHA-256.
export async function saveFolder(root, url, onFile) {
  const res = await fetch(url)
  if (!res.ok) throw Error((await res.json().catch(() => ({}))).error ?? 'e_server')
  let count = 0, sums
  for await (const [name, data] of readZip(res.body)) {
    const path = name.slice(name.indexOf('/') + 1)
    await writeFile(root, path, data)
    if (path.endsWith('.sha256')) sums = { path, data: data.slice() }
    onFile?.(++count)
  }
  if (!sums) throw Error('e_folder')
  return check(root, sums)
}
