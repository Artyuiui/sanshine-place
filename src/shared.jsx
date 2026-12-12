import { useEffect, useRef, useState, useCallback } from 'react'
import { bindRoomStream } from './live-events.mjs'
import {
  DoorOpen,
  BedDouble,
  CalendarCheck,
  BrushCleaning,
  Wrench,
  Monitor,
  ArrowUpRight,
  ChevronDown,
  WifiOff,
  LoaderCircle,
} from 'lucide-react'

export const statusMap = {
  available: { name: 'ว่าง', title: 'ห้องว่าง', Icon: DoorOpen },
  occupied: { name: 'มีผู้พัก', title: 'มีผู้เข้าพัก', Icon: BedDouble },
  reserved: { name: 'จองแล้ว', title: 'จองแล้ว', Icon: CalendarCheck },
  cleaning: { name: 'ทำความสะอาด', title: 'ทำความสะอาด', Icon: BrushCleaning },
  maintenance: { name: 'ปิดซ่อม', title: 'ปิดซ่อม', Icon: Wrench },
}
export const types = { daily: 'รายวัน', monthly: 'รายเดือน' }
export const scopes = { all: 'ทุกห้อง', daily: 'เฉพาะรายวัน', monthly: 'เฉพาะรายเดือน' }
export const admin = '/api/admin/'
export const isDisplay = window.location.pathname.replace(/\/$/, '') === '/display'
export const bangkok = { timeZone: 'Asia/Bangkok' }
export const humanTime = (time) =>
  new Date(time).toLocaleString('th-TH', {
    ...bangkok,
    day: 'numeric',
    month: 'short',
    year: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  })
export const sizeLabel = (bytes) =>
  bytes < 1048576 ? Math.ceil(bytes / 1024) + ' KB' : (bytes / 1048576).toFixed(1) + ' MB'
export const available = (rooms) => rooms.filter((r) => r.status === 'available').length
export const countByScope = (rooms, scope) => rooms.filter((r) => scope === 'all' || r.type === scope)

export async function api(path, method = 'GET', data) {
  const form = data instanceof FormData
  let r, result
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), form ? 300000 : method === 'GET' ? 12000 : 90000)
  try {
    r = await fetch(path, {
      method,
      cache: 'no-store',
      headers: { 'X-Sanshine': '1', ...(!form && data ? { 'Content-Type': 'application/json' } : {}) },
      body: form ? data : JSON.stringify(data),
      signal: controller.signal,
    })
    result = await r.json().catch(() => null)
  } catch {
    throw Error('เชื่อมต่อระบบไม่ได้ กรุณาตรวจสอบเครือข่าย')
  } finally {
    clearTimeout(timer)
  }
  if (!r.ok || !result)
    throw Object.assign(new Error(result?.error || 'ระบบขัดข้อง ลองใหม่อีกครั้ง'), { status: r.status })
  return result
}
export function useLive() {
  const [data, setData] = useState(null)
  const [online, setOnline] = useState(false)
  const [login, setLogin] = useState(false)
  const [error, setError] = useState('')
  const seq = useRef(0)
  const refresh = useCallback(async () => {
    const key = ++seq.current
    try {
      const state = await api(isDisplay ? '/api/screen' : admin + 'state')
      if (seq.current !== key) return
      setData(state)
      setLogin(false)
      setError('')
      setOnline(true)
    } catch (e) {
      if (seq.current !== key) return
      if (e.status === 401) {
        setData(null)
        setLogin(true)
      }
      setError(e.message)
      setOnline(false)
    }
  }, [])
  useEffect(() => {
    if (login) return
    let stream,
      last = Date.now()
    const connect = () => {
      if (!window.EventSource) return
      stream?.close()
      const current = new EventSource('/api/events')
      stream = current
      bindRoomStream(current, {
        isCurrent: () => stream === current,
        onActivity: () => {
          last = Date.now()
        },
        refresh,
        markOffline: () => setOnline(false),
      })
    }
    connect()
    const checkAlive = setInterval(() => {
      if (stream && (Date.now() - last > 35000 || stream.readyState === 2)) {
        setOnline(false)
        last = Date.now()
        connect()
      }
      if (stream?.readyState !== 1) refresh()
    }, 6000)
    const fallback = setInterval(refresh, 30000)
    const resume = () => {
      if (!document.hidden) {
        refresh()
        if (stream?.readyState !== 1) connect()
      }
    }
    document.addEventListener('visibilitychange', resume)
    window.addEventListener('online', resume)
    window.addEventListener('offline', offline)
    function offline() {
      setOnline(false)
    }
    refresh()
    return () => {
      const previous = stream
      stream = undefined
      previous?.close()
      clearInterval(checkAlive)
      clearInterval(fallback)
      document.removeEventListener('visibilitychange', resume)
      window.removeEventListener('online', resume)
      window.removeEventListener('offline', offline)
    }
  }, [login, refresh])
  return { data, login, online, refresh, error }
}

export function Brand() {
  return (
    <div className="brand">
      <img src="/mark.png" alt="" />
      <div>
        SāNSHINE<small>PLACE</small>
      </div>
    </div>
  )
}
export function DisplayLink({ className = 'btn dark' }) {
  return (
    <a
      className={className}
      aria-label="เปิดจอแสดงผล"
      href="/display"
      target="_blank"
      rel="noopener noreferrer"
    >
      <Monitor size={18} />
      <span>เปิดจอแสดงผล</span>
      <ArrowUpRight size={16} />
    </a>
  )
}
export function Select({ label, icon: Icon, children, className = '', ...props }) {
  return (
    <div className={'select ' + className}>
      {Icon && <Icon size={17} />}
      <select aria-label={label} {...props}>
        {children}
      </select>
      <ChevronDown size={16} />
    </div>
  )
}
export function Connection({ online }) {
  return (
    <span className={'connection ' + (online ? '' : 'off')}>
      {online ? <i /> : <WifiOff size={14} />}
      {online ? 'เรียลไทม์' : 'ออฟไลน์'}
    </span>
  )
}
export function Spinner() {
  return <LoaderCircle size={19} className="spin" aria-label="กำลังโหลด" />
}
export function Now({ screen = false }) {
  const [today, set] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => set(new Date()), 1000)
    return () => clearInterval(timer)
  }, [])
  return (
    <div className={screen ? 'screen-time' : 'date-time'}>
      <span>
        {today.toLocaleDateString('th-TH', {
          ...bangkok,
          weekday: 'long',
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        })}
      </span>
      <b>
        {today.toLocaleTimeString('th-TH', {
          ...bangkok,
          hour: '2-digit',
          minute: '2-digit',
          hourCycle: 'h23',
        })}{' '}
        น.
      </b>
    </div>
  )
}
