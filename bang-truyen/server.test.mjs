import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { cleanJpeg } from './jpeg.mjs'
import { createApp } from './server.mjs'
import { setUser } from './store.mjs'

const dir = mkdtempSync(join(tmpdir(), 'bang-'))
const password = 'mat khau thu 1'
let app, base
const asked = []
const fakeTranslate = async (texts, from, to) => {
  asked.push([from, to])
  await new Promise(done => setTimeout(done, 20))
  if (texts.includes('hỏng')) throw Error('giả vờ hỏng')
  return texts.map(text => `[${to}] ${text}`)
}
before(async () => {
  app = createApp({ dataDir: dir, postsPer10Min: 100, translate: fakeTranslate, translateMonthly: 200 })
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

// Mỗi client giữ cookie riêng, như một trình duyệt.
function client() {
  const jar = {}
  const call = async (method, path, body, headers = {}) => {
    const res = await fetch(base + path, {
      method, body: body && JSON.stringify(body),
      headers: { origin: base, cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '), ...headers }
    })
    for (const line of res.headers.getSetCookie()) { const [k, v] = line.split(';')[0].split('='); jar[k] = v }
    const type = res.headers.get('content-type') ?? ''
    return { status: res.status, body: type.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer()) }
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

test('bình luận: ai thấy, ai viết, ai xóa', async () => {
  const gv = await teacher(), slug = await makeBoard(gv), a = await signIn('an'), b = await signIn('binh'), guest = client()
  await a.call('POST', `/api/boards/${slug}/posts`, story)
  const url = `/api/posts/${(await posts(a, slug))[0].id}/comments`, words = { body: 'Hay quá', pen: 'Gió' }
  assert.equal((await b.call('GET', url)).status, 404)
  assert.equal((await b.call('POST', url, words)).status, 404)
  await gv.call('POST', url.replace('comments', 'approve'))
  assert.equal((await guest.call('POST', url, words)).status, 401)
  assert.equal((await b.call('POST', url, { ...words, body: ' ' })).body.error, 'e_noText')
  assert.equal((await b.call('POST', url, words)).status, 200)
  const [seen] = (await guest.call('GET', url)).body.comments
  assert.deepEqual(seen, { id: seen.id, body: 'Hay quá', pen: 'Gió', edit: false })
  assert.equal((await gv.call('GET', url)).body.comments[0].author, 'binh')
  assert.equal((await a.call('DELETE', '/api/comments/' + seen.id)).status, 403)
  assert.equal((await posts(guest, slug))[0].comments, 1)
  assert.equal((await b.call('DELETE', '/api/comments/' + seen.id)).status, 200)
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
