import { DatabaseSync } from 'node:sqlite'
import { backups } from '../server/backups.mjs'
import { dataFile } from '../server/database.mjs'
import { options } from '../server/options.mjs'
const config = options()
const db = new DatabaseSync(dataFile(config.dataDir), { readOnly: true })
try {
  console.log(await backups(db, config).create())
} finally {
  db.close()
}
