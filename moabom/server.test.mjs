import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { after, before, test } from 'node:test'
import { cleanJpeg } from './jpeg.mjs'
import { createApp } from './server.mjs'
import { FILE_LIMIT, planBitrate } from './public/compress.js'
import { readZip } from './public/keep.js'
import { snapshot } from './snapshot.mjs'
import { setUser } from './store.mjs'
import { WORDS } from './public/words.js'
import { zipChunks } from './zip.mjs'

const dir = mkdtempSync(join(tmpdir(), 'bang-'))
const archiveDir = join(dir, 'archives')
const password = 'mat khau thu 1'
const publicOrigin = 'https://school-test.example'
let app, base
const asked = []
const fakeTranslate = async (texts, from, to) => {
  asked.push([from, to])
  await new Promise(done => setTimeout(done, 20))
  if (texts.includes('hỏng')) throw Error('giả vờ hỏng')
  return texts.map(text => `[${to}] ${text}`)
}
before(async () => {
  app = createApp({ dataDir: dir, postsPer10Min: 100, translate: fakeTranslate, translateMonthly: 200, publicOrigin, archiveDir })
  await setUser(app.store, 'Linh', 'gv', password)
  await setUser(app.store, 'Hoa', 'gv', password)
  for (const name of ['an', 'binh']) await setUser(app.store, name, 'hs', password)
  await new Promise(done => app.server.listen(0, '127.0.0.1', done))
  base = `http://127.0.0.1:${app.server.address().port}`
})
after(async () => {
  const closed = new Promise(done => app.server.close(done))
  app.server.closeAllConnections()
  await closed
  rmSync(dir, { recursive: true })
})

// Đọc ZIP không nén qua mục lục ở cuối, đủ để kiểm tra gói tải về.
function unzip(buffer) {
  const files = new Map(), end = buffer.length - 22
  assert.equal(buffer.readUInt32LE(end), 0x06054b50)
  let at = buffer.readUInt32LE(end + 16)
  for (let left = buffer.readUInt16LE(end + 10); left > 0; left--) {
    const size = buffer.readUInt32LE(at + 20), nameSize = buffer.readUInt16LE(at + 28), local = buffer.readUInt32LE(at + 42)
    const start = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28)
    files.set(buffer.toString('utf8', at + 46, at + 46 + nameSize), buffer.subarray(start, start + size))
    at += 46 + nameSize + buffer.readUInt16LE(at + 30)
  }
  return files
}

// Mỗi client giữ cookie riêng, như một trình duyệt.
function client() {
  const jar = {}
  const call = async (method, path, body, headers = {}) => {
    const res = await fetch(base + path, {
      method, body: body instanceof FormData ? body : body && JSON.stringify(body),
      headers: { origin: base, cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '), ...headers }
    })
    for (const line of res.headers.getSetCookie()) { const [k, v] = line.split(';')[0].split('='); jar[k] = v }
    const type = res.headers.get('content-type') ?? ''
    return { status: res.status, headers: res.headers, body: type.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer()) }
  }
  return { call, jar }
}
const signIn = async (name, pass = password) => {
  const c = client()
  assert.equal((await c.call('POST', '/api/login', { name, password: pass })).status, 200)
  return c
}
const teacher = () => signIn('hoa')
const makeClass = async (c, names = ['an', 'binh']) => {
  const { id } = (await c.call('POST', '/api/classes', { name: 'Lớp thử' })).body
  if (names.length) assert.equal((await c.call('POST', `/api/classes/${id}/students`, { names })).status, 201)
  return id
}
const makeBoard = async (c, { inClass, ...extra } = {}) =>
  (await c.call('POST', `/api/classes/${inClass ?? await makeClass(c)}/boards`, { public: true,  title: 'Lớp', about: '', color: 'kem', columns: [], review: true, open: true, ...extra })).body.slug
const story = { title: 'Truyện', body: 'Ngày xưa <b>có</b>', pen: 'Mây', lang: 'vi', link: '', paper: 1, col: 0 }
const posts = async (c, slug) => (await c.call('GET', '/api/boards/' + slug)).body.posts

test('tám ngôn ngữ có đủ khóa và chỗ điền số hoặc tên', () => {
  assert.deepEqual(Object.keys(WORDS), ['vi', 'ko', 'en', 'ru', 'mn', 'uz', 'kk', 'km'])
  for (const [locale, words] of Object.entries(WORDS)) {
    assert.deepEqual(Object.keys(words).sort(), Object.keys(WORDS.en).sort(), locale)
    for (const [key, value] of Object.entries(WORDS.en)) {
      assert.ok(words[key]?.trim(), `${locale}: ${key}`)
      assert.equal(words[key].includes('{n}'), value.includes('{n}'), `${locale}: ${key}`)
    }
  }
})

test('trang cài đặt và ảnh bìa được phục vụ, đăng nhập thử chỉ bật ở demo', async () => {
  const guest = client()
  const settings = await guest.call('GET', '/cai-dat')
  assert.equal(settings.status, 200)
  assert.match(settings.body.toString(), /<html lang="ko">/)
  assert.equal((await guest.call('GET', '/welcome.jpg')).status, 200)
  assert.equal((await guest.call('GET', '/api/home')).status, 401)
  assert.equal((await guest.call('GET', '/api/demo')).status, 404)
  assert.equal((await guest.call('POST', '/api/demo/login', { role: 'gv' })).status, 404)
})

