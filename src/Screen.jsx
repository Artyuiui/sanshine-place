import { useState, useRef, useEffect } from 'react'
import {
  Play,
  Pause,
  Maximize,
  Minimize,
  Phone,
  Upload,
  Trash2,
  Check,
  WifiOff,
  MonitorPlay,
  Eye,
} from 'lucide-react'
import {
  Now,
  Brand,
  DisplayLink,
  scopes,
  admin,
  api,
  available,
  countByScope,
  sizeLabel,
  Spinner,
  types,
} from './shared'
const pictures = ['room', 'daily', 'monthly']
const backgrounds = {
  gallery: 'สไลด์ภาพห้องพัก',
  room: 'ภาพห้องรายวัน',
  monthly: 'ภาพห้องรายเดือน',
  video: 'วิดีโอของคุณ',
}

function Media({ screen, preview }) {
  const { background, videoId, playing } = screen
  const [slide, setSlide] = useState(0)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!failed) return
    const timer = setTimeout(() => setFailed(false), 30000)
    return () => clearTimeout(timer)
  }, [failed])
  const player = useRef()
  useEffect(() => {
    if (background !== 'gallery' || !playing) return
    const timer = setInterval(() => setSlide((i) => (i + 1) % pictures.length), 9000)
    return () => clearInterval(timer)
  }, [background, playing])
  useEffect(() => {
    const v = player.current
    if (!v) return
    if (playing)
      v.play().catch((e) => {
        if (e.name !== 'AbortError') setFailed(true)
      })
    else v.pause()
  }, [background, videoId, playing, failed])
  if (background === 'video' && videoId && !failed)
    return (
      <video
        key={videoId}
        ref={player}
        src={'/api/media/' + videoId}
        loop
        playsInline
        muted
        poster="/room.jpg"
        onError={() => setFailed(true)}
      />
    )
  return (
    <>
      {pictures.map((p, i) => (
        <img
          key={p}
          className={
            background === 'gallery'
              ? slide === i
                ? 'show'
                : ''
              : (failed ? 'room' : background) === p
                ? 'show'
                : ''
          }
          alt=""
          src={'/' + p + '.jpg'}
        />
      ))}
      {failed && preview && <span className="bad-video">เล่นวิดีโอไม่ได้ กรุณาตรวจสอบไฟล์</span>}
    </>
  )
}

export function Screen({ screen, online, preview = false }) {
  const [full, setFull] = useState(false)
  const [msg, setMsg] = useState('')
  const [show, setShow] = useState(true)
  const root = useRef()
  useEffect(() => {
    if (preview) return
    let lock, timer
    const keepAwake = async () => {
      try {
        if (navigator.wakeLock && !document.hidden && (!lock || lock.released))
          lock = await navigator.wakeLock.request('screen')
      } catch {}
    }
    const sync = () => setFull(!!document.fullscreenElement)
    const reveal = () => {
      setShow(true)
      clearTimeout(timer)
      timer = setTimeout(() => {
        setShow(false)
        setMsg('')
      }, 4000)
    }
    reveal()
    keepAwake()
    document.addEventListener('visibilitychange', keepAwake)
    document.addEventListener('fullscreenchange', sync)
    window.addEventListener('pointermove', reveal)
    window.addEventListener('pointerdown', reveal)
    return () => {
      lock?.release()
      clearTimeout(timer)
      window.removeEventListener('pointermove', reveal)
      window.removeEventListener('pointerdown', reveal)
      document.removeEventListener('visibilitychange', keepAwake)
      document.removeEventListener('fullscreenchange', sync)
    }
  }, [preview])
  async function toggle() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await root.current.requestFullscreen()
    } catch {
      setMsg('กรุณาเลือกโหมดเต็มจอจากเมนูเบราว์เซอร์')
    }
  }
  const showCount = online && screen.total > 0
  return (
    <div ref={root} className={'screen ' + (preview ? 'preview' : 'tv') + (!show ? ' idle' : '')}>
      <div className="media">
        <Media key={screen.videoId || screen.background} screen={screen} preview={preview} />
      </div>
      <div className="screen-content">
        <header>
          <Brand />
          <Now screen />
        </header>
        <div className="sign">
          <div className="welcome">{screen.headline}</div>
          {!showCount ? (
            <div className="unavailable">{!online && <WifiOff />}กรุณาสอบถามที่เคาน์เตอร์</div>
          ) : (
            <>
              <div className="sign-caption">
                ห้อง{types[screen.scope] || (screen.free === 0 ? 'พัก' : '')}
                {screen.free > 0 ? 'ว่าง' : ''}
              </div>
              {screen.free > 0 ? (
                <div className="sign-count">
                  <strong>{screen.free}</strong> ห้อง
                </div>
              ) : (
                <div className="sign-full">เต็มแล้ว</div>
              )}
            </>
          )}
        </div>
        <footer>
          {screen.phone && (
            <span>
              <Phone />
              {screen.phone}
            </span>
          )}
          <span>sanshine.in.th</span>
        </footer>
      </div>
      {!preview && (
        <div className="fullscreen">
          {msg}
          <button onClick={toggle} aria-label={full ? 'ออกจากเต็มจอ' : 'เต็มจอ'}>
            {full ? <Minimize /> : <Maximize />}
          </button>
        </div>
      )}
    </div>
  )
}

