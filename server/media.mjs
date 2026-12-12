import { openSync, readSync, closeSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { check, getSettings, saveSettings } from './database.mjs'

const CHUNK = 512 * 1024
export function replaceVideo(db, file) {
  check(file && file.size >= 12, 'กรุณาเลือกไฟล์วิดีโอ MP4 หรือ WebM')
  const fd = openSync(file.path, 'r')
  try {
    const head = Buffer.alloc(12)
    readSync(fd, head, 0, 12, 0)
    const mime =
      head.toString('ascii', 4, 8) === 'ftyp'
        ? 'video/mp4'
        : head.readUInt32BE(0) === 0x1a45dfa3
          ? 'video/webm'
          : null
    check(mime, 'รองรับเฉพาะวิดีโอ MP4 หรือ WebM')
    db.exec('DELETE FROM video')
    const insert = db.prepare('INSERT INTO video VALUES(?,?)')
    const data = Buffer.alloc(CHUNK)
    for (let offset = 0; offset < file.size; offset += CHUNK) {
      const n = Math.min(CHUNK, file.size - offset)
      check(readSync(fd, data, 0, n, offset) === n, 'อ่านไฟล์ไม่ครบ')
      insert.run(offset / CHUNK, data.subarray(0, n))
    }
    const video = {
      id: randomUUID(),
      name: Buffer.from(file.originalname, 'latin1').toString('utf8').slice(-100),
      size: file.size,
      mime,
    }
    saveSettings(db, { video, background: 'video', playing: true }, 'upload')
  } finally {
    closeSync(fd)
  }
}

export function streamVideo(db, req, res) {
  const { video, background } = getSettings(db)
  check(video && req.params.id === video.id && (background === 'video' || req.admin), 'ไม่พบวิดีโอ', 404)
  const size = video.size
  const range = req.range(size)
  if (range && (range === -1 || range === -2 || range.type !== 'bytes')) {
    return res
      .status(416)
      .set('Content-Range', 'bytes */' + size)
      .end()
  }
  const { start, end } = range?.[0] || { start: 0, end: size - 1 }
  res.set({
    'Content-Type': video.mime,
    'Accept-Ranges': 'bytes',
    'Content-Length': String(end - start + 1),
  })
  if (range) res.status(206).set('Content-Range', `bytes ${start}-${end}/${size}`)
  if (req.method === 'HEAD') return res.end()
  const fetch = db.prepare('SELECT bytes FROM video WHERE part=?')
  let pos = start
  function send() {
    if (res.destroyed) return
    if (getSettings(db).video?.id !== video.id) return res.destroy()
    while (pos <= end) {
      const data = fetch.get(Math.floor(pos / CHUNK))?.bytes
      if (!data) return res.destroy()
      const from = pos % CHUNK
      const bytes = data.subarray(from, from + end - pos + 1)
      pos += bytes.length
      if (!res.write(bytes)) return res.once('drain', send)
    }
    res.end()
  }
  send()
}
