import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync, rmSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { once } from 'node:events'
import { randomBytes } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { DatabaseSync } from 'node:sqlite'
import { createApp } from '../server/app.mjs'
import { verifyFile } from '../server/backups.mjs'

async function setup(t, demo = false) {
  const dir = mkdtempSync(join(tmpdir(), 'ssp-'))
  const opts = {
    demo,
    password: randomBytes(16).toString('hex'),
    dataDir: join(dir, 'data'),
    backupDir: join(dir, 'backups'),
    retention: 14,
  }
  const service = createApp(opts)
  const server = service.app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = 'http://127.0.0.1:' + server.address().port + '/api/'
  let stopped = false
  function stop() {
    if (stopped) return
    stopped = true
    service.close()
    server.closeAllConnections()
    server.close()
  }
  t.after(() => {
    stop()
    rmSync(dir, { recursive: true, force: true })
  })
  let cookie = ''
  function req(path, method = 'GET', data, headers = {}) {
    const form = data instanceof FormData
    return fetch(base + path, {
      method,
      headers: {
        cookie,
        'X-Sanshine': '1',
        ...(!form ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      body: form ? data : JSON.stringify(data),
    })
  }
  async function login() {
    const r = await req('login', 'POST', { password: opts.password })
    assert.equal(r.status, 200)
    assert.match(r.headers.get('set-cookie'), /HttpOnly/)
    cookie = r.headers.get('set-cookie').split(';')[0]
  }
  const state = async () => (await req('admin/state')).json()
  const screen = async () => (await req('screen')).json()
  return { opts, req, stop, state, login, screen, service }
}
const room = { number: '501', type: 'daily', status: 'available', floor: 5, note: 'ข้อความภายในเท่านั้น' }
test('production separates admin data and validates changes', async (t) => {
  const { req, state, login, screen } = await setup(t)
  assert.equal((await req('admin/state')).status, 401)
  assert.equal((await req('admin/rooms', 'POST', room)).status, 401)
  assert.equal((await req('login', 'POST', { password: 'wrong' })).status, 401)
  await login()
  assert.equal((await state()).rooms.length, 0)
  assert.equal((await req('admin/rooms', 'POST', room, { 'X-Sanshine': '0' })).status, 403)
  assert.equal((await req('admin/rooms', 'POST', room, { Origin: 'https://example.org' })).status, 403)
  assert.equal((await req('admin/rooms', 'POST', room)).status, 200)
  assert.equal((await req('admin/rooms', 'POST', room)).status, 409)
  for (const patch of [
    { floor: -1 },
    { number: '' },
    { status: 'unknown' },
    { note: 'x'.repeat(251) },
    { type: 'whatever' },
  ]) {
    assert.equal((await req('admin/rooms', 'POST', { ...room, number: '999', ...patch })).status, 400)
  }
  const [first] = (await state()).rooms
  assert.equal(first.note, room.note)
  const info = await screen()
  assert.equal(info.free, 1)
  assert.equal(info.total, 1)
  assert.equal(JSON.stringify(info).includes(first.note), false)
  assert.equal(JSON.stringify(info).includes(first.number), false)
  const url = 'admin/rooms/' + first.id
  const edits = await Promise.all(
    ['cleaning', 'occupied'].map((status) => req(url, 'PUT', { ...first, status })),
  )
  assert.deepEqual(edits.map((r) => r.status).sort(), [200, 409])
  assert.equal((await screen()).free, 0)
  assert.equal((await req(url, 'DELETE', first)).status, 409)
  assert.equal((await req(url, 'DELETE', (await state()).rooms[0])).status, 200)
  assert.equal((await screen()).total, 0)
  await req('logout', 'POST')
  assert.equal((await req('admin/state')).status, 401)
})

test('display receives changes through SSE, filters daily rooms, rejects stale edits', async (t) => {
  const { req, state, screen } = await setup(t, true)
  const { rooms, settings } = await state()
  assert.equal(rooms.length, 18)
  assert.equal((await screen()).free, 7)
  const events = await req('events')
  const read = events.body.getReader()
  assert.match(new TextDecoder().decode((await read.read()).value), /refresh/)
  const update = await req('admin/screen', 'PUT', { ...settings, scope: 'daily' })
  assert.equal(update.status, 200)
  assert.match(new TextDecoder().decode((await read.read()).value), /^data: refresh/)
  await read.cancel()
  const result = await screen()
  assert.equal(result.total, 4)
  assert.equal(result.free, 2)
  assert.equal((await req('admin/screen', 'PUT', settings)).status, 409)
})
test('video byte ranges and backup/restore preserve rooms, history, settings and video', async (t) => {
  const { opts, req, state, screen, stop, login, service } = await setup(t)
  await login()
  const fake = Buffer.concat([Buffer.from('0000001866747970', 'hex'), randomBytes(1100000)])
  const video = (data) => {
    const body = new FormData()
    body.append('version', '1')
    body.append('video', new Blob([data], { type: 'video/mp4' }), 'demo.mp4')
    return req('admin/video', 'POST', body)
  }
  assert.equal((await video(Buffer.from('this is not a video'))).status, 400)
  assert.equal((await video(fake)).status, 200)
  const { videoId } = await screen()
  const path = 'media/' + videoId
  const section = await req(path, 'GET', undefined, { Range: 'bytes=511111-533333' })
  assert.equal(section.status, 206)
  assert.deepEqual(Buffer.from(await section.arrayBuffer()), fake.subarray(511111, 533334))
  assert.equal((await req(path, 'GET', undefined, { Range: 'bytes=9999999-' })).status, 416)
  assert.equal((await req('admin/rooms', 'POST', room)).status, 200)
  const result = await req('admin/backup', 'POST')
  assert.equal(result.status, 200)
  const { name } = await result.json()
  const src = join(opts.backupDir, name)
  verifyFile(src, false)
  assert.throws(() => verifyFile(src, true))
  assert.deepEqual(readdirSync(opts.backupDir), [name])
  const download = await req('admin/backup/' + name)
  assert.deepEqual(Buffer.from(await download.arrayBuffer()), readFileSync(src))
  const expired = 'sanshine-auto-1000000000000-aaaaaaaa.sqlite'
  writeFileSync(join(opts.backupDir, expired), 'expired')
  await service.scheduled()
  await service.scheduled()
  assert.equal((await state()).files.length, 2)
  assert.ok(!(await state()).files.some((f) => f.name === expired))
  await req('admin/video', 'DELETE', { version: 2 })
  await req('admin/rooms', 'POST', { ...room, number: '502' })
  assert.equal((await req(path)).status, 404)
  stop()
  execFileSync(process.execPath, ['scripts/restore.mjs', name, '--confirm-stopped'], {
    env: { ...process.env, DEMO_MODE: 'false', DATA_DIR: opts.dataDir, BACKUP_DIR: opts.backupDir },
  })
  const db = new DatabaseSync(join(opts.dataDir, 'sanshine.sqlite'), { readOnly: true })
  assert.equal(db.prepare('SELECT count(*) AS n FROM rooms').get().n, 1)
  assert.equal(db.prepare('SELECT note FROM rooms').get().note, room.note)
  assert.equal(db.prepare('SELECT count(*) AS n FROM actions').get().n, 3)
  assert.equal(JSON.parse(db.prepare('SELECT settings FROM config').get().settings).video.id, videoId)
  assert.deepEqual(
    Buffer.concat(
      db
        .prepare('SELECT bytes FROM video ORDER BY part')
        .all()
        .map((p) => p.bytes),
    ),
    fake,
  )
  db.close()
  assert.ok(readdirSync(opts.backupDir).some((name) => name.startsWith('sanshine-before-restore-')))
})
