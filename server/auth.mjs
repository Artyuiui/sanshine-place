import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { check } from './database.mjs'
const hash = (s) => createHash('sha256').update(s).digest()
const ttl = 7 * 86400000

export function setupAuth(app, config) {
  const { password, demo, secure } = config
  const sessions = new Map()
  const attempts = new Map()
  const cookie = { httpOnly: true, sameSite: 'strict', secure, path: '/' }
  const key = secure ? '__Host-ssp' : 'ssp'
  const token = (req) =>
    req.headers.cookie
      ?.split(/;\s*/)
      .find((x) => x.startsWith(key + '='))
      ?.slice(key.length + 1)
  app.use((req, res, next) => {
    if (demo)
      check(['localhost', '127.0.0.1', '[::1]'].includes(req.hostname), 'โหมดทดลองเปิดได้เฉพาะเครื่องนี้', 403)
    if (!['GET', 'HEAD'].includes(req.method)) {
      check(req.get('X-Sanshine') === '1', 'คำขอไม่ถูกต้อง', 403)
      if (req.get('Origin'))
        check(
          URL.canParse(req.get('Origin')) && new URL(req.get('Origin')).host === req.get('host'),
          'แหล่งที่มาไม่ตรงกัน',
          403,
        )
    }
    req.admin = demo || sessions.get(token(req)) > Date.now()
    next()
  })
  app.post('/api/login', (req, res) => {
    const now = Date.now()
    for (const [addr, v] of attempts) if (v.until <= now) attempts.delete(addr)
    for (const [k, expiry] of sessions) if (expiry <= now) sessions.delete(k)
    const count = attempts.get(req.ip) || { n: 0, until: now + 5 * 60000 }
    check(count.n < 10, 'ลองหลายครั้งเกินไป กรุณารอ 5 นาที', 429)
    if (
      !demo &&
      !(
        typeof req.body?.password === 'string' &&
        timingSafeEqual(hash(password), hash(req.body.password))
      )
    ) {
      attempts.set(req.ip, { ...count, n: count.n + 1 })
      return res.status(401).json({ error: 'รหัสผ่านไม่ถูกต้อง' })
    }
    attempts.delete(req.ip)
    const id = randomBytes(32).toString('hex')
    sessions.set(id, now + ttl)
    res.cookie(key, id, { ...cookie, maxAge: ttl }).json({ ok: true })
  })
  app.post('/api/logout', (req, res) => {
    sessions.delete(token(req))
    res.clearCookie(key, cookie).json({ ok: true })
  })
}
