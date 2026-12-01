import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bell, AlertTriangle, CloudLightning, Anchor, Thermometer, FileCheck2, ArrowRightLeft, Link2, CheckCheck } from 'lucide-react'
import { useFetch, fmtDate } from '../utils'
import '../insights.css'

const ICONS = {
  alert_delay: AlertTriangle, alert_weather: CloudLightning, alert_congestion: Anchor, alert_temperature: Thermometer,
  ebl_minted: FileCheck2, custody_event: Link2, title_transfer: ArrowRightLeft,
}
const MAX_STORED = 500

const storeKey = (username) => `lc_notif_read:${username}`
function loadRead(username) {
  try { return new Set(JSON.parse(localStorage.getItem(storeKey(username)) || '[]')) } catch { return new Set() }
}
function saveRead(username, set) {
  try { localStorage.setItem(storeKey(username), JSON.stringify([...set].slice(-MAX_STORED))) } catch { /* storage unavailable */ }
}

function ago(iso) {
  if (!iso) return ''
  const s = (Date.now() - new Date(iso).getTime()) / 1000
  if (Number.isNaN(s)) return ''
  if (s < 60) return 'just now'
  if (s < 3600) return `${Math.floor(s / 60)} min ago`
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} d ago`
  return fmtDate(iso, false)
}

/** Topbar notifications: live alerts + recent blockchain activity, polled every 30 s. */
export default function NotificationBell({ username }) {
  const { data } = useFetch('/notifications', { interval: 30000, params: { limit: 30 } })
  const items = useMemo(() => data || [], [data])
  const [read, setRead] = useState(() => loadRead(username))
  const [open, setOpen] = useState(false)
  const wrap = useRef(null)
  const btn = useRef(null)
  const listRef = useRef(null)
  const navigate = useNavigate()
  const id = useId()

  useEffect(() => { setRead(loadRead(username)) }, [username])

  const unread = items.filter((i) => !read.has(i.id)).length

  const markRead = useCallback((ids) => {
    setRead((prev) => {
      const next = new Set(prev)
      ids.forEach((x) => next.add(x))
      saveRead(username, next)
      return next
    })
  }, [username])

  useEffect(() => {
    if (!open) return
    const onDown = (e) => { if (wrap.current && !wrap.current.contains(e.target)) setOpen(false) }
    const onKey = (e) => { if (e.key === 'Escape') { setOpen(false); btn.current?.focus() } }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('mousedown', onDown); document.removeEventListener('keydown', onKey) }
  }, [open])

  function onListKey(e) {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
    const els = [...(listRef.current?.querySelectorAll('.nb-item') || [])]
    if (!els.length) return
    e.preventDefault()
    const i = els.indexOf(document.activeElement)
    const n = e.key === 'ArrowDown' ? (i + 1) % els.length : (i - 1 + els.length) % els.length
    els[n].focus()
  }

  function go(it) {
    markRead([it.id])
    setOpen(false)
    if (it.link) navigate(it.link)
  }

  return (
    <div className="nb" ref={wrap}>
      <button ref={btn} type="button" className="icon-btn nb-btn" aria-haspopup="true" aria-expanded={open}
        aria-controls={`${id}-panel`} aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
        title="Notifications" onClick={() => setOpen((o) => !o)}>
        <Bell size={18} strokeWidth={1.7} />
        {unread > 0 && <span className="nb-badge" aria-hidden="true">{unread > 99 ? '99+' : unread}</span>}
      </button>
      {open && (
        <div id={`${id}-panel`} className="nb-panel" role="region" aria-label="Notifications" onKeyDown={onListKey}>
          <div className="nb-head">
            <b>Notifications</b>
            <button type="button" className="btn btn-ghost btn-sm" disabled={!unread} onClick={() => markRead(items.map((i) => i.id))}>
              <CheckCheck size={14} /> Mark all as read
            </button>
          </div>
          <ul className="nb-list" ref={listRef}>
            {items.length === 0 && <li className="nb-empty">{data ? 'You’re all caught up.' : 'Loading…'}</li>}
            {items.map((it) => {
              const Icon = ICONS[it.kind] || Bell
              const isUnread = !read.has(it.id)
              return (
                <li key={it.id}>
                  <button type="button" className={`nb-item sev-${it.severity}${isUnread ? ' unread' : ''}`} onClick={() => go(it)}>
                    <span className="nb-ico"><Icon size={15} strokeWidth={1.8} /></span>
                    <span className="nb-text">
                      <span className="nb-title">{it.title}</span>
                      <span className="nb-body">{it.body}</span>
                      <span className="nb-at">{ago(it.at)}</span>
                    </span>
                    {isUnread && <span className="nb-dot" aria-label="unread" />}
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </div>
  )
}
