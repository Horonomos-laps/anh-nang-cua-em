import { createHash } from 'node:crypto'
import { extname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { bundlePage } from './bundle-page.mjs'
import { zipChunks } from './zip.mjs'

const LABELS = {
  vi: {
    root: 'moabom', readme: 'ĐỌC TÔI.txt', page: 'Xem bảng.html', list: 'Danh sách bài.csv', posts: 'Bài',
    text: 'bai.txt', comments: 'binh-luan.txt', image: 'anh-1', video: 'video-1', audio: 'ghi-am-1', data: '_du-lieu', sums: 'kiem-tra.sha256', json: 'bang.json',
    head: ['STT', 'Bút danh', 'Tên bài', 'Ngày đăng', 'Số tim', 'Số bình luận', 'Tệp'], untitled: 'Không có tên', remarks: 'Bình luận', link: 'Liên kết',
    about: 'Thư mục này là bản lưu một bảng học tập của lớp. Xin đừng xóa.\n\nMở "Xem bảng.html" để xem lại bảng, không cần mạng. Muốn có bản PDF, mở trang đó rồi chọn In, Lưu thành PDF.\n"Danh sách bài.csv" mở bằng Excel.\nThư mục "Bài" có riêng từng bài của học sinh, chỉ ghi bút danh.\nThư mục "_du-lieu" dành cho máy, dùng để kiểm tra tệp hỏng hay thiếu.\n\nGiải nén toàn bộ gói trước khi mở. Nếu lỡ xóa, hãy tìm trong thùng rác của máy hoặc của Drive.\n'
  },
  ko: {
    root: 'moabom', readme: '읽어 주세요.txt', page: '게시판 보기.html', list: '글 목록.csv', posts: '글',
    text: '글.txt', comments: '댓글.txt', image: '사진-1', video: '영상-1', audio: '녹음-1', data: '_data', sums: 'check.sha256', json: 'board.json',
    head: ['번호', '필명', '제목', '작성일', '좋아요', '댓글 수', '파일'], untitled: '제목 없음', remarks: '댓글', link: '링크',
    about: '이 폴더는 학급 게시판의 보관 사본입니다. 삭제하지 마세요.\n\n"게시판 보기.html"을 열면 인터넷 없이 게시판을 볼 수 있습니다. PDF가 필요하면 그 페이지에서 인쇄를 누르고 PDF로 저장하세요.\n"글 목록.csv"는 Excel로 열 수 있습니다.\n"글" 폴더에는 학생 글이 하나씩 들어 있으며 필명만 표시됩니다.\n"_data" 폴더는 파일이 손상되거나 빠졌는지 확인하는 용도입니다.\n\n열기 전에 압축을 모두 풀어 주세요. 실수로 삭제했다면 컴퓨터나 드라이브의 휴지통을 확인하세요.\n'
  },
  en: {
    root: 'moabom', readme: 'READ ME.txt', page: 'View board.html', list: 'Post list.csv', posts: 'Posts',
    text: 'post.txt', comments: 'comments.txt', image: 'image-1', video: 'video-1', audio: 'audio-1', data: '_data', sums: 'check.sha256', json: 'board.json',
    head: ['No.', 'Pen name', 'Title', 'Posted', 'Likes', 'Comments', 'File'], untitled: 'Untitled', remarks: 'Comments', link: 'Link',
    about: 'This folder is an archive copy of a class board. Please do not delete it.\n\nOpen "View board.html" to see the board without internet access. For a PDF, open that page, choose Print, then Save as PDF.\n"Post list.csv" opens in Excel.\nThe "Posts" folder has one folder per student post, with pen names only.\nThe "_data" folder is for software, to check for damaged or missing files.\n\nExtract the whole package before opening it. If you delete it by mistake, check the trash on your computer or Drive.\n'
  }
}

const clock = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul', dateStyle: 'short', timeStyle: 'short' })
const when = ms => clock.format(ms)

// Chỉ giữ chữ, dấu, số và vài ký hiệu mở được trên cả Windows, Mac và Drive.
export function safeName(text, max, fallback) {
  const clean = [...text.normalize('NFC').replace(/[\ufe00-\ufe0f]/g, '').replace(/[^\p{L}\p{M}\p{N} ._()-]/gu, ' ').replace(/\s+/g, ' ').trim()]
    .slice(0, max).join('').replace(/^[. ]+|[. ]+$/g, '')
  return clean || fallback
}

// Ô bắt đầu bằng = + - @ có thể bị Excel hiểu là công thức.
export function csvCell(value) {
  const text = String(value)
  return '"' + (/^[=+\-@\t\r]/.test(text) ? "'" + text : text).replaceAll('"', '""') + '"'
}

function readPosts(db, label) {
  const comments = db.prepare('SELECT pen, body, created FROM comments WHERE post = ? ORDER BY id')
  return db.prepare(`SELECT p.*, i.post AS image, i.width, i.height, m.name AS media, m.type,
      (SELECT count(*) FROM hearts h WHERE h.post = p.id) AS hearts
    FROM posts p LEFT JOIN images i ON i.post = p.id LEFT JOIN media m ON m.post = p.id
    WHERE p.approved ORDER BY p.created, p.id`).all().map((p, index) => {
    const number = String(index + 1).padStart(3, '0')
    const folder = [label.posts, `${number} · ${safeName(p.pen, 20, '-')} · ${safeName(p.title, 40, label.untitled)}`].join('/')
    const kind = p.type?.startsWith('video/') ? 'video' : 'audio'
    return {
      ...p, number, folder, when: when(p.created),
      comments: comments.all(p.id).map(c => ({ ...c, when: when(c.created) })),
      imagePath: p.image ? `${folder}/${label.image}.jpg` : null,
      mediaPath: p.media ? `${folder}/${label[kind]}${extname(p.media).toLowerCase()}` : null, kind
    }
  })
}

function boardJson(board, posts) {
  const { title, about, color, columns, review, open, comments, public: shown } = board
  return JSON.stringify({
    version: 1, className: board.className,
    board: { title, about, color, columns, review: !!review, open: !!open, comments: !!comments, public: !!shown },
    posts: posts.map(p => ({
      number: p.number, title: p.title, body: p.body, pen: p.pen, lang: p.lang, link: p.link, paper: p.paper, column: p.col,
      pinned: !!p.pinned, created: new Date(p.created).toISOString(), hearts: p.hearts,
      image: p.imagePath && { path: p.imagePath, width: p.width, height: p.height },
      media: p.mediaPath && { path: p.mediaPath, type: p.type },
      comments: p.comments.map(c => ({ pen: c.pen, body: c.body, created: new Date(c.created).toISOString() }))
    }))
  }, null, 2)
}

function postList(posts, label) {
  const rows = posts.map(p => [p.number, p.pen, p.title, p.when, p.hearts, p.comments.length,
    [p.imagePath, p.mediaPath].filter(Boolean).map(path => path.split('/').at(-1)).join(', ')])
  return '\ufeff' + [label.head, ...rows].map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n'
}

function* postFiles(db, posts, label) {
  const image = db.prepare('SELECT data FROM images WHERE post = ?'), media = db.prepare('SELECT data FROM media WHERE post = ?')
  for (const p of posts) {
    const link = p.link ? `\n\n${label.link}: ${p.link}` : ''
    yield [`${p.folder}/${label.text}`, `${p.title || label.untitled}\n${p.pen} · ${p.when}\n\n${p.body}${link}\n`]
    if (p.imagePath) yield [p.imagePath, image.get(p.id).data]
    if (p.mediaPath) yield [p.mediaPath, media.get(p.id).data]
    if (p.comments.length) yield [`${p.folder}/${label.comments}`, p.comments.map(c => `${c.pen} · ${c.when}\n${c.body}\n`).join('\n')]
  }
}

function* boardFiles(db, board, lang) {
  const label = LABELS[lang] ?? LABELS.en, posts = readPosts(db, label)
  const times = posts.map(p => p.created), months = [Math.min(board.created, ...times), Math.max(board.created, ...times)].map(ms => when(ms).slice(0, 7))
  const home = [label.root, safeName(board.className, 40, '-'), `${months.join(' → ')} · ${safeName(board.title, 50, label.untitled)}`].join('/') + '/'
  const sums = []
  const pack = (path, content) => {
    const data = Buffer.from(content)
    sums.push(createHash('sha256').update(data).digest('hex') + '  ' + path)
    return [home + path, data]
  }
  yield [label.root + '/' + label.readme, Buffer.from('\ufeff' + label.about)]
  yield pack(label.page, bundlePage(board, posts, label, lang))
  yield pack(label.list, postList(posts, label))
  for (const [path, content] of postFiles(db, posts, label)) yield pack(path, content)
  yield pack(`${label.data}/${label.json}`, boardJson(board, posts))
  yield [`${home}${label.data}/${label.sums}`, Buffer.from(sums.join('\n') + '\n')]
}

// Đọc từ bản sao SQLite của bảng, nên bảng đang mở hay đã lưu trữ đều dùng chung một cách.
export function* bundleChunks(path, board, lang) {
  const db = new DatabaseSync(path, { readOnly: true })
  try {
    db.exec('PRAGMA trusted_schema = OFF')
    if (db.prepare('SELECT slug FROM archive_meta').get()?.slug !== board.slug) throw Error('Bản sao không thuộc bảng này')
    yield* zipChunks(boardFiles(db, board, lang))
  } finally { db.close() }
}
