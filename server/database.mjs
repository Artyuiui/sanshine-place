import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'

export const statuses = ['available', 'occupied', 'reserved', 'cleaning', 'maintenance']
export const types = ['daily', 'monthly']
export function check(condition, message = 'ข้อมูลไม่ถูกต้อง', status = 400) {
  if (!condition) throw Object.assign(new Error(message), { status })
}
export function line(value, max, required = false) {
  check(
    typeof value === 'string' &&
      value.trim().length <= max &&
      (!required || value.trim()) &&
      !/[\x00-\x1f]/.test(value),
    'กรุณาตรวจสอบข้อความและความยาวอีกครั้ง',
  )
  return value.trim()
}
export function transaction(db, action) {
  db.exec('BEGIN IMMEDIATE')
  try {
    const result = action()
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}
export const dataFile = (dir) => join(dir, 'sanshine.sqlite')
export function openStore(dir, demo) {
  mkdirSync(dir, { recursive: true })
  const db = new DatabaseSync(dataFile(dir))
  db.exec(`
    PRAGMA busy_timeout=5000;
    PRAGMA journal_mode=WAL;
    PRAGMA synchronous=FULL;
    CREATE TABLE IF NOT EXISTS rooms (
      id TEXT PRIMARY KEY, number TEXT UNIQUE COLLATE NOCASE NOT NULL, floor INTEGER NOT NULL,
      type TEXT NOT NULL, status TEXT NOT NULL, note TEXT NOT NULL, version INTEGER NOT NULL, updated INTEGER NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS config(id INTEGER PRIMARY KEY CHECK(id=1), demo INTEGER NOT NULL, settings TEXT NOT NULL) STRICT;
    CREATE TABLE IF NOT EXISTS actions (
      id INTEGER PRIMARY KEY, at INTEGER NOT NULL, action TEXT NOT NULL, room TEXT, before TEXT, after TEXT
    ) STRICT;
    CREATE TABLE IF NOT EXISTS video(part INTEGER PRIMARY KEY, bytes BLOB NOT NULL) STRICT;
    PRAGMA user_version=1;`)
  const config = db.prepare('SELECT demo FROM config').get()
  if (config) {
    check(config.demo === Number(demo), 'โหมดข้อมูลตัวอย่างและโหมดใช้งานจริงต้องใช้คนละฐานข้อมูล')
    return db
  }
  transaction(db, () => {
    const initial = {
      version: 1,
      scope: 'all',
      headline: 'ยินดีต้อนรับสู่ ซานชาย เพลส',
      phone: '099-545-9938',
      background: 'gallery',
      playing: true,
      video: null,
    }
    db.prepare('INSERT INTO config VALUES (1,?,?)').run(Number(demo), JSON.stringify(initial))
    if (demo) {
      const samples = [
        [0, 1, 2, 0, 1, 3],
        [1, 0, 0, 1, 4, 1],
        [2, 0, 1, 0, 1, 0],
      ]
      samples.forEach((row, floor) =>
        row.forEach((status, i) => {
          const number = String((floor + 1) * 100 + i + 1)
          db.prepare('INSERT INTO rooms VALUES (?,?,?,?,?,?,1,?)').run(
            randomUUID(),
            number,
            floor + 1,
            floor === 0 && i < 4 ? 'daily' : 'monthly',
            statuses[status],
            '',
            Date.now(),
          )
        }),
      )
    }
    log(db, demo ? 'demo' : 'init')
  })
  return db
}
export function log(db, action, room = null, before = null, after = null) {
  db.prepare('INSERT INTO actions(at,action,room,before,after) VALUES (?,?,?,?,?)').run(
    Date.now(),
    action,
    room,
    before,
    after,
  )
}
export function getSettings(db) {
  return JSON.parse(db.prepare('SELECT settings FROM config').get().settings)
}
export function saveSettings(db, changes, action) {
  const prev = getSettings(db)
  db.prepare('UPDATE config SET settings=?').run(
    JSON.stringify({ ...prev, ...changes, version: prev.version + 1 }),
  )
  log(db, action)
}
export function publicState(db) {
  const settings = getSettings(db)
  const { scope, headline, phone, background, playing, video } = settings
  const counts = db
    .prepare(
      "SELECT count(*) AS total, count(CASE WHEN status='available' THEN 1 END) AS free FROM rooms WHERE ?='all' OR type=?",
    )
    .get(scope, scope)
  return {
    scope,
    headline,
    phone,
    background,
    playing,
    videoId: background === 'video' ? video?.id : null,
    ...counts,
  }
}
export function ensureVersion(prev, body) {
  check(prev, 'ไม่พบห้องนี้แล้ว', 404)
  check(body?.version === prev.version, 'ข้อมูลถูกเปลี่ยนจากอีกเครื่องแล้ว กรุณาปิดแล้วเปิดใหม่เพื่อตรวจสอบ', 409)
}
export function editRoom(db, id, body, remove = false) {
  const prev = id ? db.prepare('SELECT * FROM rooms WHERE id=?').get(id) : null
  if (id) ensureVersion(prev, body)
  if (remove) {
    db.prepare('DELETE FROM rooms WHERE id=?').run(id)
    log(db, 'delete', prev.number, prev.status)
    return
  }
  check(body && types.includes(body.type) && statuses.includes(body.status))
  const { floor, type, status } = body
  const number = line(body.number, 12, true)
  check(Number.isInteger(floor) && floor >= 1 && floor <= 200, 'กรอกชั้นตั้งแต่ 1 ถึง 200')
  check(
    !db.prepare('SELECT id FROM rooms WHERE number=? AND id<>?').get(number, id || ''),
    'มีเลขห้องนี้อยู่แล้ว',
    409,
  )
  const note = line(body.note ?? '', 250)
  const fields = [number, floor, type, status, note, Date.now()]
  if (prev) {
    db.prepare(
      'UPDATE rooms SET number=?,floor=?,type=?,status=?,note=?,updated=?,version=version+1 WHERE id=?',
    ).run(...fields, id)
    log(db, prev.status === status ? 'edit' : 'status', number, prev.status, status)
  } else {
    db.prepare(
      'INSERT INTO rooms(number,floor,type,status,note,updated,id,version) VALUES (?,?,?,?,?,?,?,1)',
    ).run(...fields, randomUUID())
    log(db, 'create', number, null, status)
  }
}
