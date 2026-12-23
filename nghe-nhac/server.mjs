import { createHash, randomUUID } from 'node:crypto'
import { createReadStream, createWriteStream, mkdirSync, readFileSync } from 'node:fs'
import { link, readdir, stat, unlink } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join, relative } from 'node:path'
import { Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import {
  changePassword, checkPassword, findUser, InputError, Limiter, normalizeName, readJSON,
  recover, renewCode, SESSION_MS, Sessions, writeJSON
} from './auth.mjs'
import * as pages from './pages.mjs'

const root = import.meta.dirname
const AUDIO = {
  '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.ogg': 'audio/ogg',
  '.opus': 'audio/ogg', '.flac': 'audio/flac', '.wav': 'audio/wav'
}
const STATIC = { '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' }
const HTML = 'text/html; charset=utf-8'

class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status }
}

async function listTracks(dir) {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true })
  return entries
    .filter(e => e.isFile() && !e.name.startsWith('.') && AUDIO[extname(e.name).toLowerCase()])
    .map(e => {
      const path = join(e.parentPath, e.name)
      const ext = extname(e.name)
      const base = e.name.slice(0, -ext.length).normalize('NFC')
      const cut = base.indexOf(' - ')
      return {
        id: createHash('sha256').update(relative(dir, path)).digest('hex').slice(0, 20),
        title: cut > 0 ? base.slice(cut + 3).trim() : base,
        artist: cut > 0 ? base.slice(0, cut).trim() : '',
        type: AUDIO[ext.toLowerCase()],
        path
      }
    })
    .sort((a, b) => a.title.localeCompare(b.title, 'vi'))
}

// Trả null nếu không có Range dùng được, false nếu Range nằm ngoài tệp.
export function parseRange(header, size) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header ?? '')
  if (!m || (!m[1] && !m[2])) return null
  const start = m[1] ? +m[1] : Math.max(0, size - +m[2])
  const end = m[1] && m[2] ? Math.min(+m[2], size - 1) : size - 1
  if (m[1] && m[2] && +m[1] > +m[2]) return null
  return start >= size || start > end ? false : { start, end }
}

function cookie(req, name) {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [key, value] = part.trim().split('=')
    if (key === name) return value
  }
}

// Chặn trang khác gửi yêu cầu thay người dùng (CSRF).
function sameOrigin(req) {
  const site = req.headers['sec-fetch-site']
  if (site) return site === 'same-origin'
  try {
    return new URL(req.headers.origin).host === req.headers.host
  } catch { return false }
}

async function readForm(req, limit = 4096) {
  let body = ''
  for await (const chunk of req.setEncoding('utf8')) {
    body += chunk
    if (body.length > limit) throw new HttpError(413, 'Yêu cầu quá lớn')
  }
  return new URLSearchParams(body)
}

