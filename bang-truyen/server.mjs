import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join } from 'node:path'
import { cleanJpeg } from './jpeg.mjs'
import { checkPassword, digest, easyPassword, Limiter, MIN_PASSWORD, newSession, newToken, openStore, SESSION_MS, sessionOf, setUser, userName, validName } from './store.mjs'

const root = import.meta.dirname
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml' }
const STATIC = ['style.css', 'app.js', 'words.js', 'qrcode.js', 'icon.svg', 'fonts/latin.woff2', 'fonts/vietnamese.woff2', 'fonts/cyrillic.woff2', 'fonts/latin-ext.woff2', 'fonts/cyrillic-ext.woff2']
export const COLORS = ['kem', 'suong', 'hong', 'la', 'tim', 'dem']
export const LANGS = ['ko', 'en', 'vi', 'ru', 'mn', 'uz', 'kk', 'km', 'si', 'zh', 'ja', 'th', 'other']
const PAPERS = 6
const MAX_BODY = 6 * 1024 * 1024
const MAX_POSTS = 1000, MAX_COMMENTS = 300

// code là khóa trong words.js, để trang báo lỗi bằng ngôn ngữ của người dùng.
class HttpError extends Error {
  constructor(status, code) { super(code); this.status = status }
}

const cookie = (req, name) => {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const at = part.indexOf('=')
    if (part.slice(0, at).trim() === name) return part.slice(at + 1).trim()
  }
}

// Chặn trang khác gửi yêu cầu thay người dùng (CSRF).
function sameOrigin(req) {
  const site = req.headers['sec-fetch-site']
  if (site) return site === 'same-origin'
  try { return new URL(req.headers.origin).host === req.headers.host } catch { return false }
}

async function readBody(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > MAX_BODY) throw new HttpError(413, 'e_big')
    chunks.push(chunk)
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString('utf8'))
    if (value && typeof value === 'object' && !Array.isArray(value)) return value
  } catch {}
  throw new HttpError(400, 'e_bad')
}

function text(value, max, { lines = false } = {}) {
  if (value === undefined || value === null) return ''
  if (typeof value !== 'string') throw new HttpError(400, 'e_bad')
  let clean = value.normalize('NFC').replace(/\r\n?/g, '\n').replace(/(?![\n\t\u200c\u200d])\p{C}/gu, '')
  if (!lines) clean = clean.replace(/\s+/g, ' ')
  clean = clean.trim()
  if ([...clean].length > max) throw new HttpError(400, 'e_long')
  return clean
}

function webLink(value) {
  const raw = text(value, 500)
  if (!raw) return ''
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : 'https://' + raw)
    if (url.protocol === 'https:' || url.protocol === 'http:') return url.href
  } catch {}
  throw new HttpError(400, 'e_link')
}

const secret = value => typeof value === 'string' ? value.slice(0, 500) : ''

function image(value) {
  if (typeof value !== 'string') throw new HttpError(400, 'e_image')
  const clean = cleanJpeg(Buffer.from(value, 'base64'))
  if (!clean || clean.width > 4000 || clean.height > 4000) throw new HttpError(400, 'e_image')
  return clean
}