test('Vercel phục vụ các trang và chuyển API, ảnh đến máy chủ đã cấu hình', () => {
  const config = JSON.parse(readFileSync(new URL('./vercel.json', import.meta.url)))
  assert.equal(config.outputDirectory, 'public')
  const proxy = config.routes.find(route => route.env)
  assert.deepEqual(proxy.env, ['SD_BACKEND_ORIGIN'])
  const routeMatch = route => new RegExp('^' + route.src + '$')
  assert.equal('/api/home'.replace(routeMatch(proxy), proxy.dest), '${SD_BACKEND_ORIGIN}/api/home')
  assert.equal('/anh/1/demo.jpg'.replace(routeMatch(proxy), proxy.dest), '${SD_BACKEND_ORIGIN}/anh/1/demo.jpg')
  const pages = config.routes.find(route => route.dest === '/index.html')
  for (const path of ['/lop/1', '/b/goc-sang-tao', '/cai-dat', '/thu-vien']) assert.match(path, routeMatch(pages))
  assert.doesNotMatch('/app.js', routeMatch(pages))
})

test('máy chủ nhận yêu cầu qua tên miền giao diện được cấu hình', async () => {
  const guest = client()
  assert.equal((await guest.call('POST', '/api/login', { name: 'hoa', password }, { origin: publicOrigin })).status, 200)
  assert.equal((await guest.call('POST', '/api/logout', {}, { origin: 'https://other.example' })).status, 403)
})

test('chỉ tác giả và giáo viên thấy lời nhắn, sửa xong bài quay lại hàng duyệt', async () => {
  const gv = await teacher(), a = await signIn('an'), b = await signIn('binh'), guest = client()
  const id = await makeClass(gv), slug = await makeBoard(gv, { inClass: id })
  const boardPath = '/api/boards/' + slug
  await a.call('POST', boardPath + '/posts', story)
  const [post] = await posts(gv, slug)
  const postPath = '/api/posts/' + post.id
  const note = 'Hãy viết thêm về cách em làm.'
  assert.equal((await a.call('POST', postPath + '/return', { note })).status, 403)
  assert.equal((await gv.call('POST', postPath + '/return', { note: '' })).status, 400)
  assert.equal((await gv.call('POST', postPath + '/return', { note })).status, 200)
  assert.equal((await gv.call('POST', postPath + '/approve', {})).status, 409)
  assert.equal((await posts(a, slug))[0].feedback, note)
  assert.equal((await posts(gv, slug))[0].feedback, note)
  assert.deepEqual(await posts(b, slug), [])
  assert.deepEqual(await posts(guest, slug), [])
  assert.equal((await gv.call('GET', '/api/classes/' + id)).body.boards[0].waiting, 0)
  await gv.call('PUT', boardPath, { title: 'Lớp', color: 'kem', columns: [], review: false, public: true })
  const revised = await a.call('PUT', postPath, { ...story, body: 'Bài đã sửa' })
  assert.equal(revised.body.approved, false)
  assert.equal((await posts(a, slug))[0].feedback, null)
  assert.equal((await gv.call('GET', '/api/classes/' + id)).body.boards[0].waiting, 1)
  assert.equal((await gv.call('POST', postPath + '/approve', {})).status, 200)
  assert.equal((await posts(guest, slug))[0].body, 'Bài đã sửa')
  assert.equal(Object.hasOwn((await posts(guest, slug))[0], 'feedback'), false)
})

const segment = (marker, data) => { const h = Buffer.from([0xff, marker, 0, 0]); h.writeUInt16BE(data.length + 2, 2); return Buffer.concat([h, data]) }
const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8]), segment(0xe0, Buffer.from('JFIF')), segment(0xe1, Buffer.from('Exif GPS 37.5')), segment(0xfe, Buffer.from('ghi chu')),
  segment(0xc0, Buffer.from([8, 0, 20, 0, 30, 1, 1, 0x11, 0])), segment(0xda, Buffer.from([1, 1, 0, 0, 63, 0])), Buffer.from([1, 2, 3, 0xff, 0xd9]), Buffer.from('duoi la')])

test('làm sạch JPEG: bỏ EXIF, ghi chú và phần đính thêm', () => {
  const clean = cleanJpeg(jpeg)
  assert.deepEqual([clean.width, clean.height], [30, 20])
  assert.ok(clean.data.includes('JFIF'))
  for (const s of ['Exif', 'GPS', 'ghi chu', 'duoi la']) assert.ok(!clean.data.includes(s), s)
  for (const bad of [Buffer.from('<svg>'), jpeg.subarray(0, 30), Buffer.from([0xff, 0xd8, 0xff, 0xda, 0, 2])]) assert.equal(cleanJpeg(bad), null)
})

test('khách xem được nhưng không đăng, không thả tim', async () => {
  const slug = await makeBoard(await teacher(), { review: false }), guest = client()
  await (await signIn('an')).call('POST', `/api/boards/${slug}/posts`, story)
  const [post] = await posts(guest, slug)
  assert.equal(post.edit, false)
  assert.equal((await guest.call('POST', `/api/boards/${slug}/posts`, story)).status, 401)
  assert.equal((await guest.call('POST', `/api/posts/${post.id}/heart`)).status, 401)
  assert.equal((await guest.call('DELETE', '/api/posts/' + post.id)).status, 401)
})

