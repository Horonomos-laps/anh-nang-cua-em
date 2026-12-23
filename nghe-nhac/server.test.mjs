import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { setUser } from './auth.mjs'
import { createApp, parseRange } from './server.mjs'

const dir = mkdtempSync(join(tmpdir(), 'nghe-nhac-'))
const dataDir = join(dir, 'data'), musicDir = join(dir, 'music')
const users = join(dataDir, 'users.json')
const password = 'mat khau thu 1'
let app, base, code

before(async () => {
  mkdirSync(join(musicDir, 'album'), { recursive: true })
  writeFileSync(join(musicDir, 'album', 'Ca Sĩ - Bài Một.mp3'), '0123456789')
  writeFileSync(join(musicDir, 'ghi-chu.txt'), 'bi mat')
  app = createApp({ dataDir, musicDir, maxUpload: 100 })
  code = (await setUser(users, 'Anh', password)).code
  await setUser(users, 'ban', password)
  await new Promise(done => app.listen(0, '127.0.0.1', done))
  base = `http://127.0.0.1:${app.address().port}`
})
after(() => { app.closeAllConnections(); app.close(); rmSync(dir, { recursive: true }) })

const call = (path, { headers, ...options } = {}) =>
  fetch(base + path, { redirect: 'manual', ...options, headers: { origin: base, ...headers } })
const login = (name, pass, headers) =>
  call('/login', { method: 'POST', body: new URLSearchParams({ name, password: pass }), headers })
const signIn = async () => (await login('anh', password)).headers.get('set-cookie').split(';')[0]
const tracks = async cookie => (await (await call('/api/tracks', { headers: { cookie } })).json()).tracks

test('chưa đăng nhập thì không xem hay nghe được gì', async () => {
  assert.equal((await call('/')).headers.get('location'), '/login')
  assert.equal((await call('/api/tracks')).status, 401)
  const [track] = await tracks(await signIn())
  assert.equal((await call('/api/audio/' + track.id)).status, 401)
  assert.equal((await call('/api/tracks?name=a.mp3', { method: 'POST', body: 'x' })).status, 401)
})

test('đăng nhập đúng, cookie HttpOnly, đăng xuất thì phiên mất hiệu lực', async () => {
  const res = await login('ANH', password)
  assert.equal(res.status, 303)
  assert.match(res.headers.get('set-cookie'), /HttpOnly; SameSite=Lax/)
  const cookie = res.headers.get('set-cookie').split(';')[0]
  assert.equal((await call('/', { headers: { cookie } })).status, 200)
  await call('/logout', { method: 'POST', headers: { cookie } })
  assert.equal((await call('/api/tracks', { headers: { cookie } })).status, 401)
})

test('sai mật khẩu, tên lạ và tên đặc biệt đều bị từ chối', async () => {
  for (const name of ['anh', 'nguoi-la', '__proto__', 'constructor'])
    assert.equal((await login(name, 'sai mat khau')).status, 401)
  await signIn()
})

test('chặn yêu cầu từ trang khác', async () => {
  assert.equal((await login('anh', password, { origin: 'https://xau.example' })).status, 403)
  assert.equal((await login('anh', password, { 'sec-fetch-site': 'cross-site' })).status, 403)
})

test('danh sách chỉ có nhạc, tách ca sĩ, không lộ đường dẫn', async () => {
  const list = await tracks(await signIn())
  const track = list.find(t => t.title === 'Bài Một')
  assert.equal(track.artist, 'Ca Sĩ')
  assert.deepEqual(Object.keys(track).sort(), ['artist', 'id', 'title'])
  assert.ok(!list.some(t => t.title === 'ghi-chu'))
})

test('tua bằng Range', async () => {
  const cookie = await signIn()
  const url = '/api/audio/' + (await tracks(cookie)).find(t => t.title === 'Bài Một').id
  const part = await call(url, { headers: { cookie, range: 'bytes=2-4' } })
  assert.equal(part.status, 206)
  assert.equal(part.headers.get('content-range'), 'bytes 2-4/10')
  assert.equal(await part.text(), '234')
  assert.equal((await call(url, { headers: { cookie, range: 'bytes=99-' } })).status, 416)
  assert.deepEqual(parseRange('bytes=-3', 10), { start: 7, end: 9 })
  assert.equal(parseRange('bytes=5-2', 10), null)
})

