// Xem thử ngay: npm run demo. Dữ liệu nằm ở thư mục tạm và mất khi tắt.
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApp, translateOptions } from './server.mjs'
import { easyPassword, newToken, setUser } from './store.mjs'

const dir = mkdtempSync(join(tmpdir(), 'bang-truyen-'))
const { server, store } = createApp({ dataDir: dir, ...translateOptions() })
const accounts = [['giaovien', 'gv', easyPassword()], ['hocsinh', 'hs', easyPassword()]]
for (const [name, role, password] of accounts) await setUser(store, name, role, password)

const now = Date.now()
const [a1, a2] = ['Lớp 10A1', 'Lớp 10A2'].map(name => store.run('INSERT INTO classes (name, created) VALUES (?, ?)', name, now).lastInsertRowid)
store.run('INSERT INTO members VALUES (?, ?)', a1, 'hocsinh')
const slug = newToken(9)
const addBoard = 'INSERT INTO boards (class, public, slug, title, about, color, columns, review, open, comments, created) VALUES (?, ?, ?, ?, ?, ?, ?, 0, 1, 1, ?)'
store.run(addBoard, a2, 0, newToken(9), 'Món ăn nhà em', '', 'hong', '["Bữa sáng","Ngày Tết","Món em tự nấu"]', now)
const { lastInsertRowid: board } = store.run(addBoard, a1, 1, slug, 'Nhà là nơi nào?', 'Kể một chuyện về nơi em gọi là nhà, bằng thứ tiếng em thích nhất.\n여러분에게 집은 어디인가요?', 'kem', '[]', now)
const samples = [
  ['Con mèo trên mái', 'Mỗi tối, con mèo mướp nhà bên lại trèo lên mái ngói và đợi trăng. Nó tin rằng trăng là một chiếc bát sữa.\n\nMột hôm trời mưa, trăng không đến. Sáng ra, có ai đặt một bát sữa thật bên cửa.', 'Mây Nhỏ', 'vi', 0, 1],
  ['우리 집 냄새', '우리 집은 된장국 냄새로 아침을 깨운다. 할머니는 그 냄새가 배 타고 멀리까지 간다고 하셨다.', '민들레', 'ko', 1, 1],
  ['The last bus', 'The last bus only stopped for people who had forgotten where they were going. I had been waiting for it since I was seven.', 'Sparrow', 'en', 2, 1],
  ['Снег в июле', 'В тот год снег выпал в июле, и бабушка сказала, что это не ошибка, а письмо.', 'Лиса', 'ru', 3, 1],
  ['Салхины дуу', 'Талд салхи хэзээ ч ганцаараа явдаггүй. Тэр үргэлж хэн нэгний дууг авчирдаг.', 'Морь', 'mn', 4, 1],
  ['Qovun hidi', 'Yozda butun hovli qovun hidiga toʻlardi. Bobom eng shirinini har doim qoʻshnilarga berardi.', 'Yulduz', 'uz', 5, 1],
  ['Chiếc xe đạp của ông', 'Chiếc xe đạp của ông kêu lạch cạch mỗi khi qua cầu. Ông bảo nó đang chào dòng sông.', 'Hạt Mưa', 'vi', 2, 1]
]
for (const [title, body, pen, lang, paper, approved] of samples)
  store.run('INSERT INTO posts (board, title, body, pen, lang, link, paper, col, approved, created) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)',
    board, title, body, pen, lang, '', paper, approved, now)

store.run('INSERT INTO comments (post, body, pen, created) VALUES (?, ?, ?, ?)', 1, 'Mình thích bát sữa ở cuối truyện!', 'Sparrow', now)

const stop = () => { server.close(); server.closeAllConnections(); setTimeout(() => { rmSync(dir, { recursive: true, force: true }); process.exit() }, 100) }
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
server.on('error', err => {
  console.error(err.code === 'EADDRINUSE' ? 'Cổng đang bận. Thử: PORT=3001 npm run demo' : err.message)
  rmSync(dir, { recursive: true, force: true })
  process.exit(1)
})
server.listen(+(process.env.PORT ?? 3000), '127.0.0.1', () => {
  const url = `http://localhost:${server.address().port}`
  console.log(`
  Bảng mẫu:    ${url}/b/${slug}
  Đăng nhập:   ${url}

  Giáo viên:   ${accounts[0][0]}   mật khẩu: ${accounts[0][2]}
  Học sinh:    ${accounts[1][0]}    mật khẩu: ${accounts[1][2]}

  Đây là bản xem thử, tắt là mất dữ liệu. Bấm Control+C để tắt.
`)
  if (process.platform === 'darwin' && !process.env.NO_OPEN) spawn('open', [`${url}/b/${slug}`], { stdio: 'ignore' }).on('error', () => {})
})
