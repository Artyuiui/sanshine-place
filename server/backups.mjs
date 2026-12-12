import { DatabaseSync, backup } from 'node:sqlite'
import { join } from 'node:path'
import { renameSync, mkdirSync, rmSync, readdirSync, statSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { check } from './database.mjs'

export const backupPattern = /^sanshine-(auto|manual|before-restore)-\d{13}-[0-9a-f]{8}\.sqlite$/
export function verifyFile(file, demo) {
  const db = new DatabaseSync(file, { readOnly: true })
  try {
    check(db.prepare('PRAGMA integrity_check').get().integrity_check === 'ok', 'ไฟล์เสียหาย')
    check(db.prepare('PRAGMA user_version').get().user_version === 1, 'รุ่นฐานข้อมูลไม่ตรง')
    const config = db.prepare('SELECT * FROM config WHERE id=1').get()
    check(config?.demo === Number(demo), 'โหมดฐานข้อมูลไม่ตรงกับไฟล์สำรอง')
    const settings = JSON.parse(config.settings)
    check(
      db.prepare('SELECT coalesce(sum(length(bytes)),0) AS size FROM video').get().size ===
        (settings.video?.size ?? 0),
      'ข้อมูลวิดีโอไม่ครบ',
    )
    db.prepare('SELECT count(*) FROM rooms').get()
    db.prepare('SELECT count(*) FROM actions').get()
  } finally {
    db.close()
  }
}
export function backups(db, { backupDir, demo, retention }) {
  mkdirSync(backupDir, { recursive: true })
  let busy = false
  const list = () =>
    readdirSync(backupDir)
      .filter((f) => backupPattern.test(f))
      .map((name) => {
        const [, kind, stamp] = name.match(/^sanshine-(auto|manual|before-restore)-(\d+)/)
        return { name, kind, at: Number(stamp), size: statSync(join(backupDir, name)).size }
      })
      .sort((a, b) => b.at - a.at)
  async function create(kind = 'manual') {
    check(!busy, 'กำลังสำรองข้อมูลอยู่ กรุณารอสักครู่', 409)
    busy = true
    const name = `sanshine-${kind}-${Date.now()}-${randomUUID().slice(0, 8)}.sqlite`
    const path = join(backupDir, name)
    const tmp = path + '.partial'
    try {
      await backup(db, tmp)
      const snapshot = new DatabaseSync(tmp)
      try {
        snapshot.exec('PRAGMA journal_mode=DELETE')
      } finally {
        snapshot.close()
      }
      verifyFile(tmp, demo)
      renameSync(tmp, path)
      if (kind === 'auto') {
        const cutoff = Date.now() - retention * 86400000
        for (const file of list())
          if (file.kind === 'auto' && file.at < cutoff && file.name !== name)
            rmSync(join(backupDir, file.name))
      }
      return name
    } finally {
      busy = false
      rmSync(tmp, { force: true })
    }
  }
  async function scheduled() {
    const last = list().find((f) => f.kind === 'auto')
    if (!last || Date.now() - last.at >= 86400000) return create('auto')
  }
  return { list, create, scheduled }
}