export function createApp({ dataDir = join(root, 'data'), secure = false, trustProxy = false, postsPer10Min = 12 } = {}) {
  const store = openStore(dataDir)
  const page = readFileSync(join(root, 'public/index.html'))
  const files = new Map(STATIC.map(name => ['/' + name, { type: TYPES[extname(name)], body: readFileSync(join(root, 'public', name)) }]))
  const loginLimit = new Limiter(8, 15), postLimit = new Limiter(postsPer10Min, 10), networkLimit = new Limiter(300, 10), commentLimit = new Limiter(30, 10)
  const listeners = new Map()

  const setCookie = (res, name, value, ms) =>
    res.appendHeader('Set-Cookie', `${name}=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${ms / 1000}${secure ? '; Secure' : ''}`)
  const send = (res, status, type, body, headers = {}) =>
    res.writeHead(status, { 'Content-Type': type, 'Content-Length': Buffer.byteLength(body), ...headers }).end(body)
  const json = (res, value, status = 200) => send(res, status, 'application/json; charset=utf-8', JSON.stringify(value))
  const clientIP = req => (trustProxy && req.headers['x-forwarded-for']?.split(',').at(-1).trim()) || req.socket.remoteAddress

  const boardBy = slug => {
    const board = store.get('SELECT * FROM boards WHERE slug = ?', slug)
    if (!board) throw new HttpError(404, 'e_missing')
    return { ...board, columns: JSON.parse(board.columns) }
  }
  const publicBoard = ({ slug, title, about, color, columns, review, open, comments }) => ({ slug, title, about, color, columns, review: !!review, open: !!open, comments: !!comments })
  const changed = board => { for (const res of listeners.get(board) ?? []) res.write('data: x\n\n') }

  const isTeacher = user => user?.role === 'gv'
  const owns = (post, user) => !!user && post.author === user.name
  const canEdit = (post, user) => isTeacher(user) || owns(post, user)

  function listPosts(board, user) {
    const teacher = isTeacher(user), name = user?.name ?? ''
    return store.all(`SELECT p.*, i.key, i.width, i.height,
        (SELECT count(*) FROM hearts h WHERE h.post = p.id) AS hearts,
        (SELECT count(*) FROM comments c WHERE c.post = p.id) AS comments,
        EXISTS (SELECT 1 FROM hearts h WHERE h.post = p.id AND h.user = ?) AS loved
      FROM posts p LEFT JOIN images i ON i.post = p.id
      WHERE p.board = ? AND (p.approved OR p.author = ? OR ?) ORDER BY p.pinned DESC, p.id DESC`,
    name, board.id, name, teacher ? 1 : 0).map(p => ({
      id: p.id, title: p.title, body: p.body, pen: p.pen, lang: p.lang, link: p.link, paper: p.paper,
      col: Math.min(p.col, Math.max(board.columns.length - 1, 0)), approved: !!p.approved, pinned: !!p.pinned, created: p.created,
      hearts: p.hearts, comments: p.comments, loved: !!p.loved, mine: owns(p, user), edit: canEdit(p, user),
      // Bút danh hiện với mọi người, tên tài khoản chỉ giáo viên thấy.
      ...teacher && { author: p.author },
      image: p.key ? { src: `/anh/${p.id}/${p.key}.jpg`, width: p.width, height: p.height } : null
    }))
  }

  function boardInput(body) {
    const title = text(body.title, 100)
    if (!title) throw new HttpError(400, 'e_title')
    if (!COLORS.includes(body.color) || !Array.isArray(body.columns)) throw new HttpError(400, 'e_bad')
    const columns = body.columns.map(name => text(name, 60)).filter(Boolean)
    if (columns.length > 8) throw new HttpError(400, 'e_columns')
    return [title, text(body.about, 400, { lines: true }), body.color, JSON.stringify(columns), body.review === true ? 1 : 0, body.open === false ? 0 : 1, body.comments === false ? 0 : 1]
  }
  function postInput(body, board) {
    const post = {
      title: text(body.title, 120), body: text(body.body, 10000, { lines: true }), pen: text(body.pen, 40),
      lang: body.lang, link: webLink(body.link), paper: body.paper, col: body.col
    }
    if (!LANGS.includes(post.lang)) throw new HttpError(400, 'e_lang')
    if (!Number.isInteger(post.paper) || post.paper < 0 || post.paper >= PAPERS) throw new HttpError(400, 'e_bad')
    if (!Number.isInteger(post.col) || post.col < 0 || post.col >= Math.max(board.columns.length, 1)) throw new HttpError(400, 'e_bad')
    if (!post.pen) throw new HttpError(400, 'e_pen')
    return post
  }
  const saveImage = (id, img) => store.run('INSERT OR REPLACE INTO images VALUES (?, ?, ?, ?, ?)', id, newToken(12), img.width, img.height, img.data)

  async function api(req, res, path) {
    const method = req.method
    const user = sessionOf(store, cookie(req, 'sid')), teacher = isTeacher(user)
    const needUser = () => { if (!user) throw new HttpError(401, 'e_user') }
    const needTeacher = () => { needUser(); if (!teacher) throw new HttpError(403, 'e_teacher') }
    let m

    if (path === '/api/login' && method === 'POST') {
      const body = await readBody(req)
      const name = text(body.name, 40), key = clientIP(req) + '|' + userName(name)
      if (!networkLimit.allow(clientIP(req)) || !loginLimit.allow(key)) throw new HttpError(429, 'e_wait')
      const found = await checkPassword(store, name, secret(body.password))
      if (!found) throw new HttpError(401, 'e_login')
      loginLimit.reset(key)
      setCookie(res, 'sid', newSession(store, found.name), SESSION_MS)
      return json(res, { ok: true })
    }
    if (path === '/api/logout' && method === 'POST') {
      store.run('DELETE FROM sessions WHERE token = ?', digest(cookie(req, 'sid') ?? ''))
      setCookie(res, 'sid', '', 0)
      return json(res, { ok: true })
    }
    if (path === '/api/password' && method === 'POST') {
      needUser()
      const body = await readBody(req), key = 'doi|' + user.name
      if (!loginLimit.allow(key)) throw new HttpError(429, 'e_wait')
      if (secret(body.next).length < MIN_PASSWORD) throw new HttpError(400, 'e_short')
      if (!await checkPassword(store, user.name, secret(body.password))) throw new HttpError(403, 'e_old')
      loginLimit.reset(key)
      await setUser(store, user.name, user.role, secret(body.next))
      setCookie(res, 'sid', newSession(store, user.name), SESSION_MS)
      return json(res, { ok: true })
    }
    if (path === '/api/students') {
      needTeacher()
      if (method === 'GET') return json(res, {
        students: store.all("SELECT u.name, (SELECT count(*) FROM posts p WHERE p.author = u.name) AS posts FROM users u WHERE u.role = 'hs' ORDER BY u.name")
      })
      if (method === 'POST') {
        const { names } = await readBody(req)
        if (!Array.isArray(names) || names.length > 60) throw new HttpError(400, 'e_many')
        const wanted = [...new Set(names.map(n => userName(text(n, 100))).filter(Boolean))]
        if (!wanted.length || !wanted.every(validName)) throw new HttpError(400, 'e_names')
        const created = [], taken = []
        for (const name of wanted) {
          const password = easyPassword()
          if (await setUser(store, name, 'hs', password, { onlyNew: true })) created.push({ name, password })
          else taken.push(name)
        }
        return json(res, { created, taken }, 201)
      }
    }
    if ((m = /^\/api\/students\/([^/]+)(\/password)?$/.exec(path))) {
      needTeacher()
      let name
      try { name = decodeURIComponent(m[1]) } catch { throw new HttpError(400, 'e_bad') }
      if (!store.get("SELECT 1 FROM users WHERE name = ? AND role = 'hs'", name)) throw new HttpError(404, 'e_missing')
      if (m[2] && method === 'POST') {
        const password = easyPassword()
        await setUser(store, name, 'hs', password)
        return json(res, { created: [{ name, password }], taken: [] })
      }
      if (!m[2] && method === 'DELETE') {
        // Bài của em ở lại bảng. Muốn bỏ thì giáo viên xóa từng bài.
        store.run("DELETE FROM users WHERE name = ? AND role = 'hs'", name)
        return json(res, { ok: true })
      }
    }
    if (path === '/api/boards') {
      needUser()
      if (method === 'GET') return json(res, {
        user,
        boards: store.all(`SELECT b.*, (SELECT count(*) FROM posts p WHERE p.board = b.id AND p.approved) AS posts,
          (SELECT count(*) FROM posts p WHERE p.board = b.id AND NOT p.approved) AS waiting FROM boards b ORDER BY b.id DESC`)
          .map(b => ({ ...publicBoard({ ...b, columns: JSON.parse(b.columns) }), posts: b.posts, waiting: teacher ? b.waiting : 0 }))
      })
      if (method === 'POST') {
        needTeacher()
        const slug = newToken(9)
        store.run('INSERT INTO boards (title, about, color, columns, review, open, comments, slug, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
          ...boardInput(await readBody(req)), slug, Date.now())
        return json(res, { slug }, 201)
      }
    }
    if ((m = /^\/api\/boards\/([\w-]+)$/.exec(path))) {
      const board = boardBy(m[1])
      if (method === 'GET') return json(res, { board: publicBoard(board), user, teacher, posts: listPosts(board, user) })
      needTeacher()
      if (method === 'PUT') {
        store.run('UPDATE boards SET title = ?, about = ?, color = ?, columns = ?, review = ?, open = ?, comments = ? WHERE id = ?', ...boardInput(await readBody(req)), board.id)
        changed(board.id)
        return json(res, { ok: true })
      }
      if (method === 'DELETE') {
        store.run('DELETE FROM boards WHERE id = ?', board.id)
        changed(board.id)
        return json(res, { ok: true })
      }
    }
    if ((m = /^\/api\/boards\/([\w-]+)\/live$/.exec(path)) && method === 'GET') {
      const { id } = boardBy(m[1])
      const all = listeners.get(id) ?? listeners.set(id, new Set()).get(id)
      if (all.size >= 1000) throw new HttpError(503, 'e_wait')
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'X-Accel-Buffering': 'no' }).write(': ok\n\n')
      const beat = setInterval(() => res.write(': \n\n'), 25_000)
      all.add(res)
      res.on('close', () => { clearInterval(beat); all.delete(res); if (!all.size) listeners.delete(id) })
      return
    }
    if ((m = /^\/api\/boards\/([\w-]+)\/posts$/.exec(path)) && method === 'POST') {
      const board = boardBy(m[1])
      needUser()
      if (!board.open && !teacher) throw new HttpError(403, 'e_closed')
      if (!teacher && !postLimit.allow(user.name)) throw new HttpError(429, 'e_slow')
      const body = await readBody(req)
      const post = postInput(body, board), img = body.image ? image(body.image) : null
      if (!post.body && !img && !post.link) throw new HttpError(400, 'e_empty')
      if (store.get('SELECT count(*) AS n FROM posts WHERE board = ?', board.id).n >= MAX_POSTS) throw new HttpError(403, 'e_full')
      const approved = teacher || !board.review ? 1 : 0
      store.transaction(() => {
        const { lastInsertRowid } = store.run(`INSERT INTO posts (board, title, body, pen, lang, link, paper, col, approved, author, created)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, board.id, post.title, post.body, post.pen, post.lang, post.link, post.paper, post.col,
        approved, user.name, Date.now())
        if (img) saveImage(lastInsertRowid, img)
      })
      changed(board.id)
      return json(res, { approved: !!approved }, 201)
    }
    if ((m = /^\/api\/posts\/(\d{1,15})(?:\/(approve|pin|heart|comments))?$/.exec(path))) {
      const post = store.get('SELECT * FROM posts WHERE id = ?', +m[1])
      if (!post || !(post.approved || teacher || owns(post, user))) throw new HttpError(404, 'e_missing')
      const board = store.get('SELECT * FROM boards WHERE id = ?', post.board)
      board.columns = JSON.parse(board.columns)
      if (m[2] === 'comments' && method === 'GET') return json(res, {
        comments: store.all('SELECT * FROM comments WHERE post = ? ORDER BY id', post.id).map(c => ({
          id: c.id, body: c.body, pen: c.pen, edit: canEdit(c, user), ...teacher && { author: c.author }
        }))
      })
      if (m[2] === 'comments' && method === 'POST') {
        needUser()
        if (!teacher && (!board.open || !board.comments)) throw new HttpError(403, 'e_noComments')
        if (!teacher && !commentLimit.allow(user.name)) throw new HttpError(429, 'e_slow')
        const body = await readBody(req), words = text(body.body, 500, { lines: true }), pen = text(body.pen, 40)
        if (!words) throw new HttpError(400, 'e_noText')
        if (!pen) throw new HttpError(400, 'e_pen')
        if (store.get('SELECT count(*) AS n FROM comments WHERE post = ?', post.id).n >= MAX_COMMENTS) throw new HttpError(403, 'e_full')
        store.run('INSERT INTO comments (post, body, pen, author, created) VALUES (?, ?, ?, ?, ?)', post.id, words, pen, user.name, Date.now())
      } else if (m[2] === 'heart' && method === 'POST') {
        needUser()
        const { changes } = store.run('DELETE FROM hearts WHERE post = ? AND user = ?', post.id, user.name)
        if (!Number(changes)) store.run('INSERT INTO hearts VALUES (?, ?)', post.id, user.name)
      } else if (m[2] && method === 'POST') {
        needTeacher()
        store.run(m[2] === 'pin' ? 'UPDATE posts SET pinned = 1 - pinned WHERE id = ?' : 'UPDATE posts SET approved = 1 WHERE id = ?', post.id)
      } else if (!m[2] && (method === 'PUT' || method === 'DELETE')) {
        needUser()
        if (!canEdit(post, user)) throw new HttpError(403, 'e_other')
        if (method === 'DELETE') store.run('DELETE FROM posts WHERE id = ?', post.id)
        else {
          if (!board.open && !teacher) throw new HttpError(403, 'e_closed')
          const body = await readBody(req)
          const next = postInput(body, board), img = body.image ? image(body.image) : null
          const has = img || (body.image !== null && store.get('SELECT 1 FROM images WHERE post = ?', post.id))
          if (!next.body && !next.link && !has) throw new HttpError(400, 'e_empty')
          store.transaction(() => {
            // Học sinh sửa bài đã duyệt thì bài phải duyệt lại.
            store.run('UPDATE posts SET title = ?, body = ?, pen = ?, lang = ?, link = ?, paper = ?, col = ?, approved = ? WHERE id = ?',
              next.title, next.body, next.pen, next.lang, next.link, next.paper, next.col, teacher ? post.approved : board.review ? 0 : 1, post.id)
            if (img) saveImage(post.id, img)
            else if (body.image === null) store.run('DELETE FROM images WHERE post = ?', post.id)
          })
        }
      } else throw new HttpError(404, 'e_missing')
      changed(board.id)
      return json(res, { ok: true })
    }
    if ((m = /^\/api\/comments\/(\d{1,15})$/.exec(path)) && method === 'DELETE') {
      needUser()
      const comment = store.get('SELECT c.*, p.board FROM comments c JOIN posts p ON p.id = c.post WHERE c.id = ?', +m[1])
      if (!comment) throw new HttpError(404, 'e_missing')
      if (!canEdit(comment, user)) throw new HttpError(403, 'e_other')
      store.run('DELETE FROM comments WHERE id = ?', comment.id)
      changed(comment.board)
      return json(res, { ok: true })
    }
    throw new HttpError(404, 'e_missing')
  }

  async function handle(req, res) {
    const path = new URL(req.url, 'http://local').pathname
    const reading = req.method === 'GET' || req.method === 'HEAD'
    if (!reading && !sameOrigin(req)) throw new HttpError(403, 'e_bad')
    if (path.startsWith('/api/')) return api(req, res, path)
    if (!reading) throw new HttpError(404, 'e_missing')
    if (files.has(path)) {
      const { type, body } = files.get(path)
      return send(res, 200, type, body, { 'Cache-Control': 'no-cache' })
    }
    const img = /^\/anh\/(\d{1,15})\/([\w-]+)\.jpg$/.exec(path)
    if (img) {
      const row = store.get('SELECT i.data, p.approved, p.author FROM images i JOIN posts p ON p.id = i.post WHERE p.id = ? AND i.key = ?', +img[1], img[2])
      if (!row || !(row.approved || canEdit(row, sessionOf(store, cookie(req, 'sid'))))) throw new HttpError(404, 'e_missing')
      return send(res, 200, 'image/jpeg', row.data, { 'Cache-Control': 'private, max-age=3600' })
    }
    if (path === '/' || /^\/b\/[\w-]+$/.test(path)) return send(res, 200, TYPES['.html'], page)
    throw new HttpError(404, 'e_missing')
  }

  const server = createServer((req, res) => {
    res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' blob: data:; base-uri 'none'; frame-ancestors 'none'; form-action 'self'")
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'same-origin')
    res.setHeader('X-Robots-Tag', 'noindex')
    res.setHeader('Cache-Control', 'no-store')
    handle(req, res).catch(err => {
      if (res.headersSent) return res.destroy()
      if (!err.status) console.error(err)
      if (!req.complete) res.setHeader('Connection', 'close')
      json(res, { error: err.status ? err.message : 'e_server' }, err.status ?? 500)
    })
  })
  server.on('close', () => store.close())
  return { server, store }
}

if (process.argv[1] === import.meta.filename) {
  const { PORT = 3000, HOST = '127.0.0.1', DATA_DIR, SECURE, TRUST_PROXY } = process.env
  const { server, store } = createApp({ dataDir: DATA_DIR, secure: SECURE === '1', trustProxy: TRUST_PROXY === '1' })
  server.listen(+PORT, HOST, () => {
    console.log(`Bảng truyện tại http://${HOST}:${PORT}`)
    if (!store.get("SELECT 1 FROM users WHERE role = 'gv'")) console.log('Chưa có giáo viên. Mở cửa sổ khác và chạy: npm run teacher -- <tên>')
  })
}
