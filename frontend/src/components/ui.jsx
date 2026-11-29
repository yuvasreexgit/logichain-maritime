import { WifiOff, AlertTriangle, X } from 'lucide-react'
import { isOffline, errorMessage } from '../api'
import { useEffect, useRef, useState } from 'react'
import { STATUS_LABELS, fmt } from '../utils'
import { BobbingShip } from './Ships'

export function ErrorBanner({ error, onRetry }) {
  if (!error) return null
  if (isOffline(error)) {
    return (
      <div className="banner banner-offline">
        <WifiOff size={18} />
        <div style={{ flex: 1 }}>
          <b>Backend offline — start it with start-backend.</b>{' '}
          The API at <code>localhost:8000</code> isn't reachable. Run <code>start-backend</code> from the project folder, then retry.
        </div>
        {onRetry && <button className="btn btn-ghost btn-sm" onClick={() => onRetry()}>Retry</button>}
      </div>
    )
  }
  return (
    <div className="banner banner-error">
      <AlertTriangle size={18} />
      <div style={{ flex: 1 }}>{errorMessage(error)}</div>
      {onRetry && <button className="btn btn-ghost btn-sm" onClick={() => onRetry()}>Retry</button>}
    </div>
  )
}

export function Loading({ label = 'Loading…' }) {
  return <div className="loading" role="status"><BobbingShip size={58} /><span>{label}</span></div>
}

/** Message in a bottle, half awash, riding the swell — the default empty-state illustration. */
function MessageBottle() {
  return (
    <svg className="empty-bottle" viewBox="0 0 64 40" aria-hidden="true">
      <defs>
        <clipPath id="eb-above"><rect x="0" y="0" width="64" height="26.5" /></clipPath>
        <clipPath id="eb-below"><rect x="0" y="26.5" width="64" height="14" /></clipPath>
      </defs>
      <g className="eb-bob">
        {[['eb-above', 1], ['eb-below', 0.32]].map(([clip, o]) => (
          <g key={clip} clipPath={`url(#${clip})`} opacity={o} transform="rotate(-13 32 22)">
            <path d="M15 15.5 H38 Q42 15.5 43.5 18.5 H50.5 V25.5 H43.5 Q42 28.5 38 28.5 H15 Q8.5 28.5 8.5 22 Q8.5 15.5 15 15.5 Z"
              style={{ fill: 'var(--accent-soft)', stroke: 'var(--accent)' }} strokeWidth="1.2" strokeLinejoin="round" />
            <rect x="50.5" y="19" width="5" height="6" rx="1.2" fill="#B08968" stroke="rgba(0,0,0,.25)" strokeWidth=".6" />
            <path d="M15.5 19 H33 Q35 22 33 25 H15.5 Q13.5 22 15.5 19 Z" fill="#F4F1E8" opacity=".82" />
            <path d="M24 19 V25" stroke="#D8343B" strokeWidth="1.2" opacity=".8" />
            <path d="M12 18.5 Q14 17 17 17" style={{ stroke: 'var(--surface)' }} strokeWidth=".9" fill="none" strokeLinecap="round" />
          </g>
        ))}
      </g>
      <path className="eb-sea" d="M0 27 q4 -2.2 8 0 t8 0 t8 0 t8 0 t8 0 t8 0 t8 0 t8 0 t8 0 t8 0" fill="none" style={{ stroke: 'var(--text-4)' }} strokeWidth="1.2" strokeLinecap="round" />
    </svg>
  )
}

export function Empty({ icon: Icon, children }) {
  return (
    <div className="empty">
      {Icon ? <div className="empty-ico empty-buoy"><Icon size={26} /></div> : <MessageBottle />}
      <div>{children}</div>
      <svg className="empty-wave" viewBox="0 0 120 10" aria-hidden="true">
        <path d="M0 5 q7.5 -4 15 0 t15 0 t15 0 t15 0 t15 0 t15 0 t15 0 t15 0" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" />
      </svg>
    </div>
  )
}