test('học sinh không có quyền giáo viên', async () => {
  const a = await signIn('an'), slug = await makeBoard(await teacher())
  assert.equal((await a.call('GET', '/api/home')).status, 200)
  for (const [method, path] of [['POST', '/classes'], ['PUT', '/classes/1'], ['DELETE', '/classes/1'], ['POST', '/classes/1/boards'], ['POST', '/classes/1/students'], ['DELETE', '/classes/1/students/binh'], ['POST', `/boards/${slug}/copy`], ['PUT', '/boards/' + slug], ['DELETE', '/boards/' + slug], ['GET', '/students'], ['POST', '/students/binh/password'], ['DELETE', '/students/binh']])
    assert.equal((await a.call(method, '/api' + path, method === 'GET' ? undefined : {})).status, 403, method + path)
})

test('giáo viên tạo, đặt lại và xóa tài khoản học sinh, không đụng được giáo viên', async () => {
  const gv = await teacher(), id = await makeClass(gv, []), slug = await makeBoard(gv, { review: false, inClass: id }), add = `/api/classes/${id}/students`
  const { body } = await gv.call('POST', add, { names: [' Lan ', 'lan', 'an', 'hoa', ''] })
  assert.deepEqual([body.created.map(s => s.name), body.joined, body.taken], [['lan'], ['an'], ['hoa']])
  const lan = await signIn('lan', body.created[0].password)
  await lan.call('POST', `/api/boards/${slug}/posts`, story)
  assert.equal((await posts(gv, slug))[0].author, 'lan')
  const reset = (await gv.call('POST', '/api/students/lan/password')).body.created[0].password
  assert.equal((await lan.call('GET', '/api/home')).status, 401)
  await signIn('lan', reset)
  assert.equal((await gv.call('POST', '/api/students/hoa/password')).status, 404)
  assert.equal((await gv.call('DELETE', '/api/students/hoa')).status, 404)
  assert.equal((await gv.call('DELETE', '/api/students/lan')).status, 200)
  assert.equal((await client().call('POST', '/api/login', { name: 'lan', password: reset })).status, 401)
  // Tạo lại cùng tên thì không nhận được bài cũ.
  const again = await signIn('lan', (await gv.call('POST', add, { names: ['lan'] })).body.created[0].password)
  assert.deepEqual((await posts(again, slug)).map(p => p.edit), [false])
  assert.equal((await gv.call('POST', add, { names: ['a b'] })).body.error, 'e_names')
})

test('tự đổi mật khẩu', async () => {
  await setUser(app.store, 'cuong', 'hs', password)
  const c = await signIn('cuong'), other = await signIn('cuong')
  assert.equal((await c.call('POST', '/api/password', { password: 'sai', next: 'mat khau moi 2' })).body.error, 'e_old')
  assert.equal((await c.call('POST', '/api/password', { password, next: 'ngan' })).body.error, 'e_short')
  assert.equal((await c.call('POST', '/api/password', { password, next: 'mat khau moi 2' })).status, 200)
  assert.equal((await c.call('GET', '/api/home')).status, 200)
  assert.equal((await other.call('GET', '/api/home')).status, 401)
  await signIn('cuong', 'mat khau moi 2')
})

test('chỉ giáo viên tạo, sửa, xóa và liệt kê bảng', async () => {
  const slug = await makeBoard(await teacher()), guest = client()
  assert.equal((await guest.call('GET', '/api/home')).status, 401)
  assert.equal((await guest.call('POST', '/api/classes', { title: 'x' })).status, 401)
  assert.equal((await guest.call('PUT', '/api/boards/' + slug, {})).status, 401)
  assert.equal((await guest.call('DELETE', '/api/boards/' + slug)).status, 401)
  assert.equal((await guest.call('GET', '/api/boards/khong-co')).status, 404)
})

test('bài chờ duyệt chỉ người viết và giáo viên thấy, kể cả ảnh', async () => {
  const gv = await teacher(), slug = await makeBoard(gv), a = await signIn('an'), b = await signIn('binh')
  const sent = await a.call('POST', `/api/boards/${slug}/posts`, { ...story, image: jpeg.toString('base64') })
  assert.deepEqual([sent.status, sent.body.approved], [201, false])
  const [mine] = await posts(a, slug)
  assert.equal(mine.mine, true)
  assert.deepEqual(await posts(b, slug), [])
  assert.equal((await b.call('GET', mine.image.src)).status, 404)
  assert.equal((await b.call('POST', `/api/posts/${mine.id}/heart`)).status, 404)
  assert.ok(!(await a.call('GET', mine.image.src)).body.includes('Exif'))
  assert.equal((await a.call('POST', `/api/posts/${mine.id}/approve`)).status, 403)
  assert.equal((await gv.call('POST', `/api/posts/${mine.id}/approve`)).status, 200)
  assert.equal((await posts(b, slug)).length, 1)
  assert.equal((await b.call('GET', mine.image.src)).status, 200)
  assert.ok(!JSON.stringify(await posts(b, slug)).includes('author'))
})

