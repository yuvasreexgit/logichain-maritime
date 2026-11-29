import { WifiOff, AlertTriangle, X, Inbox } from 'lucide-react'
import { isOffline, errorMessage } from '../api'
import { STATUS_LABELS } from '../utils'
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

export function Empty({ icon: Icon = Inbox, children }) {
  return (
    <div className="empty">
      <div className="empty-ico"><Icon size={26} /></div>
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
