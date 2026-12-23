import { createHash } from 'node:crypto'
import { createReadStream, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

export const DAY = 24 * 60 * 60 * 1000
export const ARCHIVE_AGE = 60 * DAY
export const ARCHIVE_WARNING = 53 * DAY
const TABLES = {
  posts: 'id,board,title,body,pen,lang,link,paper,col,approved,pinned,author,created',
  images: 'post,key,width,height,data',
  media: 'post,key,name,type,data',
  comments: 'id,post,body,pen,author,created',
  hearts: 'post,user',
  post_feedback: 'post,note'
}
const tableQuery = (table, fields) => table === 'posts' ?
  `SELECT ${fields} FROM posts WHERE board = ?` :
  `SELECT ${fields} FROM ${table} WHERE post IN (SELECT id FROM posts WHERE board = ?)`

export function archiveFolder(teacher) {
  return typeof teacher === 'string' && /^[\p{L}\p{N}._-]{1,40}$/u.test(teacher) ? 'gv-' + teacher : null
}

export function archivePath(dir, slug, teacher) {
  const folder = archiveFolder(teacher)
  return dir && /^[\w-]+$/.test(slug) && folder ? join(dir, folder, slug + '.sqlite') : null
}

export async function archiveDigest(path) {
  const hash = createHash('sha256')
  for await (const chunk of createReadStream(path)) hash.update(chunk)
  return hash.digest('hex')
}

export function makeArchive(store, board) {
  const dir = mkdtempSync(join(tmpdir(), 'moabom-archive-'))
  const path = join(dir, 'board.sqlite')
  const clean = () => rmSync(dir, { recursive: true, force: true })
  let output
  try {
    output = new DatabaseSync(path)
    output.exec('CREATE TABLE archive_meta (slug TEXT, version INTEGER); BEGIN')
    output.prepare('INSERT INTO archive_meta VALUES (?, 1)').run(board.slug)
    for (const [table, fields] of Object.entries(TABLES)) {
      output.exec(`CREATE TABLE ${table} (${fields})`)
      const columns = fields.split(',')
      const insert = output.prepare(`INSERT INTO ${table} VALUES (${columns.map(() => '?').join(',')})`)
      for (const row of store.iterate(tableQuery(table, fields), board.id)) {
        insert.run(...columns.map(column => column === 'author' || (table === 'hearts' && column === 'user') ? null : row[column]))
      }
    }
    output.exec(`CREATE INDEX archive_comment ON comments(post);
      CREATE INDEX archive_media ON media(post); CREATE INDEX archive_image ON images(post); CREATE INDEX archive_heart ON hearts(post); COMMIT`)
    return { path, clean }
  } catch (error) {
    output?.close()
    output = undefined
    clean()
    throw error
  } finally {
    output?.close()
  }
}

export function readArchive(dir, slug, teacher, read) {
  const path = archivePath(dir, slug, teacher)
  if (!path) return null
  let db
  try {
    db = new DatabaseSync(path, { readOnly: true })
    db.exec('PRAGMA trusted_schema = OFF')
    const meta = db.prepare('SELECT slug, version FROM archive_meta').get()
    if (!meta || meta.slug !== slug || meta.version !== 1) return null
    return read({ get: (sql, ...args) => db.prepare(sql).get(...args), all: (sql, ...args) => db.prepare(sql).all(...args) })
  } catch (error) {
    if (error.errcode === 14 || error.errcode === 26 || error.code === 'ENOENT') return null
    throw error
  } finally {
    db?.close()
  }
}
