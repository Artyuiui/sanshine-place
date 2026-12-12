import express from 'express'
import multer from 'multer'
import { rmSync } from 'node:fs'
import { resolve, join } from 'node:path'
import {
  check,
  editRoom,
  ensureVersion,
  getSettings,
  line,
  openStore,
  publicState,
  saveSettings,
  transaction,
} from './database.mjs'
import { backups, backupPattern } from './backups.mjs'
import { replaceVideo, streamVideo } from './media.mjs'
import { setupAuth } from './auth.mjs'

export function createApp(config) {
  const { demo, password, dataDir, backupDir, retention } = config
  check(demo || password?.length >= 16, 'กรุณาสร้าง ADMIN_PASSWORD อย่างน้อย 16 ตัวอักษร ด้วย npm run setup')
  const db = openStore(dataDir, demo)
  const storage = backups(db, config)
  const app = express()
  const peers = new Set()
  const broadcast = () => {
    for (const res of peers) res.write('data: refresh\n\n')
  }
  const heartbeat = setInterval(() => {
    for (const res of peers) res.write('event: ping\ndata: ok\n\n')
  }, 15000)
  const scheduled = async () => {
    try {
      if (await storage.scheduled()) broadcast()
    } catch (e) {
      console.error('Automatic backup failed', e)
    }
  }
  const timer = setInterval(scheduled, 60 * 1000)
  heartbeat.unref()
  timer.unref()
  app.disable('x-powered-by')
  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'same-origin',
      'X-Frame-Options': 'DENY',
      'Content-Security-Policy':
        "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
      'Cache-Control': 'no-store',
    })
    if (config.dev) res.removeHeader('Content-Security-Policy')
    next()
  })
  app.use(express.json({ limit: '16kb' }))
  setupAuth(app, config)
  app.get('/api/health', (_, res) => res.json({ ok: db.prepare('SELECT 1 AS ok').get().ok === 1 }))
  app.get('/api/screen', (_, res) => res.json(publicState(db)))
  app.get('/api/media/:id', (req, res) => streamVideo(db, req, res))
  app.get('/api/events', (req, res) => {
    res.set({
      'Content-Type': 'text/event-stream',
      'X-Accel-Buffering': 'no',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    })
    res.write('retry: 2000\ndata: refresh\n\n')
    peers.add(res)
    res.on('close', () => peers.delete(res))
  })
  app.use('/api/admin', (req, res, next) => {
    check(req.admin, 'กรุณาเข้าสู่ระบบ', 401)
    next()
  })
  app.get('/api/admin/state', (_, res) =>
    res.json({
      demo,
      rooms: db.prepare('SELECT * FROM rooms ORDER BY floor, length(number), number').all(),
      settings: getSettings(db),
      history: db.prepare('SELECT * FROM actions ORDER BY id DESC LIMIT 200').all(),
      files: storage.list(),
      retention,
    }),
  )
  const mutate = (fn) => (req, res) => {
    transaction(db, () => fn(req))
    broadcast()
    res.json({ ok: true })
  }
  app.post(
    '/api/admin/rooms',
    mutate((req) => editRoom(db, null, req.body)),
  )
  app.put(
    '/api/admin/rooms/:id',
    mutate((req) => editRoom(db, req.params.id, req.body)),
  )
  app.delete(
    '/api/admin/rooms/:id',
    mutate((req) => editRoom(db, req.params.id, req.body, true)),
  )
  app.put(
    '/api/admin/screen',
    mutate((req) => {
      const prev = getSettings(db)
      ensureVersion(prev, req.body)
      const { scope, background, playing, phone, headline } = req.body
      check(
        ['all', 'daily', 'monthly'].includes(scope) &&
          ['gallery', 'room', 'monthly', 'video'].includes(background) &&
          typeof playing === 'boolean',
      )
      check(background !== 'video' || prev.video, 'กรุณาอัปโหลดวิดีโอก่อน')
      saveSettings(
        db,
        { scope, background, playing, phone: line(phone, 40), headline: line(headline, 100) },
        'screen',
      )
    }),
  )
  const upload = multer({ dest: dataDir, limits: { files: 1, fileSize: 150 * 1024 ** 2, fields: 1 } })
  app.post('/api/admin/video', upload.single('video'), (req, res) => {
    try {
      transaction(db, () => {
        ensureVersion(getSettings(db), { version: Number(req.body.version) })
        replaceVideo(db, req.file)
      })
      broadcast()
      res.json({ ok: true })
    } finally {
      if (req.file) rmSync(req.file.path, { force: true })
    }
  })
  app.delete(
    '/api/admin/video',
    mutate((req) => {
      const prev = getSettings(db)
      ensureVersion(prev, req.body)
      db.exec('DELETE FROM video')
      saveSettings(
        db,
        { video: null, background: prev.background === 'video' ? 'gallery' : prev.background },
        'removeVideo',
      )
    }),
  )
  app.post('/api/admin/backup', async (req, res) => {
    const name = await storage.create()
    broadcast()
    res.json({ name })
  })
  app.get('/api/admin/backup/:name', (req, res) => {
    const { name } = req.params
    check(
      backupPattern.test(name) && storage.list().some((item) => item.name === name),
      'ไม่พบไฟล์สำรอง',
      404,
    )
    res.download(join(backupDir, name), name)
  })
  let online
  app.get('/api/admin/online', async (_, res) => {
    const today = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10)
    const tomorrow = new Date(Date.now() + 31 * 3600000).toISOString().slice(0, 10)
    if (online?.date === today && Date.now() - online.at < 60000) return res.json(online)
    try {
      const r = await fetch(
        'https://sanshine.in.th/api/availability?arrival=' + today + '&departure=' + tomorrow,
        { signal: AbortSignal.timeout(8000) },
      )
      const day = (await r.json()).days?.find((d) => d.date === today)
      if (!r.ok || !day || !Number.isInteger(day.free) || !Number.isInteger(day.total)) throw Error()
      online = { date: today, free: day.free, total: day.total, at: Date.now() }
      res.json(online)
    } catch {
      res.status(502).json({ error: 'เชื่อมต่อปฏิทินออนไลน์ไม่ได้ ลองใหม่อีกครั้ง' })
    }
  })
  app.use('/api', (_, res) => res.status(404).json({ error: 'ไม่พบรายการ' }))
  if (!config.dev) {
    app.use(express.static(resolve('dist'), { index: false }))
    app.get(['/', '/display'], (_, res) => res.sendFile(resolve('dist/index.html')))
  }
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err)
    if (err instanceof multer.MulterError)
      return res.status(400).json({ error: 'อัปโหลดไม่สำเร็จ รองรับวิดีโอไม่เกิน 150 MB' })
    if (!err.status || err.status >= 500) console.error(err)
    res
      .status(err.status || 500)
      .json({
        error:
          err.status && err.status < 500
            ? err.type
              ? 'รูปแบบข้อมูลไม่ถูกต้อง'
              : err.message
            : 'ระบบขัดข้อง กรุณาตรวจสอบพื้นที่เก็บข้อมูลและลองอีกครั้ง',
      })
  })
  return {
    app,
    scheduled,
    close() {
      clearInterval(timer)
      clearInterval(heartbeat)
      for (const res of peers) res.end()
      db.close()
    },
  }
}
