import { useEffect, useRef, useState } from 'react'
import {
  Search,
  LayoutGrid,
  List,
  SlidersHorizontal,
  Layers,
  Plus,
  X,
  Trash2,
  ChevronRight,
  Check,
  StickyNote,
  DoorOpen,
  Building2,
} from 'lucide-react'
import {
  admin,
  api,
  Select,
  statusMap,
  types,
  available,
  countByScope,
  humanTime,
  Spinner,
} from './shared'
const statuses = Object.keys(statusMap)
const floorsOf = (rooms) => Array.from(new Set(rooms.map((r) => r.floor))).sort((a, b) => a - b)

function Summary({ rooms, filter, choose }) {
  const free = available(rooms)
  return (
    <div className="overview">
      <button
        type="button"
        className={'hero ' + (filter === 'available' ? 'selected' : '')}
        aria-pressed={filter === 'available'}
        onClick={() => choose('available')}
      >
        <span className="hero-title">
          <DoorOpen size={22} />
          ห้องว่างตอนนี้
        </span>
        <span className="hero-num">
          <strong>{free}</strong>
          <span>/</span>
          {rooms.length} ห้อง
        </span>
        <span className="hero-details">
          {Object.entries(types).map(([key, name]) => (
            <span key={key}>
              {name} <b>{available(countByScope(rooms, key))}</b> ห้อง
            </span>
          ))}
        </span>
      </button>
      <div className="stats">
        {statuses.slice(1).map((status) => {
          const { Icon, title } = statusMap[status]
          return (
            <button
              type="button"
              aria-pressed={filter === status}
              key={status}
              className={'stat ' + status + (filter === status ? ' selected' : '')}
              onClick={() => choose(status)}
            >
              <span className="stat-icon">
                <Icon />
              </span>
              <span>
                <span className="stat-title">{title}</span>
                <span className="stat-num">
                  <strong>{rooms.filter((r) => r.status === status).length}</strong> ห้อง
                </span>
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

export function RoomEditor({ initial, close, saved, stale }) {
  const modal = useRef()
  const [room, set] = useState(initial)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [deleting, remove] = useState(false)
  const edit = !!room.id
  const update = (patch) => {
    set({ ...room, ...patch })
    setError('')
  }
  useEffect(() => {
    modal.current.showModal()
    return () => modal.current?.close()
  }, [])
  async function submit(e) {
    e.preventDefault()
    if (stale || busy) return
    setBusy(true)
    setError('')
    try {
      await api(
        admin + 'rooms' + (edit ? '/' + room.id : ''),
        deleting ? 'DELETE' : edit ? 'PUT' : 'POST',
        room,
      )
      saved(
        deleting
          ? 'ลบห้อง ' + initial.number + ' แล้ว'
          : (edit ? 'อัปเดต' : 'เพิ่ม') + 'ห้อง ' + room.number + ' แล้ว',
      )
    } catch (e) {
      setError(e.message)
      setBusy(false)
    }
  }
  return (
    <dialog
      ref={modal}
      className="dialog"
      onCancel={(e) => {
        e.preventDefault()
        if (!busy) close()
      }}
      onClick={(e) => {
        if (e.target === modal.current && !busy) close()
      }}
    >
      <form onSubmit={submit}>
        <div className="dialog-head">
          <h2>
            {deleting
              ? 'ลบห้อง ' + initial.number + ' หรือไม่'
              : edit
                ? 'ห้อง ' + initial.number
                : 'เพิ่มห้องพัก'}
          </h2>
          <button type="button" disabled={busy} onClick={close} className="icon-btn" aria-label="ปิด">
            <X />
          </button>
        </div>
        {deleting ? (
          <p>เมื่อลบแล้ว ห้องนี้จะหายจากผังและยอดรวมของจอแสดงผลทันที</p>
        ) : (
          <>
            <fieldset>
              <legend>สถานะห้อง</legend>
              <div className="status-options">
                {statuses.map((s) => {
                  const { name, Icon } = statusMap[s]
                  return (
                    <button
                      type="button"
                      key={s}
                      aria-pressed={room.status === s}
                      onClick={() => update({ status: s })}
                      className={s}
                    >
                      <Icon size={20} />
                      {name}
                      {room.status === s && <Check size={17} />}
                    </button>
                  )
                })}
              </div>
            </fieldset>
            <div className="fields">
              <label>
                เลขห้อง
                <input
                  autoComplete="off"
                  maxLength={12}
                  required
                  value={room.number}
                  onChange={(e) => update({ number: e.target.value })}
                  placeholder="เช่น 101"
                />
              </label>
              <label>
                ชั้น
                <input
                  type="number"
                  required
                  min={1}
                  max={200}
                  value={room.floor}
                  onChange={(e) =>
                    update({ floor: e.target.value === '' ? '' : Number(e.target.value) })
                  }
                />
              </label>
              <label>
                ประเภท
                <Select
                  label="ประเภทห้อง"
                  value={room.type}
                  onChange={(e) => update({ type: e.target.value })}
                >
                  {Object.entries(types).map(([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ))}
                </Select>
              </label>
            </div>
            <label>
              หมายเหตุภายใน
              <input
                value={room.note}
                placeholder="ไม่แสดงบนจอหน้าที่พัก"
                maxLength={250}
                onChange={(e) => update({ note: e.target.value })}
              />
            </label>
            {edit && <small className="muted">อัปเดตล่าสุด {humanTime(initial.updated)} น.</small>}
          </>
        )}
        {(stale || error) && (
          <p role="alert" className="error">
            {stale ? 'มีการแก้ไขห้องนี้จากอีกเครื่องแล้ว กรุณาปิดและเปิดใหม่' : error}
          </p>
        )}
        <div className="actions">
          {edit && !deleting && (
            <button
              type="button"
              disabled={busy || stale}
              onClick={() => remove(true)}
              className="btn trash"
            >
              <Trash2 size={17} /> ลบห้อง
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            className="btn"
            onClick={() => (deleting ? remove(false) : close())}
          >
            ยกเลิก
          </button>
          <button disabled={busy || stale} className={'btn ' + (deleting ? 'danger' : 'dark')}>
            {busy ? <Spinner /> : deleting ? 'ยืนยันการลบ' : edit ? 'บันทึก' : 'เพิ่มห้อง'}
          </button>
        </div>
      </form>
    </dialog>
  )
}

function RoomCard({ room, edit }) {
  const { Icon, name } = statusMap[room.status]
  return (
    <button
      onClick={() => edit(room)}
      className={'room ' + room.status}
      aria-label={'ห้อง ' + room.number + ' ' + types[room.type] + ' ' + name}
    >
      <span className="room-code">
        {room.number}
        {room.note && <StickyNote size={13} />}
      </span>
      <Icon className="room-icon" size={23} />
      <span className="room-type">{types[room.type]}</span>
      <span className="room-state">
        <i />
        {name}
      </span>
      <ChevronRight className="room-next" size={17} />
    </button>
  )
}

export function Rooms({ rooms, manage, edit }) {
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('all')
  const [floor, setFloor] = useState(0)
  const [type, setType] = useState('all')
  const [list, setList] = useState(manage)
  const floors = floorsOf(rooms)
  const activeFloor = floors.includes(floor) ? floor : 0
  const filtered = rooms.filter(
    (r) =>
      (status === 'all' || r.status === status) &&
      (!activeFloor || r.floor === activeFloor) &&
      (type === 'all' || type === r.type) &&
      r.number.toLowerCase().includes(search.trim().toLowerCase()),
  )
  const clear = () => {
    setFloor(0)
    setStatus('all')
    setType('all')
    setSearch('')
  }
  const add = () =>
    edit({
      number: '',
      floor: activeFloor || 1,
      status: 'available',
      type: type === 'all' ? 'daily' : type,
      note: '',
    })
  const choose = (s) => {
    clear()
    if (status !== s) setStatus(s)
  }
  return (
    <>
      {!manage && <Summary rooms={rooms} filter={status} choose={choose} />}
      <section className="board">
        <div className="toolbar">
          <div className="board-title">
            <h2>{manage ? 'ห้องพักทั้งหมด' : 'ผังห้องพัก'}</h2>
            <span className="room-count">{filtered.length} ห้อง</span>
          </div>
          <div className="tools">
            <div className="search">
              <Search size={18} />
              <input
                type="search"
                aria-label="ค้นหาห้อง"
                placeholder="ค้นหาเลขห้อง"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <Select
              label="กรองสถานะ"
              className="status-filter"
              icon={SlidersHorizontal}
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="all">ทุกสถานะ</option>
              {statuses.map((s) => (
                <option key={s} value={s}>
                  {statusMap[s].name}
                </option>
              ))}
            </Select>
            <div className="switch">
              {[LayoutGrid, List].map((Icon, i) => (
                <button
                  key={i}
                  type="button"
                  className="icon-btn"
                  aria-label={i ? 'แบบรายการ' : 'แบบตาราง'}
                  aria-pressed={list === !!i}
                  onClick={() => setList(!!i)}
                >
                  <Icon size={18} />
                </button>
              ))}
            </div>
            {manage && (
              <button className="btn dark add-room" onClick={add}>
                <Plus size={17} />
                เพิ่มห้อง
              </button>
            )}
          </div>
        </div>
        <div className="filter-line">
          <div className="tabs">
            {[0, ...floors].map((f) => (
              <button type="button" key={f} aria-pressed={activeFloor === f} onClick={() => setFloor(f)}>
                {f ? 'ชั้น ' + f : 'ทุกชั้น'}
              </button>
            ))}
          </div>
          <Select
            label="กรองประเภท"
            className="text-select"
            value={type}
            onChange={(e) => setType(e.target.value)}
          >
            <option value="all">ทุกประเภท</option>
            {Object.entries(types).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
        </div>
        {floorsOf(filtered).map((f) => {
          const group = filtered.filter((r) => r.floor === f)
          const whole = rooms.filter((r) => r.floor === f)
          return (
            <section className="floor" key={f}>
              <h3>
                <Layers size={17} />
                ชั้น {f}
                <span className="floor-free">
                  ว่าง {available(whole)} / {whole.length} ห้อง
                </span>
              </h3>
              <div className={list ? 'room-list' : 'room-grid'}>
                {group.map((r) => (
                  <RoomCard key={r.id} room={r} edit={edit} />
                ))}
              </div>
            </section>
          )
        })}
        {!filtered.length && (
          <div className="empty">
            <Building2 size={34} />
            <h3>{rooms.length ? 'ไม่พบห้องที่ตรงกับตัวกรอง' : 'ยังไม่มีห้องพัก'}</h3>
            <button className="btn" onClick={rooms.length ? clear : add}>
              {rooms.length ? 'ล้างตัวกรอง' : 'เพิ่มห้องแรก'}
            </button>
          </div>
        )}
      </section>
    </>
  )
}
