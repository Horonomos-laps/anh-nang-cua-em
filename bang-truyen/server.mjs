import { createReadStream, readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { extname, join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { attachment, FILE_LIMIT, mediaRange } from './media.mjs'
import { cleanJpeg } from './jpeg.mjs'
import { googleTranslate } from './translate.mjs'
import { accountActivity, accountNotices, archiveReminders, libraryFor, notify, profileOf, publicAccount, visitBoard } from './account.mjs'
import { ARCHIVE_AGE, archiveDigest, archiveFolder, archivePath, makeArchive, readArchive } from './archive.mjs'
import { bundleChunks } from './bundle.mjs'
import { checkPassword, digest, easyPassword, Limiter, MIN_PASSWORD, newSession, newToken, openStore, SESSION_MS, sessionOf, setUser, userName, validName } from './store.mjs'

const root = import.meta.dirname
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.txt': 'text/plain; charset=utf-8' }
const STATIC = ['style.css', 'app.js', 'words.js', 'words-extra.js', 'personal-words.js', 'compress.js', 'keep.js', 'mediabunny.js', 'mediabunny-LICENSE.txt', 'qrcode.js', 'icon.svg', 'welcome.jpg', 'spring.jpg', 'hills.jpg', 'shore.jpg', 'fonts/latin.woff2', 'fonts/vietnamese.woff2', 'fonts/cyrillic.woff2', 'fonts/latin-ext.woff2', 'fonts/cyrillic-ext.woff2', 'fonts/korean.woff2',
  ...['latin', 'latin-ext', 'vietnamese', 'cyrillic', 'cyrillic-ext'].map(name => `fonts/nunito-${name}.woff2`)]
const BOARD_THEMES = ['notebook', 'spring', 'hills', 'shore']
export const COLORS = ['kem', 'suong', 'hong', 'la', 'tim', 'dem', ...BOARD_THEMES]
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
function sameOrigin(req, publicOrigin) {
  const site = req.headers['sec-fetch-site']
  if (site) return site === 'same-origin'
  try {
    const origin = new URL(req.headers.origin)
    return origin.host === req.headers.host || origin.origin === publicOrigin
  } catch { return false }
}

async function boundedBody(req, max) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > max) throw new HttpError(413, 'e_big')
    chunks.push(chunk)
  }
  return Buffer.concat(chunks, size)
}

function objectBody(bytes) {
  try {
    const value = JSON.parse(bytes)
    if (value && typeof value === 'object' && !Array.isArray(value)) return value
  } catch {}
  throw new HttpError(400, 'e_bad')
}

async function readBody(req) {
  return objectBody(await boundedBody(req, MAX_BODY))
}