test('tải lên: không ghi đè, không thoát thư mục, không để lại tệp dở', async () => {
  const cookie = await signIn()
  const send = (name, body) => call('/api/tracks?name=' + encodeURIComponent(name), { method: 'POST', body, headers: { cookie } })
  assert.equal((await send('../../thoat.mp3', 'abc')).status, 201)
  assert.equal((await send('../../thoat.mp3', 'khac')).status, 409)
  assert.equal((await send('trang.html', 'abc')).status, 415)
  assert.equal((await send('rong.mp3', '')).status, 400)
  assert.equal((await send('to.mp3', 'x'.repeat(101))).status, 413)
  assert.deepEqual(readdirSync(dir).sort(), ['data', 'music'])
  assert.deepEqual(readdirSync(musicDir).sort(), ['_.._thoat.mp3', 'album', 'ghi-chu.txt'])
})

test('đổi mật khẩu đăng xuất phiên cũ', async () => {
  const cookie = await signIn()
  await setUser(users, 'anh', password)
  assert.equal((await call('/api/tracks', { headers: { cookie } })).status, 401)
})

const post = (path, fields, cookie = '') => call(path, { method: 'POST', body: new URLSearchParams(fields), headers: { cookie } })

test('khôi phục bằng mã dùng một lần', async () => {
  code = (await setUser(users, 'anh', password)).code
  const old = await signIn()
  const fields = { name: 'anh', code, password: 'mat khau thu 2', again: 'mat khau thu 2' }
  assert.equal((await post('/recover', { ...fields, code: 'SAI' })).status, 401)
  assert.equal((await post('/recover', { ...fields, password: 'ngan', again: 'ngan' })).status, 400)
  const res = await post('/recover', { ...fields, code: code.toLowerCase() })
  assert.equal(res.status, 200)
  assert.match(await res.text(), /([2-9A-Z]{4}-){4}[2-9A-Z]{4}/)
  assert.equal((await call('/api/tracks', { headers: { cookie: old } })).status, 401)
  assert.equal((await login('anh', 'mat khau thu 2')).status, 303)
  assert.equal((await post('/recover', fields)).status, 401)
  await setUser(users, 'anh', password)
})

test('đổi mật khẩu trên trang cần mật khẩu hiện tại', async () => {
  const cookie = await signIn()
  const fields = { password: 'mat khau thu 3', again: 'mat khau thu 3' }
  assert.equal((await post('/account/password', { ...fields, current: 'sai' }, cookie)).status, 401)
  const res = await post('/account/password', { ...fields, current: password }, cookie)
  assert.equal(res.status, 200)
  assert.equal((await call('/api/tracks', { headers: { cookie } })).status, 401)
  assert.equal((await call('/api/tracks', { headers: { cookie: res.headers.get('set-cookie').split(';')[0] } })).status, 200)
  await setUser(users, 'anh', password)
})

test('hỗ trợ: ai cũng gửi được, chỉ chủ trang đọc được, nội dung được mã hóa HTML', async () => {
  assert.equal((await post('/support', { contact: '', message: 'x' })).status, 400)
  assert.equal((await post('/support', { contact: 'a@b.c', message: '<script>x</script> $&' })).status, 200)
  const guest = (await login('ban', password)).headers.get('set-cookie').split(';')[0]
  assert.equal((await call('/inbox', { headers: { cookie: guest } })).status, 404)
  const cookie = await signIn()
  const html = await (await call('/inbox', { headers: { cookie } })).text()
  assert.ok(html.includes('&lt;script&gt;x&lt;/script&gt; $&amp;'))
  const id = /name="id" value="([^"]+)"/.exec(html)[1]
  await post('/inbox', { id }, cookie)
  assert.ok(!(await (await call('/inbox', { headers: { cookie } })).text()).includes('a@b.c'))
})

test('khóa sau nhiều lần sai, kể cả gửi cùng lúc', async () => {
  const codes = (await Promise.all(Array.from({ length: 12 }, () => login('anh', 'sai')))).map(r => r.status)
  assert.equal(codes.filter(c => c === 401).length, 8)
  assert.equal((await login('anh', password)).status, 429)
})
