// Tạo tài khoản hoặc đổi mật khẩu: npm run user -- <tên>
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { Writable } from 'node:stream'
import { MIN_PASSWORD, setUser } from './auth.mjs'

const dataDir = process.env.DATA_DIR ?? join(import.meta.dirname, 'data')
const name = process.argv[2]
if (!name) {
  console.error('Cách dùng: npm run user -- <tên đăng nhập>')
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
  const saved = await setUser(join(dataDir, 'users.json'), name, password)
  console.log(`Đã lưu tài khoản "${saved.name}".`)
  console.log(`Mã khôi phục: ${saved.code}`)
  console.log('Cất mã này ở nơi an toàn. Mã chỉ hiện một lần và mã cũ không còn dùng được.')
} catch (err) {
  console.error(err.message)
  process.exitCode = 1
}
input.close()