export function Card({ title, icon: Icon, actions, children, className = '', bodyClass = 'card-body', noBody }) {
  return (
    <div className={`card ${className}`}>
      {(title || actions) && (
        <div className="card-head">
          <h3>{Icon && <Icon size={17} />}{title}</h3>
          {actions && <div className="row">{actions}</div>}
        </div>
      )}
      {noBody ? children : <div className={bodyClass}>{children}</div>}
    </div>
  )
}

export function RiskBadge({ risk }) {
  if (!risk) return <span className="badge b-gray">—</span>
  return <span className={`badge badge-dot b-${risk}`}>{risk[0].toUpperCase() + risk.slice(1)} risk</span>
}

const STATUS_TONES = {
  booked: 'b-gray', gate_in: 'b-blue', loaded: 'b-blue', in_transit: 'b-teal', transshipment: 'b-violet',
  discharged: 'b-amber', customs_cleared: 'b-amber', delivered: 'b-green',
  underway: 'b-teal', at_port: 'b-blue', anchored: 'b-amber',
}
export function StatusPill({ status }) {
  return <span className={`badge badge-dot ${STATUS_TONES[status] || 'b-gray'}`}>{STATUS_LABELS[status] || status || '—'}</span>
}

export function ChainBadge({ mode }) {
  if (!mode) return null
  return mode === 'ethereum'
    ? <span className="badge badge-dot b-green">Ethereum · live chain</span>
    : <span className="badge badge-dot b-amber">Simulated ledger</span>
}

export function Modal({ title, onClose, children, footer }) {
  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose() }}>
      <div className="modal" role="dialog" aria-modal="true">
        <div className="modal-head">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><X size={18} /></button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-foot">{footer}</div>}
      </div>
    </div>
  )
}

export function Kpi({ icon: Icon, label, value, sub, tint = 'teal', loading }) {
  return (
    <div className="card kpi">
      <div className={`kpi-icon tint-${tint}`}><Icon size={20} /></div>
      <div style={{ minWidth: 0 }}>
        <div className="kpi-label">{label}</div>
        {loading
          ? <div className="skeleton" style={{ height: 26, width: 90, marginTop: 4 }} />
          : <div className="kpi-value">{value}</div>}
        {sub && <div className="kpi-sub">{sub}</div>}
      </div>
    </div>
  )
}

/** Port <select> fed from /ports */
export function PortSelect({ ports, value, onChange, placeholder = 'Select port', ...rest }) {
  return (
    <select className="select" value={value || ''} onChange={(e) => onChange(e.target.value)} {...rest}>
      <option value="" disabled>{placeholder}</option>
      {(ports || []).map((p) => (
        <option key={p.code} value={p.code}>{p.name} ({p.code}) — {p.country}</option>
      ))}
    </select>
  )
}

/**
 * A number that counts to its new value (and flashes up/down) — but only while `animate` is true,
 * e.g. right after a repositioning plan is executed. Otherwise it just shows the value.
 */
export function CountUp({ value, animate = false, format = fmt, duration = 1100 }) {
  const [shown, setShown] = useState(value)
  const [dir, setDir] = useState(null)
  const prev = useRef(value)
  useEffect(() => {
    const from = prev.current
    prev.current = value
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    if (!animate || reduced || from == null || value == null || from === value) { setShown(value); return undefined }
    setDir(value > from ? 'up' : 'down')
    let raf = 0
    const t0 = performance.now()
    const step = (t) => {
      const k = Math.min(1, (t - t0) / duration)
      const e = 1 - (1 - k) ** 3
      setShown(from + (value - from) * e)
      if (k < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    const clear = setTimeout(() => setDir(null), duration + 1400)
    return () => { cancelAnimationFrame(raf); clearTimeout(clear) }
  }, [value]) // eslint-disable-line react-hooks/exhaustive-deps
  return <span className={`countup${dir ? ` cu-${dir}` : ''}`}>{format(shown)}</span>
}