import { ARCHIVE_AGE, ARCHIVE_WARNING, DAY } from './archive.mjs'

export const NOTICE_KINDS = { approved: 1, returned: 1, commented: 2, reacted: 4, review: 8 }
const DEFAULT_NOTICES = 15

export function profileOf(store, user) {
  const profile = store.get('SELECT name, bio, avatar, notices FROM profiles WHERE user = ?', user.name)
  return profile ?? { name: '', bio: '', avatar: '', notices: DEFAULT_NOTICES }
}

export function publicAccount(store, user) {
  if (!user) return null
  const { name, avatar } = profileOf(store, user)
  return { ...user, displayName: name, avatar }
}

export function notify(store, post, kind, actor) {
  const recipients = kind === 'review' ? "u.role = 'gv'" : 'u.name = p.author'
  store.run(`INSERT OR IGNORE INTO notices (user, post, kind, actor, created)
    SELECT u.name, p.id, ?, ?, ? FROM users u LEFT JOIN profiles a ON a.user = u.name JOIN posts p ON p.id = ?
    WHERE ${recipients} AND u.name <> ? AND (coalesce(a.notices, ?) & ?) != 0`,
  kind, actor, Date.now(), post, actor, DEFAULT_NOTICES, NOTICE_KINDS[kind])
}

export function accountActivity(store, user) {
  return store.get(`SELECT
    (SELECT count(*) FROM members WHERE user = ?) AS classes,
    (SELECT count(*) FROM posts p JOIN live_boards b ON b.id = p.board WHERE p.author = ? AND p.approved) AS posts,
    (SELECT count(*) FROM comments c JOIN posts p ON p.id = c.post JOIN live_boards b ON b.id = p.board
      WHERE c.author = ? AND p.approved) AS comments,
    (SELECT count(*) FROM hearts h JOIN posts p ON p.id = h.post JOIN live_boards b ON b.id = p.board
      WHERE h.user = ? AND p.approved) AS reactions`, user.name, user.name, user.name, user.name)
}

export function accountNotices(store, user) {
  return store.all(`SELECT n.id, n.kind, n.read, n.created, b.slug, b.title AS boardTitle, p.title
    FROM notices n JOIN posts p ON p.id = n.post JOIN live_boards b ON b.id = p.board
    WHERE n.user = ? AND (? OR EXISTS (SELECT 1 FROM members m WHERE m.class = b.class AND m.user = ?))
    ORDER BY n.id DESC LIMIT 50`, user.name, user.role === 'gv' ? 1 : 0, user.name)
}

export function archiveReminders(store, user) {
  if (user.role !== 'gv') return []
  const now = Date.now()
  return store.all(`SELECT b.slug, b.title, max(b.created, s.updated) AS modified
    FROM live_boards b JOIN board_shelf s ON s.board = b.id
    WHERE s.creator = ? AND NOT s.archived_drive AND max(b.created, s.updated) <= ?
    ORDER BY modified LIMIT 50`, user.name, now - ARCHIVE_WARNING).map(board => ({
    slug: board.slug, title: board.title, days: Math.max(0, Math.ceil((board.modified + ARCHIVE_AGE - now) / DAY))
  }))
}

export function visitBoard(store, board, user) {
  if (!user) return
  store.run(`INSERT INTO board_visits (user, board, seen) VALUES (?, ?, ?)
    ON CONFLICT(user, board) DO UPDATE SET seen = excluded.seen WHERE excluded.seen - board_visits.seen > 30000`,
  user.name, board.id, Date.now())
}

export function libraryFor(store, user) {
  return {
    user: publicAccount(store, user),
    folders: store.all('SELECT id, name FROM folders WHERE user = ? ORDER BY name', user.name),
    boards: store.all(`SELECT b.slug, b.title, b.color, c.name AS className, s.trashed, s.creator = ? AS mine,
        v.seen, v.favorite, v.folder, b.created, s.archived_drive AS onDrive,
        s.creator = ? AND NOT coalesce(s.archived_drive, 0) AND max(b.created, coalesce(s.updated, 0)) <= ? AS due
      FROM boards b JOIN classes c ON c.id = b.class LEFT JOIN board_shelf s ON s.board = b.id
      LEFT JOIN board_visits v ON v.board = b.id AND v.user = ?
      WHERE ? OR (s.trashed IS NULL AND (
        EXISTS (SELECT 1 FROM members m WHERE m.class = c.id AND m.user = ?) OR (b.public AND v.user IS NOT NULL)))
      ORDER BY coalesce(v.seen, 0) DESC, b.id DESC`, user.name, user.name, Date.now() - ARCHIVE_AGE, user.name, user.role === 'gv' ? 1 : 0, user.name)
  }
}