export function Controls({ data, online, refresh, notify }) {
  const { settings: s, rooms } = data
  const [draft, set] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [confirm, setConfirm] = useState(false)
  const file = useRef()
  const current = draft || s
  const stale = draft && draft.version !== s.version
  const group = countByScope(rooms, current.scope)
  const update = (patch) => {
    set({ ...current, ...patch })
    setError('')
  }
  const submit = async (route, method, body, msg) => {
    if (busy) return
    setBusy(true)
    setError('')
    try {
      await api(admin + route, method, body)
      set(null)
      setConfirm(false)
      await refresh()
      notify(msg)
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  const save = (settings) => submit('screen', 'PUT', settings, 'อัปเดตจอแสดงผลแล้ว')
  async function upload(e) {
    const video = e.target.files[0]
    if (!video) return
    e.target.value = ''
    if (video.size > 150 * 1024 ** 2) {
      setError('ไฟล์ใหญ่เกิน 150 MB')
      return
    }
    const form = new FormData()
    form.append('version', s.version)
    form.append('video', video)
    await submit('video', 'POST', form, 'ส่งวิดีโอขึ้นจอแล้ว')
  }
  return (
    <div className="controls-page">
      <section className="panel preview-box">
        <div className="panel-heading">
          <h2>
            <Eye />
            {draft ? 'ตัวอย่างก่อนบันทึก' : 'จอแสดงผลปัจจุบัน'}
          </h2>
          <DisplayLink className="btn" />
        </div>
        <Screen
          preview
          online={online}
          screen={{
            ...current,
            free: available(group),
            total: group.length,
            videoId: current.video?.id,
          }}
        />
        <div className="playbar">
          <div>
            <b>{backgrounds[current.background]}</b>
            <small>
              {scopes[current.scope]} · ว่าง {available(group)} จาก {group.length} ห้อง
            </small>
          </div>
          {['gallery', 'video'].includes(current.background) && (
            <button
              className="btn dark"
              disabled={busy || !!draft}
              onClick={() => save({ ...s, playing: !s.playing })}
            >
              {current.playing ? <Pause size={16} /> : <Play size={16} />}
              {current.playing ? 'หยุดชั่วคราว' : 'เล่นต่อ'}
            </button>
          )}
        </div>
        <p className="help">
          เปิด{' '}
          <a href="/display" target="_blank" rel="noreferrer">
            /display
          </a>{' '}
          บนทีวีแล้วเลือกเต็มจอ จอจะอัปเดตตามหลังบ้านอัตโนมัติ
        </p>
      </section>
      <section className="panel configure">
        <h2>
          <MonitorPlay />
          ตั้งค่าจอ
        </h2>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            save(current)
          }}
        >
          <label>
            จำนวนห้องว่างที่แสดง
            <select value={current.scope} onChange={(e) => update({ scope: e.target.value })}>
              {Object.entries(scopes).map(([k, t]) => (
                <option key={k} value={k}>
                  {t}
                </option>
              ))}
            </select>
          </label>
          <label>
            ข้อความต้อนรับ
            <input
              maxLength={100}
              value={current.headline}
              onChange={(e) => update({ headline: e.target.value })}
            />
          </label>
          <label>
            เบอร์โทรติดต่อ
            <input
              maxLength={40}
              value={current.phone}
              onChange={(e) => update({ phone: e.target.value })}
            />
          </label>
          <label>
            สื่อพื้นหลัง
            <select
              value={current.background}
              onChange={(e) => update({ background: e.target.value, playing: true })}
            >
              {Object.entries(backgrounds)
                .filter(([k]) => k !== 'video' || s.video)
                .map(([k, t]) => (
                  <option key={k} value={k}>
                    {t}
                  </option>
                ))}
            </select>
          </label>
          {stale && (
            <div className="error" role="alert">
              การตั้งค่าถูกเปลี่ยนจากอีกเครื่อง กรุณากดยกเลิกแล้วลองใหม่
            </div>
          )}
          <div className="actions">
            {draft && (
              <button
                type="button"
                className="btn"
                disabled={busy}
                onClick={() => {
                  set(null)
                  setError('')
                }}
              >
                ยกเลิก
              </button>
            )}
            <button disabled={busy || !draft || stale} className="btn dark">
              <Check size={18} />
              บันทึกและส่งขึ้นจอ
            </button>
          </div>
        </form>
        <div className="upload">
          <h3>วิดีโอพื้นหลัง</h3>
          {s.video && (
            <div className="file">
              <span>
                {s.video.name} · {sizeLabel(s.video.size)}
              </span>
              <button
                aria-label="ลบวิดีโอ"
                className="icon-btn trash"
                disabled={busy || !!draft}
                onClick={() => setConfirm(true)}
              >
                <Trash2 size={18} />
              </button>
            </div>
          )}
          {confirm ? (
            <div>
              <p>ลบวิดีโอนี้ออกจากระบบหรือไม่</p>
              <div className="actions">
                <button className="btn" onClick={() => setConfirm(false)}>
                  ยกเลิก
                </button>
                <button
                  className="btn danger"
                  disabled={busy}
                  onClick={() => submit('video', 'DELETE', { version: s.version }, 'ลบวิดีโอแล้ว')}
                >
                  ยืนยันการลบ
                </button>
              </div>
            </div>
          ) : (
            <>
              <input type="file" ref={file} accept="video/mp4,video/webm" hidden onChange={upload} />
              <button className="btn" disabled={busy || !!draft} onClick={() => file.current.click()}>
                {busy ? <Spinner /> : <Upload size={17} />}
                {s.video ? 'แทนที่วิดีโอและเล่น' : 'อัปโหลดและเล่นทันที'}
              </button>
              <p className="help">
                {draft ? 'บันทึกหรือยกเลิกการแก้ไขก่อนควบคุมวิดีโอ' : 'MP4 หรือ WebM สูงสุด 150 MB เล่นวนแบบปิดเสียง'}
              </p>
            </>
          )}
        </div>
        {error && (
          <div className="error" role="alert">
            {error}
          </div>
        )}
      </section>
    </div>
  )
}
