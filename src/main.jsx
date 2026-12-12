import { createRoot } from 'react-dom/client'
import { useState, useEffect, useRef } from 'react'
import {
  LayoutDashboard,
  BedDouble,
  CalendarDays,
  MonitorPlay,
  History,
  DatabaseBackup,
  Globe,
  LogOut,
  ExternalLink,
  Menu,
  X,
  CheckCircle2,
  TriangleAlert,
  ArrowUpRight,
  UserRound,
  LockKeyhole,
  Eye,
  EyeOff,
} from 'lucide-react'
import '@fontsource-variable/manrope'
import '@fontsource/prompt/thai-400.css'
import '@fontsource/prompt/thai-500.css'
import '@fontsource/prompt/thai-600.css'
import './app.css'
import './screen.css'
import { isDisplay, Connection, DisplayLink, Brand, useLive, api, Spinner, Now } from './shared'
import { Rooms, RoomEditor } from './Rooms'
import { Controls, Screen } from './Screen'
import { Activity, Backups, Compare } from './More'

const pages = {
  overview: ['ภาพรวมห้องพัก', LayoutDashboard, Rooms],
  rooms: ['จัดการห้องพัก', BedDouble, Rooms],
  screen: ['จอแสดงผล', MonitorPlay, Controls],
  compare: ['เทียบยอดออนไลน์', Globe, Compare],
  history: ['ประวัติกิจกรรม', History, Activity],
  backups: ['สำรองข้อมูล', DatabaseBackup, Backups],
}
const getPage = () =>
  Object.hasOwn(pages, location.hash.slice(1)) ? location.hash.slice(1) : 'overview'

function Login({ refresh }) {
  const [error, set] = useState('')
  const [busy, pending] = useState(false)
  const [visible, toggle] = useState(false)
  async function login(e) {
    e.preventDefault()
    set('')
    pending(true)
    try {
      await api('/api/login', 'POST', { password: e.target.elements.password.value })
      await refresh()
    } catch (e) {
      set(e.message)
    } finally {
      pending(false)
    }
  }
  return (
    <div className="login-page">
      <form onSubmit={login}>
        <Brand />
        <h1>เข้าสู่ระบบหลังบ้าน</h1>
        <label>
          รหัสผ่านผู้ดูแล
          <div className="password">
            <input
              type={visible ? 'text' : 'password'}
              autoComplete="current-password"
              name="password"
              required
              placeholder="กรอกรหัสผ่าน"
            />
            <button
              aria-label="แสดงหรือซ่อนรหัสผ่าน"
              className="icon-btn"
              type="button"
              onClick={() => toggle(!visible)}
            >
              {visible ? <EyeOff size={19} /> : <Eye size={19} />}
            </button>
          </div>
        </label>
        {error && (
          <div role="alert" className="error">
            {error}
          </div>
        )}
        <button disabled={busy} className="btn dark">
          {busy ? <Spinner /> : <LockKeyhole size={17} />}เข้าสู่ระบบ
        </button>
      </form>
    </div>
  )
}

