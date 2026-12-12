import { DatabaseSync, backup } from 'node:sqlite'
import { join } from 'node:path'
import { mkdirSync, renameSync, rmSync, existsSync } from 'node:fs'
import { backups, backupPattern, verifyFile } from '../server/backups.mjs'
import { check, dataFile } from '../server/database.mjs'
import { options } from '../server/options.mjs'
const config = options()
const [name, confirm] = process.argv.slice(2)
check(
  backupPattern.test(name) && confirm === '--confirm-stopped',
  'หยุดแอปก่อน แล้วระบุชื่อไฟล์และ --confirm-stopped',
)
const src = join(config.backupDir, name)
verifyFile(src, config.demo)
mkdirSync(config.dataDir, { recursive: true })
const dest = dataFile(config.dataDir)
const tmp = dest + '.restore'
for (const suffix of ['', '-wal', '-shm']) rmSync(tmp + suffix, { force: true })
const source = new DatabaseSync(src, { readOnly: true })
try {
  await backup(source, tmp)
} finally {
  source.close()
}
verifyFile(tmp, config.demo)
if (existsSync(dest)) {
  const prev = new DatabaseSync(dest)
  try {
    check(!prev.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get().busy, 'ฐานข้อมูลกำลังใช้งาน')
    console.log('Saved previous database:', await backups(prev, config).create('before-restore'))
  } finally {
    prev.close()
  }
}
for (const suffix of ['-wal', '-shm']) rmSync(dest + suffix, { force: true })
renameSync(tmp, dest)
console.log('Restored:', name)
