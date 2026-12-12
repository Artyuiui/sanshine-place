import { useState } from 'react'
import {
  ArrowRight,
  Archive,
  DatabaseBackup,
  Download,
  History,
  Database,
  RefreshCw,
  Globe,
  ExternalLink,
} from 'lucide-react'
import { admin, api, statusMap, humanTime, sizeLabel, available, countByScope, Spinner } from './shared'
const actions = {
  demo: 'สร้างชุดข้อมูลตัวอย่าง',
  init: 'เริ่มใช้งานระบบ',
  create: 'เพิ่มห้อง',
  edit: 'แก้ไขรายละเอียดห้อง',
  status: 'เปลี่ยนสถานะห้อง',
  delete: 'ลบห้อง',
  screen: 'ปรับจอแสดงผล',
  upload: 'อัปโหลดวิดีโอ',
  removeVideo: 'ลบวิดีโอ',
}

export function Activity({ data }) {
  const [search, set] = useState('')
  const rows = data.history.filter(
    (r) => !search.trim() || r.room?.toLowerCase().includes(search.trim().toLowerCase()),
  )
  return (
    <section className="panel">
      <div className="panel-heading">
        <h2>
          <History />
          ประวัติล่าสุด
        </h2>
        <input
          type="search"
          aria-label="ค้นหาประวัติห้อง"
          placeholder="ค้นหาเลขห้อง"
          value={search}
          onChange={(e) => set(e.target.value)}
        />
      </div>
      <p className="help">แสดงการเปลี่ยนแปลง 200 รายการล่าสุด เรียงจากใหม่ไปเก่า</p>
      {rows.map((r) => (
        <div className="row" key={r.id}>
          <div className="history-label">
            {actions[r.action]} {r.room}
          </div>
          <div className="status-change">
            {r.before && <span className={r.before}>{statusMap[r.before].name}</span>}
            {r.before && r.after && r.action !== 'edit' && <ArrowRight size={16} />}
            {r.after && r.action !== 'edit' && (
              <span className={r.after}>{statusMap[r.after].name}</span>
            )}
          </div>
          <time>{humanTime(r.at)} น.</time>
        </div>
      ))}
      {!rows.length && <div className="empty">ไม่พบประวัติห้องนี้</div>}
    </section>
  )
}

const kinds = { manual: 'สำรองด้วยตนเอง', auto: 'สำรองอัตโนมัติ', 'before-restore': 'ก่อนกู้คืน' }
export function Backups({ data, refresh, notify }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const create = async () => {
    setBusy(true)
    setError('')
    try {
      await api(admin + 'backup', 'POST')
      await refresh()
      notify('สำรองและตรวจไฟล์เรียบร้อยแล้ว')
    } catch (e) {
      setError(e.message)
    } finally {
      setBusy(false)
    }
  }
  const last = data.files.find((f) => f.kind === 'auto')
  return (
    <section className="panel">
      <div className="panel-heading">
        <h2>
          <DatabaseBackup />
          ไฟล์สำรอง
        </h2>
        <button className="btn dark" disabled={busy} onClick={create}>
          {busy ? <Spinner /> : <Archive size={18} />}
          {busy ? 'กำลังสำรอง' : 'สำรองตอนนี้'}
        </button>
      </div>
      <p className="help">
        สำรองข้อมูลห้อง ประวัติ การตั้งค่าจอ และวิดีโอทุก 24 ชั่วโมง เก็บไฟล์อัตโนมัติ {data.retention} วัน
      </p>
      {(!last || Date.now() - last.at > 25 * 3600000) && (
        <div className="error">ยังไม่มีไฟล์อัตโนมัติใน 25 ชั่วโมงล่าสุด กรุณาตรวจสอบพื้นที่จัดเก็บและสิทธิ์โฟลเดอร์</div>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {data.files.map((f) => (
        <div className="row backup-row" key={f.name}>
          <Database size={20} />
          <div>
            <b>{kinds[f.kind]}</b>
            <small>
              {humanTime(f.at)} น. · {sizeLabel(f.size)}
            </small>
          </div>
          <a className="btn" href={admin + 'backup/' + f.name} download>
            <Download size={16} />
            ดาวน์โหลด
          </a>
        </div>
      ))}
      <details>
        <summary>เก็บสำเนาและกู้คืนข้อมูล</summary>
        <p>
          เก็บไฟล์สำรองไว้นอกเครื่องด้วย ไฟล์ที่สร้างเองจะเก็บไว้จนกว่าจะลบจากโฟลเดอร์ backups/
          {data.demo ? 'demo' : 'production'} บนเครื่องเซิร์ฟเวอร์
        </p>
        <p>หากต้องการกู้คืน ให้หยุดบริการแล้วทำตามขั้นตอนใน README.md ระบบจะสำรองข้อมูลปัจจุบันก่อนแทนที่</p>
      </details>
    </section>
  )
}

export function Compare({ data }) {
  const [day, setDay] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const load = async () => {
    setBusy(true)
    setError('')
    try {
      setDay(await api(admin + 'online'))
    } catch (e) {
      setError(e.message)
      setDay(null)
    } finally {
      setBusy(false)
    }
  }
  const daily = countByScope(data.rooms, 'daily')
  return (
    <section className="panel">
      <div className="panel-heading">
        <h2>
          <Globe />
          เทียบห้องรายวันคืนนี้
        </h2>
        <button disabled={busy} className="btn dark" onClick={load}>
          {busy ? <Spinner /> : <RefreshCw size={16} />}เช็กยอดจากเว็บ
        </button>
      </div>
      <p className="help">
        ปฏิทินบนเว็บแสดงจำนวนห้องที่ยังจองได้ในคืนนี้ ส่วนผังห้องแสดงสถานะที่พนักงานบันทึกตอนนี้ ยอดจึงอาจต่างกัน
      </p>
      <div className="compare">
        <div>
          <h3>ผังห้องพัก{data.demo ? ' (ตัวอย่าง)' : ''}</h3>
          <strong>{available(daily)}</strong> / {daily.length} ห้อง
        </div>
        <div>
          <h3>ปฏิทิน sanshine.in.th</h3>
          {day ? (
            <>
              <strong>{day.free}</strong> / {day.total} ห้อง
              <small>ดึงข้อมูลเมื่อ {humanTime(day.at)} น.</small>
            </>
          ) : (
            'กดเช็กยอดจากเว็บเพื่อดูข้อมูล'
          )}
        </div>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      <p>ระบบอ่านยอดรวมจากเว็บเท่านั้น ไม่มีการเปลี่ยนสถานะรายห้องหรือส่งยอดกลับเว็บอัตโนมัติ</p>
      <a href="https://sanshine.in.th/#calendar" className="btn" target="_blank" rel="noreferrer">
        เปิดปฏิทินบนเว็บ <ExternalLink size={15} />
      </a>
    </section>
  )
}