test('sửa và xóa: chỉ bài của mình, sửa xong phải duyệt lại', async () => {
  const gv = await teacher(), slug = await makeBoard(gv), a = await signIn('an'), b = await signIn('binh')
  await a.call('POST', `/api/boards/${slug}/posts`, story)
  const { id } = (await posts(a, slug))[0]
  await gv.call('POST', `/api/posts/${id}/approve`)
  assert.equal((await b.call('PUT', '/api/posts/' + id, story)).status, 403)
  assert.equal((await b.call('DELETE', '/api/posts/' + id)).status, 403)
  assert.equal((await a.call('PUT', '/api/posts/' + id, { ...story, title: 'Mới' })).status, 200)
  assert.deepEqual(await posts(b, slug), [])
  assert.equal((await client().call('DELETE', '/api/posts/' + id)).status, 404)
  assert.equal((await gv.call('DELETE', '/api/posts/' + id)).status, 200)
})

test('tim: mỗi tài khoản một lần, bấm lại thì bỏ', async () => {
  const gv = await teacher(), slug = await makeBoard(gv, { review: false }), a = await signIn('an')
  assert.equal((await a.call('POST', `/api/boards/${slug}/posts`, story)).body.approved, true)
  const { id } = (await posts(a, slug))[0]
  await a.call('POST', `/api/posts/${id}/heart`)
  await (await signIn('binh')).call('POST', `/api/posts/${id}/heart`)
  assert.equal((await posts(a, slug))[0].hearts, 2)
  await a.call('POST', `/api/posts/${id}/heart`)
  assert.deepEqual([(await posts(a, slug))[0].hearts, (await posts(a, slug))[0].loved], [1, false])
})

test('lớp: người ngoài không xem, không đăng được bảng riêng', async () => {
  const gv = await teacher(), id = await makeClass(gv, ['an']), slug = await makeBoard(gv, { inClass: id, public: false, review: false })
  const an = await signIn('an'), binh = await signIn('binh'), guest = client()
  await an.call('POST', `/api/boards/${slug}/posts`, { ...story, image: jpeg.toString('base64') })
  const [post] = await posts(an, slug)
  assert.equal((await an.call('GET', post.image.src)).status, 200)
  for (const [who, status] of [[guest, 401], [binh, 403]]) {
    assert.equal((await who.call('GET', '/api/boards/' + slug)).status, status)
    assert.equal((await who.call('GET', `/api/boards/${slug}/live`)).status, status)
    assert.equal((await who.call('GET', '/api/classes/' + id)).status, status)
    assert.equal((await who.call('POST', `/api/boards/${slug}/posts`, story)).status, status)
    assert.equal((await who.call('GET', post.image.src)).status, 404)
    assert.equal((await who.call('GET', `/api/posts/${post.id}/comments`)).status, 404)
    assert.equal((await who.call('POST', `/api/posts/${post.id}/heart`)).status, 404)
  }
  assert.ok(!(await binh.call('GET', '/api/home')).body.classes.some(c => c.id === id))
  const mine = (await an.call('GET', '/api/home')).body.classes.find(c => c.id === id)
  assert.deepEqual(mine, { id, name: 'Lớp thử', archived: false, boards: 1 })
  // Bảng mở cho người có link: xem được, vẫn không đăng được.
  const open = await makeBoard(gv, { inClass: id })
  assert.equal((await binh.call('GET', '/api/boards/' + open)).body.class, null)
  assert.equal((await binh.call('POST', `/api/boards/${open}/posts`, story)).body.error, 'e_notMember')
  await gv.call('DELETE', `/api/classes/${id}/students/an`)
  assert.equal((await an.call('GET', '/api/boards/' + slug)).status, 403)
})

test('lưu trữ, chép bảng và xóa lớp', async () => {
  const gv = await teacher(), id = await makeClass(gv), other = await makeClass(gv, []), an = await signIn('an')
  const slug = await makeBoard(gv, { inClass: id, columns: ['A'], review: false })
  await an.call('POST', `/api/boards/${slug}/posts`, story)
  const copy = (await gv.call('POST', `/api/boards/${slug}/copy`, { class: other })).body.slug
  const { board, posts: none, class: cls } = (await gv.call('GET', '/api/boards/' + copy)).body
  assert.deepEqual([board.columns, board.public, none, cls.id], [['A'], false, [], other])
  await gv.call('PUT', '/api/classes/' + id, { name: 'Cũ', archived: true })
  assert.equal((await an.call('GET', '/api/boards/' + slug)).body.board.open, false)
  assert.equal((await an.call('POST', `/api/boards/${slug}/posts`, story)).body.error, 'e_closed')
  await gv.call('DELETE', '/api/classes/' + id)
  assert.equal((await gv.call('GET', '/api/boards/' + slug)).status, 404)
  assert.equal((await gv.call('GET', '/api/boards/' + copy)).status, 200)
  await signIn('an')
})

