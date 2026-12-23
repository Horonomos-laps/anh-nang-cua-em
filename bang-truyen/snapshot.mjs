// Chụp dữ liệu để sao lưu khi máy chủ vẫn chạy: npm run snapshot -- <tệp đích>
import { closeSync, openSync, renameSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { backup, DatabaseSync } from 'node:sqlite'

// Trả về số trang đã chép. Tệp đích chỉ xuất hiện khi bản sao đã đủ và đọc được.
export async function snapshot(dataDir, target) {
  const partial = target + '.dang-chep'
  const source = new DatabaseSync(join(dataDir, 'bang.sqlite'), { readOnly: true })
  try {
    // 'wx' báo lỗi nếu tệp đã có, và 0600 để người khác trên máy không đọc được.
    closeSync(openSync(target, 'wx', 0o600))
    try {
      closeSync(openSync(partial, 'w', 0o600))
      const pages = await backup(source, partial)
      const copy = new DatabaseSync(partial)
      try {
        copy.exec('PRAGMA journal_mode = DELETE')
        if (copy.prepare('PRAGMA quick_check').get().quick_check !== 'ok') throw Error('Bản sao bị hỏng')
      } finally { copy.close() }
      renameSync(partial, target)
      return pages
    } catch (error) {
      rmSync(partial, { force: true })
      rmSync(target, { force: true })
      throw error
    }
  } finally { source.close() }
}

if (process.argv[1] === import.meta.filename) {
  const target = process.argv[2]
  if (!target) {
    console.error('Cách dùng: npm run snapshot -- <tệp đích chưa có>')
    process.exit(1)
  }
  try {
    await snapshot(process.env.DATA_DIR ?? join(import.meta.dirname, 'data'), resolve(target))
    console.log('Đã chụp dữ liệu vào ' + resolve(target))
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
