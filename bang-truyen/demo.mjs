// Dữ liệu chỉ dùng để xem thử trên máy này.
import { spawn } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApp } from './server.mjs'
import { easyPassword, setUser } from './store.mjs'

const dir = mkdtempSync(join(tmpdir(), 'bang-truyen-'))
const demo = { board: 'goc-sang-tao', users: { gv: 'giaovien-mau', hs: 'hocsinh-mau' } }
const { server, store } = createApp({ dataDir: dir, demo })
for (const [role, name] of Object.entries(demo.users)) await setUser(store, name, role, easyPassword())

const now = Date.now()
const classNames = ['Lớp 9B', 'Lớp 10A2', 'Lớp 10A1']
const [b9, a2, a1] = classNames.map(name => store.run('INSERT INTO classes (name, created) VALUES (?, ?)', name, now).lastInsertRowid)
store.run('INSERT INTO members VALUES (?, ?), (?, ?)', a1, demo.users.hs, b9, demo.users.hs)

const addBoard = 'INSERT INTO boards (class, public, slug, title, about, color, columns, review, open, comments, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?)'
store.run(addBoard, b9, 0, 'du-an-doc-sach', 'Dự án đọc sách', 'Chia sẻ một cuốn sách và lý do em chọn nó.', 'la', '[]', 1, now)
store.run(addBoard, a2, 0, 'mon-an-nha-em', 'Món ăn nhà em', 'Giới thiệu một món ăn và câu chuyện phía sau.', 'hong', '["Bữa sáng","Ngày Tết","Món em tự nấu"]', 1, now)
store.run(addBoard, a1, 0, 'cau-hoi-tuan-nay', 'Câu hỏi tuần này', 'Đăng câu hỏi em muốn cả lớp cùng giải đáp.', 'suong', '[]', 1, now)
const { lastInsertRowid: board } = store.run(addBoard, a1, 1, demo.board, 'Góc sáng tạo', 'Đăng một ý tưởng, kể một câu chuyện hoặc chia sẻ bài làm em muốn các bạn đọc.', 'tim', '["Ý tưởng","Câu chuyện","Bài làm"]', 1, now)
store.run('INSERT INTO board_shelf (board, creator) SELECT id, ? FROM boards', demo.users.gv)
for (const user of Object.values(demo.users)) store.run('INSERT INTO board_visits (user, board, seen) VALUES (?, ?, ?)', user, board, now)
const samples = [
  ['Một cuốn sổ cho những ý tưởng nhỏ', 'Mỗi bạn ghi lại một điều thú vị mình quan sát được trong tuần. Thứ Sáu, chúng ta chọn một ý tưởng để làm cùng nhau.', 'Mây Nhỏ', 'vi', 0, 1, 0],
  ['우리 집 냄새', '우리 집은 된장국 냄새로 아침을 깨운다. 할머니는 그 냄새가 배 타고 멀리까지 간다고 하셨다.', '민들레', 'ko', 1, 1, 1],
  ['A poster for our school garden', 'I drew a plan for a small garden with herbs, flowers and a spot for our class to sit and read.', 'Sparrow', 'en', 2, 1, 2],
  ['Góc đọc sách trong lớp', 'Em muốn mỗi tuần có một bạn chọn truyện hay để chia sẻ cùng lớp. Mình có thể bắt đầu từ những cuốn đang có.', 'Hạt Mưa', 'vi', 3, 1, 0],
  ['Con mèo đợi trăng', 'Mỗi tối, con mèo mướp lại trèo lên mái ngói và đợi trăng. Nó tin rằng trăng là một chiếc bát sữa.', 'Sao Nhỏ', 'vi', 0, 1, 1],
  ['Cây lớn lên thế nào?', 'Em vẽ lại các giai đoạn từ khi hạt nảy mầm đến khi có hai chiếc lá đầu tiên.', 'Lá Xanh', 'vi', 5, 1, 2],
  ['Ý tưởng cho giờ sinh hoạt', 'Em muốn thử một hoạt động kể chuyện bằng ba bức ảnh.', 'Học Trò', 'vi', 0, 0, 0]
]
for (const [title, body, pen, lang, paper, approved, col] of samples)
  store.run('INSERT INTO posts (board, title, body, pen, lang, link, paper, col, approved, author, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    board, title, body, pen, lang, '', paper, col, approved, approved ? null : demo.users.hs, now)

store.run('UPDATE posts SET pinned = 1 WHERE board = ? AND title = ?', board, samples[0][0])
store.run('INSERT INTO comments (post, body, pen, created) VALUES (?, ?, ?, ?)', 1, 'Mình sẽ thử ghi lại ý tưởng sau giờ học!', 'Sparrow', now)
store.run('INSERT INTO hearts (post, user) VALUES (?, ?), (?, ?)', 1, demo.users.gv, 1, demo.users.hs)

function stop() {
  server.close()
  server.closeAllConnections()
}
server.once('close', () => rmSync(dir, { recursive: true, force: true }))
process.once('SIGINT', stop)
process.once('SIGTERM', stop)
server.on('error', err => {
  console.error(err.code === 'EADDRINUSE' ? 'Cổng đang bận. Thử: PORT=3001 npm run demo' : err.message)
  stop()
  process.exitCode = 1
})
server.listen(+(process.env.PORT ?? 3000), '127.0.0.1', () => {
  const url = `http://127.0.0.1:${server.address().port}`
  console.log(`Moabom đang chạy tại ${url}. Chọn vai học sinh hoặc giáo viên trên trang đầu.`)
  if (process.platform === 'darwin' && !process.env.NO_OPEN) spawn('open', [url], { stdio: 'ignore' }).on('error', () => {})
})