test('dịch: đúng quyền, dịch một lần, sửa bài thì dịch lại, có trần theo tháng', async () => {
  const gv = await teacher(), slug = await makeBoard(gv, { public: false, review: false }), a = await signIn('an'), b = await signIn('binh')
  await a.call('POST', `/api/boards/${slug}/posts`, story)
  const { id } = (await posts(a, slug))[0], url = `/api/posts/${id}/translation/`
  assert.equal((await client().call('POST', url + 'ko')).status, 404)
  assert.equal((await b.call('POST', url + 'vi')).status, 400)
  assert.equal((await b.call('POST', url + 'xx')).status, 400)
  const both = await Promise.all([a.call('POST', url + 'ko'), b.call('POST', url + 'ko')])
  for (const r of both) assert.deepEqual(r.body, { title: '[ko] ' + story.title, body: '[ko] ' + story.body })
  await b.call('POST', url + 'ko')
  assert.equal(asked.length, 1)
  await a.call('PUT', '/api/posts/' + id, { ...story, title: 'Khác' })
  assert.equal((await b.call('POST', url + 'ko')).body.title, '[ko] Khác')
  const used = () => app.store.get('SELECT chars FROM translated').chars, before = used()
  await a.call('PUT', '/api/posts/' + id, { ...story, title: 'hỏng' })
  assert.equal((await b.call('POST', url + 'ko')).body.error, 'e_tr')
  assert.equal(used(), before)
  await a.call('PUT', '/api/posts/' + id, { ...story, body: 'x'.repeat(200) })
  assert.equal((await b.call('POST', url + 'ko')).body.error, 'e_trFull')
})

test('bình luận: quyền xem, viết, xóa và giữ nguyên emoji', async () => {
  const gv = await teacher(), slug = await makeBoard(gv), a = await signIn('an'), b = await signIn('binh'), guest = client()
  await a.call('POST', `/api/boards/${slug}/posts`, story)
  const url = `/api/posts/${(await posts(a, slug))[0].id}/comments`, words = { body: 'Hay quá 👩‍🏫❤️', pen: 'Gió' }
  assert.equal((await b.call('GET', url)).status, 404)
  assert.equal((await b.call('POST', url, words)).status, 404)
  await gv.call('POST', url.replace('comments', 'approve'))
  assert.equal((await guest.call('POST', url, words)).status, 401)
  assert.equal((await b.call('POST', url, { ...words, body: ' ' })).body.error, 'e_noText')
  assert.equal((await b.call('POST', url, words)).status, 200)
  const [seen] = (await guest.call('GET', url)).body.comments
  assert.deepEqual(seen, { id: seen.id, ...words, edit: false })
  assert.equal((await gv.call('GET', url)).body.comments[0].author, 'binh')
  assert.equal((await a.call('DELETE', '/api/comments/' + seen.id)).status, 403)
  assert.equal((await posts(guest, slug))[0].comments, 1)
  assert.equal((await b.call('DELETE', '/api/comments/' + seen.id)).status, 200)
  assert.equal((await b.call('POST', url, { ...words, body: '👍' })).status, 200)
  assert.equal((await guest.call('GET', url)).body.comments[0].body, '👍')
  await gv.call('PUT', '/api/boards/' + slug, { title: 'Lớp', color: 'kem', columns: [], comments: false, public: true })
  assert.equal((await b.call('POST', url, words)).body.error, 'e_noComments')
})

test('từ chối dữ liệu xấu', async () => {
  const gv = await teacher(), slug = await makeBoard(gv, { columns: ['A', 'B'] }), c = await signIn('an')
  const cases = { e_pen: { pen: ' ' }, e_lang: { lang: 'xx' }, e_link: { link: 'javascript:alert(1)' }, e_empty: { body: '' }, e_bad: { col: 2 }, e_image: { image: 'AAAA' }, e_long: { title: 'x'.repeat(121) } }
  for (const [code, change] of Object.entries(cases)) {
    const res = await c.call('POST', `/api/boards/${slug}/posts`, { ...story, ...change })
    assert.deepEqual([res.status, res.body.error], [400, code])
  }
  assert.equal((await c.call('POST', `/api/boards/${slug}/posts`, { ...story, body: 'x'.repeat(7e6) }).catch(() => ({ status: 413 }))).status, 413)
  assert.equal((await gv.call('POST', `/api/classes/${await makeClass(gv)}/boards`, { title: 'x', color: 'kem', columns: Array(9).fill('c') })).body.error, 'e_columns')
})

test('bảng đóng thì học sinh không gửi hay sửa được', async () => {
  const gv = await teacher(), slug = await makeBoard(gv), a = await signIn('an')
  await a.call('POST', `/api/boards/${slug}/posts`, story)
  const { id } = (await posts(a, slug))[0]
  await gv.call('PUT', '/api/boards/' + slug, { title: 'Lớp', color: 'kem', columns: [], open: false })
  assert.equal((await a.call('POST', `/api/boards/${slug}/posts`, story)).status, 403)
  assert.equal((await a.call('PUT', '/api/posts/' + id, story)).status, 403)
  assert.equal((await a.call('DELETE', '/api/posts/' + id)).status, 200)
})

test('bảng mới mặc định cho bài hiện ngay, sửa xong vẫn hiện', async () => {
  const slug = await makeBoard(await teacher(), { review: undefined }), a = await signIn('an'), b = await signIn('binh')
  await a.call('POST', `/api/boards/${slug}/posts`, story)
  const [post] = await posts(b, slug)
  assert.equal(post.approved, true)
  await a.call('PUT', '/api/posts/' + post.id, { ...story, title: 'Mới' })
  assert.equal((await posts(b, slug))[0].title, 'Mới')
})