function Sidebar({ data, page, close, logout, open }) {
  return (
    <>
      {open && <button className="scrim" onClick={close} aria-label="ปิดเมนู" />}
      <aside className={'sidebar ' + (open ? 'open' : '')} id="navigation">
        <a href="#overview" onClick={close}>
          <Brand />
        </a>
        <button aria-label="ปิดเมนู" className="close-nav icon-btn" onClick={close}>
          <X />
        </button>
        <nav>
          {Object.entries(pages).map(([key, [name, Icon]], i) => (
            <div key={key}>
              {[0, 4].includes(i) && <div className="nav-title">{i === 0 ? 'เมนูหลัก' : 'ระบบ'}</div>}
              <a href={'#' + key} aria-current={key === page ? 'page' : undefined} onClick={close}>
                <Icon size={20} />
                {name}
              </a>
            </div>
          ))}
        </nav>
        <div className="side-end">
          <a href="https://sanshine.in.th/" target="_blank" rel="noreferrer" className="visit">
            <ExternalLink size={17} />
            เว็บไซต์ที่พัก
            <ArrowUpRight size={15} />
          </a>
          <div className="profile">
            <span className="avatar">
              <UserRound size={20} />
            </span>
            <div>
              ผู้ดูแลระบบ<small>{data.demo ? 'ข้อมูลตัวอย่าง' : 'SāNSHINE PLACE'}</small>
            </div>
            {!data.demo && (
              <button onClick={logout} title="ออกจากระบบ" className="icon-btn" aria-label="ออกจากระบบ">
                <LogOut size={19} />
              </button>
            )}
          </div>
        </div>
      </aside>
    </>
  )
}
function Dashboard({ live }) {
  const { data, online, refresh } = live
  const [page, setPage] = useState(getPage)
  const [menu, setMenu] = useState(false)
  const [room, edit] = useState(null)
  const [toast, show] = useState('')
  const timeout = useRef()
  const [title, , Page] = pages[page]
  useEffect(() => {
    const onChange = () => {
      setPage(getPage())
      setMenu(false)
      edit(null)
      window.scrollTo(0, 0)
    }
    const onKey = (e) => {
      if (e.key === 'Escape') setMenu(false)
    }
    window.addEventListener('hashchange', onChange)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('hashchange', onChange)
      window.removeEventListener('keydown', onKey)
      clearTimeout(timeout.current)
    }
  }, [])
  useEffect(() => {
    document.title = title + ' · SāNSHINE PLACE'
  }, [title])
  function notify(msg) {
    show(msg)
    clearTimeout(timeout.current)
    timeout.current = setTimeout(() => show(''), 3000)
  }
  async function logout() {
    try {
      await api('/api/logout', 'POST')
      await refresh()
    } catch (e) {
      notify(e.message)
    }
  }
  return (
    <div className="app">
      <Sidebar page={page} open={menu} close={() => setMenu(false)} data={data} logout={logout} />
      <div className="workspace">
        <header className="topbar">
          <button
            aria-label="เปิดเมนู"
            aria-expanded={menu}
            aria-controls="navigation"
            onClick={() => setMenu(true)}
            className="icon-btn menu-btn"
          >
            <Menu />
          </button>
          <h1>{title}</h1>
          <Connection online={online} />
          <div className="top-end">
            <div className="date">
              <CalendarDays size={18} />
              <Now />
            </div>
            <DisplayLink />
          </div>
        </header>
        <main>
          {!online && (
            <div role="alert" className="error">
              <TriangleAlert size={17} /> กำลังเชื่อมต่อใหม่ ข้อมูลอาจยังไม่เป็นปัจจุบัน
            </div>
          )}
          <Page
            key={page}
            data={data}
            online={online}
            rooms={data.rooms}
            manage={page === 'rooms'}
            edit={edit}
            refresh={refresh}
            notify={notify}
          />
        </main>
      </div>
      {room && (
        <RoomEditor
          initial={room}
          close={() => edit(null)}
          saved={(msg) => {
            edit(null)
            refresh()
            notify(msg)
          }}
          stale={room.id && room.version !== data.rooms.find((r) => r.id === room.id)?.version}
        />
      )}
      {toast && (
        <div role="status" className="toast">
          <CheckCircle2 size={19} />
          {toast}
        </div>
      )}
    </div>
  )
}
function App() {
  const live = useLive()
  useEffect(() => {
    if (isDisplay) document.title = 'จำนวนห้องว่าง · SāNSHINE PLACE'
  }, [])
  if (live.login) return <Login refresh={live.refresh} />
  if (!live.data)
    return (
      <div className="loading">
        <Brand />
        {live.error ? (
          <>
            <p>{live.error}</p>
            <button className="btn" onClick={live.refresh}>
              ลองอีกครั้ง
            </button>
          </>
        ) : (
          <Spinner />
        )}
      </div>
    )
  if (isDisplay) return <Screen screen={live.data} online={live.online} />
  return <Dashboard live={live} />
}
createRoot(document.getElementById('root')).render(<App />)
