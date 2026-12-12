import { chromium } from 'playwright'
import { createApp } from '../server/app.mjs'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
const dir = mkdtempSync(join(tmpdir(), 'ssp-web-'))
const password = randomUUID()
const service = createApp({
  demo: false,
  password,
  dataDir: join(dir, 'data'),
  backupDir: join(dir, 'backup'),
  retention: 14,
})
const server = service.app.listen(0, '127.0.0.1')
await once(server, 'listening')
const url = 'http://127.0.0.1:' + server.address().port
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome' })
const errors = []
async function visit(path, mobile = false) {
  const page = await browser.newPage({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1366, height: 768 },
    isMobile: mobile,
    hasTouch: mobile,
  })
  page.setDefaultTimeout(6500)
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(url + path)
  if (path === '/') {
    await page.fill('input[type=password]', password)
    await page.getByRole('button', { name: 'เข้าสู่ระบบ' }).click()
    await page.waitForSelector('.overview')
  }
  return page
}
const button = (scope, name) => scope.getByRole('button', { name, exact: true })
async function openMobile(page, label) {
  await button(page, 'เปิดเมนู').click()
  await page.getByRole('link', { name: label, exact: true }).click()
}
try {
  const desktop = await visit('/')
  const phone = await visit('/', true)
  const tv = await visit('/display')
  await tv.getByText('กรุณาสอบถามที่เคาน์เตอร์').waitFor()
  await openMobile(phone, 'จัดการห้องพัก')
  await button(phone, 'เพิ่มห้อง').click()
  const modal = phone.getByRole('dialog')
  await modal.locator('input').first().fill('101')
  await modal.getByPlaceholder('ไม่แสดงบนจอหน้าที่พัก').fill('ภายใน')
  await button(modal, 'เพิ่มห้อง').click()
  await tv.locator('.sign-count strong').getByText('1').waitFor()
  await desktop.locator('.room').click()
  await phone.locator('.room').click()
  await button(modal, 'จองแล้ว').click()
  await button(modal, 'บันทึก').click()
  await tv.getByText('เต็มแล้ว').waitFor()
  await desktop.getByText(/มีการแก้ไขห้องนี้จากอีกเครื่อง/).waitFor()
  assert.ok(await button(desktop, 'บันทึก').isDisabled())
  await button(desktop, 'ปิด').click()
  await desktop.locator('.room').click()
  await button(desktop.getByRole('dialog'), 'ว่าง').click()
  await button(desktop, 'บันทึก').click()
  await tv.locator('.sign-count strong').getByText('1').waitFor()
  await tv.context().setOffline(true)
  await tv.getByText('กรุณาสอบถามที่เคาน์เตอร์').waitFor()
  assert.equal(await tv.locator('.sign-count').count(), 0)
  await tv.context().setOffline(false)
  await tv.locator('.sign-count strong').getByText('1').waitFor()
  console.log('PASS login, mobile room creation, live sync, conflicts, sold out and offline recovery')
  await openMobile(phone, 'จอแสดงผล')
  await phone.getByLabel('ข้อความต้อนรับ').fill('ข้อความทดสอบ')
  await button(phone, 'บันทึกและส่งขึ้นจอ').click()
  await tv.getByText('ข้อความทดสอบ').waitFor()
  const clip = await desktop.evaluate(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = 320
    canvas.height = 180
    const ctx = canvas.getContext('2d')
    const stream = canvas.captureStream(10)
    const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8' })
    const parts = []
    recorder.ondataavailable = (e) => parts.push(e.data)
    const done = new Promise((resolve) => (recorder.onstop = resolve))
    recorder.start()
    for (let i = 0; i < 12; i++) {
      ctx.fillStyle = i % 2 ? '#345' : '#678'
      ctx.fillRect(0, 0, 320, 180)
      await new Promise((r) => setTimeout(r, 100))
    }
    recorder.stop()
    await done
    stream.getTracks().forEach((track) => track.stop())
    return Array.from(new Uint8Array(await new Blob(parts).arrayBuffer()))
  })
  await phone
    .locator('input[type=file]')
    .setInputFiles({ name: 'test.webm', mimeType: 'video/webm', buffer: Buffer.from(clip) })
  await tv.waitForFunction(() => document.querySelector('video')?.currentTime > 0)
  await button(phone, 'หยุดชั่วคราว').click()
  await tv.waitForFunction(() => document.querySelector('video')?.paused)
  await button(phone, 'เล่นต่อ').click()
  await tv.waitForFunction(() => document.querySelector('video')?.paused === false)
  await button(phone, 'ลบวิดีโอ').click()
  await button(phone, 'ยืนยันการลบ').click()
  await tv.waitForFunction(() => !document.querySelector('video'))
  console.log('PASS text, WebM upload, play, pause, resume, delete')
  await openMobile(phone, 'สำรองข้อมูล')
  await button(phone, 'สำรองตอนนี้').click()
  await phone.getByText('สำรองด้วยตนเอง').waitFor()
  const download = phone.waitForEvent('download')
  await phone.getByRole('link', { name: 'ดาวน์โหลด' }).click()
  assert.match((await download).suggestedFilename(), /manual-.*\.sqlite$/)
  await openMobile(phone, 'จัดการห้องพัก')
  await phone.locator('.room').click()
  await button(modal, 'ลบห้อง').click()
  await button(modal, 'ยืนยันการลบ').click()
  await tv.getByText('กรุณาสอบถามที่เคาน์เตอร์').waitFor()
  await button(desktop, 'ออกจากระบบ').click()
  await desktop.locator('input[type=password]').waitFor()
  assert.deepEqual(errors, [])
  console.log('PASS backup download, room deletion, logout')
} finally {
  await browser.close()
  server.closeAllConnections()
  server.close()
  service.close()
  rmSync(dir, { recursive: true, force: true })
}
