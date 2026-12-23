// Tạo giáo viên hoặc đặt lại mật khẩu: npm run teacher -- <tên>
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { Writable } from 'node:stream'
import { MIN_PASSWORD, openStore, setUser } from './store.mjs'

const name = process.argv[2]
if (!name) {
  console.error('Cách dùng: npm run teacher -- <tên đăng nhập>')
  process.exit(1)
}
// Không in lại mật khẩu ra màn hình.
const silent = new Writable({ write: (chunk, enc, done) => done() })
const input = createInterface({ input: process.stdin, output: silent, terminal: process.stdin.isTTY })
input.on('SIGINT', () => process.exit(130))
const lines = input[Symbol.asyncIterator]()
async function ask(label) {
  process.stdout.write(label)
  const { value } = await lines.next()
  process.stdout.write('\n')
  return value ?? ''
}
try {
  const password = await ask(`Mật khẩu (ít nhất ${MIN_PASSWORD} ký tự, không hiện khi gõ): `)
  if (password !== await ask('Nhập lại: ')) throw Error('Hai lần nhập không giống nhau')
  const store = openStore(process.env.DATA_DIR ?? join(import.meta.dirname, 'data'))
  try {
    if (!await setUser(store, name, 'gv', password)) throw Error('Tên này đã là tài khoản học sinh. Chọn tên khác.')
    console.log(`Đã lưu giáo viên "${name}".`)
  } finally { store.close() }
} catch (err) {
  console.error(err.message)
  process.exitCode = 1
}
input.close()