test('chặn yêu cầu từ trang khác', async () => {
  const gv = await teacher()
  assert.equal((await gv.call('POST', '/api/classes', { name: 'x' }, { origin: 'https://xau.example' })).status, 403)
})

test('báo trực tiếp khi có bài mới', async () => {
  const slug = await makeBoard(await teacher())
  const stop = new AbortController()
  const live = await fetch(`${base}/api/boards/${slug}/live`, { signal: stop.signal })
  const reader = live.body.getReader()
  await reader.read()
  await (await signIn('an')).call('POST', `/api/boards/${slug}/posts`, story)
  assert.match(new TextDecoder().decode((await reader.read()).value), /^data:/)
  stop.abort()
})

function wav(size) {
  const bytes = Buffer.alloc(size)
  bytes.write('RIFF', 0)
  bytes.writeUInt32LE(size - 8, 4)
  bytes.write('WAVEfmt ', 8)
  bytes.writeUInt32LE(16, 16)
  bytes.writeUInt16LE(1, 20)
  bytes.writeUInt16LE(1, 22)
  bytes.writeUInt32LE(8000, 24)
  bytes.writeUInt32LE(8000, 28)
  bytes.writeUInt16LE(1, 32)
  bytes.writeUInt16LE(8, 34)
  bytes.write('data', 36)
  bytes.writeUInt32LE(size - 44, 40)
  return bytes
}

function upload(bytes, name, fields = {}) {
  const form = new FormData()
  form.append('post', JSON.stringify({ ...story, body: '', ...fields }))
  form.append('media', new Blob([bytes]), name)
  return form
}

test('giáo viên lưu bốn nền riêng, bài viết và cài đặt bảng vẫn giữ nguyên', async () => {
  const c = await teacher(), a = await signIn('an')
  const slug = await makeBoard(c, { color: 'tim', title: 'Góc sáng tạo', columns: ['Ý tưởng'] })
  const path = '/api/boards/' + slug
  assert.equal((await c.call('POST', path + '/posts', story)).status, 201)
  const initial = (await c.call('GET', path)).body
  assert.equal(initial.board.color, 'tim')
  assert.equal((await a.call('PATCH', path, { color: 'spring' })).status, 403)
  assert.equal((await c.call('PATCH', path, { color: 'dem' })).status, 400)
  for (const color of ['notebook', 'spring', 'hills', 'shore']) {
    assert.equal((await c.call('PATCH', path, { color })).status, 200)
    const updated = (await c.call('GET', path)).body
    assert.deepEqual(updated.board, { ...initial.board, color })
    assert.deepEqual(updated.posts, initial.posts)
  }
  assert.equal(WORDS.vi.appName, 'Moabom')
  assert.equal(WORDS.ko.appName, '모아봄')
})

test('ảnh nền mới đọc được và tải tệp ghi âm tới 25 MB với quyền xem và range', async () => {
  const c = await teacher(), a = await signIn('an'), b = await signIn('binh')
  const slug = await makeBoard(c, { color: 'spring', public: false })
  for (const scene of ['spring', 'hills', 'shore']) assert.equal((await c.call('GET', '/' + scene + '.jpg')).status, 200)
  assert.equal((await c.call('GET', '/api/boards/' + slug)).body.board.color, 'spring')
  const target = '/api/boards/' + slug + '/posts'
  assert.equal((await a.call('POST', target, upload(Buffer.alloc(100), 'sai.wav'))).status, 400)
  assert.equal((await a.call('POST', target, upload(wav(25_000_001), 'lon.wav'))).status, 413)
  const bytes = wav(25_000_000)
  assert.equal((await a.call('POST', target, upload(bytes, 'ghi âm.wav'))).status, 201)
  const [entry] = await posts(a, slug)
  assert.equal(entry.media.name, 'ghi âm.wav')
  assert.equal((await b.call('GET', entry.media.src)).status, 404)
  await c.call('POST', '/api/posts/' + entry.id + '/approve', {})
  const segment = await b.call('GET', entry.media.src, undefined, { Range: 'bytes=0-43' })
  assert.equal(segment.status, 206)
  assert.equal(segment.headers.get('content-range'), 'bytes 0-43/25000000')
  assert.deepEqual(segment.body, bytes.subarray(0, 44))
  assert.equal((await client().call('GET', entry.media.src)).status, 404)
  assert.equal((await b.call('GET', entry.media.src, undefined, { Range: 'bytes=25000000-' })).status, 416)
  assert.equal((await a.call('PUT', '/api/posts/' + entry.id, { ...story, body: '' })).status, 200)
  assert.equal((await posts(a, slug))[0].media.name, 'ghi âm.wav')
  const header = Buffer.from([0, 0, 0, 20, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d])
  assert.equal((await a.call('PUT', '/api/posts/' + entry.id, upload(header, 'video.mp4'))).status, 200)
  assert.equal((await posts(a, slug))[0].media.type, 'video/mp4')
  assert.equal((await a.call('PUT', '/api/posts/' + entry.id, { ...story, removeMedia: true })).status, 200)
  assert.equal((await posts(a, slug))[0].media, null)
})