function uploadName(raw) {
  const name = (raw ?? '').normalize('NFC').replace(/[\p{Cc}\\/:*?"<>|]/gu, '_').replace(/^[.\s]+/, '').trim()
  const ext = extname(name).toLowerCase()
  if (!Object.hasOwn(AUDIO, ext)) throw new HttpError(415, 'Chỉ nhận ' + Object.keys(AUDIO).join(' '))
  if (Buffer.byteLength(name) > 230) throw new HttpError(400, 'Tên tệp quá dài')
  return name
}

export function createApp({
  dataDir = join(root, 'data'), musicDir = join(root, 'music'),
  secure = false, trustProxy = false, maxUpload = 200 * 1024 * 1024
} = {}) {
  mkdirSync(dataDir, { recursive: true, mode: 0o700 })
  mkdirSync(musicDir, { recursive: true })
  const usersFile = join(dataDir, 'users.json')
  const sessions = new Sessions(join(dataDir, 'sessions.json'), usersFile)
  const supportFile = join(dataDir, 'support.json')
  const loginLimit = new Limiter(), recoverLimit = new Limiter(), supportLimit = new Limiter(5, 60 * 60 * 1000)
  const page = name => readFileSync(join(root, 'public', name), 'utf8')
  const formPage = page('form.html'), appPage = page('index.html')
  const files = new Map(['style.css', 'app.js', 'icon.svg',
    ...['latin', 'vietnamese'].flatMap(s => [400, 600, 800].map(w => `fonts/${s}-${w}.woff2`))
  ].map(name => ['/' + name, { type: STATIC[extname(name)], body: readFileSync(join(root, 'public', name)) }]))

  const sessionCookie = (token, age) =>
    `sid=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${age}${secure ? '; Secure' : ''}`
  const send = (res, status, type, body, headers = {}) =>
    res.writeHead(status, { 'Content-Type': type, 'Content-Length': Buffer.byteLength(body), ...headers }).end(body)
  const json = (res, status, value) => send(res, status, 'application/json; charset=utf-8', JSON.stringify(value))
  const redirect = (res, to, headers = {}) => res.writeHead(303, { Location: to, ...headers }).end()
  // Hàm thay thế trả chuỗi nguyên văn, vì "$&" trong nội dung có nghĩa đặc biệt với replace().
  const show = (res, { title, content }, status = 200, headers) =>
    send(res, status, HTML, formPage.replace('<!--title-->', () => title).replace('<!--content-->', () => content), headers)
  const clientIP = req =>
    (trustProxy && req.headers['x-forwarded-for']?.split(',').at(-1).trim()) || req.socket.remoteAddress
  const newSession = name =>
    ({ 'Set-Cookie': sessionCookie(sessions.create(name, findUser(usersFile, name)), SESSION_MS / 1000) })
  const messages = () => Object.entries(readJSON(supportFile))
  const WAIT = 'Thử quá nhiều lần. Đợi 15 phút rồi thử lại.'

  async function login(req, res) {
    const ip = clientIP(req), form = await readForm(req)
    if (!loginLimit.allow(ip)) return show(res, pages.login(WAIT), 429)
    const name = normalizeName(form.get('name') ?? '')
    if (!await checkPassword(usersFile, name, form.get('password') ?? ''))
      return show(res, pages.login('Tên đăng nhập hoặc mật khẩu không đúng.'), 401)
    loginLimit.reset(ip)
    sessions.remove(cookie(req, 'sid'))
    redirect(res, '/', newSession(name))
  }

  async function recoverAccount(req, res) {
    const ip = clientIP(req), form = await readForm(req)
    if (!recoverLimit.allow(ip)) return show(res, pages.recover(WAIT), 429)
    const name = normalizeName(form.get('name') ?? ''), password = form.get('password') ?? ''
    if (password !== form.get('again')) return show(res, pages.recover('Hai lần nhập mật khẩu không giống nhau.'), 400)
    const code = await recover(usersFile, name, form.get('code') ?? '', password)
    if (!code) return show(res, pages.recover('Tên đăng nhập hoặc mã khôi phục không đúng.'), 401)
    recoverLimit.reset(ip)
    show(res, pages.newCode(code, 'Đã đổi mật khẩu'), 200, newSession(name))
  }

  async function support(req, res) {
    const form = await readForm(req, 40_000)
    const contact = (form.get('contact') ?? '').trim(), text = (form.get('message') ?? '').trim()
    if (!contact || !text || contact.length > 120 || text.length > 2000)
      return show(res, pages.support('Cần điền cách liên hệ và nội dung, tối đa 2000 ký tự.'), 400)
    if (!supportLimit.allow(clientIP(req))) return show(res, pages.support('Bạn đã gửi nhiều tin. Đợi một giờ rồi gửi tiếp.'), 429)
    const all = messages()
    if (all.length >= 500) return show(res, pages.support('Hộp thư đang đầy, chưa nhận được tin này.'), 503)
    all.push([randomUUID(), { contact, text, at: Date.now() }])
    writeJSON(supportFile, Object.fromEntries(all))
    show(res, pages.supportSent())
  }

  // Đổi mật khẩu và tạo mã mới đều phải nhập lại mật khẩu hiện tại.
  async function updateAccount(req, res, name, action) {
    const ip = clientIP(req), form = await readForm(req)
    const owner = findUser(usersFile, name).owner
    if (!loginLimit.allow(ip)) return show(res, pages.account(name, owner, WAIT), 429)
    if (!await checkPassword(usersFile, name, form.get('current') ?? ''))
      return show(res, pages.account(name, owner, 'Mật khẩu hiện tại không đúng.'), 401)
    loginLimit.reset(ip)
    if (action === 'code') return show(res, pages.newCode(renewCode(usersFile, name), 'Mã khôi phục mới'))
    const password = form.get('password') ?? ''
    if (password !== form.get('again')) return show(res, pages.account(name, owner, 'Hai lần nhập mật khẩu mới không giống nhau.'), 400)
    await changePassword(usersFile, name, password)
    show(res, pages.account(name, owner, '', 'Đã đổi mật khẩu. Các máy khác đã bị đăng xuất.'), 200, newSession(name))
  }

  async function stream(req, res, id) {
    const track = (await listTracks(musicDir)).find(t => t.id === id)
    if (!track) throw new HttpError(404, 'Không tìm thấy bài hát')
    const { size } = await stat(track.path)
    const range = parseRange(req.headers.range, size)
    if (range === false) return res.writeHead(416, { 'Content-Range': `bytes */${size}` }).end()
    const { start, end } = range ?? { start: 0, end: size - 1 }
    res.writeHead(range ? 206 : 200, {
      'Content-Type': track.type, 'Content-Length': end - start + 1, 'Accept-Ranges': 'bytes',
      ...(range && { 'Content-Range': `bytes ${start}-${end}/${size}` })
    })
    if (req.method === 'HEAD' || !size) return res.end()
    await pipeline(createReadStream(track.path, { start, end }), res)
  }

  async function upload(req, res, rawName) {
    const name = uploadName(rawName)
    if (+req.headers['content-length'] > maxUpload) throw new HttpError(413, 'Tệp quá lớn')
    const temp = join(musicDir, `.${randomUUID()}.part`)
    let size = 0
    const guard = new Transform({
      transform(chunk, enc, done) {
        size += chunk.length
        done(size > maxUpload ? new HttpError(413, 'Tệp quá lớn') : null, chunk)
      }
    })
    try {
      await pipeline(req, guard, createWriteStream(temp, { flags: 'wx' }))
      if (!size) throw new HttpError(400, 'Tệp rỗng')
      // link() báo lỗi nếu tên đã có, nên không bao giờ ghi đè bài cũ.
      await link(temp, join(musicDir, name))
    } catch (err) {
      throw err.code === 'EEXIST' ? new HttpError(409, 'Đã có bài trùng tên') : err
    } finally {
      await unlink(temp).catch(() => {})
    }
    json(res, 201, { ok: true })
  }

  async function handle(req, res) {
    const url = new URL(req.url, 'http://local')
    const path = url.pathname
    const reading = req.method === 'GET' || req.method === 'HEAD'
    if (reading && files.has(path)) {
      const { type, body } = files.get(path)
      return send(res, 200, type, body, { 'Cache-Control': 'no-cache' })
    }
    if (!reading && !sameOrigin(req)) throw new HttpError(403, 'Yêu cầu bị từ chối')
    const token = cookie(req, 'sid')
    const session = sessions.find(token)
    const open = { '/login': [login, pages.login], '/recover': [recoverAccount, pages.recover], '/support': [support, pages.support] }
    if (Object.hasOwn(open, path)) {
      const [submit, form] = open[path]
      if (reading) return path === '/login' && session ? redirect(res, '/') : show(res, form())
      try {
        return await submit(req, res)
      } catch (err) {
        if (err instanceof InputError) return show(res, form(err.message), 400)
        throw err
      }
    }
    if (!session) {
      if (path.startsWith('/api/')) throw new HttpError(401, 'Cần đăng nhập')
      return redirect(res, '/login')
    }
    if (path === '/' && reading) return send(res, 200, HTML, appPage)
    if (path === '/logout' && req.method === 'POST') {
      sessions.remove(token)
      return redirect(res, '/login', { 'Set-Cookie': sessionCookie('', 0) })
    }
    const { owner } = findUser(usersFile, session.name)
    if (path === '/account' && reading) return show(res, pages.account(session.name, owner))
    const action = /^\/account\/(password|code)$/.exec(path)
    if (action && req.method === 'POST') {
      try {
        return await updateAccount(req, res, session.name, action[1])
      } catch (err) {
        if (err instanceof InputError) return show(res, pages.account(session.name, owner, err.message), 400)
        throw err
      }
    }
    if (path === '/inbox' && owner) {
      if (reading) return show(res, pages.inbox(messages()))
      const id = (await readForm(req)).get('id')
      writeJSON(supportFile, Object.fromEntries(messages().filter(([key]) => key !== id)))
      return redirect(res, '/inbox')
    }
    if (path === '/api/tracks' && reading) {
      const tracks = await listTracks(musicDir)
      return json(res, 200, { user: session.name, messages: owner ? messages().length : 0, tracks: tracks.map(({ path, type, ...t }) => t) })
    }
    if (path === '/api/tracks' && req.method === 'POST') return upload(req, res, url.searchParams.get('name'))
    const audio = /^\/api\/audio\/([0-9a-f]{20})$/.exec(path)
    if (audio && reading) return stream(req, res, audio[1])
    throw new HttpError(404, 'Không tìm thấy')
  }

  return createServer((req, res) => {
    res.setHeader('Content-Security-Policy', "default-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'")
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'same-origin')
    res.setHeader('Cache-Control', 'no-store')
    handle(req, res).catch(err => {
      if (res.headersSent) return res.destroy()
      if (!err.status) console.error(err)
      if (!req.complete) res.setHeader('Connection', 'close')
      json(res, err.status ?? 500, { error: err.status ? err.message : 'Máy chủ gặp lỗi' })
    })
  })
}

if (process.argv[1] === import.meta.filename) {
  const { PORT = 3000, HOST = '127.0.0.1', DATA_DIR, MUSIC_DIR, SECURE, TRUST_PROXY } = process.env
  const dataDir = DATA_DIR ?? join(root, 'data')
  createApp({ dataDir, musicDir: MUSIC_DIR, secure: SECURE === '1', trustProxy: TRUST_PROXY === '1' })
    .listen(+PORT, HOST, () => {
      console.log(`Nghe nhạc tại http://${HOST}:${PORT}`)
      if (!Object.keys(readJSON(join(dataDir, 'users.json'))).length)
        console.log('Chưa có tài khoản. Tạo bằng: npm run user -- <tên>')
    })
}