async function readPostBody(req) {
  const type = req.headers['content-type'] ?? ''
  if (!type.startsWith('multipart/form-data;')) {
    const post = await readBody(req)
    delete post.media
    return post
  }
  const data = await boundedBody(req, FILE_LIMIT + 128 * 1024)
  let form
  try { form = await new Response(data, { headers: { 'Content-Type': type } }).formData() }
  catch { throw new HttpError(400, 'e_bad') }
  const metadata = form.get('post'), file = form.get('media')
  if (typeof metadata !== 'string' || metadata.length > 60_000 || !(file instanceof File))
    throw new HttpError(400, 'e_bad')
  if (file.size > FILE_LIMIT) throw new HttpError(413, 'fileTooBig')
  const media = await attachment(file)
  if (!media) throw new HttpError(400, 'e_media')
  return { ...objectBody(metadata), image: null, media }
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

function decoded(part) {
  try { return decodeURIComponent(part) } catch { throw new HttpError(400, 'e_bad') }
}
const secret = value => typeof value === 'string' ? value.slice(0, 500) : ''

function image(value) {
  if (typeof value !== 'string') throw new HttpError(400, 'e_image')
  const clean = cleanJpeg(Buffer.from(value, 'base64'))
  if (!clean || clean.width > 4000 || clean.height > 4000) throw new HttpError(400, 'e_image')
  return clean
}

export function createApp({ dataDir = join(root, 'data'), secure = false, trustProxy = false, postsPer10Min = 12, translate = null, translateMonthly = 450_000, demo = null, publicOrigin, archiveDir } = {}) {
  const siteOrigin = publicOrigin ? new URL(publicOrigin).origin : undefined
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
    const board = store.get(`SELECT b.*, c.name AS className, c.archived, s.archived_drive AS onDrive,
      s.updated, coalesce(s.revision, 0) AS revision, s.archive_consent, s.creator AS archiveOwner
      FROM live_boards b JOIN classes c ON c.id = b.class LEFT JOIN board_shelf s ON s.board = b.id
      WHERE b.slug = ?`, slug)
    if (!board) throw new HttpError(404, 'e_missing')
    return ready(board)
  }
  // Lớp đã lưu trữ thì mọi bảng của lớp ngừng nhận bài.
  const ready = board => ({ ...board, columns: JSON.parse(board.columns), open: board.open && !board.archived })
  const classBy = id => {
    const found = store.get('SELECT * FROM classes WHERE id = ?', +id)
    if (!found) throw new HttpError(404, 'e_missing')
    return found
  }
  const publicBoard = ({ slug, title, about, color, columns, review, open, comments, public: shown }) => ({ slug, title, about, color, columns, review: !!review, open: !!open, comments: !!comments, public: !!shown })
  const changed = board => {
    store.run(`INSERT INTO board_shelf (board, updated, revision) SELECT id, ?, 1 FROM boards WHERE id = ?
      ON CONFLICT(board) DO UPDATE SET updated = excluded.updated, revision = board_shelf.revision + 1`, Date.now(), board)
    for (const res of listeners.get(board) ?? []) res.write('data: x\n\n')
  }

  const isTeacher = user => user?.role === 'gv'
  const inClass = (id, user) => isTeacher(user) || (!!user && !!store.get('SELECT 1 FROM members WHERE class = ? AND user = ?', id, user.name))
  const canRead = (board, user) => !!board.public || inClass(board.class, user)
  function needClass(id, user) {
    if (!user) throw new HttpError(401, 'e_user')
    if (!inClass(id, user)) throw new HttpError(403, 'e_notMember')
  }
  const owns = (post, user) => !!user && post.author === user.name
  const canEdit = (post, user) => isTeacher(user) || owns(post, user)

  function listPosts(board, user, source = store) {
    const teacher = isTeacher(user), name = user?.name ?? ''
    return source.all(`SELECT p.*, i.key, i.width, i.height, f.note AS feedback, m.key AS mediaKey, m.name AS mediaName, m.type AS mediaType,
        (SELECT count(*) FROM hearts h WHERE h.post = p.id) AS hearts,
        (SELECT count(*) FROM comments c WHERE c.post = p.id) AS comments,
        EXISTS (SELECT 1 FROM hearts h WHERE h.post = p.id AND h.user = ?) AS loved
      FROM posts p LEFT JOIN images i ON i.post = p.id LEFT JOIN post_feedback f ON f.post = p.id
      LEFT JOIN media m ON m.post = p.id
      WHERE p.board = ? AND (p.approved OR p.author = ? OR ?) ORDER BY p.pinned DESC, p.id DESC`,
    name, board.id, name, teacher ? 1 : 0).map(p => ({
      id: p.id, title: p.title, body: p.body, pen: p.pen, lang: p.lang, link: p.link, paper: p.paper,
      col: Math.min(p.col, Math.max(board.columns.length - 1, 0)), approved: !!p.approved, pinned: !!p.pinned, created: p.created,
      hearts: p.hearts, comments: p.comments, loved: !!p.loved, mine: owns(p, user), edit: !board.onDrive && canEdit(p, user),
      // Bút danh hiện với mọi người, tên tài khoản chỉ giáo viên thấy.
      ...teacher && { author: p.author },
      ...(teacher || owns(p, user)) && { canReturn: !p.approved && !!p.author && !p.feedback, feedback: p.feedback },
      media: p.mediaKey ? { name: p.mediaName, type: p.mediaType,
        src: board.onDrive ? `/tep-luu/${board.slug}/${p.id}/${p.mediaKey}` : `/tep/${p.id}/${p.mediaKey}` } : null,
      image: p.key ? { src: board.onDrive ? `/anh-luu/${board.slug}/${p.id}/${p.key}.jpg` : `/anh/${p.id}/${p.key}.jpg`, width: p.width, height: p.height } : null
    }))
  }

  function fromArchive(board, read) {
    const result = readArchive(archiveDir, board.slug, board.archiveOwner, read)
    if (result === null) throw new HttpError(410, 'e_archiveMissing')
    return result
  }

  function archiveCopy(board) {
    if (!board.onDrive && store.get('SELECT 1 FROM posts WHERE board = ? AND NOT approved LIMIT 1', board.id))
      throw new HttpError(409, 'e_archivePending')
    const archived = board.onDrive && archivePath(archiveDir, board.slug, board.archiveOwner)
    if (board.onDrive && !archived) throw new HttpError(410, 'e_archiveMissing')
    return archived ? { path: archived, clean() {} } : store.transaction(() => makeArchive(store, board))
  }

  async function downloadBundle(res, board, lang) {
    const file = archiveCopy(board)
    try {
      if (board.onDrive) fromArchive(board, () => true)
      res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="${board.slug}.zip"` })
      await pipeline(Readable.from(bundleChunks(file.path, board, lang)), res)
    } finally { file.clean() }
  }

  async function downloadArchive(res, board) {
    const file = archiveCopy(board)
    try {
      let hash
      try { hash = await archiveDigest(file.path) } catch (error) {
        if (error.code === 'ENOENT') throw new HttpError(410, 'e_archiveMissing')
        throw error
      }
      if (!board.onDrive) store.run(`INSERT INTO board_shelf (board, export_hash, export_revision) VALUES (?, ?, ?)
        ON CONFLICT(board) DO UPDATE SET export_hash = excluded.export_hash, export_revision = excluded.export_revision`, board.id, hash, board.revision)
      res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="${board.slug}.sqlite"` })
      await pipeline(createReadStream(file.path), res)
    } finally { file.clean() }
  }

  async function moveToDrive(board) {
    const path = archivePath(archiveDir, board.slug, board.archiveOwner)
    if (!path) throw new HttpError(409, 'e_archiveSetup')
    let hash
    try { hash = await archiveDigest(path) } catch (error) {
      if (error.code === 'ENOENT') throw new HttpError(410, 'e_archiveMissing')
      throw error
    }
    store.transaction(() => {
      const current = store.get('SELECT * FROM board_shelf WHERE board = ?', board.id)
      if (!current?.archive_consent || current.trashed || current.archived_drive || current.export_hash !== hash || current.export_revision !== current.revision)
        throw new HttpError(409, 'e_archiveChanged')
      store.run('UPDATE board_shelf SET archived_drive = 1 WHERE board = ?', board.id)
      store.run('DELETE FROM posts WHERE board = ?', board.id)
    })
    changed(board.id)
  }

  function saveMedia(post, media) {
    store.run('INSERT OR REPLACE INTO media (post, key, name, type, data) VALUES (?, ?, ?, ?, ?)',
      post, newToken(9), media.name, media.type, media.data)
  }

  function boardInput(body) {
    const title = text(body.title, 100)
    if (!title) throw new HttpError(400, 'e_title')
    if (!COLORS.includes(body.color) || !Array.isArray(body.columns)) throw new HttpError(400, 'e_bad')
    const columns = body.columns.map(name => text(name, 60)).filter(Boolean)
    if (columns.length > 8) throw new HttpError(400, 'e_columns')
    return [title, text(body.about, 400, { lines: true }), body.color, JSON.stringify(columns), body.review === true ? 1 : 0, body.open === false ? 0 : 1, body.comments === false ? 0 : 1, body.public === true ? 1 : 0]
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
  function addBoard(id, values, creator) {
    const slug = newToken(9)
    store.transaction(() => {
      const { lastInsertRowid } = store.run(`INSERT INTO boards
        (title, about, color, columns, review, open, comments, public, class, slug, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ...values, id, slug, Date.now())
      store.run('INSERT INTO board_shelf (board, creator) VALUES (?, ?)', lastInsertRowid, creator)
    })
    return slug
  }
  const saveImage = (id, img) => store.run('INSERT OR REPLACE INTO images VALUES (?, ?, ?, ?, ?)', id, newToken(12), img.width, img.height, img.data)

  // Mỗi bài chỉ dịch một lần cho mỗi thứ tiếng rồi lưu lại. Có trần theo tháng để không phát sinh tiền.
  const translating = new Map()
  async function translatePost(post, to) {
    const saved = store.get('SELECT title, body FROM translations WHERE post = ? AND lang = ?', post.id, to)
    if (saved) return saved
    const month = new Date().toISOString().slice(0, 7), size = [...post.title + post.body].length
    const count = n => store.run('INSERT INTO translated VALUES (?, ?) ON CONFLICT(month) DO UPDATE SET chars = chars + excluded.chars', month, n)
    if ((store.get('SELECT chars FROM translated WHERE month = ?', month)?.chars ?? 0) + size > translateMonthly) throw new HttpError(503, 'e_trFull')
    count(size)
    let result
    try {
      const parts = ['title', 'body'].filter(k => post[k])
      const texts = parts.length ? await translate(parts.map(k => post[k]), post.lang, to) : []
      result = { title: '', body: '', ...Object.fromEntries(parts.map((k, i) => [k, texts[i]])) }
    } catch (err) {
      count(-size)
      console.error(err.message)
      throw new HttpError(502, 'e_tr')
    }
    // Bài có thể vừa được sửa hoặc xóa trong lúc chờ dịch.
    const now = store.get('SELECT title, body, lang FROM posts WHERE id = ?', post.id)
    if (now && now.title === post.title && now.body === post.body && now.lang === post.lang)
      store.run('INSERT OR REPLACE INTO translations VALUES (?, ?, ?, ?)', post.id, to, result.title, result.body)
    return result
  }

  async function api(req, res, path) {
    const method = req.method
    const user = sessionOf(store, cookie(req, 'sid')), teacher = isTeacher(user)
    const needUser = () => { if (!user) throw new HttpError(401, 'e_user') }
    const needTeacher = () => { needUser(); if (!teacher) throw new HttpError(403, 'e_teacher') }
    let m

    if (demo && path === '/api/demo' && method === 'GET') return json(res, { board: demo.board })
    if (demo && path === '/api/demo/login' && method === 'POST') {
      const { role } = await readBody(req)
      if (typeof role !== 'string' || !Object.hasOwn(demo.users, role)) throw new HttpError(400, 'e_bad')
      const name = demo.users[role]
      if (!store.get('SELECT 1 FROM users WHERE name = ? AND role = ?', name, role)) throw new HttpError(404, 'e_missing')
      setCookie(res, 'sid', newSession(store, name), SESSION_MS)
      return json(res, { ok: true })
    }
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
    if (path === '/api/account' && method === 'GET') {
      needUser()
      return json(res, { user: publicAccount(store, user), profile: profileOf(store, user), activity: accountActivity(store, user) })
    }
    if (path === '/api/account/profile' && method === 'PUT') {
      needUser()
      const body = await readBody(req)
      store.run(`INSERT INTO profiles (user, name, bio, avatar) VALUES (?, ?, ?, ?)
        ON CONFLICT(user) DO UPDATE SET name = excluded.name, bio = excluded.bio, avatar = excluded.avatar`,
      user.name, text(body.name, 40), text(body.bio, 240, { lines: true }), text(body.avatar, 8))
      return json(res, { ok: true })
    }
    if (path === '/api/account/notices') {
      needUser()
      if (method === 'GET') return json(res, { entries: accountNotices(store, user), reminders: archiveReminders(store, user) })
      if (method === 'PUT') {
        const { preferences, through } = await readBody(req)
        if (Number.isInteger(preferences) && preferences >= 0 && preferences <= 15) {
          store.run(`INSERT INTO profiles (user, notices) VALUES (?, ?)
            ON CONFLICT(user) DO UPDATE SET notices = excluded.notices`, user.name, preferences)
        } else if (Number.isSafeInteger(through) && through > 0) {
          store.run('UPDATE notices SET read = 1 WHERE user = ? AND id <= ?', user.name, through)
        } else throw new HttpError(400, 'e_bad')
        return json(res, { ok: true })
      }
    }
    if (path === '/api/library' && method === 'GET') {
      needUser()
      return json(res, libraryFor(store, user))
    }
    if (path === '/api/library/folders' && method === 'POST') {
      needUser()
      const name = text((await readBody(req)).name, 60)
      if (!name) throw new HttpError(400, 'e_bad')
      const existing = store.get('SELECT id FROM folders WHERE user = ? AND name = ?', user.name, name)
      if (existing) return json(res, existing)
      if (store.get('SELECT count(*) AS count FROM folders WHERE user = ?', user.name).count >= 50) throw new HttpError(403, 'e_full')
      return json(res, { id: Number(store.run('INSERT INTO folders (user, name) VALUES (?, ?)', user.name, name).lastInsertRowid) }, 201)
    }
    if ((m = /^\/api\/library\/boards\/([\w-]+)$/.exec(path)) && method === 'PUT') {
      needUser()
      const body = await readBody(req), board = boardBy(m[1])
      if (!canRead(board, user)) throw new HttpError(404, 'e_missing')
      const current = store.get('SELECT favorite, folder FROM board_visits WHERE user = ? AND board = ?', user.name, board.id)
      const favorite = typeof body.favorite === 'boolean' ? Number(body.favorite) : current?.favorite ?? 0
      const folder = Object.hasOwn(body, 'folder') ? body.folder : current?.folder ?? null
      if (folder !== null && (!Number.isSafeInteger(folder) || !store.get('SELECT 1 FROM folders WHERE id = ? AND user = ?', folder, user.name)))
        throw new HttpError(404, 'e_missing')
      store.run(`INSERT INTO board_visits (user, board, favorite, folder) VALUES (?, ?, ?, ?)
        ON CONFLICT(user, board) DO UPDATE SET favorite = excluded.favorite, folder = excluded.folder`, user.name, board.id, favorite, folder)
      return json(res, { ok: true })
    }
    if ((m = /^\/api\/library\/boards\/([\w-]+)\/restore$/.exec(path)) && method === 'POST') {
      needTeacher()
      const { changes } = store.run('UPDATE board_shelf SET trashed = NULL WHERE trashed IS NOT NULL AND board = (SELECT id FROM boards WHERE slug = ?)', m[1])
      if (!changes) throw new HttpError(404, 'e_missing')
      return json(res, { ok: true })
    }
    if (path === '/api/home' && method === 'GET') {
      needUser()
      return json(res, {
        user: publicAccount(store, user),
        classes: store.all(`SELECT c.*, (SELECT count(*) FROM live_boards b WHERE b.class = c.id) AS boards,
            (SELECT count(*) FROM members m WHERE m.class = c.id) AS students,
            (SELECT count(*) FROM posts p JOIN live_boards b ON b.id = p.board WHERE b.class = c.id AND NOT p.approved
              AND NOT EXISTS (SELECT 1 FROM post_feedback f WHERE f.post = p.id)) AS waiting
          FROM classes c WHERE ? OR EXISTS (SELECT 1 FROM members m WHERE m.class = c.id AND m.user = ?) ORDER BY c.archived, c.id DESC`,
        teacher ? 1 : 0, user.name).map(c => ({
          id: c.id, name: c.name, archived: !!c.archived, boards: c.boards, ...teacher && { students: c.students, waiting: c.waiting }
        }))
      })
    }
    if (path === '/api/classes' && method === 'POST') {
      needTeacher()
      const name = text((await readBody(req)).name, 80)
      if (!name) throw new HttpError(400, 'e_className')
      const id = store.transaction(() => {
        const created = store.run('INSERT INTO classes (name, created) VALUES (?, ?)', name, Date.now()).lastInsertRowid
        return Number(created)
      })
      return json(res, { id }, 201)
    }
    if ((m = /^\/api\/classes\/(\d{1,15})$/.exec(path))) {
      needUser()
      const found = classBy(m[1])
      needClass(found.id, user)
      if (method === 'GET') return json(res, {
        user: publicAccount(store, user), class: { id: found.id, name: found.name, archived: !!found.archived },
        boards: store.all(`SELECT b.*, (SELECT count(*) FROM posts p WHERE p.board = b.id AND p.approved) AS posts,
          (SELECT count(*) FROM posts p WHERE p.board = b.id AND NOT p.approved
            AND NOT EXISTS (SELECT 1 FROM post_feedback f WHERE f.post = p.id)) AS waiting FROM live_boards b WHERE b.class = ? ORDER BY b.id DESC`, found.id)
          .map(b => ({ ...publicBoard(ready({ ...b, archived: found.archived })), posts: b.posts, waiting: teacher ? b.waiting : 0 }))
      })
      needTeacher()
      const refresh = () => { for (const b of store.all('SELECT id FROM boards WHERE class = ?', found.id)) changed(b.id) }
      if (method === 'PUT') {
        const body = await readBody(req), name = text(body.name, 80)
        if (!name) throw new HttpError(400, 'e_className')
        store.run('UPDATE classes SET name = ?, archived = ? WHERE id = ?', name, body.archived === true ? 1 : 0, found.id)
        refresh()
        return json(res, { ok: true })
      }
      if (method === 'DELETE') {
        const ids = store.all('SELECT id FROM boards WHERE class = ?', found.id)
        store.run('DELETE FROM classes WHERE id = ?', found.id)
        for (const b of ids) changed(b.id)
        return json(res, { ok: true })
      }
    }
    if ((m = /^\/api\/classes\/(\d{1,15})\/boards$/.exec(path)) && method === 'POST') {
      needTeacher()
      return json(res, { slug: addBoard(classBy(m[1]).id, boardInput(await readBody(req)), user.name) }, 201)
    }
    if ((m = /^\/api\/classes\/(\d{1,15})\/students$/.exec(path)) && method === 'POST') {
      needTeacher()
      const { id } = classBy(m[1])
      const { names } = await readBody(req)
      if (!Array.isArray(names) || names.length > 60) throw new HttpError(400, 'e_many')
      const wanted = [...new Set(names.map(n => userName(text(n, 100))).filter(Boolean))]
      if (!wanted.length || !wanted.every(validName)) throw new HttpError(400, 'e_names')
      // created: tài khoản mới. joined: em đã có tài khoản, chỉ thêm vào lớp. taken: tên của giáo viên.
      const created = [], joined = [], taken = []
      for (const name of wanted) {
        const password = easyPassword()
        if (await setUser(store, name, 'hs', password, { onlyNew: true })) created.push({ name, password })
        else if (store.get("SELECT 1 FROM users WHERE name = ? AND role = 'hs'", name)) joined.push(name)
        else { taken.push(name); continue }
        store.run('INSERT OR IGNORE INTO members VALUES (?, ?)', id, name)
      }
      return json(res, { created, joined, taken }, 201)
    }
    if ((m = /^\/api\/classes\/(\d{1,15})\/students\/([^/]+)$/.exec(path)) && method === 'DELETE') {
      needTeacher()
      store.run('DELETE FROM members WHERE class = ? AND user = ?', classBy(m[1]).id, decoded(m[2]))
      return json(res, { ok: true })
    }
    if (path === '/api/students' && method === 'GET') {
      needTeacher()
      return json(res, {
        students: store.all(`SELECT u.name, (SELECT count(*) FROM posts p WHERE p.author = u.name) AS posts,
            (SELECT json_group_array(json_object('id', c.id, 'name', c.name)) FROM members m JOIN classes c ON c.id = m.class WHERE m.user = u.name) AS classes
          FROM users u WHERE u.role = 'hs' ORDER BY u.name`).map(s => ({ ...s, classes: JSON.parse(s.classes) }))
      })
    }
    if ((m = /^\/api\/students\/([^/]+)(\/password)?$/.exec(path))) {
      needTeacher()
      const name = decoded(m[1])
      if (!store.get("SELECT 1 FROM users WHERE name = ? AND role = 'hs'", name)) throw new HttpError(404, 'e_missing')
      if (m[2] && method === 'POST') {
        const password = easyPassword()
        await setUser(store, name, 'hs', password)
        return json(res, { created: [{ name, password }], joined: [], taken: [] })
      }
      if (!m[2] && method === 'DELETE') {
        // Bài của em ở lại bảng. Muốn bỏ thì giáo viên xóa từng bài.
        store.run("DELETE FROM users WHERE name = ? AND role = 'hs'", name)
        return json(res, { ok: true })
      }
    }
    if ((m = /^\/api\/boards\/([\w-]+)\/copy$/.exec(path)) && method === 'POST') {
      needTeacher()
      const board = boardBy(m[1]), to = classBy((await readBody(req)).class)
      // Chỉ chép cách bày bảng, không chép bài của học sinh. Bản chép luôn là riêng của lớp.
      return json(res, { slug: addBoard(to.id, boardInput({ ...publicBoard(board), open: true, public: false }), user.name) }, 201)
    }
    if ((m = /^\/api\/boards\/([\w-]+)\/archive(\/consent|\/zip)?$/.exec(path))) {
      needTeacher()
      const board = boardBy(m[1])
      if (board.archiveOwner !== user.name) throw new HttpError(403, 'e_archiveTeacher')
      if (m[2] === '/consent' && method === 'POST') {
        const { approved } = await readBody(req)
        if (typeof approved !== 'boolean') throw new HttpError(400, 'e_bad')
        const { changes } = store.run('UPDATE board_shelf SET archive_consent = ?, export_hash = NULL, export_revision = NULL WHERE board = ? AND archived_drive = 0 AND trashed IS NULL',
          approved ? Date.now() : null, board.id)
        if (!changes) throw new HttpError(409, 'e_archiveChanged')
        return json(res, { ok: true })
      }
      if (!board.archive_consent) throw new HttpError(403, 'e_archiveConsent')
      if (!m[2] && method === 'GET') return downloadArchive(res, board)
      if (m[2] === '/zip' && method === 'GET') return downloadBundle(res, board, new URL(req.url, 'http://local').searchParams.get('lang') ?? 'ko')
      if (!m[2] && method === 'POST') {
        if ((await readBody(req)).approved !== true) throw new HttpError(403, 'e_archiveConsent')
        await moveToDrive(board)
        return json(res, { ok: true })
      }
    }
    if ((m = /^\/api\/archive\/([\w-]+)\/posts\/(\d{1,15})\/comments$/.exec(path)) && method === 'GET') {
      const board = boardBy(m[1])
      if (!canRead(board, user)) needClass(board.class, user)
      if (!board.onDrive) throw new HttpError(404, 'e_missing')
      const comments = fromArchive(board, archived => {
        const post = archived.get('SELECT * FROM posts WHERE id = ? AND board = ?', +m[2], board.id)
        if (!post || !(post.approved || canEdit(post, user))) throw new HttpError(404, 'e_missing')
        return archived.all('SELECT id, body, pen FROM comments WHERE post = ? ORDER BY id', post.id)
      })
      return json(res, { comments })
    }
    if ((m = /^\/api\/boards\/([\w-]+)$/.exec(path))) {
      const board = boardBy(m[1])
      if (!canRead(board, user)) needClass(board.class, user)
      const member = inClass(board.class, user)
      if (method === 'GET') {
        visitBoard(store, board, user)
        const favorite = user && store.get('SELECT favorite FROM board_visits WHERE user = ? AND board = ?', user.name, board.id)?.favorite
        return json(res, {
          board: publicBoard(board.onDrive ? { ...board, open: false } : board), user: publicAccount(store, user), teacher, member, favorite: !!favorite,
          archive: !!board.onDrive, archiveReady: !!archiveDir,
          archiveManager: teacher && user.name === board.archiveOwner,
          archiveConsent: teacher && user.name === board.archiveOwner && !!board.archive_consent,
          archiveFolder: teacher && user.name === board.archiveOwner ? archiveFolder(board.archiveOwner) : null,
          archiveDue: !board.onDrive && Date.now() - Math.max(board.updated || 0, board.created) >= ARCHIVE_AGE,
          translate: !board.onDrive && !!translate, class: member ? { id: board.class, name: board.className, archived: !!board.archived } : null,
          posts: board.onDrive ? fromArchive(board, source => listPosts(board, user, source)) : listPosts(board, user)
        })
      }
      needTeacher()
      if (method === 'PATCH') {
        const { color } = await readBody(req)
        if (!BOARD_THEMES.includes(color)) throw new HttpError(400, 'e_bad')
        const current = boardBy(m[1])
        if (current.onDrive) throw new HttpError(403, 'e_closed')
        if (current.color !== color) {
          store.run('UPDATE boards SET color = ? WHERE id = ?', color, current.id)
          changed(current.id)
        }
        return json(res, { ok: true })
      }
      if (method === 'PUT') {
        if (board.onDrive) throw new HttpError(403, 'e_closed')
        store.run('UPDATE boards SET title = ?, about = ?, color = ?, columns = ?, review = ?, open = ?, comments = ?, public = ? WHERE id = ?', ...boardInput(await readBody(req)), board.id)
        changed(board.id)
        return json(res, { ok: true })
      }
      if (method === 'DELETE') {
        store.run(`INSERT INTO board_shelf (board, trashed) VALUES (?, ?)
          ON CONFLICT(board) DO UPDATE SET trashed = excluded.trashed`, board.id, Date.now())
        changed(board.id)
        return json(res, { ok: true })
      }
    }
    if ((m = /^\/api\/boards\/([\w-]+)\/live$/.exec(path)) && method === 'GET') {
      const board = boardBy(m[1]), { id } = board
      if (!canRead(board, user)) needClass(board.class, user)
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
      needClass(board.class, user)
      if (board.onDrive || (!board.open && !teacher)) throw new HttpError(403, 'e_closed')
      if (!teacher && !postLimit.allow(user.name)) throw new HttpError(429, 'e_slow')
      const body = await readPostBody(req)
      const current = boardBy(m[1])
      if (current.onDrive || (!current.open && !teacher)) throw new HttpError(403, 'e_closed')
      const post = postInput(body, current), img = body.image ? image(body.image) : null
      if (!post.body && !img && !body.media && !post.link) throw new HttpError(400, 'e_empty')
      if (store.get('SELECT count(*) AS n FROM posts WHERE board = ?', board.id).n >= MAX_POSTS) throw new HttpError(403, 'e_full')
      const approved = teacher || !board.review ? 1 : 0
      store.transaction(() => {
        const { lastInsertRowid } = store.run(`INSERT INTO posts (board, title, body, pen, lang, link, paper, col, approved, author, created)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, board.id, post.title, post.body, post.pen, post.lang, post.link, post.paper, post.col,
        approved, user.name, Date.now())
        if (img) saveImage(lastInsertRowid, img)
        if (body.media) saveMedia(lastInsertRowid, body.media)
        if (!approved) notify(store, lastInsertRowid, 'review', user.name)
      })
      changed(board.id)
      return json(res, { approved: !!approved }, 201)
    }
    if ((m = /^\/api\/posts\/(\d{1,15})\/translation\/([a-z]{2})$/.exec(path)) && method === 'POST') {
      const post = store.get('SELECT p.*, b.public, b.class FROM posts p JOIN live_boards b ON b.id = p.board WHERE p.id = ?', +m[1])
      if (!post || !canRead(post, user) || !(post.approved || canEdit(post, user))) throw new HttpError(404, 'e_missing')
      if (!translate || !LANGS.includes(m[2]) || m[2] === post.lang) throw new HttpError(400, 'e_bad')
      const key = `${post.id}|${m[2]}|${digest(post.lang + '|' + post.title + '|' + post.body)}`
      if (!translating.has(key)) translating.set(key, translatePost(post, m[2]).finally(() => translating.delete(key)))
      const { title, body } = await translating.get(key)
      return json(res, { title, body })
    }
    if ((m = /^\/api\/posts\/(\d{1,15})(?:\/(approve|return|pin|heart|comments))?$/.exec(path))) {
      const post = store.get('SELECT * FROM posts WHERE id = ?', +m[1])
      if (!post || !(post.approved || teacher || owns(post, user))) throw new HttpError(404, 'e_missing')
      const found = store.get('SELECT b.*, c.archived FROM live_boards b JOIN classes c ON c.id = b.class WHERE b.id = ?', post.board)
      if (!found || !canRead(found, user)) throw new HttpError(404, 'e_missing')
      const board = ready(found)
      if (method !== 'GET') needClass(board.class, user)
      if (m[2] === 'comments' && method === 'GET') return json(res, {
        comments: store.all('SELECT * FROM comments WHERE post = ? ORDER BY id', post.id).map(c => ({
          id: c.id, body: c.body, pen: c.pen, edit: canEdit(c, user), ...teacher && { author: c.author }
        }))
      })
      if (m[2] === 'comments' && method === 'POST') {
        if (!teacher && (!board.open || !board.comments)) throw new HttpError(403, 'e_noComments')
        if (!teacher && !commentLimit.allow(user.name)) throw new HttpError(429, 'e_slow')
        const body = await readBody(req), words = text(body.body, 500, { lines: true }), pen = text(body.pen, 40)
        if (!words) throw new HttpError(400, 'e_noText')
        if (!pen) throw new HttpError(400, 'e_pen')
        if (store.get('SELECT count(*) AS n FROM comments WHERE post = ?', post.id).n >= MAX_COMMENTS) throw new HttpError(403, 'e_full')
        store.transaction(() => {
          store.run('INSERT INTO comments (post, body, pen, author, created) VALUES (?, ?, ?, ?, ?)', post.id, words, pen, user.name, Date.now())
          if (post.approved) notify(store, post.id, 'commented', user.name)
        })
      } else if (m[2] === 'heart' && method === 'POST') {
        store.transaction(() => {
          const { changes } = store.run('DELETE FROM hearts WHERE post = ? AND user = ?', post.id, user.name)
          if (changes) return
          store.run('INSERT INTO hearts VALUES (?, ?)', post.id, user.name)
          if (post.approved) notify(store, post.id, 'reacted', user.name)
        })
      } else if (m[2] === 'return' && method === 'POST') {
        needTeacher()
        const note = text((await readBody(req)).note, 1000, { lines: true })
        if (!note) throw new HttpError(400, 'e_feedback')
        store.transaction(() => {
          const { changes } = store.run(`INSERT OR IGNORE INTO post_feedback (post, note)
            SELECT id, ? FROM posts WHERE id = ? AND NOT approved AND author IS NOT NULL`, note, post.id)
          if (!changes) throw new HttpError(409, 'e_reviewChanged')
          notify(store, post.id, 'returned', user.name)
        })
      } else if (m[2] && method === 'POST') {
        needTeacher()
        store.transaction(() => {
          const { changes } = store.run(m[2] === 'pin' ? 'UPDATE posts SET pinned = 1 - pinned WHERE id = ?'
            : 'UPDATE posts SET approved = 1 WHERE id = ? AND NOT EXISTS (SELECT 1 FROM post_feedback WHERE post = posts.id)', post.id)
          if (!changes) throw new HttpError(409, 'e_reviewChanged')
          if (m[2] === 'approve' && !post.approved) notify(store, post.id, 'approved', user.name)
        })
      } else if (!m[2] && (method === 'PUT' || method === 'DELETE')) {
        if (!canEdit(post, user)) throw new HttpError(403, 'e_other')
        if (method === 'DELETE') store.run('DELETE FROM posts WHERE id = ?', post.id)
        else {
          if (!board.open && !teacher) throw new HttpError(403, 'e_closed')
          const body = await readPostBody(req)
          const next = postInput(body, board), img = body.image ? image(body.image) : null
          const has = img || (body.image !== null && store.get('SELECT 1 FROM images WHERE post = ?', post.id))
          if (!next.body && !next.link && !has && !body.media &&
              (body.removeMedia || !store.get('SELECT 1 FROM media WHERE post = ?', post.id))) throw new HttpError(400, 'e_empty')
          const approved = store.transaction(() => {
            const current = store.get('SELECT approved FROM posts WHERE id = ?', post.id)
            if (!current) throw new HttpError(404, 'e_missing')
            const resubmitting = !teacher && store.get('SELECT 1 FROM post_feedback WHERE post = ?', post.id)
            const publish = teacher ? current.approved : board.review || resubmitting ? 0 : 1
            store.run('UPDATE posts SET title = ?, body = ?, pen = ?, lang = ?, link = ?, paper = ?, col = ?, approved = ? WHERE id = ?',
              next.title, next.body, next.pen, next.lang, next.link, next.paper, next.col, publish, post.id)
            if (resubmitting) store.run('DELETE FROM post_feedback WHERE post = ?', post.id)
            if (!teacher && !publish && (resubmitting || current.approved)) notify(store, post.id, 'review', user.name)
            store.run('DELETE FROM translations WHERE post = ?', post.id)
            if (body.media) saveMedia(post.id, body.media)
            else if (img || body.removeMedia === true) store.run('DELETE FROM media WHERE post = ?', post.id)
            if (img) saveImage(post.id, img)
            else if (body.image === null) store.run('DELETE FROM images WHERE post = ?', post.id)
            return !!publish
          })
          changed(board.id)
          return json(res, { ok: true, approved })
        }
      } else throw new HttpError(404, 'e_missing')
      changed(board.id)
      return json(res, { ok: true })
    }
    if ((m = /^\/api\/comments\/(\d{1,15})$/.exec(path)) && method === 'DELETE') {
      needUser()
      const comment = store.get('SELECT c.*, p.board FROM comments c JOIN posts p ON p.id = c.post JOIN live_boards b ON b.id = p.board WHERE c.id = ?', +m[1])
      if (!comment) throw new HttpError(404, 'e_missing')
      if (!canEdit(comment, user)) throw new HttpError(403, 'e_other')
      store.run('DELETE FROM comments WHERE id = ?', comment.id)
      changed(comment.board)
      return json(res, { ok: true })
    }
    throw new HttpError(404, 'e_missing')
  }

  function serveMedia(req, res, [, , slug, post, key]) {
    const user = sessionOf(store, cookie(req, 'sid'))
    const board = slug ? boardBy(slug) : store.get(
      'SELECT b.* FROM live_boards b JOIN posts p ON p.board = b.id WHERE p.id = ?', +post)
    if (!board || !canRead(board, user) || (slug && !board.onDrive)) throw new HttpError(404, 'e_missing')
    const serve = source => {
      const row = source.get(`SELECT m.type, length(m.data) AS size, p.approved, p.author FROM media m
        JOIN posts p ON p.id = m.post WHERE p.board = ? AND m.post = ? AND m.key = ?`, board.id, +post, key)
      if (!row || !(row.approved || canEdit(row, user))) throw new HttpError(404, 'e_missing')
      const range = mediaRange(req.headers.range, row.size)
      if (!range) return send(res, 416, row.type, '', { 'Content-Range': `bytes */${row.size}` })
      const [start, end] = range
      const headers = { 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1 }
      if (req.headers.range) headers['Content-Range'] = `bytes ${start}-${end}/${row.size}`
      const data = req.method === 'HEAD' ? '' :
        source.get('SELECT substr(data, ?, ?) AS data FROM media WHERE post = ?', start + 1, end - start + 1, +post).data
      return send(res, req.headers.range ? 206 : 200, row.type, data, headers)
    }
    return slug ? fromArchive(board, serve) : serve(store)
  }

  async function handle(req, res) {
    const path = new URL(req.url, 'http://local').pathname
    const reading = req.method === 'GET' || req.method === 'HEAD'
    if (!reading && !sameOrigin(req, siteOrigin)) throw new HttpError(403, 'e_bad')
    if (path.startsWith('/api/')) return api(req, res, path)
    if (!reading) throw new HttpError(404, 'e_missing')
    if (files.has(path)) {
      const { type, body } = files.get(path)
      return send(res, 200, type, body, { 'Cache-Control': 'no-cache' })
    }
    const media = /^\/(tep|tep-luu)\/(?:([\w-]+)\/)?(\d{1,15})\/([\w-]+)$/.exec(path)
    if (media && (media[1] === 'tep-luu') === Boolean(media[2]))
      return serveMedia(req, res, media)
    const driveImg = /^\/anh-luu\/([\w-]+)\/(\d{1,15})\/([\w-]+)\.jpg$/.exec(path)
    if (driveImg) {
      const board = boardBy(driveImg[1]), user = sessionOf(store, cookie(req, 'sid'))
      if (!board.onDrive || !canRead(board, user)) throw new HttpError(404, 'e_missing')
      const row = fromArchive(board, archived => archived.get(`SELECT i.data, p.approved, p.author FROM images i
        JOIN posts p ON p.id = i.post WHERE p.board = ? AND i.post = ? AND i.key = ?`, board.id, +driveImg[2], driveImg[3]))
      if (!row || !(row.approved || canEdit(row, user))) throw new HttpError(404, 'e_missing')
      return send(res, 200, 'image/jpeg', row.data, { 'Cache-Control': 'private, max-age=3600' })
    }
    const img = /^\/anh\/(\d{1,15})\/([\w-]+)\.jpg$/.exec(path)
    if (img) {
      const row = store.get('SELECT i.data, p.approved, p.author, b.public, b.class FROM images i JOIN posts p ON p.id = i.post JOIN live_boards b ON b.id = p.board WHERE p.id = ? AND i.key = ?', +img[1], img[2])
      const user = row && sessionOf(store, cookie(req, 'sid'))
      if (!row || !canRead(row, user) || !(row.approved || canEdit(row, user))) throw new HttpError(404, 'e_missing')
      return send(res, 200, 'image/jpeg', row.data, { 'Cache-Control': 'private, max-age=3600' })
    }
    if (/^\/(b\/[\w-]+|lop\/\d+|cai-dat|thu-vien)?$/.test(path)) return send(res, 200, TYPES['.html'], page)
    throw new HttpError(404, 'e_missing')
  }

  const server = createServer((req, res) => {
    res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' blob: data:; media-src 'self' blob:; base-uri 'none'; frame-ancestors 'none'; form-action 'self'")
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

export function translateOptions({ TRANSLATE_KEY, TRANSLATE_MONTHLY } = process.env) {
  return TRANSLATE_KEY ? { translate: googleTranslate(TRANSLATE_KEY), translateMonthly: +(TRANSLATE_MONTHLY || 450_000) } : {}
}

if (process.argv[1] === import.meta.filename) {
  const { PORT = 3000, HOST = '127.0.0.1', DATA_DIR, SECURE, TRUST_PROXY, PUBLIC_ORIGIN, ARCHIVE_DIR } = process.env
  const { server, store } = createApp({
    dataDir: DATA_DIR, secure: SECURE === '1', trustProxy: TRUST_PROXY === '1', publicOrigin: PUBLIC_ORIGIN, archiveDir: ARCHIVE_DIR, ...translateOptions()
  })
  server.listen(+PORT, HOST, () => {
    console.log(`Moabom tại http://${HOST}:${PORT}`)
    if (!store.get("SELECT 1 FROM users WHERE role = 'gv'")) console.log('Chưa có giáo viên. Mở cửa sổ khác và chạy: npm run teacher -- <tên>')
  })
}