test('hồ sơ, thư mục, yêu thích, thùng rác và thông báo thuộc đúng tài khoản', async () => {
  const c = await teacher(), a = await signIn('an'), b = await signIn('binh')
  const slug = await makeBoard(c, { public: false })
  assert.equal((await a.call('PUT', '/api/account/profile', { name: 'Cây xanh', bio: 'Xin chào', avatar: '🌱' })).status, 200)
  assert.equal((await a.call('GET', '/api/account')).body.profile.name, 'Cây xanh')
  assert.notEqual((await b.call('GET', '/api/account')).body.profile.name, 'Cây xanh')
  const folder = (await a.call('POST', '/api/library/folders', { name: 'Bài tập' })).body.id
  const shelf = '/api/library/boards/' + slug
  await posts(a, slug)
  assert.equal((await a.call('PUT', shelf, { favorite: true, folder })).status, 200)
  assert.ok((await b.call('PUT', shelf, { folder })).status >= 400)
  const saved = (await a.call('GET', '/api/library')).body.boards.find(row => row.slug === slug)
  assert.ok(saved.seen && saved.favorite && saved.folder === folder)
  await a.call('POST', '/api/boards/' + slug + '/posts', story)
  const [entry] = await posts(c, slug)
  await c.call('POST', '/api/posts/' + entry.id + '/approve', {})
  await b.call('POST', '/api/posts/' + entry.id + '/comments', { pen: 'Tím', body: 'Xin chào!' })
  assert.ok((await a.call('GET', '/api/account/notices')).body.entries.some(row => row.slug === slug && row.kind === 'commented'))
  assert.ok(!(await b.call('GET', '/api/account/notices')).body.entries.some(row => row.slug === slug))
  await c.call('DELETE', '/api/boards/' + slug)
  assert.equal((await a.call('GET', '/api/boards/' + slug)).status, 404)
  assert.equal((await c.call('POST', shelf + '/restore', {})).status, 200)
  assert.equal((await a.call('GET', '/api/boards/' + slug)).status, 200)
})

test('lưu trữ thử cần đồng ý của người tạo, bản sao đúng và giữ quyền đọc', async () => {
  const c = await teacher(), other = await signIn('linh'), a = await signIn('an')
  const slug = await makeBoard(c, { public: false, review: false })
  const boardPath = '/api/boards/' + slug, archive = boardPath + '/archive'
  await a.call('POST', boardPath + '/posts', upload(wav(84), 'lời kể.wav'))
  const [entry] = await posts(c, slug)
  await a.call('POST', '/api/posts/' + entry.id + '/comments', { body: 'Thử đọc sau khi lưu', pen: 'Mây' })
  const old = Date.now() - 54 * 86_400_000
  app.store.run('UPDATE boards SET created = ? WHERE slug = ?', old, slug)
  app.store.run('UPDATE board_shelf SET updated = ? WHERE board = (SELECT id FROM boards WHERE slug = ?)', old, slug)
  assert.equal((await c.call('GET', '/api/account/notices')).body.reminders.find(row => row.slug === slug).days, 6)
  assert.ok(!(await other.call('GET', '/api/account/notices')).body.reminders.some(row => row.slug === slug))
  assert.equal((await c.call('GET', archive)).status, 403)
  assert.equal((await other.call('POST', archive + '/consent', { approved: true })).status, 403)
  assert.equal((await c.call('POST', archive + '/consent', { approved: true })).status, 200)
  const exported = await c.call('GET', archive)
  assert.equal(exported.status, 200)
  assert.equal((await c.call('POST', archive, { approved: true })).status, 410)
  assert.equal((await posts(c, slug)).length, 1)
  const folder = join(archiveDir, 'gv-hoa')
  mkdirSync(folder, { recursive: true })
  const snapshot = join(folder, slug + '.sqlite')
  writeFileSync(snapshot, exported.body)
  assert.equal((await c.call('POST', archive, { approved: false })).status, 403)
  assert.equal((await c.call('POST', archive, { approved: true })).status, 200)
  assert.equal(app.store.get('SELECT id FROM posts WHERE id = ?', entry.id), undefined)
  const remote = await a.call('GET', boardPath)
  assert.equal(remote.body.archive, true)
  assert.equal(remote.body.posts[0].edit, false)
  assert.equal((await a.call('GET', remote.body.posts[0].media.src)).status, 200)
  assert.equal((await client().call('GET', remote.body.posts[0].media.src)).status, 404)
  const comments = await a.call('GET', '/api/archive/' + slug + '/posts/' + entry.id + '/comments')
  assert.equal(comments.body.comments[0].pen, 'Mây')
  renameSync(snapshot, snapshot + '.offline')
  assert.deepEqual((await a.call('GET', boardPath)).body, { error: 'e_archiveMissing' })
})

test('mức nén vừa 25 MB, không dùng tiếng thấp hơn mức trình duyệt mã hóa được', () => {
  for (const seconds of [30, 60, 300, 600, 1200, 1800]) for (const scale of [1, .75]) {
    const plan = planBitrate(seconds, true, scale)
    assert.ok(plan.audio >= 32_000 && plan.video > 0)
    assert.ok((plan.audio + plan.video) * seconds / 8 < FILE_LIMIT)
  }
  assert.ok(planBitrate(60, true).side > planBitrate(1200, true).side)
  assert.equal(planBitrate(240, false).audio, 128_000)
})

