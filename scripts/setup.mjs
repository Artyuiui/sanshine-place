import { writeFileSync, readFileSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
const env = readFileSync('.env.example', 'utf8').replace(
  'ADMIN_PASSWORD=',
  'ADMIN_PASSWORD=' + randomBytes(18).toString('base64url'),
)
try {
  writeFileSync('.env', env, { flag: 'wx', mode: 0o600 })
  console.log('สร้างรหัสผู้ดูแลในไฟล์ .env แล้ว เก็บไฟล์นี้เป็นความลับ')
} catch (e) {
  if (e.code !== 'EEXIST') throw e
  console.log('มีไฟล์ .env อยู่แล้ว เก็บการตั้งค่าเดิมไว้')
}
