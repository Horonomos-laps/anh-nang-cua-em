import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { chmodSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { promisify } from 'node:util'

const derive = promisify(scrypt)
const COST = { N: 2 ** 15, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }
export class InputError extends Error {}
export const MIN_PASSWORD = 10
export const SESSION_MS = 30 * 24 * 60 * 60 * 1000

export function readJSON(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch (err) {
    if (err.code === 'ENOENT') return {}
    throw err
  }
}

// Ghi ra tệp tạm rồi đổi tên, để mất điện giữa chừng không làm hỏng dữ liệu.
export function writeJSON(file, value) {
  mkdirSync(dirname(file), { recursive: true })
  const temp = file + '.tmp'
  writeFileSync(temp, JSON.stringify(value, null, 2), { mode: 0o600 })
  chmodSync(temp, 0o600)
  renameSync(temp, file)
}

export const normalizeName = name => name.normalize('NFC').trim().toLowerCase()
const hash = (password, salt) => derive(password.normalize('NFC'), Buffer.from(salt, 'hex'), 64, COST)

// Mã 100 bit ngẫu nhiên, nên chỉ cần SHA-256 thay vì scrypt.
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
const newCode = () => [...randomBytes(20)].map(b => ALPHABET[b % 32]).join('').match(/.{4}/g).join('-')
const digest = text => createHash('sha256').update(text).digest('hex')
const codeDigest = code => digest(code.toUpperCase().replace(/[^A-Z0-9]/g, ''))

async function credentials(password) {
  if (password.length < MIN_PASSWORD) throw new InputError(`Mật khẩu cần ít nhất ${MIN_PASSWORD} ký tự.`)
  const salt = randomBytes(16).toString('hex')
  return { salt, hash: (await hash(password, salt)).toString('hex') }
}

// Đọc và ghi liền nhau, không có await ở giữa, để hai yêu cầu cùng lúc không đè nhau.
function patchUser(file, name, change) {
  const users = new Map(Object.entries(readJSON(file)))
  users.set(name, { ...users.get(name), ...change })
  writeJSON(file, Object.fromEntries(users))
}

// Tạo tài khoản hoặc đặt lại mật khẩu. Tài khoản đầu tiên là chủ trang.
export async function setUser(file, name, password) {
  const key = normalizeName(name)
  if (!/^[\p{L}\p{N}._-]{1,40}$/u.test(key)) throw new InputError('Tên đăng nhập chỉ gồm chữ, số và các dấu . _ -')
  const secret = await credentials(password)
  const code = newCode()
  const first = !Object.keys(readJSON(file)).length
  patchUser(file, key, { ...secret, recovery: codeDigest(code), ...(first && { owner: true }) })
  return { name: key, code }
}

export async function changePassword(file, name, password) {
  patchUser(file, name, await credentials(password))
}

export function renewCode(file, name) {
  const code = newCode()
  patchUser(file, name, { recovery: codeDigest(code) })
  return code
}

// Mỗi mã dùng một lần. Trả về mã mới, hoặc null nếu tên hay mã không đúng.
export async function recover(file, name, code, password) {
  const given = codeDigest(code)
  const valid = () => {
    const expected = findUser(file, name)?.recovery
    return Boolean(expected) && timingSafeEqual(Buffer.from(given), Buffer.from(expected))
  }
  if (!valid()) return null
  const secret = await credentials(password)
  if (!valid()) return null
  const next = newCode()
  patchUser(file, name, { ...secret, recovery: codeDigest(next) })
  return next
}

export const findUser = (file, name) => {
  const users = readJSON(file)
  return Object.hasOwn(users, name) ? users[name] : null
}

const decoy = { salt: '00'.repeat(16), hash: '00'.repeat(64) }
export async function checkPassword(file, name, password) {
  // Tên không tồn tại vẫn tính băm, để thời gian trả lời không lộ tên có thật.
  const user = findUser(file, name)
  const { salt, hash: expected } = user ?? decoy
  const same = timingSafeEqual(await hash(password, salt), Buffer.from(expected, 'hex'))
  return same && user ? user : null
}

// Chỉ lưu mã băm của token. Phiên gắn với salt nên đổi mật khẩu sẽ đăng xuất mọi máy.
export class Sessions {
  constructor(file, usersFile) {
    this.file = file
    this.usersFile = usersFile
    this.map = new Map(Object.entries(readJSON(file)))
  }
  save() {
    for (const [key, s] of this.map) if (s.expires <= Date.now()) this.map.delete(key)
    writeJSON(this.file, Object.fromEntries(this.map))
  }
  create(name, user) {
    const token = randomBytes(32).toString('base64url')
    this.map.set(digest(token), { name, salt: user.salt, expires: Date.now() + SESSION_MS })
    this.save()
    return token
  }
  find(token) {
    const session = token && this.map.get(digest(token))
    if (!session || session.expires <= Date.now()) return null
    return findUser(this.usersFile, session.name)?.salt === session.salt ? session : null
  }
  remove(token) {
    if (token && this.map.delete(digest(token))) this.save()
  }
}

export class Limiter {
  constructor(max = 8, windowMs = 15 * 60 * 1000) {
    Object.assign(this, { max, windowMs, hits: new Map() })
  }
  // Đếm trước khi xử lý, để gửi dồn cùng lúc cũng không vượt được giới hạn.
  allow(ip) {
    const now = Date.now()
    for (const [key, h] of this.hits) if (h.until <= now) this.hits.delete(key)
    const hit = this.hits.get(ip) ?? { count: 0, until: now + this.windowMs }
    if (hit.count >= this.max) return false
    hit.count++
    this.hits.set(ip, hit)
    return true
  }
  reset(ip) { this.hits.delete(ip) }
}