test('trang đọc lại đúng gói ZIP dù dữ liệu đến từng mẩu, báo lỗi khi bị cắt giữa chừng', async () => {
  const files = [['moabom/a.txt', Buffer.from('xin chào')], ['moabom/b/c.bin', Buffer.alloc(5000, 7)], ['moabom/rong.txt', Buffer.alloc(0)]]
  const zip = Buffer.concat([...zipChunks(files)])
  const stream = bytes => new ReadableStream({ start(out) { for (let i = 0; i < bytes.length; i += 7) out.enqueue(new Uint8Array(bytes.subarray(i, i + 7))); out.close() } })
  const got = []
  for await (const [name, data] of readZip(stream(zip))) got.push([name, Buffer.from(data)])
  assert.deepEqual(got, files)
  await assert.rejects(async () => { for await (const file of readZip(stream(zip.subarray(0, 900)))) assert.ok(file) }, /e_folder/)
})

test('chụp dữ liệu để sao lưu: bản sao đọc được khi máy chủ đang chạy, không đè tệp cũ', async () => {
  const target = join(dir, 'sao-luu.sqlite')
  assert.ok(await snapshot(dir, target) > 0)
  assert.equal(statSync(target).mode & 0o777, 0o600)
  const copy = new DatabaseSync(target, { readOnly: true })
  assert.equal(copy.prepare("SELECT role FROM users WHERE name = 'hoa'").get().role, 'gv')
  assert.equal(copy.prepare('PRAGMA user_version').get().user_version, 1)
  copy.close()
  await assert.rejects(snapshot(dir, target))
  await assert.rejects(snapshot(join(dir, 'khong-co'), join(dir, 'khac.sqlite')))
})

test('gói ZIP mở được, đủ tệp, đúng mã kiểm tra và không lộ tên tài khoản', async () => {
  const c = await teacher(), a = await signIn('an'), other = await signIn('linh')
  const slug = await makeBoard(c, { public: false, review: false, title: 'Mùa đông: 1/2 ❄️', columns: ['Ý tưởng'] })
  const path = '/api/boards/' + slug, zip = path + '/archive/zip'
  const form = upload(wav(84), 'Nguyen Van An.wav', { title: '=1+1 <script>' })
  assert.equal((await a.call('POST', path + '/posts', form)).status, 201)
  const [entry] = await posts(c, slug)
  await a.call('POST', '/api/posts/' + entry.id + '/comments', { body: 'Hay <b>quá</b>', pen: 'Mây' })
  assert.equal((await c.call('GET', zip)).status, 403)
  await c.call('POST', path + '/archive/consent', { approved: true })
  assert.equal((await other.call('GET', zip)).status, 403)
  assert.equal((await a.call('GET', zip)).status, 403)
  const got = await c.call('GET', zip + '?lang=vi')
  assert.equal(got.status, 200)
  const files = unzip(got.body), names = [...files.keys()]
  assert.ok(!names.some(name => /[\\:*?"<>|❄\ufe0f]/u.test(name)))
  const find = end => files.get(names.find(name => name.endsWith(end)))
  assert.deepEqual(find('ghi-am-1.wav'), wav(84))
  const page = find('Xem bảng.html').toString()
  assert.ok(page.includes('&#60;script&#62;') && !/<script|<b>/.test(page))
  assert.ok(find('Danh sách bài.csv').toString().includes(`"'=1+1 <script>"`))
  const home = names.find(name => name.endsWith('Xem bảng.html')).slice(0, -'Xem bảng.html'.length)
  const sums = find('kiem-tra.sha256').toString().trim().split('\n').map(line => line.split('  '))
  assert.equal(sums.length, files.size - 2)
  for (const [hash, name] of sums) assert.equal(createHash('sha256').update(files.get(home + name)).digest('hex'), hash)
  const data = JSON.parse(find('bang.json'))
  assert.equal(data.posts[0].comments[0].pen, 'Mây')
  assert.ok(!('author' in data.posts[0]) && !JSON.stringify(data).includes('Nguyen Van An'))
  assert.equal(app.store.get('SELECT export_hash AS h FROM board_shelf WHERE board = (SELECT id FROM boards WHERE slug = ?)', slug).h, null)
})

test('đăng xuất, đổi mật khẩu và khóa khi sai nhiều lần', async () => {
  const gv = await teacher(), old = { ...gv.jar }
  await gv.call('POST', '/api/logout')
  Object.assign(gv.jar, old)
  assert.equal((await gv.call('GET', '/api/home')).status, 401)
  const other = await teacher()
  await setUser(app.store, 'hoa', 'gv', password)
  assert.equal((await other.call('GET', '/api/home')).status, 401)
  const codes = (await Promise.all(Array.from({ length: 10 }, () => client().call('POST', '/api/login', { name: 'hoa', password: 'sai' })))).map(r => r.status)
  assert.equal(codes.filter(c => c === 401).length, 8)
  assert.equal((await client().call('POST', '/api/login', { name: 'hoa', password })).status, 429)
})
